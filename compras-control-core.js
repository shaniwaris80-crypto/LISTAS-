// ARSLAN LISTAS NEXT · control avanzado de compras y existencias.
// Esta capa añade estados reversibles. No borra pedidos, compras ni envíos históricos.

const ARSLAN_PURCHASE_AVAILABILITY=Object.freeze({
 DAY:'SIN_EXISTENCIAS_HOY',
 SEASON:'FIN_DE_CAMPANA'
});
function arslanPurchasePlain(value){return value&&typeof value==='object'&&!Array.isArray(value);}
function arslanPurchaseEnsure(snapshot){
 if(!arslanPurchasePlain(snapshot.purchaseAvailability))snapshot.purchaseAvailability={};
 if(!arslanPurchasePlain(snapshot.surplusAllocation))snapshot.surplusAllocation={};
 return snapshot;
}
function arslanPurchaseKey(snapshot,key){return normalizedProductKey(snapshot,key);}
function arslanPurchaseEntry(snapshot,field,key){
 arslanPurchaseEnsure(snapshot);
 const map=snapshot[field],normalized=arslanPurchaseKey(snapshot,key);
 if(Object.prototype.hasOwnProperty.call(map,normalized))return {key:normalized,value:map[normalized]};
 const found=Object.entries(map).find(([candidate])=>sameProductKey(snapshot,candidate,normalized));
 return found?{key:found[0],value:found[1]}:{key:normalized,value:null};
}
function arslanPurchaseAvailability(snapshot,key){
 const found=arslanPurchaseEntry(snapshot,'purchaseAvailability',key),record=found.value;
 if(!record)return null;
 if(record.status===ARSLAN_PURCHASE_AVAILABILITY.DAY&&record.day!==snapshot.day)return null;
 return record;
}
function arslanPurchaseUnavailableQty(snapshot,key,remaining){
 const record=arslanPurchaseAvailability(snapshot,key),raw=fix(Math.max(0,Number(remaining)||0));
 if(!record||raw<=0)return 0;
 if(record.status===ARSLAN_PURCHASE_AVAILABILITY.SEASON)return raw;
 return fix(Math.min(raw,Math.max(0,Number(record.quantity)||raw)));
}
function arslanPurchaseDeleteEquivalent(snapshot,field,key){
 const map=arslanPurchaseEnsure(snapshot)[field],normalized=arslanPurchaseKey(snapshot,key);
 for(const candidate of Object.keys(map))if(sameProductKey(snapshot,candidate,normalized))delete map[candidate];
 return normalized;
}

const ARSLAN_PURCHASE_ORIGINAL_PENDING=pendingPurchases;
pendingPurchases=function(snapshot){
 arslanPurchaseEnsure(snapshot);
 return ARSLAN_PURCHASE_ORIGINAL_PENDING(snapshot).map(row=>{
  const rawRemaining=fix(Math.max(0,row.remainingToBuy||0));
  const availability=arslanPurchaseAvailability(snapshot,row.key);
  const unavailableQty=arslanPurchaseUnavailableQty(snapshot,row.key,rawRemaining);
  return {...row,rawRemainingToBuy:rawRemaining,availability,unavailableQty,
   remainingToBuy:fix(Math.max(0,rawRemaining-unavailableQty))};
 });
};

