// ARSLAN LISTAS NEXT · reparto instantáneo 2026-12-03.
// La interfaz responde al momento; Firebase sigue siendo la única confirmación real.

const ARSLAN_FAST_DELIVERY={
 queue:[],running:false,optimistic:new Map(),lastError:'',paintPending:false,
 sdkPromise:null,sequence:0
};
const ARSLAN_FAST_DELIVERY_STORAGE=KEY+':reparto-rapido-v1';

function arslanFastDeliveryLine(key,dest){return String(key)+'@'+String(dest);}
function arslanFastDeliveryNumber(value){const n=Number(String(value??'').replace(',','.'));return Number.isFinite(n)?fix(n):NaN;}
function arslanFastDeliveryNext(action,before,allowed,quantity=null){
 const current=fix(before),limit=fix(allowed);
 let next=current;
 if(action==='bajar'){
  const amount=quantity===null?fix(limit-current):arslanFastDeliveryNumber(quantity);
  if(!(amount>0))throw Error('Cantidad de bajada inválida');
  next=fix(current+amount);
 }else if(action==='ajustar'){
  const delta=arslanFastDeliveryNumber(quantity);
  if(!Number.isFinite(delta)||Math.abs(delta)<1e-8)throw Error('Ajuste de bajada inválido');
  next=fix(current+delta);
 }else if(action==='deshacer')next=0;
 else throw Error('Acción de reparto desconocida');
 if(next<0||next>limit+1e-8)throw Error('Cantidad de bajada fuera de rango');
 return fix(Math.min(limit,Math.max(0,next)));
}
function arslanFastDeliveryCloudReady(){
 return Boolean(CLOUD_ENABLED&&cloudAdapter&&cloudEngine&&cloudUser&&cloudStatus==='sincronizado'&&!cloudEngine.dirty&&!cloudEngine.conflict);
}
function arslanFastDeliverySave(){
 try{sessionStorage.setItem(ARSLAN_FAST_DELIVERY_STORAGE,JSON.stringify(ARSLAN_FAST_DELIVERY.queue));}catch{}
}
function arslanFastDeliveryLoad(){
 try{
  const value=JSON.parse(sessionStorage.getItem(ARSLAN_FAST_DELIVERY_STORAGE)||'[]');
  if(Array.isArray(value))ARSLAN_FAST_DELIVERY.queue=value.filter(entry=>entry&&entry.version===1&&entry.key&&entry.dest&&entry.day);
 }catch{ARSLAN_FAST_DELIVERY.queue=[];}
}
function arslanFastDeliveryClearStorage(){
 try{if(!ARSLAN_FAST_DELIVERY.queue.length)sessionStorage.removeItem(ARSLAN_FAST_DELIVERY_STORAGE);}catch{}
}
function arslanFastDeliveryReason(code){
 return ({
  MODIFICADO_POR_OTRO:'Otra persona cambió esta línea. Se ha cargado el valor actual sin duplicar la bajada.',
  CANTIDAD_ACTUALIZADA:'Cambió la cantidad disponible. Revisa esta línea antes de continuar.',
  NO_HABILITADO:'El producto ya no está habilitado para repartir.',
  JORNADA_CAMBIADA:'La jornada cambió y esta bajada no se aplicó.',
  YA_BAJADO:'El producto ya estaba bajado.',
  YA_DESHECHO:'La bajada ya estaba deshecha.',
  CANTIDAD_INSUFICIENTE:'La cantidad ya no está disponible.',
  CANTIDAD_INVALIDA:'La cantidad indicada no es válida.'
 })[code]||'Firebase devolvió el estado más reciente de esta línea.';
}
function arslanFastDeliveryNormalize(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||!Number.isSafeInteger(raw.revision)||raw.revision<1||!raw.data){
  const error=new Error('Firebase devolvió una confirmación de reparto inválida');error.code='INVALID_CLOUD_DATA';throw error;
 }
 return {revision:raw.revision,data:hydrateCloudDocumentState(raw.data),updated_at:raw.updated_at||null};
}
async function arslanFastDeliverySDK(){
 if(!ARSLAN_FAST_DELIVERY.sdkPromise){
  const version=typeof FIREBASE_SDK_VERSION==='string'?FIREBASE_SDK_VERSION:'12.16.0';
  const base=`https://www.gstatic.com/firebasejs/${version}`;
  ARSLAN_FAST_DELIVERY.sdkPromise=Promise.all([
   import(base+'/firebase-app.js'),import(base+'/firebase-database.js')
  ]).then(([appSDK,dbSDK])=>({appSDK,dbSDK}));
 }
 return ARSLAN_FAST_DELIVERY.sdkPromise;
}
/** Una única ida a Firebase: runTransaction ya contiene la lectura vigente. */
async function arslanFastDeliveryTransaction(entry){
 const {appSDK,dbSDK}=await arslanFastDeliverySDK();
 const app=appSDK.getApps().find(item=>item.name==='arslan-listas-next');
 if(!app)throw Error('Firebase todavía no está preparado');
 const owner=teamOwnerUid||cloudUser?.id;
 if(!owner)throw Error('No hay espacio de trabajo conectado');
 const db=dbSDK.getDatabase(app);
 const location=dbSDK.ref(db,`arslanListas/${ARSLAN_FIREBASE_WORKSPACE}/${owner}/document`);
 let outcome={changed:false,code:'NO_DISPONIBLE'};
 const operation={
  action:entry.action,key:entry.key,dest:entry.dest,quantity:entry.quantity,
  expectedDelivered:entry.expectedDelivered,expectedAllowed:entry.expectedAllowed,
  day:entry.day,historyLength:entry.historyLength
 };
 const tx=await dbSDK.runTransaction(location,old=>{
  if(!old||!old.data||!Number.isSafeInteger(old.revision)){
   outcome={changed:false,code:'NO_DISPONIBLE'};return;
  }
  const draft=hydrateCloudDocumentState(structuredClone(old.data));
  const result=applyDeliveryMutation(draft,operation);
  outcome=result;
  if(!result.changed)return;
  return {revision:old.revision+1,data:draft,updated_at:Date.now()};
 },{applyLocally:false});
 const raw=tx.snapshot?.val?.();
 return {...outcome,document:raw?arslanFastDeliveryNormalize(raw):null};
}
function arslanFastDeliveryRows(){
 const plan=deliveryPlan(state),map=new Map();
 for(const row of plan.eligible)map.set(arslanFastDeliveryLine(row.key,row.dest),row);
 return {plan,map};
}
function arslanFastDeliveryRebuildOptimistic(){
 const {map}=arslanFastDeliveryRows();
 ARSLAN_FAST_DELIVERY.optimistic.clear();
 for(const entry of ARSLAN_FAST_DELIVERY.queue){
  const line=entry.line||arslanFastDeliveryLine(entry.key,entry.dest),row=map.get(line);
  if(!row)continue;
  const before=ARSLAN_FAST_DELIVERY.optimistic.get(line)?.delivered??row.delivered;
  try{
   const delivered=arslanFastDeliveryNext(entry.action,before,row.allowed,entry.quantity);
   ARSLAN_FAST_DELIVERY.optimistic.set(line,{delivered,allowed:row.allowed,product:row.product,unit:row.unit,dest:row.dest});
  }catch{}
 }
}
function arslanFastDeliveryStatusElement(){
 if(typeof document==='undefined')return null;
 const main=document.querySelector('.shell main');if(!main)return null;
 let node=document.getElementById('fast-delivery-status');
 if(!node){node=document.createElement('div');node.id='fast-delivery-status';node.className='fast-delivery-status';node.setAttribute('role','status');node.setAttribute('aria-live','polite');main.prepend(node);}
 return node;
}
function arslanFastDeliveryControlMap(){
 const result=new Map();
 for(const control of document.querySelectorAll('[data-dest][data-key]')){
  let key='',dest='';try{key=dec(control.dataset.key||'');dest=dec(control.dataset.dest||'');}catch{continue;}
  const line=arslanFastDeliveryLine(key,dest);
  if(!result.has(line))result.set(line,control.closest('.item'));
 }
 return result;
}
function arslanFastDeliveryPaintNow(){
 ARSLAN_FAST_DELIVERY.paintPending=false;
 if(typeof document==='undefined')return;
 const status=arslanFastDeliveryStatusElement(),count=ARSLAN_FAST_DELIVERY.queue.length;
 if(status){
  if(!count){status.hidden=true;status.textContent='';status.classList.remove('error');}
  else{
   status.hidden=false;status.classList.toggle('error',Boolean(ARSLAN_FAST_DELIVERY.lastError));
   if(ARSLAN_FAST_DELIVERY.lastError){
    status.innerHTML=`<span><b>${count} cambio${count===1?'':'s'} sin confirmar</b><small>${esc(ARSLAN_FAST_DELIVERY.lastError)}</small></span><button type="button" class="btn small" data-action="fast-delivery-retry">Reintentar</button>`;
   }else status.innerHTML=`<span class="fast-delivery-spinner" aria-hidden="true"></span><span><b>Guardando reparto</b><small>${count} cambio${count===1?'':'s'} en cola · puedes seguir tocando otras filas</small></span>`;
  }
 }
 if(tab!=='reparto')return;
 const {plan,map}=arslanFastDeliveryRows(),controls=arslanFastDeliveryControlMap();
 for(const [line,value] of ARSLAN_FAST_DELIVERY.optimistic){
  const item=controls.get(line),row=map.get(line);if(!item||!row)continue;
  item.classList.add('delivery-optimistic');
  const countNode=item.querySelector('.delivery-count');if(countNode)countNode.textContent=`${value.delivered} / ${value.allowed}`;
  const product=item.querySelector('.product');if(product)product.textContent=`${fix(Math.max(0,value.allowed-value.delivered))} ${value.product}`;
  const details=item.querySelector('.details');if(details){if(!details.dataset.fastOriginal)details.dataset.fastOriginal=details.textContent;details.textContent=ARSLAN_FAST_DELIVERY.lastError?'Pendiente de confirmar · toca Reintentar':'Guardando en Firebase…';}
  const check=item.querySelector('.check');if(check&&value.delivered>=value.allowed-1e-8)check.textContent='✓';
 }
 const destination=selectedDeliveryDest,rows=plan.eligible.filter(row=>row.dest===destination);
 if(rows.length){
  let completed=0;
  for(const row of rows){const line=arslanFastDeliveryLine(row.key,row.dest),delivered=ARSLAN_FAST_DELIVERY.optimistic.get(line)?.delivered??row.delivered;if(delivered>=row.allowed-1e-8)completed++;}
  const percentage=Math.round(completed/rows.length*100),pending=rows.length-completed;
  const box=document.querySelector('.delivery-progress');
  if(box){
   const number=box.querySelector('.progress-heading>b');if(number)number.textContent=percentage+'%';
   const label=box.querySelector('.progress-heading span');if(label)label.textContent=`${completed} de ${rows.length} productos completos`;
   const track=box.querySelector('.progress-track');if(track)track.setAttribute('aria-valuenow',String(percentage));
   const fill=box.querySelector('.progress-fill');if(fill)fill.style.width=percentage+'%';
   const caption=box.querySelector('.progress-caption');if(caption)caption.textContent=`${pending} pendientes · ${count?'guardando cambios':'actualizado'}`;
  }
  const stats=document.querySelectorAll('.grid .stat>b');if(stats[0])stats[0].textContent=String(pending);if(stats[1])stats[1].textContent=String(completed);
 }
}
function arslanFastDeliveryPaint(){
 if(ARSLAN_FAST_DELIVERY.paintPending)return;ARSLAN_FAST_DELIVERY.paintPending=true;
 const run=()=>arslanFastDeliveryPaintNow();
 if(typeof requestAnimationFrame==='function')requestAnimationFrame(run);else setTimeout(run,0);
}
function arslanFastDeliveryDropLine(line){
 ARSLAN_FAST_DELIVERY.queue=ARSLAN_FAST_DELIVERY.queue.filter(entry=>entry.line!==line);
}
async function arslanFastDeliveryApplyDocument(document){
 if(!document)return;
 if(!cloudEngine.dirty&&!cloudEngine.conflict){cloudEngine.applyConfirmedDocument(document);return;}
 await cloudEngine.refresh(true);
}
async function arslanFastDeliveryDrain(){
 if(ARSLAN_FAST_DELIVERY.running||!ARSLAN_FAST_DELIVERY.queue.length)return;
 if(!arslanFastDeliveryCloudReady()){
  ARSLAN_FAST_DELIVERY.lastError='La nube no está lista. Los cambios no se han confirmado.';arslanFastDeliveryPaint();return;
 }
 ARSLAN_FAST_DELIVERY.running=true;ARSLAN_FAST_DELIVERY.lastError='';arslanFastDeliveryPaint();
 try{
  while(ARSLAN_FAST_DELIVERY.queue.length){
   const entry=ARSLAN_FAST_DELIVERY.queue[0];entry.status='sending';arslanFastDeliverySave();arslanFastDeliveryPaint();
   let result;
   try{result=await arslanFastDeliveryTransaction(entry);}
   catch(error){entry.status='error';ARSLAN_FAST_DELIVERY.lastError=error?.message||String(error);arslanFastDeliverySave();arslanFastDeliveryPaint();break;}
   ARSLAN_FAST_DELIVERY.queue.shift();
   if(!result?.document){
    ARSLAN_FAST_DELIVERY.lastError='Firebase no devolvió el estado confirmado';arslanFastDeliverySave();arslanFastDeliveryPaint();break;
   }
   if(!result.changed){
    const conflict=['MODIFICADO_POR_OTRO','CANTIDAD_ACTUALIZADA','NO_HABILITADO','JORNADA_CAMBIADA'].includes(result.code);
    if(conflict)arslanFastDeliveryDropLine(entry.line);
    toastMessage=arslanFastDeliveryReason(result.code);
   }
   try{await arslanFastDeliveryApplyDocument(result.document);}
   catch(error){await cloudEngine.refresh(true);toastMessage='Reparto confirmado; actualizando la pantalla.';}
   arslanFastDeliveryRebuildOptimistic();arslanFastDeliverySave();arslanFastDeliveryClearStorage();arslanFastDeliveryPaint();
  }
 }finally{ARSLAN_FAST_DELIVERY.running=false;arslanFastDeliveryPaint();}
}
function arslanFastDeliveryEnqueue(action,key,dest,quantity=null){
 if(!arslanFastDeliveryCloudReady())throw Error('Espera a que la nube indique SINCRONIZADO antes de bajar.');
 const {map}=arslanFastDeliveryRows(),line=arslanFastDeliveryLine(key,dest),row=map.get(line);
 if(!row)throw Error('Producto no disponible para bajar. Actualiza Reparto.');
 const before=ARSLAN_FAST_DELIVERY.optimistic.get(line)?.delivered??row.delivered;
 const next=arslanFastDeliveryNext(action,before,row.allowed,quantity);
 if(Math.abs(next-before)<1e-8)return;
 const entry={
  version:1,id:`fast_${Date.now().toString(36)}_${++ARSLAN_FAST_DELIVERY.sequence}`,
  userId:cloudUser.id,ownerId:teamOwnerUid||cloudUser.id,day:state.day,line,key,dest,action,quantity,
  expectedDelivered:before,expectedAllowed:row.allowed,historyLength:(state.history||[]).length,
  createdAt:Date.now(),status:'queued'
 };
 ARSLAN_FAST_DELIVERY.queue.push(entry);
 ARSLAN_FAST_DELIVERY.optimistic.set(line,{delivered:next,allowed:row.allowed,product:row.product,unit:row.unit,dest});
 ARSLAN_FAST_DELIVERY.lastError='';arslanFastDeliverySave();arslanFastDeliveryPaint();void arslanFastDeliveryDrain();
}

