// ARSLAN LISTAS NEXT · Android fluido y corrección segura de listas 2026-12-09.
// Esta capa no modifica ningún dato al cargarse. Solo actúa tras una acción explícita.

const ARSLAN_ANDROID_SAFE={
 deliveryRows:new Map(),
 suppressRender:false,
 renderRequested:false,
 prewarmStarted:false,
 backupKey:KEY+':ultima-lista-borrada-v1'
};

function arslanAndroidNumber(value){
 const n=Number(String(value??'').trim().replace(',','.'));
 return Number.isFinite(n)?fix(n):NaN;
}
function arslanAndroidLine(key,dest){return String(key)+'@'+String(dest);}
function arslanAndroidDecode(value){try{return dec(value||'');}catch{return String(value||'');}}
function arslanAndroidDomAvailable(){
 return typeof document!=='undefined'&&typeof document.querySelectorAll==='function'&&typeof document.querySelector==='function';
}
function arslanAndroidProductFromKey(key){
 const raw=String(key||''),at=raw.lastIndexOf('|');
 return at>=0?raw.slice(0,at):raw;
}
function arslanAndroidUnitFromKey(key){
 const raw=String(key||''),at=raw.lastIndexOf('|');
 return at>=0?raw.slice(at+1):'BULTO';
}
function arslanAndroidReadDeliveryItem(item,key,dest){
 if(!item)return null;
 const count=item.querySelector?.('.delivery-count');
 const match=String(count?.textContent||'').match(/(-?\d+(?:[.,]\d+)?)\s*\/\s*(-?\d+(?:[.,]\d+)?)/);
 if(!match)return null;
 const delivered=arslanAndroidNumber(match[1]),allowed=arslanAndroidNumber(match[2]);
 if(!Number.isFinite(delivered)||!Number.isFinite(allowed))return null;
 const productNode=item.querySelector?.('.product'),details=item.querySelector?.('.details');
 const visibleProduct=String(productNode?.textContent||'').trim().replace(/^[+-]?\d+(?:[.,]\d+)?\s+/, '').trim();
 const unit=String(details?.textContent||'').split('·')[0].trim()||arslanAndroidUnitFromKey(key);
 return {
  line:arslanAndroidLine(key,dest),key,dest,item,countNode:count,productNode,detailsNode:details,
  delivered,allowed,product:visibleProduct||arslanAndroidProductFromKey(key),unit,
  originalDetails:String(details?.textContent||'').trim()
 };
}
function arslanAndroidRefreshDeliveryRows(){
 if(!arslanAndroidDomAvailable()||tab!=='reparto')return ARSLAN_ANDROID_SAFE.deliveryRows;
 const next=new Map();
 for(const item of document.querySelectorAll('.delivery-pending .item,.delivery-completed .item')){
  const control=item.querySelector?.('[data-key][data-dest]');
  if(!control)continue;
  const key=arslanAndroidDecode(control.dataset.key),dest=arslanAndroidDecode(control.dataset.dest);
  if(!key||!dest)continue;
  const row=arslanAndroidReadDeliveryItem(item,key,dest);
  if(row)next.set(row.line,row);
 }
 ARSLAN_ANDROID_SAFE.deliveryRows=next;
 return next;
}
function arslanAndroidDeliveryRow(key,dest){
 const line=arslanAndroidLine(key,dest);
 let row=ARSLAN_ANDROID_SAFE.deliveryRows.get(line);
 if(!row||row.item?.isConnected===false){arslanAndroidRefreshDeliveryRows();row=ARSLAN_ANDROID_SAFE.deliveryRows.get(line);}
 if(row)return row;
 // Solo para entornos sin DOM o una pantalla desactualizada: no forma parte del camino normal del toque.
 const planned=typeof deliveryPlan==='function'?deliveryPlan(state).eligible.find(x=>sameProductKey(state,x.key,key)&&x.dest===dest):null;
 return planned?{line,key:planned.key,dest,delivered:planned.delivered,allowed:planned.allowed,product:planned.product,unit:planned.unit,item:null}:null;
}
function arslanAndroidControlMap(){
 const map=new Map();
 for(const [line,row] of ARSLAN_ANDROID_SAFE.deliveryRows)if(row.item?.isConnected!==false)map.set(line,row.item);
 return map;
}
function arslanAndroidUpdateRowBaseFromState(){
 for(const row of ARSLAN_ANDROID_SAFE.deliveryRows.values()){
  try{row.delivered=fix(deliveredFor(state,row.key,row.dest));}catch{}
 }
}
function arslanAndroidPaintDeliveryStatus(){
 if(typeof arslanFastDeliveryStatusElement!=='function')return;
 const status=arslanFastDeliveryStatusElement(),count=ARSLAN_FAST_DELIVERY.queue.length;
 if(!status)return;
 if(!count){status.hidden=true;status.textContent='';status.classList.remove('error');return;}
 status.hidden=false;status.classList.toggle('error',Boolean(ARSLAN_FAST_DELIVERY.lastError));
 if(ARSLAN_FAST_DELIVERY.lastError){
  status.innerHTML=`<span><b>${count} cambio${count===1?'':'s'} sin confirmar</b><small>${esc(ARSLAN_FAST_DELIVERY.lastError)}</small></span><button type="button" class="btn small" data-action="fast-delivery-retry">Reintentar</button>`;
 }else{
  status.innerHTML=`<span class="fast-delivery-spinner" aria-hidden="true"></span><span><b>Guardando reparto</b><small>${count} cambio${count===1?'':'s'} en cola · puedes seguir bajando</small></span>`;
 }
}
function arslanAndroidPaintDeliveryRows(){
 if(!arslanAndroidDomAvailable()||tab!=='reparto')return;
 if(!ARSLAN_ANDROID_SAFE.deliveryRows.size)arslanAndroidRefreshDeliveryRows();
 const rows=[...ARSLAN_ANDROID_SAFE.deliveryRows.values()].filter(row=>row.dest===selectedDeliveryDest);
 let completed=0;
 for(const row of rows){
  const optimistic=ARSLAN_FAST_DELIVERY.optimistic.get(row.line);
  const delivered=fix(optimistic?.delivered??row.delivered),allowed=fix(optimistic?.allowed??row.allowed);
  const pending=ARSLAN_FAST_DELIVERY.queue.some(entry=>(entry.line||arslanAndroidLine(entry.key,entry.dest))===row.line);
  const remaining=fix(Math.max(0,allowed-delivered)),item=row.item;
  if(!item)continue;
  item.classList.toggle('delivery-optimistic',pending);
  item.classList.toggle('done',delivered>=allowed-1e-8);
  if(row.countNode)row.countNode.textContent=`${delivered} / ${allowed}`;
  if(row.productNode)row.productNode.textContent=`${remaining} ${row.product}`;
  if(row.detailsNode){
   row.detailsNode.textContent=pending?
    (ARSLAN_FAST_DELIVERY.lastError?'Pendiente de confirmar · toca Reintentar':'Guardando en Firebase…'):
    (delivered>=allowed-1e-8?`${row.unit} · Bajado y confirmado`:`${row.unit} · ${delivered>0?delivered+' ya bajado · ':''}Toca para marcar BAJADO`);
  }
  const check=item.querySelector?.('.check');if(check)check.textContent=delivered>=allowed-1e-8?'✓':'';
  for(const control of item.querySelectorAll?.('[data-action="deliver-step"]')||[]){
   const delta=arslanAndroidNumber(control.dataset.target);
   control.disabled=(delta<0&&delivered<=0)||(delta>0&&delivered>=allowed-1e-8);
  }
  const deliver=item.querySelector?.('[data-action="deliver"]');if(deliver)deliver.disabled=delivered>=allowed-1e-8;
  if(delivered>=allowed-1e-8)completed++;
 }
 if(!rows.length)return;
 const percentage=Math.round(completed/rows.length*100),pendingCount=rows.length-completed;
 const box=document.querySelector('.delivery-progress');
 if(box){
  const number=box.querySelector('.progress-heading>b');if(number)number.textContent=percentage+'%';
  const label=box.querySelector('.progress-heading span');if(label)label.textContent=`${completed} de ${rows.length} productos completos`;
  const track=box.querySelector('.progress-track');if(track)track.setAttribute('aria-valuenow',String(percentage));
  const fill=box.querySelector('.progress-fill');if(fill)fill.style.width=percentage+'%';
  const caption=box.querySelector('.progress-caption');if(caption)caption.textContent=`${pendingCount} pendientes · ${ARSLAN_FAST_DELIVERY.queue.length?'guardando cambios':'actualizado'}`;
 }
 const stats=document.querySelectorAll('.grid .stat>b');
 if(stats[0])stats[0].textContent=String(pendingCount);if(stats[1])stats[1].textContent=String(completed);
}