function arslanSetPurchaseAvailability(snapshot,key,status){
 if(!Object.values(ARSLAN_PURCHASE_AVAILABILITY).includes(status))throw Error('Estado de existencias no válido');
 arslanPurchaseEnsure(snapshot);
 const row=ARSLAN_PURCHASE_ORIGINAL_PENDING(snapshot).find(item=>sameProductKey(snapshot,item.key,key));
 if(!row)throw Error('Producto no encontrado en la lista de compra');
 if(row.unresolved)throw Error('Confirma primero el nombre del producto');
 const remaining=fix(Math.max(0,row.remainingToBuy||0));
 if(!(remaining>0))throw Error('Este producto ya está cubierto; no queda cantidad por declarar sin existencias');
 const normalized=arslanPurchaseDeleteEquivalent(snapshot,'purchaseAvailability',row.key);
 snapshot.purchaseAvailability[normalized]={
  status,quantity:remaining,day:snapshot.day,product:row.product,unit:row.unit,
  updatedAt:new Date().toISOString()
 };
 return snapshot.purchaseAvailability[normalized];
}
function arslanClearPurchaseAvailability(snapshot,key){
 const found=arslanPurchaseEntry(snapshot,'purchaseAvailability',key);
 if(!found.value)throw Error('Este producto no tiene una marca de existencias activa');
 delete snapshot.purchaseAvailability[found.key];
 return true;
}
function arslanPurchaseProgress(snapshot){
 const rows=pendingPurchases(snapshot).filter(row=>row.total>0);
 let resolved=0,complete=0,unavailable=0,partial=0;
 for(const row of rows){
  const covered=fix(Math.min(row.total,Math.max(0,row.assignedSent)+Math.max(0,row.manuallyBought)+Math.max(0,row.unavailableQty)));
  const ratio=row.total>0?Math.min(1,covered/row.total):1;
  resolved+=ratio;
  if(ratio>=1-1e-8)complete++;else if(ratio>1e-8)partial++;
  if(row.availability)unavailable++;
 }
 return {total:rows.length,resolved:fix(resolved),complete,partial,unavailable,
  pending:Math.max(0,rows.length-complete),percentage:rows.length?Math.min(100,Math.round(resolved/rows.length*100)):0};
}

// Las líneas rechazadas permanecen en allocations para auditoría, pero dejan de
// cubrir la compra y no vuelven a salir en TXT o WhatsApp del proveedor.
const ARSLAN_PURCHASE_ORIGINAL_SUPPLIER_LINES=supplierLines;
supplierLines=function(snapshot,supplier,includeSent=true){
 return ARSLAN_PURCHASE_ORIGINAL_SUPPLIER_LINES(snapshot,supplier,includeSent)
  .filter(row=>row.status==='draft'||row.status==='sent');
};
function arslanRejectedSupplierLines(snapshot,supplier){
 const groups=new Map();
 for(const allocation of snapshot.allocations||[]){
  if(allocation.supplier!==supplier||allocation.status!=='rejected')continue;
  const key=arslanPurchaseKey(snapshot,allocation.key),groupKey=key+'\u0001'+(allocation.rejectionReason||'SIN_EXISTENCIAS_PROVEEDOR');
  const split=key.lastIndexOf('|'),product=normalizedProductName(split>=0?key.slice(0,split):key,snapshot);
  let row=groups.get(groupKey);
  if(!row){row={key,product,q:0,reason:allocation.rejectionReason||'SIN_EXISTENCIAS_PROVEEDOR',rejectedAt:allocation.rejectedAt||'',sourceIds:[]};groups.set(groupKey,row);}
  row.q=fix(row.q+Number(allocation.q||0));row.sourceIds.push(allocation.id);
 }
 return [...groups.values()].sort((a,b)=>a.product.localeCompare(b.product,'es',{numeric:true}));
}
function arslanQuantityForPaths(snapshot,field,key){
 return fix(Object.entries(snapshot[field]||{}).reduce((sum,[path,qty])=>{
  const at=path.lastIndexOf('@');return at>=0&&sameProductKey(snapshot,path.slice(0,at),key)?sum+(Number(qty)||0):sum;
 },0));
}
function arslanRejectSupplierLine(snapshot,supplier,key,{reason='SIN_EXISTENCIAS_PROVEEDOR'}={}){
 arslanPurchaseEnsure(snapshot);
 const matches=(snapshot.allocations||[]).filter(item=>item.supplier===supplier&&item.status==='sent'&&sameProductKey(snapshot,item.key,key));
 if(!matches.length)throw Error('No hay una línea enviada de este producto para rechazar');
 const ids=new Set(matches.map(item=>item.id));
 if((snapshot.receipts||[]).some(receipt=>ids.has(receipt.allocationId)&&Number(receipt.q)>0))
  throw Error('Ya existe recepción registrada de este proveedor; corrige primero la recepción');
 const removed=fix(matches.reduce((sum,item)=>sum+Number(item.q||0),0));
 const current=productStatus(snapshot,key),afterAuthorized=fix(Math.max(0,current.authorized-removed));
 const delivered=arslanQuantityForPaths(snapshot,'delivery',key),loaded=arslanQuantityForPaths(snapshot,'load',key);
 if(delivered>afterAuthorized+1e-8)throw Error('Hay mercancía bajada que depende de este envío. Deshaz primero esas bajadas.');
 if(loaded>afterAuthorized+1e-8)throw Error('Hay mercancía cargada que depende de este envío. Desmarca primero esa carga.');
 const assignedExtra=Object.values(arslanSurplusAllocation(snapshot,key)).reduce((sum,q)=>sum+Number(q||0),0);
 const possibleExtra=fix(Math.max(0,afterAuthorized-qtyRequested(snapshot,key)));
 if(assignedExtra>possibleExtra+1e-8)throw Error('La sobrecompra distribuida depende de este envío. Corrige primero su distribución.');
 for(const item of matches){item.status='rejected';item.rejectionReason=reason;item.rejectedAt=new Date().toISOString();}
 return {supplier,key:arslanPurchaseKey(snapshot,key),quantity:removed,count:matches.length};
}

