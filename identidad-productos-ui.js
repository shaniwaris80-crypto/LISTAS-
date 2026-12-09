// ARSLAN LISTAS NEXT · interfaz coherente con la identidad única de producto.
// No cambia datos al cargar; solo agrupa vistas y corrige acciones por clave equivalente.

additionalPurchaseRows=function(snapshot){
 const rows=new Map(),plan=deliveryPlan(snapshot),orderedRows=totals(snapshot);
 for(const line of snapshot.orders||[]){
  if(line.kind!=='pedido-adicional'||!(Number(line.q)>0))continue;
  if(line.review&&!matchCatalog(line.product,snapshot))continue;
  const product=normalizedProductName(line.product,snapshot),unit=arslanIdentityUnit(line.unit),key=canonical(product)+'|'+unit,id=key+'@'+line.dest;
  if(!rows.has(id))rows.set(id,{key,dest:line.dest,product,unit,qty:0,sourceNames:new Set(),sourceUnits:new Set()});
  const row=rows.get(id);row.qty=fix(row.qty+Number(line.q));row.sourceNames.add(canonical(line.product));row.sourceUnits.add(canonical(line.unit||'BULTO'));
 }
 return [...rows.values()].map(row=>{
  const ordered=orderedRows.find(item=>sameProductKey(snapshot,item.key,row.key));
  const original=fix(Math.max(0,(ordered?.by?.[row.dest]||0)-row.qty));
  const allowed=plan.eligible.find(item=>sameProductKey(snapshot,item.key,row.key)&&item.dest===row.dest)?.allowed||0;
  const purchased=fix(Math.max(0,(snapshot.manual||[]).filter(item=>item.confirmed&&item.additionalDest===row.dest&&sameProductKey(snapshot,item.key,row.key)).reduce((sum,item)=>sum+(Number(item.q)||0),0)));
  return {...row,sourceNames:[...row.sourceNames],sourceUnits:[...row.sourceUnits],purchased,original,pending:fix(Math.max(0,row.qty-Math.max(purchased,Math.max(0,allowed-original)))),ready:allowed>=original+row.qty-1e-8};
 }).sort((a,b)=>a.dest.localeCompare(b.dest)||a.product.localeCompare(b.product,'es'));
};

const arslanIdentityOriginalPurchaseItem=purchaseItem;
purchaseItem=function(row,mode){
 const html=arslanIdentityOriginalPurchaseItem(row,mode);
 const grouped=(row.sourceNames?.length||0)>1||(row.sourceUnits?.length||0)>1;
 if(!grouped)return html;
 return html.replace('<div class="purchase-statuses">','<div class="purchase-statuses">'+pill('Duplicados unificados','ok'));
};

globalView=function(){
 const rows=totals(state),unassigned=unassignedProducts(state),selected=SUPPLIERS.filter(name=>name!=='COMPRA EXTERNA');
 const visible=filter==='all'?rows:
  filter==='pending'?unassigned:
  filter==='draft'?rows.filter(row=>state.allocations.some(item=>sameProductKey(state,item.key,row.key)&&item.status==='draft')):
  rows.filter(row=>state.allocations.some(item=>sameProductKey(state,item.key,row.key)&&item.status==='sent'));
 return sectionTitle('Proveedores','Envía solo las líneas pendientes; los pedidos ya enviados nunca se reenvían automáticamente.')+
 `<label class="shop-search">${uiIcon('search',21)}<input id="searchRows" type="search" placeholder="Buscar proveedor o producto" autocomplete="off"></label>
 <div class="sectionline"><h2>Mis proveedores</h2>${pill(selected.length+' proveedores')}</div>
 <div class="provider-grid">${selected.map(providerCard).join('')}</div>
 <div class="card assign-panel"><div class="sectionline"><h2>Asignar productos</h2>${pill('Global conserva todos los pedidos')}</div>
 <div class="supplier-pills">${selected.map(provider=>`<button class="btn ${supplier===provider?'on':''}" data-action="selprov" data-key="${enc(provider)}">${esc(provider)}</button>`).join('')}</div>
 <div class="tools">${btn('filter',`Sin asignar (${unassigned.length})`,'pending','small '+(filter==='pending'?'dark':''))}${btn('filter','Todos','all','small '+(filter==='all'?'dark':''))}${btn('filter','Sin enviar','draft','small')}${btn('filter','Enviados','sent','small')}</div>
 <div class="notice green identity-group-note"><b>Una sola fila por producto.</b> Plurales, orden de palabras y CAJA/SACO/BULTO se agrupan sin borrar las líneas originales. KG, manojos y unidades permanecen separados.</div>
 <div class="items assign-items">${visible.map(row=>{
  const active=state.allocations.filter(item=>sameProductKey(state,item.key,row.key)&&item.status!=='cancelled'),covered=authorizedQty(state,row.key)>0;
  const grouped=(row.sourceNames?.length||0)>1||(row.sourceUnits?.length||0)>1;
  return `<div class="item searchable ${row.unresolved?'err':''}" data-search="${esc(row.product)}"><div class="keynum">${esc(row.total)}</div><div class="grow"><div class="product">${esc(row.product)}</div><div class="details">${esc(row.unit)} · ${Object.entries(row.by).map(([dest,quantity])=>esc(destName(dest))+': '+quantity).join(' · ')}</div><div class="tools">${grouped?pill('Duplicados unificados','ok'):''}${covered?pill('Enviado o comprado','ok'):active.length?pill('Asignado sin enviar','warn'):pill('Sin asignar')}</div></div><div class="mini-actions">${row.unresolved?pill('Revisar nombre','err'):!active.length?btn('assign','+ '+esc(supplier),row.key,'small dark'):active.some(item=>item.status==='draft')?btn('unassign','Quitar borrador',row.key,'small'):''}</div></div>`;
 }).join('')||'<p class="subtle">No hay productos en este filtro.</p>'}</div></div>
 <div class="notice green"><b>¿Ha llegado un pedido nuevo después de enviar?</b> Agrégalo en Pedidos. Lo que falte se gestionará desde Compras Manuales, sin repetir WhatsApp.</div>`;
};

const arslanIdentityOriginalHandleAction=handleAction;
handleAction=async function(action,key,target,dest){
 if(action==='unassign'){
  const entries=(state.allocations||[]).filter(item=>sameProductKey(state,item.key,key)&&item.status==='draft');
  if(!entries.length)throw Error('No hay borrador que quitar');
  state.allocations=state.allocations.filter(item=>!(sameProductKey(state,item.key,key)&&item.status==='draft'));
  filter='pending';commit('Producto devuelto a Sin asignar');return;
 }
 return arslanIdentityOriginalHandleAction(action,key,target,dest);
};