// Sustituye el repintado pesado: no vuelve a calcular deliveryPlan al tocar.
if(typeof arslanFastDeliveryPaintNow==='function'){
 arslanFastDeliveryPaintNow=function(){
  ARSLAN_FAST_DELIVERY.paintPending=false;
  arslanAndroidPaintDeliveryStatus();
  arslanAndroidPaintDeliveryRows();
 };
}
if(typeof arslanFastDeliveryRebuildOptimistic==='function'){
 arslanFastDeliveryRebuildOptimistic=function(){
  if(tab==='reparto')arslanAndroidRefreshDeliveryRows();
  const previous=new Map(ARSLAN_FAST_DELIVERY.optimistic);
  ARSLAN_FAST_DELIVERY.optimistic.clear();
  for(const entry of ARSLAN_FAST_DELIVERY.queue){
   const line=entry.line||arslanAndroidLine(entry.key,entry.dest);
   const row=ARSLAN_ANDROID_SAFE.deliveryRows.get(line)||previous.get(line)||entry;
   if(!row||!Number.isFinite(Number(row.allowed??entry.expectedAllowed)))continue;
   const before=ARSLAN_FAST_DELIVERY.optimistic.get(line)?.delivered??Number(row.delivered??entry.expectedDelivered);
   const allowed=Number(row.allowed??entry.expectedAllowed);
   try{
    const delivered=arslanFastDeliveryNext(entry.action,before,allowed,entry.quantity);
    ARSLAN_FAST_DELIVERY.optimistic.set(line,{delivered,allowed,product:row.product||arslanAndroidProductFromKey(entry.key),unit:row.unit||arslanAndroidUnitFromKey(entry.key),dest:entry.dest});
   }catch{}
  }
 };
}
if(typeof arslanFastDeliveryEnqueue==='function'){
 arslanFastDeliveryEnqueue=function(action,key,dest,quantity=null){
  if(!arslanFastDeliveryCloudReady())throw Error('Espera a que la nube indique SINCRONIZADO antes de bajar.');
  const line=arslanAndroidLine(key,dest),row=arslanAndroidDeliveryRow(key,dest);
  if(!row)throw Error('Producto no disponible para bajar. Actualiza Reparto.');
  const before=ARSLAN_FAST_DELIVERY.optimistic.get(line)?.delivered??row.delivered;
  const next=arslanFastDeliveryNext(action,before,row.allowed,quantity);
  if(Math.abs(next-before)<1e-8)return;
  const entry={
   version:2,id:`fast_${Date.now().toString(36)}_${++ARSLAN_FAST_DELIVERY.sequence}`,
   userId:cloudUser.id,ownerId:teamOwnerUid||cloudUser.id,day:state.day,line,key,dest,action,quantity,
   expectedDelivered:before,expectedAllowed:row.allowed,historyLength:(state.history||[]).length,
   product:row.product,unit:row.unit,allowed:row.allowed,delivered:row.delivered,
   createdAt:Date.now(),status:'queued'
  };
  ARSLAN_FAST_DELIVERY.queue.push(entry);
  ARSLAN_FAST_DELIVERY.optimistic.set(line,{delivered:next,allowed:row.allowed,product:row.product,unit:row.unit,dest});
  ARSLAN_FAST_DELIVERY.lastError='';arslanFastDeliverySave();
  // Modificar el DOM en este mismo turno; Firebase comienza después de permitir pintar el fotograma.
  arslanAndroidPaintDeliveryStatus();arslanAndroidPaintDeliveryRows();
  const start=()=>void arslanFastDeliveryDrain();
  if(typeof requestAnimationFrame==='function')requestAnimationFrame(()=>setTimeout(start,0));else setTimeout(start,0);
 };
}

