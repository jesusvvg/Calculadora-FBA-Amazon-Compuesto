'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {createHash} = require('node:crypto');
const KEYS = ['fba_v2','jev_v1','motor_scoring_asin_v1','amazon_compuesto_operations_v1',
  'amazon_compuesto_operations_journal_v1','amazon_compuesto_selected_purchase_v1',
  'amazon_compuesto_plan_expenses_v1','amazon_compuesto_jev_observations_v01','scanner_account_ref_v1'];
const ARRAYS = new Set(['amazon_compuesto_operations_v1','amazon_compuesto_operations_journal_v1','amazon_compuesto_jev_observations_v01']);
const CRITICAL = ['amazon_compuesto_operations_v1','amazon_compuesto_operations_journal_v1','amazon_compuesto_plan_expenses_v1'];
const MAX_BYTES = 12 * 1024 * 1024;
function defaultDataDir() {
  const base = process.platform === 'win32' ? process.env.LOCALAPPDATA || path.join(os.homedir(),'AppData','Local')
    : process.platform === 'darwin' ? path.join(os.homedir(),'Library','Application Support')
    : process.env.XDG_DATA_HOME || path.join(os.homedir(),'.local','share');
  return path.join(base,'CalculadorAmazonCompuesto');
}
function invalid() {const e = new Error('INVALID_STORAGE');e.code='INVALID_STORAGE';e.status=422;return e;}
function canonical(storage) {
  if(!storage || typeof storage!=='object' || Array.isArray(storage))throw invalid();
  const keys=Object.keys(storage);
  if(keys.some(k=>!KEYS.includes(k)))throw invalid();
  const clean={};
  for(const key of KEYS) {
    if(!Object.hasOwn(storage,key))continue;
    const value=storage[key];
    if(typeof value!=='string')throw invalid();
    if(key==='scanner_account_ref_v1'){if(!/^[0-9a-f]{12}$/.test(value))throw invalid();}
    else {
      let val;try{val=JSON.parse(value)}catch{throw invalid();}
      if(!val||typeof val!=='object'||Array.isArray(val)!==ARRAYS.has(key))throw invalid();
    }
    clean[key]=value;
  }
  const body=JSON.stringify(clean);
  if(Buffer.byteLength(body)>MAX_BYTES)throw invalid();
  return body;
}
function openStore(directory,options={}) {
  const {DatabaseSync}=require('node:sqlite');
  fs.mkdirSync(directory,{recursive:true,mode:0o700});
  const file=path.join(directory,'calculadora.sqlite');
  const db=new DatabaseSync(file);
  try {
    try{fs.chmodSync(file,0o600)}catch{}
    db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=3000;');
    if(db.prepare('PRAGMA quick_check').get().quick_check!=='ok')throw new Error('DATABASE_INTEGRITY');
    db.exec(`CREATE TABLE IF NOT EXISTS revisions (
      revision INTEGER PRIMARY KEY, saved_at TEXT NOT NULL, data TEXT NOT NULL, protected INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS conflicts (
        id INTEGER PRIMARY KEY, saved_at TEXT NOT NULL, base_revision INTEGER NOT NULL,
        current_revision INTEGER NOT NULL, fingerprint TEXT NOT NULL UNIQUE, data TEXT NOT NULL);`);
  }catch(e){db.close();throw e;}
  const latest=db.prepare('SELECT revision,saved_at,data FROM revisions ORDER BY revision DESC LIMIT 1');
  const mirror=options.oneDrive?require('./onedrive-backup.cjs').createMirror(directory,options.mirrorOptions):null;
  function readCurrent() {
    const row=latest.get();
    return row?{revision:row.revision,savedAt:row.saved_at,storage:JSON.parse(row.data)}:{revision:0,savedAt:null,storage:{}};
  }
  let mirrorStatus=null;
  function syncMirror(record){mirrorStatus=mirror.sync(record);return mirrorStatus}
  function current() {
    const record=readCurrent();
    if(mirror){
      if(record.revision)try{makeBackup(record.revision,true)}catch{}
      record.oneDrive=syncMirror(record);
    }
    return record;
  }
  function makeBackup(revision,critical,suffix="") {
    const day=new Date().toISOString().slice(0,10), dir=path.join(directory,'backups');
    fs.mkdirSync(dir,{recursive:true,mode:0o700});
    const target=path.join(dir,'calculadora-'+day+(critical?'-r'+revision:'')+suffix+'.sqlite');
    if(fs.existsSync(target))return true;
    const temp=target+'.tmp-'+process.pid;
    try{
      db.exec("VACUUM INTO '"+temp.replace(/'/g,"''")+"'");
      try{fs.chmodSync(temp,0o600)}catch{}
      fs.renameSync(temp,target);return true;
    }catch(e){try{fs.rmSync(temp,{force:true})}catch{}return false;}
  }
  function save(envelope) {
    if(!envelope||!Number.isSafeInteger(envelope.baseRevision)||envelope.baseRevision<0)throw invalid();
    const data=canonical(envelope.storage);
    let outcome;
    db.exec('BEGIN IMMEDIATE');
    try {
      const before=latest.get(), rev=before?.revision||0, stamp=new Date().toISOString();
      if(before?.data===data || (!before&&data==='{}')) {
        outcome={revision:rev,savedAt:before?.saved_at||null,unchanged:true};
      }else if(envelope.baseRevision!==rev || (rev>0&&data==='{}')) {
        // Never erase a database via an empty browser or stale revision. Retain the divergent copy.
        const hash=createHash('sha256').update(String(envelope.baseRevision)+':'+String(rev)+':'+data).digest('hex');
        db.prepare('INSERT OR IGNORE INTO conflicts(saved_at,base_revision,current_revision,fingerprint,data) VALUES(?,?,?,?,?)').run(stamp,envelope.baseRevision,rev,hash,data);
        outcome={conflict:true,revision:rev,archived:true,archiveId:db.prepare('SELECT id FROM conflicts WHERE fingerprint=?').get(hash).id};
      }else{
        const old=before?JSON.parse(before.data):{}, next=JSON.parse(data);
        const protectedRevision=!before||CRITICAL.some(k=>old[k]!==next[k]);
        db.prepare('INSERT INTO revisions(revision,saved_at,data,protected) VALUES(?,?,?,?)').run(rev+1,stamp,data,protectedRevision?1:0);
        // Keep every financial checkpoint and the last 100 other revisions.
        db.prepare('DELETE FROM revisions WHERE protected=0 AND revision<=?').run(Math.max(0,rev+1-100));
        outcome={revision:rev+1,savedAt:stamp,critical:protectedRevision};
      }
      db.exec('COMMIT');
    }catch(e){try{db.exec('ROLLBACK')}catch{}throw e;}
    if(!outcome.conflict&&outcome.revision>0){
      try{outcome.backup=makeBackup(outcome.revision,outcome.critical)}catch{outcome.backup=false;}
    }
    if(mirror){
      if(outcome.conflict&&outcome.revision>0)try{makeBackup(outcome.revision,true,'-conflicto-'+outcome.archiveId)}catch{}
      outcome.oneDrive=syncMirror(readCurrent());
    }
    return outcome;
  }
  function revision(id) {
    const row=db.prepare('SELECT revision,saved_at,data FROM revisions WHERE revision=?').get(id);
    return row?{revision:row.revision,savedAt:row.saved_at,storage:JSON.parse(row.data)}:null;
  }
  function listRecovery() {
    return {revisions:db.prepare('SELECT revision,saved_at AS savedAt,protected FROM revisions ORDER BY revision DESC LIMIT 200').all(),
      conflicts:db.prepare('SELECT id,saved_at AS savedAt,base_revision AS baseRevision,current_revision AS currentRevision FROM conflicts ORDER BY id DESC LIMIT 200').all()};
  }
  function conflict(id) {
    const row=db.prepare('SELECT id,saved_at,data FROM conflicts WHERE id=?').get(id);
    return row?{id:row.id,savedAt:row.saved_at,storage:JSON.parse(row.data)}:null;
  }
  // A missing sync folder is retried without blocking ordinary local saving.
  const timer=mirror?setInterval(()=>{try{
    if(!mirrorStatus||['unavailable','error'].includes(mirrorStatus.state))syncMirror(readCurrent());
  }catch{}},30000):null;
  timer?.unref();
  return {current,save,revision,listRecovery,conflict,close:()=>{if(timer)clearInterval(timer);db.close()},file};
}
module.exports={openStore,defaultDataDir,MAX_BYTES,KEYS};