// Reemplazar únicamente la lógica de asignación activa. Los rechazos históricos
// no bloquean la búsqueda de otro proveedor.
assignSupplier=function(snapshot,key,supplier,quantity){
 arslanPurchaseEnsure(snapshot);
 if(!SUPPLIERS.includes(supplier))throw Error('Proveedor desconocido');
 if(arslanPurchaseAvailability(snapshot,key))throw Error('Este producto está marcado sin existencias. Vuelve a pendientes antes de asignarlo.');
 const row=totals(snapshot).find(item=>sameProductKey(snapshot,item.key,key));
 if(!row)throw Error('Producto inexistente');
 if(row.unresolved)throw Error('Revisa el nombre en rojo antes de asignar');
 const q=quantity??row.total;if(!(q>0))throw Error('Cantidad no válida');
 const active=(snapshot.allocations||[]).filter(item=>sameProductKey(snapshot,item.key,row.key)&&(item.status==='draft'||item.status==='sent'));
 const existing=active.find(item=>item.supplier===supplier&&item.status==='draft');
 const others=active.reduce((sum,item)=>sum+Number(item.q||0),0)-(existing?.q||0);
 if(others+q>row.total+1e-8)throw Error('La asignación supera la cantidad pedida');
 if(existing){existing.q=fix(q);existing.key=row.key;}
 else snapshot.allocations.push({id:id('prov'),key:row.key,supplier,q:fix(q),status:'draft'});
};
quickAssign=function(snapshot,key,supplier){
 arslanPurchaseEnsure(snapshot);
 const row=totals(snapshot).find(item=>sameProductKey(snapshot,item.key,key));
 if(!row)throw Error('Producto no encontrado');
 if(row.unresolved)throw Error('Revisa el nombre en rojo antes de asignar');
 if(arslanPurchaseAvailability(snapshot,row.key))throw Error('Este producto está marcado sin existencias. Vuelve a pendientes antes de asignarlo.');
 if(!SUPPLIERS.includes(supplier)||supplier==='COMPRA EXTERNA')throw Error('Selecciona un proveedor válido');
 const active=(snapshot.allocations||[]).filter(item=>sameProductKey(snapshot,item.key,row.key)&&(item.status==='draft'||item.status==='sent'));
 if(active.some(item=>item.status==='sent'))throw Error('Ya enviado: cualquier cambio requiere una corrección explícita');
 if(active.length&&active.every(item=>item.supplier===supplier&&item.status==='draft')){
  snapshot.allocations=snapshot.allocations.filter(item=>!(sameProductKey(snapshot,item.key,row.key)&&item.status==='draft'));
  return 'DESASIGNADO';
 }
 const manual=productStatus(snapshot,row.key).manuallyBought;
 const q=fix(row.total-manual);
 if(q<=0)throw Error('Ya está comprado manualmente: no dupliques la compra al asignar un proveedor');
 snapshot.allocations=snapshot.allocations.filter(item=>!(sameProductKey(snapshot,item.key,row.key)&&item.status==='draft'));
 assignSupplier(snapshot,row.key,supplier,q);return 'ASIGNADO';
};
moveDraftToSupplier=function(snapshot,key,supplier){
 const active=(snapshot.allocations||[]).filter(item=>sameProductKey(snapshot,item.key,key)&&(item.status==='draft'||item.status==='sent'));
 if(active.some(item=>item.status==='sent'))throw Error('Este producto ya se envió: corrige el pedido en vez de moverlo silenciosamente');
 snapshot.allocations=snapshot.allocations.filter(item=>!(sameProductKey(snapshot,item.key,key)&&item.status==='draft'));
 return assignSupplier(snapshot,key,supplier,qtyRequested(snapshot,key));
};
unassignedProducts=function(snapshot){return totals(snapshot).filter(row=>{
 if(arslanPurchaseAvailability(snapshot,row.key))return false;
 const active=(snapshot.allocations||[]).filter(item=>sameProductKey(snapshot,item.key,row.key)&&(item.status==='draft'||item.status==='sent'));
 const manual=productStatus(snapshot,row.key).manuallyBought;
 return !active.length&&row.total-manual>1e-8;
});};