// No reconstruir toda la pantalla por cada confirmación de la cola.
if(typeof arslanFastDeliveryApplyDocument==='function'){
 arslanFastDeliveryApplyDocument=async function(document){
  if(!document)return;
  ARSLAN_ANDROID_SAFE.suppressRender=true;
  try{
   if(!cloudEngine.dirty&&!cloudEngine.conflict)cloudEngine.applyConfirmedDocument(document);
   else await cloudEngine.refresh(true);
  }finally{
   ARSLAN_ANDROID_SAFE.suppressRender=false;
   arslanAndroidUpdateRowBaseFromState();
  }
 };
}
if(typeof arslanFastDeliveryDrain==='function'){
 arslanFastDeliveryDrain=async function(){
  if(ARSLAN_FAST_DELIVERY.running||!ARSLAN_FAST_DELIVERY.queue.length)return;
  if(!arslanFastDeliveryCloudReady()){
   ARSLAN_FAST_DELIVERY.lastError='La nube no está lista. Los cambios no se han confirmado.';arslanFastDeliveryPaint();return;
  }
  ARSLAN_FAST_DELIVERY.running=true;ARSLAN_FAST_DELIVERY.lastError='';arslanFastDeliveryPaint();
  let needsFullReconcile=false;
  try{
   while(ARSLAN_FAST_DELIVERY.queue.length){
    const entry=ARSLAN_FAST_DELIVERY.queue[0];entry.status='sending';arslanFastDeliverySave();
    let result;
    try{result=await arslanFastDeliveryTransaction(entry);}
    catch(error){entry.status='error';ARSLAN_FAST_DELIVERY.lastError=error?.message||String(error);arslanFastDeliverySave();arslanFastDeliveryPaint();break;}
    ARSLAN_FAST_DELIVERY.queue.shift();
    if(!result?.document){ARSLAN_FAST_DELIVERY.lastError='Firebase no devolvió el estado confirmado';arslanFastDeliverySave();break;}
    if(!result.changed){needsFullReconcile=true;toastMessage=arslanFastDeliveryReason(result.code);}
    try{await arslanFastDeliveryApplyDocument(result.document);}
    catch(error){needsFullReconcile=true;ARSLAN_FAST_DELIVERY.lastError=error?.message||String(error);break;}
    arslanFastDeliveryRebuildOptimistic();arslanFastDeliverySave();arslanFastDeliveryClearStorage();arslanFastDeliveryPaint();
   }
  }finally{
   ARSLAN_FAST_DELIVERY.running=false;arslanAndroidUpdateRowBaseFromState();arslanFastDeliveryPaint();
   // Solo un conflicto necesita reconstrucción completa. Las confirmaciones normales ya están pintadas.
   if(needsFullReconcile&&tab==='reparto')render();
  }
 };
}

