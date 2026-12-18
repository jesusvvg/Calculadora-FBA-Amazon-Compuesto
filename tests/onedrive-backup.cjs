'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {openStore}=require('../server/calculator-storage.cjs');
const {selectRoot}=require('../server/onedrive-backup.cjs');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'calc-onedrive-'));
const root=path.join(temp,'OneDrive'), local=path.join(temp,'local-database'), home=path.join(temp,'home');
const opsKey='amazon_compuesto_operations_v1';
const state=(n,amount)=>({fba_v2:JSON.stringify({c_activ:String(n)}),[opsKey]:JSON.stringify([{id:'OP-FICTICIO',purchase:{investment:amount}}])});
let store;
try {
  fs.mkdirSync(home);
  const work=path.join(temp,'OneDrive - Empresa');fs.mkdirSync(work);
  assert.equal(selectRoot({OneDrive:work,OneDriveCommercial:work},home),null,'no automatic selection of business account');
  assert.equal(selectRoot({CALCULADOR_ONEDRIVE_DIR:work},home),work,'explicit selection allowed');
  assert.equal(selectRoot({CALCULADOR_ONEDRIVE_DISABLED:'1',CALCULADOR_ONEDRIVE_DIR:work},home),null);
  store=openStore(local,{oneDrive:true,mirrorOptions:{rootResolver:()=>root}});
  let result=store.save({baseRevision:0,storage:state(21,45.66)});
  assert.equal(result.revision,1);assert.equal(result.oneDrive.state,'unavailable');
  assert.deepEqual(store.current().storage,state(21,45.66),'missing cloud folder does not block SQLite');
  fs.mkdirSync(root);
  assert.equal(selectRoot({OneDriveConsumer:root},home),root);
  // Simulate sync client folder inaccessible (a file occupies the expected directory).
  fs.writeFileSync(path.join(root,'Amazon Compuesto'),'blocked');
  result=store.save({baseRevision:1,storage:state(30,45.66)});
  assert.equal(result.revision,2);assert.equal(result.oneDrive.state,'error');
  fs.unlinkSync(path.join(root,'Amazon Compuesto'));
  let current=store.current(),folder=current.oneDrive.folder;
  assert.equal(current.oneDrive.state,'ready');assert(folder.startsWith(root));
  function latest(){return JSON.parse(fs.readFileSync(path.join(folder,'ultima-version.json'),'utf8'))}
  assert.equal(latest().revision,2);assert.deepEqual(latest().storage,state(30,45.66));
  result=store.save({baseRevision:2,storage:state(30,50)});
  assert.equal(result.oneDrive.state,'ready');assert.equal(latest().revision,3);
  assert.deepEqual(latest().storage,state(30,50));
  const copies=fs.readdirSync(folder);
  assert(copies.some(n=>n.endsWith('-r1.sqlite')));assert(copies.some(n=>n.endsWith('-r3.sqlite')));
  assert(!copies.some(n=>n.endsWith('-wal')||n.endsWith('-shm')||n.includes('.tmp-')),'no active WAL or temporary files mirrored');
  const backup=new DatabaseSync(path.join(folder,copies.find(n=>n.endsWith('-r3.sqlite'))),{readOnly:true});
  assert.equal(backup.prepare('PRAGMA quick_check').get().quick_check,'ok');
  assert.deepEqual(JSON.parse(backup.prepare('SELECT data FROM revisions ORDER BY revision DESC LIMIT 1').get().data),state(30,50));backup.close();
  // Cloud folder disappears and is later restored; no transaction loss.
  const disconnected=root+'-off';fs.renameSync(root,disconnected);
  result=store.save({baseRevision:3,storage:state(31,50)});assert.equal(result.oneDrive.state,'unavailable');assert.equal(result.revision,4);
  fs.renameSync(disconnected,root);assert.equal(store.current().oneDrive.state,'ready');assert.equal(latest().revision,4);
  // Refuse a downgrade from the local DB to an existing newer or divergent cloud snapshot.
  const newer={...latest(),revision:999};fs.writeFileSync(path.join(folder,'ultima-version.json'),JSON.stringify(newer));
  result=store.save({baseRevision:4,storage:state(32,60)});assert.equal(result.oneDrive.state,'conflict');assert.equal(result.revision,5);
  assert.equal(latest().revision,999);assert(fs.readdirSync(folder).some(n=>/^revision-5-.*\.json$/.test(n)));
  store.close();store=openStore(local,{oneDrive:true,mirrorOptions:{rootResolver:()=>root}});
  assert.deepEqual(store.current().storage,state(32,60),'SQLite survives restart and cloud conflict');
  assert.equal(store.current().oneDrive.folder,folder,'stable folder for this installation');
  store.close();store=null;
  const unsafe=openStore(path.join(root,'unsafe-local'),{oneDrive:true,mirrorOptions:{rootResolver:()=>root}});
  assert.equal(unsafe.save({baseRevision:0,storage:state(21,1)}).oneDrive.state,'unsafe');unsafe.close();
  console.log('PASS: personal folder discovery; missing/unwritable/offline recovery; current JSON and immutable SQLite copied; consistent checkpoint; no cloud downgrade; restart; active DB never mirrored.');
}finally{if(store)store.close();fs.rmSync(temp,{recursive:true,force:true})}