function arslanSurplusAllocation(snapshot,key){
 const found=arslanPurchaseEntry(snapshot,'surplusAllocation',key),value=found.value;
 return arslanPurchasePlain(value?.by)?value.by:{};
}
function arslanSetSurplusAllocation(snapshot,key,by){
 arslanPurchaseEnsure(snapshot);
 const row=surplus(snapshot).find(item=>sameProductKey(snapshot,item.key,key));
 if(!row)throw Error('Este producto no tiene compra sobrante confirmada');
 const clean={};let total=0;
 for(const [dest,raw] of Object.entries(by||{})){
  if(!snapshot.destinations.some(item=>item.id===dest))throw Error('Destino desconocido: '+dest);
  const q=fix(Number(String(raw).replace(',','.')));
  if(!Number.isFinite(q)||q<0)throw Error('Cantidad extra inválida para '+dest);
  if(q>0)clean[dest]=q;total=fix(total+q);
 }
 if(total>row.extra+1e-8)throw Error('La distribución supera el sobrante disponible de '+row.extra+' '+row.unit);
 for(const [dest,q] of Object.entries(clean)){
  const target=fix((row.by[dest]||0)+q),delivered=deliveredFor(snapshot,row.key,dest);
  if(delivered>target+1e-8)throw Error('No puedes reducir '+destName(dest)+': ya tiene '+delivered+' bajado');
  const loaded=fix(Object.entries(snapshot.load||{}).reduce((sum,[path,qty])=>{const at=path.lastIndexOf('@');return at>=0&&path.slice(at+1)===dest&&sameProductKey(snapshot,path.slice(0,at),row.key)?sum+(Number(qty)||0):sum;},0));
  if(loaded>target+1e-8)throw Error('No puedes reducir '+destName(dest)+': ya tiene '+loaded+' cargado');
 }
 const normalized=arslanPurchaseDeleteEquivalent(snapshot,'surplusAllocation',row.key);
 if(total>0)snapshot.surplusAllocation[normalized]={by:clean,extraAtSave:row.extra,updatedAt:new Date().toISOString()};
 return {key:normalized,by:clean,assigned:total,unassigned:fix(row.extra-total),extra:row.extra};
}
function arslanClearSurplusAllocation(snapshot,key){arslanPurchaseDeleteEquivalent(snapshot,'surplusAllocation',key);return true;}

