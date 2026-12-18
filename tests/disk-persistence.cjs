'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),net=require('node:net');
const {spawn}=require('node:child_process');
const {JSDOM,VirtualConsole}=require('jsdom');
const {openStore}=require('../server/calculator-storage.cjs');
const root=path.resolve(__dirname,'..'),wait=ms=>new Promise(r=>setTimeout(r,ms));
const OPS='amazon_compuesto_operations_v1',JOURNAL='amazon_compuesto_operations_journal_v1';
const op={id:'OP-DISK-TEST',kind:'COMPRA',status:'ABIERTA',product:{asin:'B0FAKE0001'},purchase:{units:3,investment:45.66},actual:{}};
const data={fba_v2:JSON.stringify({c_compra:'2026-11-28',c_activ:'30',c_corte1:'8',c_corte2:'22',p_presu:'300'}),
  jev_v1:JSON.stringify({product:{asin:'B0FAKE0001'},capital:{reserveTarget:100}}),[OPS]:JSON.stringify([op])};
async function freePort(){let n=net.createServer();await new Promise(r=>n.listen(0,'127.0.0.1',r));let p=n.address().port;await new Promise(r=>n.close(r));return p}
(async()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'calculator-sqlite-')),port=await freePort(),origin='http://127.0.0.1:'+port,windows=[];
  let child=null;
  async function api(method='GET',sub='',body,headers={}){
    return fetch(origin+'/api/storage'+sub,{method,headers:{'X-Calculador-Storage':'1',...(body?{'Content-Type':'application/json'}:{}),...headers},body:body?JSON.stringify(body):undefined});
  }
  async function start(){
    child=spawn(process.execPath,[path.join(root,'server','jev-server.cjs')],{cwd:root,env:{...process.env,PORT:String(port),JEV_PUBLIC_ORIGIN:origin,JEV_ENABLED:'0',CALCULADOR_DATA_DIR:temp,CALCULADOR_ONEDRIVE_DISABLED:'1'},stdio:'ignore'});
    for(let i=0;i<100;i++){try{if((await api()).ok)return}catch{}await wait(50)}
    throw new Error('Local SQLite server did not start');
  }
  async function stop(){if(child){const ended=new Promise(r=>child.once('exit',r));child.kill();await ended;child=null}}
  async function mount(seed={}){
    const vc=new VirtualConsole(),errors=[];
    vc.on('jsdomError',e=>{if(!/Not implemented: navigation|Could not load script.*icons/.test(e.message))errors.push(e.message)});
    const dom=await JSDOM.fromURL(origin,{resources:'usable',runScripts:'dangerously',virtualConsole:vc,beforeParse(w){
      Object.entries(seed).forEach(([k,v])=>w.localStorage.setItem(k,v));w.confirm=()=>true;w.alert=()=>{};
    }});
    const w=dom.window;windows.push(w);
    // Windows may still be loading script resources after a fixed sleep.
    const deadline=Date.now()+15000;
    while(Date.now()<deadline&&(w.document.readyState!=='complete'||!w.CALCULADOR_DISK||w.document.querySelector('.local')?.textContent==='datos solo en este navegador'))await wait(50);
    assert.equal(w.document.readyState,'complete','application scripts finished loading');
    assert.notEqual(w.document.querySelector('.local')?.textContent,'datos solo en este navegador','disk status rendered');
    await wait(300);
    assert.deepEqual(errors,[]);assert(w.CALCULADOR_DISK);return w;
  }
  try{
    await start();
    assert.equal((await (await api()).json()).revision,0);
    assert.equal((await fetch(origin+'/api/storage')).status,404,'no casual access to private database');
    assert.equal((await api('GET','',undefined,{Origin:'https://example.org'})).status,403);
    assert.equal((await api('POST','',{baseRevision:0,storage:{secret:'password'}})).status,422);
    let w=await mount(data);
    let disk=await(await api()).json();
    assert(disk.revision>0);assert.deepEqual(JSON.parse(disk.storage[OPS]),[op],'migration preserves actual record');
    assert.equal(w.document.getElementById('c_compra').value,'2026-11-28');
    const field=w.document.getElementById('c_activ');field.value='32';field.dispatchEvent(new w.Event('input',{bubbles:true}));
    await wait(80);
    disk=await(await api()).json();
    assert.equal(JSON.parse(disk.storage.fba_v2).c_activ,'32','input event committed to SQLite');
    assert.match(w.document.querySelector('.local').textContent,/Guardado en disco/);
    // Change in the ledger is checkpointed as one snapshot, then survive browser deletion and server restart.
    const closed={...op,status:'CERRADA',actual:{profit:5,capitalSettled:true,unitsSold:3,price:20,sales:60}};
    w.localStorage.setItem(JOURNAL,JSON.stringify([closed]));w.localStorage.setItem(OPS,JSON.stringify([closed]));
    await wait(80);disk=await(await api()).json();
    assert.deepEqual(JSON.parse(disk.storage[OPS]),[closed]);assert.deepEqual(JSON.parse(disk.storage[JOURNAL]),[closed]);
    const goodRevision=disk.revision;
    w.close();await stop();await start();
    assert.equal((await(await api()).json()).revision,goodRevision);
    w=await mount();assert.deepEqual(JSON.parse(w.localStorage.getItem(OPS)),[closed],'empty browser automatically restored');
    assert.equal(w.document.getElementById('c_activ').value,'32');
    assert.equal(w.document.getElementById('c_compra').value,'2026-11-28');
    w.close();
    const stale={...data,[OPS]:JSON.stringify([{...op,id:'OP-OTHER'}])};
    w=await mount(stale);
    assert.match(w.document.querySelector('.local').textContent,/conflicto/i);
    disk=await(await api()).json();assert.deepEqual(JSON.parse(disk.storage[OPS]),[closed]);
    let history=await(await api('GET','/recovery')).json();
    assert(history.conflicts.length>0);const copy=await(await api('GET','/recovery/conflict/'+history.conflicts[0].id)).json();
    assert.deepEqual(JSON.parse(copy.storage[OPS]),JSON.parse(stale[OPS]));
    w.CALCULADOR_DISK.recover();assert.deepEqual(JSON.parse(w.localStorage.getItem(OPS)),[closed]);w.close();
    disk=await(await api()).json();
    let res=await api('POST','',{baseRevision:disk.revision,storage:{}});assert.equal(res.status,409,'empty snapshot cannot erase initialized database');
    res=await api('POST','',{baseRevision:0,storage:data});assert.equal(res.status,409,'stale write cannot overwrite latest');
    assert.deepEqual(JSON.parse((await(await api()).json()).storage[OPS]),[closed]);
    history=await(await api('GET','/recovery')).json();assert(history.revisions.some(r=>r.protected===1));
    assert(fs.readdirSync(path.join(temp,'backups')).some(n=>n.endsWith('.sqlite')));
    await stop();
    const store=openStore(temp);assert.deepEqual(JSON.parse(store.current().storage[OPS]),[closed]);store.close();
    console.log('PASS: SQLite migration, actual input persistence, transaction/checkpoint, server restart, blank-browser recovery, conflicting browser archiving, access control, empty/stale write rejection and local backups.');
  }finally{windows.forEach(w=>{try{w.close()}catch{}});await stop();fs.rmSync(temp,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