function arslanAndroidPrewarmFirebase(){
 if(ARSLAN_ANDROID_SAFE.prewarmStarted||typeof arslanFastDeliverySDK!=='function'||!cloudUser)return;
 ARSLAN_ANDROID_SAFE.prewarmStarted=true;
 const run=()=>void arslanFastDeliverySDK().catch(()=>{ARSLAN_ANDROID_SAFE.prewarmStarted=false;});
 if(typeof requestIdleCallback==='function')requestIdleCallback(run,{timeout:1600});else setTimeout(run,120);
}

// ---------- Corrección segura de una lista por tienda/restaurante ----------
function arslanSafeLineKey(line){return canonical(normalizedProductName(line.product,state))+'|'+(line.unit||'BULTO');}
function arslanSafeLinesForDestination(dest){return (state.orders||[]).filter(line=>line.dest===dest);}
function arslanSafeProductHasFinalOperation(key){
 const allocation=(state.allocations||[]).some(a=>a.status==='sent'&&sameProductKey(state,a.key,key));
 const manual=(state.manual||[]).some(m=>sameProductKey(state,m.key,key));
 const receipt=(state.receipts||[]).some(r=>sameProductKey(state,r.key,key));
 const delivered=Object.entries(state.delivery||{}).some(([path,qty])=>{const at=path.lastIndexOf('@');return at>=0&&Number(qty)>0&&sameProductKey(state,path.slice(0,at),key);});
 const loaded=Object.entries(state.load||{}).some(([path,qty])=>{const at=path.lastIndexOf('@');return at>=0&&Number(qty)>0&&sameProductKey(state,path.slice(0,at),key);});
 return allocation||manual||receipt||delivered||loaded;
}
function arslanSafeActiveDrafts(key){return (state.allocations||[]).filter(a=>a.status==='draft'&&sameProductKey(state,a.key,key));}
function arslanSafeTotalForKey(key){
 return fix((state.orders||[]).reduce((sum,line)=>line.q>0&&sameProductKey(state,arslanSafeLineKey(line),key)?sum+Number(line.q):sum,0));
}
function arslanSafeAddProductsToDestination(dest,text){
 const destination=state.destinations.find(d=>d.id===dest);if(!destination)throw Error('Tienda o restaurante no encontrado');
 const rawLines=String(text||'').split(/\r?\n/).map(x=>stripWhatsAppPrefix(x)).filter(Boolean);
 if(!rawLines.length)throw Error('Escribe al menos un producto y su cantidad');
 let merged=0,added=0,additional=0,draftExtended=0,review=0;
 for(const raw of rawLines){
  if(typeof parseHeader==='function'&&parseHeader(raw,state))continue;
  const parsed=parseOrderLine(raw,state);if(!parsed)continue;
  const key=canonical(normalizedProductName(parsed.product,state))+'|'+(parsed.unit||'BULTO');
  const oldTotal=arslanSafeTotalForKey(key);
  const finalized=arslanSafeProductHasFinalOperation(key);
  const sent=(state.allocations||[]).some(a=>a.status==='sent'&&sameProductKey(state,a.key,key));
  const matches=(state.orders||[]).filter(line=>line.dest===dest&&line.q>0&&!line.review&&sameProductKey(state,arslanSafeLineKey(line),key));
  if(!parsed.review&&parsed.q>0&&!finalized&&matches.length){
   const line=matches[matches.length-1];
   line.q=fix(Number(line.q)+Number(parsed.q));
   line.additions=[...(Array.isArray(line.additions)?line.additions:[]),{q:parsed.q,raw:parsed.raw,at:new Date().toISOString()}];
   merged++;
  }else{
   state.orders.push({...parsed,dest,...(finalized?{kind:'pedido-adicional',receivedAt:new Date().toISOString()}:{} )});
   added++;if(finalized)additional++;if(parsed.review)review++;
  }
  // Si el borrador único cubría exactamente el pedido anterior, ampliar ese mismo mensaje antes de enviarlo.
  if(!finalized&&parsed.q>0){
   const drafts=arslanSafeActiveDrafts(key),draftTotal=fix(drafts.reduce((sum,a)=>sum+(Number(a.q)||0),0));
   if(drafts.length===1&&Math.abs(draftTotal-oldTotal)<1e-8){drafts[0].q=fix(Number(drafts[0].q)+Number(parsed.q));drafts[0].updatedAt=new Date().toISOString();draftExtended++;}
  }
 }
 if(!merged&&!added)throw Error('No se encontró ninguna línea válida');
 return {merged,added,additional,draftExtended,review};
}
function arslanSafeDeleteBlockers(dest,lines){
 const reasons=new Set();
 for(const line of lines){
  const key=arslanSafeLineKey(line);
  if((state.allocations||[]).some(a=>a.status!=='cancelled'&&sameProductKey(state,a.key,key)))reasons.add('tiene productos asignados a proveedor');
  if((state.manual||[]).some(m=>sameProductKey(state,m.key,key)))reasons.add('tiene compras manuales registradas');
  if((state.receipts||[]).some(r=>sameProductKey(state,r.key,key)))reasons.add('tiene recepción de proveedor');
  if(deliveredFor(state,key,dest)>0)reasons.add('tiene mercancía ya bajada');
  if(Object.entries(state.load||{}).some(([path,qty])=>{const at=path.lastIndexOf('@');return at>=0&&path.slice(at+1)===dest&&Number(qty)>0&&sameProductKey(state,path.slice(0,at),key);}))reasons.add('tiene mercancía marcada como cargada');
 }
 return [...reasons];
}
function arslanSafeStoreDeleteBackup(dest,lines){
 const payload={version:1,day:state.day,dest,name:destName(dest),createdAt:new Date().toISOString(),lines:structuredClone(lines)};
 try{localStorage.setItem(ARSLAN_ANDROID_SAFE.backupKey,JSON.stringify(payload));}catch{}
 return payload;
}
function arslanSafeReadDeleteBackup(){
 try{const value=JSON.parse(localStorage.getItem(ARSLAN_ANDROID_SAFE.backupKey)||'null');return value?.version===1&&Array.isArray(value.lines)?value:null;}catch{return null;}
}
function arslanSafeDeleteDestinationList(dest,{skipConfirm=false}={}){
 const lines=arslanSafeLinesForDestination(dest);if(!lines.length)throw Error('Esta lista ya está vacía');
 const blockers=arslanSafeDeleteBlockers(dest,lines);
 if(blockers.length)throw Error('No se puede borrar de forma segura: '+blockers.join(', ')+'. Corrige cantidades o deshaz esas operaciones primero.');
 if(!skipConfirm&&!confirm(`¿Borrar solo la lista de ${destName(dest)} con ${lines.length} líneas? Se guardará una copia para deshacer. Las demás tiendas no cambiarán.`))return false;
 arslanSafeStoreDeleteBackup(dest,lines);
 const ids=new Set(lines.map(line=>line.id));state.orders=state.orders.filter(line=>!ids.has(line.id));
 if(editingDestination===dest)editingDestination='';if(expandedOrderDest===dest)expandedOrderDest='';
 return true;
}
function arslanSafeUndoDestinationDelete({skipConfirm=false}={}){
 const backup=arslanSafeReadDeleteBackup();if(!backup)throw Error('No hay una lista borrada disponible para restaurar');
 if(backup.day!==state.day)throw Error('La copia pertenece a otra jornada y no se restaurará automáticamente');
 if(!skipConfirm&&!confirm(`¿Restaurar ${backup.lines.length} líneas de ${backup.name}? No se cambiarán las demás listas.`))return false;
 const existing=new Set((state.orders||[]).map(line=>line.id));let restored=0;
 for(const line of backup.lines)if(!existing.has(line.id)){state.orders.push(structuredClone(line));restored++;}
 try{localStorage.removeItem(ARSLAN_ANDROID_SAFE.backupKey);}catch{}
 if(!restored)throw Error('Las líneas ya estaban restauradas');
 return restored;
}
function arslanSafeEnhanceOrders(){
 if(!arslanAndroidDomAvailable()||tab!=='pedidos')return;
 for(const card of document.querySelectorAll('.order-card[data-destination]')){
  if(card.querySelector('.order-safe-actions'))continue;
  const dest=card.dataset.destination,summary=card.querySelector('.order-summary');if(!dest||!summary)continue;
  const lines=arslanSafeLinesForDestination(dest),actions=document.createElement('div');actions.className='order-safe-actions';
  actions.innerHTML=`<button type="button" class="btn small dark" data-action="safe-list-add" data-key="${enc(dest)}">＋ Añadir productos</button>${lines.length?`<button type="button" class="btn small red" data-action="safe-list-delete" data-key="${enc(dest)}">Borrar esta lista</button>`:''}`;
  summary.insertAdjacentElement('afterend',actions);
  const oldAdd=card.querySelector('[data-action="destedit"]');if(oldAdd&&!/Cerrar/.test(oldAdd.textContent||''))oldAdd.textContent='＋ Añadir productos';
 }
 const backup=arslanSafeReadDeleteBackup();
 if(backup&&backup.day===state.day&&!document.querySelector('.safe-list-undo')){
  const head=document.querySelector('.shell main .head'),notice=document.createElement('div');notice.className='notice amber safe-list-undo';
  notice.innerHTML=`<span><b>Lista borrada: ${esc(backup.name)}</b><small>${backup.lines.length} líneas guardadas para recuperación.</small></span><button type="button" class="btn small" data-action="safe-list-undo">Deshacer borrado</button>`;
  head?.insertAdjacentElement('afterend',notice);
 }
}

