// ARSLAN LISTAS NEXT · compatibilidad operativa de identidad única.
// Conserva todas las líneas y movimientos; únicamente compara claves equivalentes.

// La primera versión calculaba la distancia pero no la conservaba en el objeto
// de puntuación; por eso dos erratas cortas podían dejar la lista sin sugerencias.
arslanIdentityRelated=function(name,state,limit=5){
 const index=arslanIdentityIndex(state),raw=arslanIdentityAliasTarget(name,state),tokens=arslanIdentityTokens(raw),signature=arslanIdentitySignature(raw);
 if(!tokens.length)return [];
 const tokenSet=new Set(tokens),family=tokens[0];
 return index.entries
  .filter(entry=>arslanIdentityCompatible(tokens,entry.tokens))
  .map(entry=>{
   const overlap=entry.tokens.reduce((sum,token)=>sum+(tokenSet.has(token)?1:0),0);
   const familyMatch=entry.tokens.includes(family)?1:0;
   const distance=arslanIdentityDistance(signature,entry.signature);
   return {...entry,distance,score:distance-overlap*3-familyMatch*2,overlap};
  })
  .filter(entry=>entry.overlap>0||entry.distance<=Math.max(2,Math.ceil(signature.length*.34)))
  .sort((a,b)=>a.score-b.score||b.overlap-a.overlap||a.product.localeCompare(b.product,'es',{numeric:true}))
  .slice(0,limit).map(entry=>entry.product);
};

destinationLines=function(state,dest){
 if(!state.destinations.some(item=>item.id===dest))throw Error('Destino desconocido');
 const map=new Map();
 for(const line of (state.orders||[]).filter(item=>item.dest===dest&&Number(item.q)>0)){
  const product=normalizedProductName(line.product,state),unit=arslanIdentityUnit(line.unit),key=canonical(product)+'|'+unit;
  const old=map.get(key),unresolved=Boolean(line.review&&!matchCatalog(line.product,state));
  if(old){old.q=fix(old.q+Number(line.q));old.review ||= unresolved;}
  else map.set(key,{key,product,unit,q:fix(Number(line.q)),review:unresolved});
 }
 return [...map.values()].sort((a,b)=>a.product.localeCompare(b.product,'es',{numeric:true})||a.unit.localeCompare(b.unit,'es'));
};

assignSupplier=function(state,key,supplier,quantity){
 if(!SUPPLIERS.includes(supplier))throw Error('Proveedor desconocido');
 const row=totals(state).find(item=>sameProductKey(state,item.key,key));
 if(!row)throw Error('Producto inexistente');
 if(row.unresolved)throw Error('Revisa el nombre en rojo antes de asignar');
 const q=quantity??row.total;if(!(q>0))throw Error('Cantidad no válida');
 const active=(state.allocations||[]).filter(item=>sameProductKey(state,item.key,row.key)&&item.status!=='cancelled');
 const existing=active.find(item=>item.supplier===supplier&&item.status==='draft');
 const others=active.reduce((sum,item)=>sum+Number(item.q||0),0)-(existing?.q||0);
 if(others+q>row.total+1e-8)throw Error('La asignación supera la cantidad pedida');
 if(existing){existing.q=fix(q);existing.key=row.key;}
 else state.allocations.push({id:id('prov'),key:row.key,supplier,q:fix(q),status:'draft'});
};

quickAssign=function(state,key,supplier){
 const row=totals(state).find(item=>sameProductKey(state,item.key,key));
 if(!row)throw Error('Producto no encontrado');
 if(row.unresolved)throw Error('Revisa el nombre en rojo antes de asignar');
 if(!SUPPLIERS.includes(supplier)||supplier==='COMPRA EXTERNA')throw Error('Selecciona un proveedor válido');
 const active=(state.allocations||[]).filter(item=>sameProductKey(state,item.key,row.key)&&item.status!=='cancelled');
 if(active.some(item=>item.status==='sent'))throw Error('Ya enviado: cualquier cambio requiere una corrección explícita');
 if(active.length&&active.every(item=>item.supplier===supplier&&item.status==='draft')){
  state.allocations=state.allocations.filter(item=>!(sameProductKey(state,item.key,row.key)&&item.status==='draft'));
  return 'DESASIGNADO';
 }
 const manual=productStatus(state,row.key).manuallyBought;
 const q=fix(row.total-manual);
 if(q<=0)throw Error('Ya está comprado manualmente: no dupliques la compra al asignar un proveedor');
 state.allocations=state.allocations.filter(item=>!(sameProductKey(state,item.key,row.key)&&item.status==='draft'));
 assignSupplier(state,row.key,supplier,q);
 return 'ASIGNADO';
};
