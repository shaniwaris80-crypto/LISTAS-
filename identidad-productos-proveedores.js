// ARSLAN LISTAS NEXT · agrupación visual y operativa por proveedor.
// Los registros originales permanecen en state.allocations y conservan sus IDs.

supplierLines=function(state,supplier,includeSent=true){
 const groups=new Map();
 for(const allocation of state.allocations||[]){
  if(allocation.supplier!==supplier||allocation.status==='cancelled'||(!includeSent&&allocation.status!=='draft'))continue;
  const key=normalizedProductKey(state,allocation.key),groupKey=key+'\u0001'+allocation.status;
  const split=key.lastIndexOf('|'),product=normalizedProductName(split>=0?key.slice(0,split):key,state);
  let row=groups.get(groupKey);
  if(!row){row={...allocation,key,product,q:0,sourceIds:[],sourceKeys:[]};groups.set(groupKey,row);}
  row.q=fix(row.q+Number(allocation.q||0));
  row.sourceIds.push(allocation.id);
  row.sourceKeys.push(allocation.key);
 }
 return [...groups.values()].sort((a,b)=>a.product.localeCompare(b.product,'es',{numeric:true})||a.status.localeCompare(b.status));
};