const arslanAndroidOriginalHandleAction=handleAction;
handleAction=async function(action,key,target,dest){
 try{
  if(action==='safe-list-add'){
   expandedOrderDest=key;editingDestination=key;toastMessage='';render();
   setTimeout(()=>document.getElementById?.('destorder-'+key)?.focus?.(),0);return;
  }
  if(action==='safe-list-delete'){
   if(CLOUD_ENABLED&&!cloudCanEdit())throw Error('La nube debe estar lista para borrar una lista');
   if(!arslanSafeDeleteDestinationList(key))return;
   commit('Lista de '+destName(key)+' borrada de forma segura · puedes deshacer');return;
  }
  if(action==='safe-list-undo'){
   if(CLOUD_ENABLED&&!cloudCanEdit())throw Error('La nube debe estar lista para restaurar la lista');
   const restored=arslanSafeUndoDestinationDelete();if(!restored)return;
   commit(restored+' líneas restauradas sin modificar otras tiendas');return;
  }
  if(action==='destadd'){
   if(CLOUD_ENABLED&&!cloudCanEdit())throw Error('La nube debe estar lista para añadir productos');
   const textarea=document.getElementById?.('destorder-'+key),text=textarea?.value||'';
   const result=arslanSafeAddProductsToDestination(key,text);
   editingDestination='';expandedOrderDest=key;
   const parts=[];if(result.merged)parts.push(result.merged+' sumados al producto existente');if(result.added)parts.push(result.added+' añadidos');if(result.draftExtended)parts.push(result.draftExtended+' borradores de proveedor ampliados');if(result.additional)parts.push(result.additional+' pedidos adicionales');
   commit('Lista actualizada: '+parts.join(' · '));return;
  }
  return await arslanAndroidOriginalHandleAction(action,key,target,dest);
 }catch(error){toastMessage='ERROR: '+(error?.message||String(error));render();}
};

const arslanAndroidOriginalRender=render;
render=function(options={}){
 if(ARSLAN_ANDROID_SAFE.suppressRender){ARSLAN_ANDROID_SAFE.renderRequested=true;return;}
 arslanAndroidOriginalRender(options);
 if(tab==='reparto'){
  arslanAndroidRefreshDeliveryRows();
  if(typeof arslanFastDeliveryRebuildOptimistic==='function')arslanFastDeliveryRebuildOptimistic();
  if(typeof arslanFastDeliveryPaint==='function')arslanFastDeliveryPaint();
  arslanAndroidPrewarmFirebase();
 }
 if(tab==='pedidos')arslanSafeEnhanceOrders();
};

// Reaplicar la mejora visual sin tocar el estado operativo.
if(tab==='reparto'){arslanAndroidRefreshDeliveryRows();arslanFastDeliveryRebuildOptimistic();arslanFastDeliveryPaint();arslanAndroidPrewarmFirebase();}
if(tab==='pedidos')arslanSafeEnhanceOrders();
