(function(){
  "use strict";
  // Enabled exclusively by the loopback server. Static/PWA hosting retains its existing storage behavior.
  if(!window.CALCULADOR_DISK_ENABLED)return;
  var KEYS=["fba_v2","jev_v1","motor_scoring_asin_v1","amazon_compuesto_operations_v1",
    "amazon_compuesto_operations_journal_v1","amazon_compuesto_selected_purchase_v1",
    "amazon_compuesto_plan_expenses_v1","amazon_compuesto_jev_observations_v01","scanner_account_ref_v1"];
  var META="calculador_disk_sync_v1", ls=window.localStorage, proto=window.Storage.prototype;
  var set=proto.setItem, remove=proto.removeItem, clear=proto.clear;
  var revision=0, pending=false, conflict=false, suspended=false, queued=false, lastMessage="", lastTone="", cloud=null;
  function own(obj,key){return Object.prototype.hasOwnProperty.call(obj,key)}
  function snapshot(){var out={};KEYS.forEach(function(k){var raw=ls.getItem(k);if(raw!==null)out[k]=raw});return out}
  function same(a,b){return KEYS.every(function(k){return a[k]===b[k]})}
  function readMeta(){try{return JSON.parse(ls.getItem(META)||"null")}catch(e){return null}}
  function writeMeta(){try{set.call(ls,META,JSON.stringify({revision:revision,pending:pending,conflict:conflict}))}catch(e){}}
  function call(method,path,body){
    // Local IPC only, at startup or at the end of a user action; never during page unload.
    var xhr=new XMLHttpRequest();xhr.open(method,"/api/storage"+path,false);
    xhr.setRequestHeader("X-Calculador-Storage","1");
    if(body!==undefined)xhr.setRequestHeader("Content-Type","application/json");
    xhr.send(body===undefined?null:JSON.stringify(body));
    var data=JSON.parse(xhr.responseText||"{}");
    if(xhr.status!==200&&xhr.status!==409)throw new Error(data.status||"DISK_UNAVAILABLE");
    return data;
  }
  function cloudLabel(){
    if(!cloud)return "";
    return {ready:"OneDrive: copia en carpeta",empty:"OneDrive: preparado",unavailable:"OneDrive: no detectado",unsafe:"OneDrive: ubicación no segura",conflict:"OneDrive: conflicto de copia",error:"OneDrive: copia pendiente"}[cloud.state]||"OneDrive: sin confirmar";
  }
  function render(){
    var head=document.querySelector(".local");
    if(head){head.textContent=lastMessage+(cloudLabel()?" · "+cloudLabel():"");head.style.color=lastTone==="bad"?"var(--bad)":lastTone==="warn"?"var(--warn)":"var(--good)";head.title="Base local SQLite · revisión "+revision+(cloud&&cloud.folder?" | "+cloud.folder+" | Sincronización remota gestionada por OneDrive":"")}
    var box=document.getElementById("disk-storage-alert");
    if(lastTone==="good"){if(box)box.hidden=true;return}
    if(!box){
      var host=document.querySelector(".wrap");if(!host)return;
      box=document.createElement("div");box.id="disk-storage-alert";box.className="note";box.setAttribute("role","alert");
      var msg=document.createElement("div");msg.id="disk-storage-message";box.appendChild(msg);
      var retry=document.createElement("button");retry.type="button";retry.className="linkbtn";retry.textContent="Reintentar guardado";retry.onclick=function(){retrySync()};box.appendChild(retry);
      var recover=document.createElement("button");recover.type="button";recover.className="linkbtn";recover.textContent="Recuperar desde disco";recover.onclick=recoverFromDisk;box.appendChild(recover);
      host.prepend(box);
    }
    box.hidden=false;var msg=document.getElementById("disk-storage-message");
    if(msg.textContent!==lastMessage)msg.textContent=lastMessage;
  }
  function status(msg,tone){if(msg===lastMessage&&tone===lastTone)return;lastMessage=msg;lastTone=tone;if(document.querySelector(".local"))render()}
  function good(data){
    revision=data.revision;pending=false;conflict=false;writeMeta();cloud=data.oneDrive||cloud;
    status(data.backup===false?"Guardado en disco · copia diaria pendiente":"Guardado en disco · SQLite",data.backup===false?"warn":"good");
    if(document.querySelector(".local"))render();
    return true;
  }
  function send(storage,base) {
    var data=call("POST","",{baseRevision:base,storage:storage});
    if(data.conflict){
      conflict=true;pending=true;writeMeta();
      status("Conflicto de versiones: la copia del navegador quedó archivada en el disco. No se sobrescribió la base. Exporta un respaldo y recupera la versión del disco.","bad");return false;
    }
    return good(data);
  }
  function hydrate(storage){
    var before=snapshot();
    suspended=true;
    try{KEYS.forEach(function(k){if(own(storage,k))set.call(ls,k,storage[k])});KEYS.forEach(function(k){if(!own(storage,k))remove.call(ls,k)})}
    catch(e){
      try{KEYS.forEach(function(k){if(own(before,k))set.call(ls,k,before[k]);else remove.call(ls,k)})}catch(rollback){}
      throw e;
    }finally{suspended=false;}
  }
  function boot(){
    var cached=snapshot(), meta=readMeta();
    if(meta&&Number.isSafeInteger(meta.revision))revision=meta.revision;
    try{
      var disk=call("GET","");
      if(!disk.revision){
        revision=0;if(Object.keys(cached).length)return send(cached,0);return good(disk);
      }
      if(!Object.keys(cached).length){hydrate(disk.storage);return good(disk)}
      if(same(cached,disk.storage))return good(disk);
      if(meta&&meta.pending&&!meta.conflict&&meta.revision===disk.revision){revision=meta.revision;return send(cached,revision)}
      // Do not prefer unrelated or stale browser data over a populated disk automatically.
      if(meta&&!meta.pending&&!meta.conflict&&meta.revision<disk.revision){
        // Only replace a recognized, unchanged earlier snapshot; otherwise archive it.
        try{var prior=call("GET","/recovery/revision/"+meta.revision);
          if(same(cached,prior.storage)){hydrate(disk.storage);return good(disk)}
        }catch(e){}
      }
      revision=meta&&Number.isSafeInteger(meta.revision)?meta.revision:0;
      // Even a different cache with the same revision but no pending marker is treated as a conflict.
      return send(cached,revision===disk.revision?-1+disk.revision:revision);
    }catch(e){pending=true;if(!meta||!Object.keys(cached).length)conflict=true;writeMeta();status("Disco no disponible · datos en este navegador sin confirmar. No borres el navegador; reintenta o exporta un respaldo.","bad");return false}
  }
  function flush(){
    queued=false;
    if(suspended||!pending||conflict)return !pending;
    try{return send(snapshot(),revision)}
    catch(e){status("Guardado solo en navegador · sin confirmar en disco. Conserva esta pestaña, reintenta o exporta un respaldo.","bad");return false}
  }
  function changed(){
    if(suspended)return;
    pending=true;writeMeta();
    if(conflict)status("Cambios locales pendientes: resuelve el conflicto y exporta un respaldo antes de continuar.","bad");
    if(!queued&&!conflict){queued=true;queueMicrotask(flush)}
  }
  function retrySync(){
    return boot();
  }
  function recoverFromDisk(){
    try{
      var disk=call("GET","");
      if(!disk.revision){status("No existe una versión en disco para recuperar.","warn");return}
      if(!confirm("Recuperar la versión guardada en disco sustituirá la copia de este navegador. ¿Continuar?"))return;
      var cache=snapshot();
      // Archive divergent cache first, even when the user explicitly chooses recovery.
      if(Object.keys(cache).length&&!same(cache,disk.storage)){
        var archived=call("POST","",{baseRevision:disk.revision-1,storage:cache});
        if(!archived.conflict||!archived.archived)throw new Error("ARCHIVE_REQUIRED");
      }
      hydrate(disk.storage);good(disk);location.reload();
    }catch(e){status("No se pudo recuperar sin riesgo. Se conserva la copia del navegador; exporta un respaldo.","bad")}
  }
  function downloadRevision(item,kind){
    var record=call("GET","/recovery/"+kind+"/"+item);
    var payload={schema:"calculador-amazon-compuesto-backup-v1",version:1,app:"Calculador Amazon Compuesto",exportedAt:new Date().toISOString(),storage:record.storage};
    var url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:"application/json"})),a=document.createElement("a");
    a.href=url;a.download="calculador-disco-"+kind+"-"+item+".json";document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(url)},0);
  }
  function showRecovery(){
    var host=document.getElementById("disk-recovery-list");if(!host)return;
    try{
      var data=call("GET","/recovery");host.replaceChildren();
      function group(title,items,kind,key){
        var label=document.createElement("div");label.textContent=title;host.appendChild(label);
        if(!items.length){var blank=document.createElement("div");blank.textContent="Sin registros";host.appendChild(blank)}
        items.forEach(function(item){
          var row=document.createElement("div"),button=document.createElement("button");button.type="button";button.className="linkbtn";
          button.textContent="Exportar "+item[key]+" · "+new Date(item.savedAt).toLocaleString();
          button.onclick=function(){try{downloadRevision(item[key],kind)}catch(e){status("No se pudo exportar la copia histórica.","bad")}};
          row.appendChild(button);host.appendChild(row);
        });
      }
      group("Versiones del disco",data.revisions,"revision","revision");
      group("Copias en conflicto",data.conflicts,"conflict","id");
    }catch(e){host.textContent="No se pudo consultar el archivo de recuperación."}
  }
  boot();
  proto.setItem=function(k,v){var track=this===ls&&KEYS.indexOf(String(k))>=0,before=track?ls.getItem(k):null;var result=set.apply(this,arguments);if(track&&before!==ls.getItem(k))changed();return result};
  proto.removeItem=function(k){var track=this===ls&&KEYS.indexOf(String(k))>=0,before=track?ls.getItem(k):null;var result=remove.apply(this,arguments);if(track&&before!==null)changed();return result};
  proto.clear=function(){var result=clear.apply(this,arguments);if(this===ls){pending=false;conflict=true;writeMeta();status("Se borró el navegador. La base del disco se conserva: pulsa Recuperar desde disco.","bad")}return result};
  function retryCloud(){
    try{var disk=call("GET","");cloud=disk.oneDrive||null;render();return cloudLabel()}
    catch(e){cloud={state:"error"};render();return cloudLabel()}
  }
  window.CALCULADOR_DISK={flush:flush,showRecovery:showRecovery,recover:recoverFromDisk,retryCloud:retryCloud};
  document.addEventListener("DOMContentLoaded",render);
  window.addEventListener("beforeunload",function(e){if(pending){e.preventDefault();e.returnValue=""}});
  window.addEventListener("storage",function(e){
    if(e.storageArea===ls&&e.key===META&&!pending){
      var meta=readMeta();
      if(meta&&meta.revision>revision){
        conflict=true;status("Otra pestaña guardó cambios. Recarga esta pestaña antes de continuar.","warn");
      }
    }
  });
})();