const arslanFastDeliveryOriginalProcess=processDeliveryClick;
processDeliveryClick=async function(action,key,dest,quantity=null){
 if(!CLOUD_ENABLED)return arslanFastDeliveryOriginalProcess(action,key,dest,quantity);
 arslanFastDeliveryEnqueue(action,key,dest,quantity);
};

const arslanFastDeliveryOriginalHandle=handleAction;
handleAction=async function(action,key,target,dest){
 if(action==='fast-delivery-retry'){
  for(const entry of ARSLAN_FAST_DELIVERY.queue)entry.status='queued';
  ARSLAN_FAST_DELIVERY.lastError='';arslanFastDeliverySave();arslanFastDeliveryPaint();void arslanFastDeliveryDrain();return;
 }
 return arslanFastDeliveryOriginalHandle(action,key,target,dest);
};

const arslanFastDeliveryOriginalRender=render;
render=function(options={}){arslanFastDeliveryOriginalRender(options);arslanFastDeliveryPaint();};

arslanFastDeliveryLoad();arslanFastDeliveryRebuildOptimistic();
if(typeof window!=='undefined'){
 window.addEventListener('online',()=>{if(ARSLAN_FAST_DELIVERY.queue.length){ARSLAN_FAST_DELIVERY.lastError='';void arslanFastDeliveryDrain();}});
 setInterval(()=>{if(ARSLAN_FAST_DELIVERY.queue.length&&!ARSLAN_FAST_DELIVERY.running&&arslanFastDeliveryCloudReady())void arslanFastDeliveryDrain();},2500);
}
arslanFastDeliveryPaint();