const ARSLAN_PURCHASE_ORIGINAL_DELIVERY_PLAN=deliveryPlan;
deliveryPlan=function(snapshot){
 arslanPurchaseEnsure(snapshot);
 const plan=ARSLAN_PURCHASE_ORIGINAL_DELIVERY_PLAN(snapshot);
 for(const extraRow of surplus(snapshot)){
  const by=arslanSurplusAllocation(snapshot,extraRow.key);
  for(const [dest,extraQty] of Object.entries(by)){
   const q=fix(Number(extraQty)||0);if(!(q>0))continue;
   const requested=fix((extraRow.by[dest]||0)+q),delivered=deliveredFor(snapshot,extraRow.key,dest);
   let item=plan.eligible.find(row=>row.dest===dest&&sameProductKey(snapshot,row.key,extraRow.key));
   if(item){item.requested=requested;item.allowed=requested;item.delivered=delivered;item.remaining=fix(Math.max(0,requested-delivered));}
   else plan.eligible.push({key:extraRow.key,dest,product:extraRow.product,unit:extraRow.unit,requested,allowed:requested,delivered,remaining:fix(Math.max(0,requested-delivered)),surplus:true});
   plan.short=plan.short.filter(row=>!(row.dest===dest&&sameProductKey(snapshot,row.key,extraRow.key)));
  }
  if(Object.keys(by).length)plan.needsReview=plan.needsReview.filter(row=>!sameProductKey(snapshot,row.key,extraRow.key));
 }
 plan.eligible.sort((a,b)=>{const ai=STORE_ORDER.indexOf(a.dest),bi=STORE_ORDER.indexOf(b.dest);if(ai>=0||bi>=0)return (ai<0?99:ai)-(bi<0?99:bi)||a.product.localeCompare(b.product,'es',{numeric:true});return a.dest.localeCompare(b.dest)||a.product.localeCompare(b.product,'es',{numeric:true});});
 return plan;
};
deliveryProgress=function(snapshot,dest){
 arslanPurchaseEnsure(snapshot);
 const rows=totals(snapshot).filter(row=>(row.by[dest]||0)>0||(arslanSurplusAllocation(snapshot,row.key)[dest]||0)>0);
 let progress=0,complete=0;
 for(const row of rows){
  const target=fix((row.by[dest]||0)+(arslanSurplusAllocation(snapshot,row.key)[dest]||0));
  const delivered=deliveredFor(snapshot,row.key,dest),ratio=target>0?Math.min(1,delivered/target):1;
  progress+=ratio;if(ratio>=1-1e-8)complete++;
 }
 return {total:rows.length,bajado:fix(progress),restante:fix(Math.max(0,rows.length-progress)),porcentaje:rows.length?Math.min(100,Math.round(progress/rows.length*100)):0,productos:rows.length,completos:complete,pendientes:rows.length-complete};
};

// Compatibilidad con jornadas antiguas y con cambios simultáneos.
if(typeof normalizeRuntimeState==='function'){
 const arslanPurchaseOriginalNormalize=normalizeRuntimeState;
 normalizeRuntimeState=function(value){return arslanPurchaseEnsure(arslanPurchaseOriginalNormalize(value));};
}
if(typeof state!=='undefined')arslanPurchaseEnsure(state);
const ARSLAN_PURCHASE_ORIGINAL_NEW_DAY=newDay;
newDay=function(snapshot,newDate){
 arslanPurchaseEnsure(snapshot);
 const availability=structuredClone(snapshot.purchaseAvailability),surplusMap=structuredClone(snapshot.surplusAllocation);
 const result=ARSLAN_PURCHASE_ORIGINAL_NEW_DAY(snapshot,newDate),archived=snapshot.history?.[snapshot.history.length-1];
 if(archived){archived.purchaseAvailability=availability;archived.surplusAllocation=surplusMap;}
 snapshot.purchaseAvailability=Object.fromEntries(Object.entries(availability).filter(([,record])=>record?.status===ARSLAN_PURCHASE_AVAILABILITY.SEASON));
 snapshot.surplusAllocation={};return result;
};

if(typeof mergeStates==='function'){
 const arslanPurchaseOriginalMerge=mergeStates;
 const shape=doc=>arslanPurchasePlain(doc)?{...doc,purchaseAvailability:arslanPurchasePlain(doc.purchaseAvailability)?doc.purchaseAvailability:{},surplusAllocation:arslanPurchasePlain(doc.surplusAllocation)?doc.surplusAllocation:{}}:doc;
 mergeStates=function(base,local,remote){
  const B=shape(base),L=shape(local),R=shape(remote);
  const operational=['orders','allocations','manual','receipts','delivery','load','shortageAllocation'];
  const controls=['purchaseAvailability','surplusAllocation'];
  const touched=(doc,keys)=>keys.some(key=>!same(doc?.[key],B?.[key]));
  if((touched(L,controls)&&touched(R,operational))||(touched(R,controls)&&touched(L,operational)))
   return {ok:false,reason:'Conflicto entre control de compras y cambios operativos',path:'compras/existencias'};
  return arslanPurchaseOriginalMerge(B,L,R);
 };
}
