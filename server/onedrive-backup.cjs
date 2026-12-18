'use strict';
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {createHash,randomUUID}=require('node:crypto');
function existsDir(p){try{return !!p&&fs.statSync(p).isDirectory()}catch{return false}}
function selectRoot(env=process.env, home=os.homedir()) {
  if(env.CALCULADOR_ONEDRIVE_DISABLED==='1')return null;
  // Explicit root for installations whose folder was moved, including a deliberately chosen business account.
  if(env.CALCULADOR_ONEDRIVE_DIR)return path.isAbsolute(env.CALCULADOR_ONEDRIVE_DIR)&&existsDir(env.CALCULADOR_ONEDRIVE_DIR)?env.CALCULADOR_ONEDRIVE_DIR:null;
  const personal=[env.OneDriveConsumer,env.OneDrive&&path.basename(env.OneDrive).toLowerCase()==='onedrive'?env.OneDrive:null,path.join(home,'OneDrive')];
  return personal.find(p=>p&&path.isAbsolute(p)&&existsDir(p))||null;
}
function within(parent,child){const rel=path.relative(parent,child);return !rel||(!rel.startsWith('..'+path.sep)&&rel!=='..'&&!path.isAbsolute(rel))}
function hashFile(file){return createHash('sha256').update(fs.readFileSync(file)).digest('hex')}
function installationId(dir){
  const file=path.join(dir,'backup-installation-id');
  try{const id=fs.readFileSync(file,'utf8').trim();if(!/^[a-f0-9-]{36}$/.test(id))throw new Error('INVALID_INSTALLATION_ID');return id}
  catch(e){if(e.code!=='ENOENT')throw e}
  const id=randomUUID();
  try{fs.writeFileSync(file,id,{flag:'wx',mode:0o600});return id}catch(e){if(e.code==='EEXIST')return installationId(dir);throw e}
}
function atomicWrite(target,contents){
  const tmp=target+'.tmp-'+randomUUID();
  let fd;
  try{fd=fs.openSync(tmp,'wx',0o600);fs.writeFileSync(fd,contents);fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;fs.renameSync(tmp,target)}
  finally{if(fd!==undefined)try{fs.closeSync(fd)}catch{}try{fs.rmSync(tmp,{force:true})}catch{}}
}
function createMirror(directory,options={}) {
  const rootResolver=options.rootResolver||(()=>selectRoot());
  const checked=new Set();
  let lastRoot=null;
  function sync(record) {
    try{
      const root=rootResolver();
      if(!root||!existsDir(root)){checked.clear();lastRoot=null;return {state:'unavailable',revision:record.revision}}
      const actualRoot=fs.realpathSync(root),actualDb=fs.realpathSync(directory);
      if(within(actualRoot,actualDb)||within(actualDb,actualRoot))return {state:'unsafe',revision:record.revision};
      const dest=path.join(actualRoot,'Amazon Compuesto','Respaldos','Equipo-'+installationId(directory));
      fs.mkdirSync(dest,{recursive:true,mode:0o700});
      if(lastRoot!==dest){checked.clear();lastRoot=dest}
      const source=path.join(directory,'backups');
      // Only immutable, complete SQLite snapshots are copied; never the active DB, WAL, SHM or temporary files.
      if(existsDir(source))for(const name of fs.readdirSync(source)){
        if(!/^calculadora-[\w-]+\.sqlite$/.test(name))continue;
        const from=path.join(source,name),to=path.join(dest,name);
        if(!fs.statSync(from).isFile())continue;
        if(checked.has(name)&&fs.existsSync(to))continue;
        if(!fs.existsSync(to)){atomicWrite(to,fs.readFileSync(from));checked.add(name)}
        else if(hashFile(from)===hashFile(to))checked.add(name);
        else{
          // Don't destroy a different historical file; keep the valid source under an independent name.
          const alt=path.join(dest,name.replace(/\.sqlite$/,'-'+hashFile(from).slice(0,16)+'.sqlite'));
          if(!fs.existsSync(alt))atomicWrite(alt,fs.readFileSync(from));
          if(hashFile(alt)!==hashFile(from))throw new Error('BACKUP_COLLISION');
          checked.add(name);
        }
      }
      if(!record.revision)return {state:'empty',revision:0,folder:dest};
      const payload={schema:'calculador-amazon-compuesto-backup-v1',version:1,app:'Calculador Amazon Compuesto',
        exportedAt:record.savedAt,revision:record.revision,storage:record.storage};
      const body=JSON.stringify(payload,null,2)+'\n',latest=path.join(dest,'ultima-version.json');
      if(fs.existsSync(latest)){
        const old=fs.readFileSync(latest,'utf8');
        if(old===body)return {state:'ready',revision:record.revision,folder:dest};
        let parsed;try{parsed=JSON.parse(old)}catch{}
        if(!parsed||!Number.isSafeInteger(parsed.revision)||parsed.revision>=record.revision){
          // Never downgrade or overwrite a divergent cloud-side recovery copy.
          const alt=path.join(dest,'revision-'+record.revision+'-'+createHash('sha256').update(body).digest('hex').slice(0,16)+'.json');
          if(!fs.existsSync(alt))atomicWrite(alt,body);
          return {state:'conflict',revision:record.revision,folder:dest};
        }
      }
      atomicWrite(latest,body);
      return {state:'ready',revision:record.revision,folder:dest};
    }catch(e){return {state:'error',revision:record.revision}}
  }
  return {sync};
}
module.exports={selectRoot,createMirror};
