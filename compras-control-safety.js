// Protección adicional para compras cerradas y distribución de sobrantes.

// «Sin existencias hoy» describe el producto durante toda la jornada. Si entra
// otro pedido del mismo producto ese día, también queda cerrado hasta reabrirlo.
arslanPurchaseUnavailableQty=function(snapshot,key,remaining){
 const record=arslanPurchaseAvailability(snapshot,key),raw=fix(Math.max(0,Number(remaining)||0));
 return record&&raw>0?raw:0;
};

const ARSLAN_PURCHASE_SAFE_ORIGINAL_MANUAL_BUY=manualBuy;
manualBuy=function(snapshot,key,q){
 if(arslanPurchaseAvailability(snapshot,key))throw Error('Este producto está marcado sin existencias. Pulsa «Volver a pendientes» antes de comprarlo.');
 return ARSLAN_PURCHASE_SAFE_ORIGINAL_MANUAL_BUY(snapshot,key,q);
};

function arslanPurchaseDestinationName(snapshot,dest){return snapshot.destinations?.find(item=>item.id===dest)?.name||dest;}
function arslanPurchaseLoadedFor(snapshot,key,dest){
 return fix(Object.entries(snapshot.load||{}).reduce((sum,[path,qty])=>{const at=path.lastIndexOf('@');return at>=0&&path.slice(at+1)===dest&&sameProductKey(snapshot,path.slice(0,at),key)?sum+(Number(qty)||0):sum;},0));
}
function arslanValidateSurplusTargets(snapshot,key,by){
 const row=totals(snapshot).find(item=>sameProductKey(snapshot,item.key,key));if(!row)throw Error('Producto no encontrado');
 const previous=arslanSurplusAllocation(snapshot,row.key),destinations=new Set([...Object.keys(previous),...Object.keys(by||{})]);
 for(const dest of destinations){
  const extra=fix(Math.max(0,Number(by?.[dest])||0)),target=fix((row.by[dest]||0)+extra);
  const delivered=deliveredFor(snapshot,row.key,dest),loaded=arslanPurchaseLoadedFor(snapshot,row.key,dest);
  if(delivered>target+1e-8)throw Error('No puedes reducir '+arslanPurchaseDestinationName(snapshot,dest)+': ya tiene '+delivered+' bajado');
  if(loaded>target+1e-8)throw Error('No puedes reducir '+arslanPurchaseDestinationName(snapshot,dest)+': ya tiene '+loaded+' cargado');
 }
}
const ARSLAN_PURCHASE_SAFE_ORIGINAL_SET_SURPLUS=arslanSetSurplusAllocation;
arslanSetSurplusAllocation=function(snapshot,key,by){arslanValidateSurplusTargets(snapshot,key,by);return ARSLAN_PURCHASE_SAFE_ORIGINAL_SET_SURPLUS(snapshot,key,by);};
const ARSLAN_PURCHASE_SAFE_ORIGINAL_CLEAR_SURPLUS=arslanClearSurplusAllocation;
arslanClearSurplusAllocation=function(snapshot,key){arslanValidateSurplusTargets(snapshot,key,{});return ARSLAN_PURCHASE_SAFE_ORIGINAL_CLEAR_SURPLUS(snapshot,key);};

// No permitir deshacer una compra extra si todavía está distribuida a locales.
// Primero se corrige la distribución, y después se reduce la compra.
const ARSLAN_PURCHASE_SAFE_ORIGINAL_REVERSAL_CHECK=checkManualPurchaseReversal;
checkManualPurchaseReversal=function(snapshot,key,quantity){
 const result=ARSLAN_PURCHASE_SAFE_ORIGINAL_REVERSAL_CHECK(snapshot,key,quantity);
 const requested=qtyRequested(snapshot,key),allocated=fix(Object.values(arslanSurplusAllocation(snapshot,key)).reduce((sum,q)=>sum+Number(q||0),0));
 const futureExtra=fix(Math.max(0,result.after-requested));
 if(allocated>futureExtra+1e-8)
  throw Error(`La compra extra tiene ${allocated} distribuidos por tienda y después de deshacer solo quedarían ${futureExtra}. Reduce primero «Compra de más · asignar por local».`);
 return result;
};
