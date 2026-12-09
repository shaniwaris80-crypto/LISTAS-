// ARSLAN LISTAS NEXT · resolución conservadora de conflictos 2026-12-09.
// Esta capa no elige una versión ni borra datos. Solo permite combinar
// historiales append-only y cambios independientes que ya pasan las reglas
// estrictas de mergeStates.

const ARSLAN_CONFLICT_ORIGINAL_MERGE=mergeStates;

function arslanConflictAppendOnly(base,next){
 const before=Array.isArray(base)?base:[],after=Array.isArray(next)?next:[];
 return after.length>=before.length&&before.every((value,index)=>same(value,after[index]));
}
function arslanConflictUniqueHistory(base,local,remote){
 const before=Array.isArray(base)?base:[],left=Array.isArray(local)?local:[],right=Array.isArray(remote)?remote:[];
 const result=[],seen=new Set();
 for(const value of [...before,...right.slice(before.length),...left.slice(before.length)]){
  const key=JSON.stringify(value);
  if(seen.has(key))continue;
  seen.add(key);result.push(clone(value));
 }
 return result;
}

// La versión anterior interpretaba cualquier nueva entrada del historial en
// dos dispositivos como si se hubiera limpiado la jornada. El día sigue siendo
// una barrera estricta; el historial solo converge cuando ambos lados son
// apéndices intactos de la misma base.
mergeStates=function(base,local,remote){
 const baseHistory=Array.isArray(base?.history)?base.history:[];
 const localHistory=Array.isArray(local?.history)?local.history:[];
 const remoteHistory=Array.isArray(remote?.history)?remote.history:[];
 if(arslanConflictAppendOnly(baseHistory,localHistory)&&arslanConflictAppendOnly(baseHistory,remoteHistory)){
  const safeLocal={...local,history:clone(baseHistory)};
  const safeRemote={...remote,history:clone(baseHistory)};
  const merged=ARSLAN_CONFLICT_ORIGINAL_MERGE(base,safeLocal,safeRemote);
  if(merged.ok)merged.value.history=arslanConflictUniqueHistory(baseHistory,localHistory,remoteHistory);
  return merged;
 }
 return ARSLAN_CONFLICT_ORIGINAL_MERGE(base,local,remote);
};

// Mantener la base exacta que originó un conflicto. Es imprescindible para
// intentar una combinación de tres vías sin escoger a ciegas entre móvil/nube.
const arslanConflictOriginalApply=SyncEngine.prototype.apply;
SyncEngine.prototype.apply=function(next){
 const result=arslanConflictOriginalApply.call(this,next);
 this.meta=this.getMeta();
 return result;
};
const arslanConflictOriginalAcceptRemote=SyncEngine.prototype.acceptRemote;
SyncEngine.prototype.acceptRemote=async function(remote){
 const previousBase=clone(this.base||this.meta?.base||null);
 const result=await arslanConflictOriginalAcceptRemote.call(this,remote);
 if(this.conflict&&!this.conflict.base)this.conflict.base=previousBase;
 return result;
};
const arslanConflictOriginalFlush=SyncEngine.prototype.flush;
SyncEngine.prototype.flush=async function(){
 const previousBase=clone(this.base||this.meta?.base||null);
 const result=await arslanConflictOriginalFlush.call(this);
 if(this.conflict&&!this.conflict.base)this.conflict.base=previousBase;
 return result;
};

SyncEngine.prototype.resolveConflictSafely=async function(){
 if(!this.conflict)return {ok:true,changed:false,reason:'No hay conflicto pendiente'};
 if(this.running)throw Error('La sincronización está ocupada. Reintenta en unos segundos.');
 const local=clone(this.conflict.local||this.local);
 const base=clone(this.conflict.base||this.meta?.base||null);
 if(!base){
  const reason='No existe una base común verificable. Conserva ambas copias y revisa manualmente.';
  this.setStatus('conflicto',reason);return {ok:false,reason};
 }
 const remote=await this.adapter.read();
 if(!remote||!Number.isSafeInteger(remote.revision)||remote.revision<1||!plain(remote.data)){
  const reason='Firebase no devolvió una jornada válida. No se ha modificado ninguna copia.';
  this.setStatus('conflicto',reason);return {ok:false,reason};
 }
 const merged=mergeStates(base,local,remote.data);
 if(!merged.ok){
  this.conflict={remote:clone(remote),local,base};
  this.revision=remote.revision;this.base=clone(remote.data);
  const reason=(merged.reason||'Los mismos datos fueron modificados en ambos dispositivos')+' — no se ha sobrescrito ninguna versión.';
  this.setStatus('conflicto',reason);return {ok:false,reason,path:merged.path};
 }
 this.conflict=null;this.revision=remote.revision;this.base=clone(remote.data);
 this.local=clone(merged.value);this.dirty=!same(this.local,remote.data);
 this.apply(this.local);
 if(this.dirty){
  this.setStatus('pendiente','Combinación segura preparada; guardando en Firebase…');
  await this.flush();
 }
 if(this.conflict)return {ok:false,reason:this.message||'La nube cambió durante la combinación'};
 if(this.dirty)return {ok:false,reason:this.message||'La combinación queda pendiente de sincronizar'};
 this.setStatus('sincronizado','Conflicto combinado sin perder cambios independientes');
 return {ok:true,changed:true};
};
