// ARSLAN LISTAS NEXT · interfaz de compras avanzadas.
// Usa los mismos datos operativos; no crea una segunda jornada ni elimina historial.

function arslanPurchaseAvailabilityLabel(record){
 if(!record)return '';
 return record.status===ARSLAN_PURCHASE_AVAILABILITY.SEASON?'FIN DE CAMPAÑA':'SIN EXISTENCIAS HOY';
}
function arslanPurchaseProgressCard(){
 const progress=arslanPurchaseProgress(state);
 return `<div class="card purchase-progress-card"><div class="sectionline"><div><h2>Progreso de compras</h2><p class="subtle">Comprado, enviado por proveedor o cerrado expresamente como no disponible.</p></div>${pill(progress.percentage+'%',progress.percentage===100?'ok':'warn')}</div>
  <div class="purchase-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress.percentage}"><span style="width:${progress.percentage}%"></span></div>
  <div class="purchase-progress-meta"><strong>${progress.complete} de ${progress.total} productos resueltos</strong><span>${progress.pending} pendientes · ${progress.unavailable} no disponibles${progress.partial?' · '+progress.partial+' parciales':''}</span></div></div>`;
}

providerCard=function(p){
 const rows=supplierLines(state,p),rejected=arslanRejectedSupplierLines(state,p),draft=rows.filter(a=>a.status==='draft'),sent=rows.filter(a=>a.status==='sent'),draftText=supplierDraftTXT(state,p);
 const status=draft.length?pill(draft.length+' pendientes','warn'):sent.length?pill('ENVIADO','ok'):rejected.length?pill(rejected.length+' no disponibles','err'):pill('Sin asignar');
 const allSearch=[...rows,...rejected];
 const activeItems=rows.map(a=>`<div class="item ${a.status==='sent'?'done':''}"><div class="keynum">${esc(a.q)}</div><div class="grow"><div class="product">${esc(display(a.product))}</div><div class="details">${pill(a.status==='sent'?'✓ Enviado':'Pendiente',a.status==='sent'?'ok':'warn')}</div></div><div class="mini-actions">${a.status==='draft'?btn('unassign','Quitar borrador',a.key,'small'):a.status==='sent'?`<button type="button" class="btn small red" data-action="supplier-reject" data-key="${enc(p+'\u0001'+a.key)}">Proveedor no lo tiene</button>`:''}</div></div>`).join('');
 const rejectedItems=rejected.map(a=>`<div class="item supplier-rejected"><div class="keynum">${esc(a.q)}</div><div class="grow"><div class="product">${esc(display(a.product))}</div><div class="details">${pill('Proveedor sin existencias','err')} · Devuelto a pendientes</div></div>${btn('supplier-rejected-purchase','Ver en Compras',a.key,'small')}</div>`).join('');
 return `<div class="card provider-card searchable" data-provider="${esc(p)}" data-search="${esc(p+' '+allSearch.map(a=>a.product).join(' '))}">
 <div class="provider-heading"><span class="icon-tile">${uiIcon('suppliers',23)}</span><div class="provider-name"><h2>${esc(p)}</h2><small>${rows.length} activos · ${sent.length} enviados${rejected.length?' · '+rejected.length+' rechazados':''}</small></div>${status}</div>
 ${rows.length?`<div class="provider-preview">${rows.slice(0,3).map(a=>`${esc(a.q)} ${esc(display(a.product))}`).join(' · ')}${rows.length>3?' · …':''}</div>`:rejected.length?'<p class="subtle">Las líneas rechazadas ya están en Compras pendientes.</p>':'<p class="subtle">Sin productos asignados.</p>'}
 <div class="tools provider-actions">${draft.length?btn('whatsapp','WhatsApp pendiente',p,'small green')+btn('copy','Copiar TXT',p,'small')+btn('provdownload','Descargar TXT',p,'small')+btn('sent','✓ Marcar enviado',p,'small dark'):''}${!draft.length&&sent.length?pill('✓ Sin líneas nuevas por enviar','ok'):''}</div>
 ${rows.length||rejected.length?`<details class="provider-details"><summary>Ver líneas y opciones</summary><div class="items">${activeItems}${rejectedItems}</div><div class="tools">${rows.length?btn('copyall','Copiar activos',p,'small')+btn('provdownloadall','Descargar activos',p,'small'):''}${sent.length?btn('reopensent','Corregir enviados',p,'small red'):''}</div>${draftText?`<pre class="copy">${esc(draftText)}</pre>`:''}</details>`:''}
 </div>`;
};

globalView=function(){
 const rows=totals(state),unassigned=unassignedProducts(state),selected=SUPPLIERS.filter(x=>x!=='COMPRA EXTERNA');
 const activeFor=row=>state.allocations.filter(a=>sameProductKey(state,a.key,row.key)&&(a.status==='draft'||a.status==='sent'));
 const visible=filter==='all'?rows:filter==='pending'?unassigned:filter==='draft'?rows.filter(r=>activeFor(r).some(a=>a.status==='draft')):rows.filter(r=>activeFor(r).some(a=>a.status==='sent'));
 return sectionTitle('Proveedores','Envía solo las líneas pendientes; si un proveedor no tiene un producto, devuélvelo a Compras con un toque.')+
 `<label class="shop-search">${uiIcon('search',21)}<input id="searchRows" type="search" placeholder="Buscar proveedor o producto" autocomplete="off"></label>
 <div class="sectionline"><h2>Mis proveedores</h2>${pill(selected.length+' proveedores')}</div>
 <div class="provider-grid">${selected.map(providerCard).join('')}</div>
 <div class="card assign-panel"><div class="sectionline"><h2>Asignar productos</h2>${pill('Global conserva todos los pedidos')}</div>
 <div class="supplier-pills">${selected.map(p=>`<button class="btn ${supplier===p?'on':''}" data-action="selprov" data-key="${enc(p)}">${esc(p)}</button>`).join('')}</div>
 <div class="tools">${btn('filter',`Sin asignar (${unassigned.length})`,'pending','small '+(filter==='pending'?'dark':''))}${btn('filter','Todos','all','small '+(filter==='all'?'dark':''))}${btn('filter','Sin enviar','draft','small')}${btn('filter','Enviados','sent','small')}</div>
 <div class="items assign-items">${visible.map(r=>{const active=activeFor(r),covered=authorizedQty(state,r.key)>0,availability=arslanPurchaseAvailability(state,r.key);return `<div class="item searchable ${r.unresolved?'err':''}" data-search="${esc(r.product)}"><div class="keynum">${esc(r.total)}</div><div class="grow"><div class="product">${esc(r.product)}</div><div class="details">${esc(r.unit)} · ${Object.entries(r.by).map(([d,n])=>esc(destName(d))+': '+n).join(' · ')}</div><div class="tools">${availability?pill(arslanPurchaseAvailabilityLabel(availability),'err'):covered?pill('Enviado o comprado','ok'):active.length?pill('Asignado sin enviar','warn'):pill('Sin asignar')}</div></div><div class="mini-actions">${r.unresolved?pill('Revisar nombre','err'):availability?btn('purchase-reopen','Volver a pendientes',r.key,'small'):!active.length?btn('assign','+ '+esc(supplier),r.key,'small dark'):active.some(a=>a.status==='draft')?btn('unassign','Quitar borrador',r.key,'small'):''}</div></div>`;}).join('')||'<p class="subtle">No hay productos en este filtro.</p>'}</div></div>
 <div class="notice green"><b>Respuesta negativa del proveedor.</b> Abre sus líneas y pulsa «Proveedor no lo tiene»; la referencia volverá a Compras pendientes sin borrar el envío histórico.</div>`;
};

purchaseItem=function(row,mode){
 const checked=mode==='manual',unavailableMode=mode==='unavailable';
 const qty=unavailableMode?row.unavailableQty:checked?row.manuallyBought:mode==='pending'?row.remainingToBuy:row.total;
 const status=row.assignedSent>0?pill(row.assignedSent+' enviado proveedor','ok'):'';
 const drafted=row.assignedDraft>0?pill(row.assignedDraft+' asignado sin enviar','warn'):'';
 const bought=row.manuallyBought>0?pill(row.manuallyBought+' comprado manual','ok'):'';
 const availability=row.availability?pill(arslanPurchaseAvailabilityLabel(row.availability),'err'):'';
 const reserved=mode==='manual'&&additionalPurchaseRows(state).some(r=>sameProductKey(state,r.key,row.key)&&r.purchased>0);
 const checkbox=(mode==='pending'||mode==='manual')&&!reserved;
 const tick=checkbox?`<button type="button" class="purchase-tick ${checked?'checked':''}" role="checkbox" aria-checked="${checked}" ${row.unresolved?'disabled':''} data-action="purchase-toggle" data-key="${enc(row.key)}" data-target="${mode}" aria-label="${checked?'Desmarcar compra manual de':'Marcar como comprado'} ${esc(row.product)}">${checked?'✓':''}</button>`:'';
 const detail=Object.entries({...Object.fromEntries(state.destinations.filter(d=>d.kind==='tienda').map(d=>[d.id,0])),...row.by}).sort((a,b)=>destName(a[0]).localeCompare(destName(b[0]),'es'));
 const destinations=detail.map(([dest,value])=>{const step=Math.abs(value%1)>1e-8?0.5:1,disabled=deliveryBusy?'disabled aria-busy="true"':'';return `<div class="breakdown-line editable-destination" data-destination="${esc(dest)}"><span class="breakdown-destination">${esc(destName(dest))}</span><div class="destination-qty-controls"><button type="button" class="destination-qty-step" data-action="destqty" data-key="${enc(row.key)}" data-dest="${enc(dest)}" data-target="${-step}" ${disabled}>−</button><strong class="destination-qty-value">${esc(value)}</strong><button type="button" class="destination-qty-step" data-action="destqty" data-key="${enc(row.key)}" data-dest="${enc(dest)}" data-target="${step}" ${disabled}>+</button></div></div>`;}).join('');
 const unavailableActions=mode==='pending'&&!row.unresolved&&row.rawRemainingToBuy>0?`<div class="availability-actions"><span>No se ha podido comprar:</span><button type="button" class="btn small" data-action="purchase-unavailable-day" data-key="${enc(row.key)}">Sin existencias hoy</button><button type="button" class="btn small red" data-action="purchase-end-season" data-key="${enc(row.key)}">Fin de campaña</button></div>`:unavailableMode?`<div class="availability-actions"><span>${row.unavailableQty} ${esc(row.unit)} cerrados como no disponibles.</span>${btn('purchase-reopen','Volver a pendientes',row.key,'small dark')}</div>`:'';
 return `<div class="item searchable purchase-item ${checked?'manual-complete':''} ${row.unresolved?'err':''} ${unavailableMode?'purchase-unavailable':''}" data-search="${esc(row.product)}" data-purchase-type="${mode}" data-product-key="${esc(row.key)}">
  ${tick}<div class="keynum">${qty}</div><div class="grow"><div class="product purchase-title">${esc(row.product)}</div>
   <div class="details">${esc(row.unit)} · Pedido total: <b>${row.total}</b> · Cubierto: <b>${fix(row.assignedSent+row.manuallyBought)}</b> · Falta comprar: <b>${row.remainingToBuy}</b>${row.unavailableQty?` · No disponible: <b>${row.unavailableQty}</b>`:''}</div>
   <div class="purchase-statuses">${status}${drafted}${bought}${availability}${row.unresolved?pill('Revisar nombre en Pedidos','err'):''}</div>
   <details class="purchase-destination-details"><summary>Ver cantidades por tienda · Ajustar + / −</summary><div class="purchase-breakdown purchase-inline"><div class="purchase-inline-label">CANTIDAD POR TIENDA · un toque para corregir</div>${destinations}<div class="breakdown-line total"><span>TOTAL GLOBAL</span><strong>${row.total} ${esc(row.unit)}</strong></div>${row.remainingToBuy>0?`<div class="breakdown-line shortage-note"><span>Sin comprar ni enviar</span><strong>${row.remainingToBuy} ${esc(row.unit)}</strong></div>`:''}</div></details>
   ${reserved?'<p class="subtle">Parte de esta compra está reservada a un destino. Corrígela desde Pedidos adicionales.</p>':''}
   ${checkbox&&!row.unresolved?purchaseQuantityEditor(row,mode):''}${unavailableActions}</div>
   ${mode==='pending'&&!row.unresolved?btn('purchase-confirm','Confirmar compra',row.key,'small dark'):''}${checked?(reserved?btn('goto-additional','Ver adicionales','','small'):btn('purchase-undo','Deshacer',row.key,'small')):''}</div>`;
};

function arslanSurplusEditor(row){
 const by=arslanSurplusAllocation(state,row.key),stores=state.destinations.filter(d=>d.kind==='tienda'),assigned=fix(Object.values(by).reduce((sum,q)=>sum+Number(q||0),0)),unassigned=fix(Math.max(0,row.extra-assigned));
 const controls=stores.map(dest=>{const value=by[dest.id]||0,step=Math.abs(row.extra%1)>1e-8?0.5:1;return `<div class="surplus-destination"><span>${esc(dest.name)}</span><div class="purchase-qty-controls"><button type="button" class="qty-step" data-action="surplus-step" data-key="${enc(row.key)}" data-target="${enc(dest.id+':'+(-step))}">−</button><input type="text" inputmode="decimal" data-surplus-qty data-surplus-key="${esc(row.key)}" data-surplus-dest="${esc(dest.id)}" value="${esc(value)}"><button type="button" class="qty-step" data-action="surplus-step" data-key="${enc(row.key)}" data-target="${enc(dest.id+':'+step)}">+</button></div></div>`;}).join('');
 return `<div class="surplus-allocation searchable" data-search="${esc(row.product)}"><div class="surplus-heading"><div class="keynum">+${row.extra}</div><div><strong>${esc(row.product)}</strong><small>${esc(row.unit)} · ${assigned} asignados · ${unassigned} sin asignar</small></div></div><div class="surplus-grid">${controls}</div><div class="tools"><button type="button" class="btn small" data-action="surplus-suggest" data-key="${enc(row.key)}">Proponer 60 / 20 / 20</button><button type="button" class="btn small dark" data-action="surplus-save" data-key="${enc(row.key)}">Guardar reparto extra</button>${assigned?`<button type="button" class="btn small red" data-action="surplus-clear" data-key="${enc(row.key)}">Quitar distribución</button>`:''}</div></div>`;
}

compras=function(){
 const all=pendingPurchases(state),additional=additionalPurchaseRows(state),subtract=new Map();
 for(const row of additional)if(row.pending>0)subtract.set(row.key,fix((subtract.get(row.key)||0)+row.pending));
 const pending=all.map(row=>({...row,remainingToBuy:fix(Math.max(0,row.remainingToBuy-(subtract.get(row.key)||0)))})).filter(row=>row.remainingToBuy>0||row.unresolved);
 const unavailable=all.filter(row=>row.availability),bought=all.filter(row=>row.manuallyBought>0);
 const counts={pending:pending.length,additional:additional.filter(row=>row.pending>0).length,manual:bought.length,supplier:all.filter(row=>row.supplierCovered>0).length,unavailable:unavailable.length,all:all.length};
 const filters=[['pending','Pendientes'],['additional','Pedidos adicionales'],['manual','Comprados'],['supplier','Proveedores'],['unavailable','No disponibles'],['all','Todos']];
 const other=purchaseView==='supplier'?all.filter(row=>row.supplierCovered>0):all,exportable=pendingManualPurchaseTXT(state);
 const title={pending:'Por comprar',additional:'Pedidos adicionales',manual:'Compras realizadas',supplier:'Cubierto por proveedores',unavailable:'Sin existencias / fin de campaña',all:'Todos los productos'}[purchaseView]||'Compras';
 const list=purchaseView==='pending'?(pending.map(row=>purchaseItem(row,'pending')).join('')||'<p class="subtle">No quedan compras normales pendientes.</p>'):purchaseView==='additional'?(additional.map(additionalPurchaseItem).join('')||'<p class="subtle">Todavía no hay pedidos adicionales.</p>'):purchaseView==='manual'?(bought.map(row=>purchaseItem(row,'manual')).join('')||'<p class="subtle">No hay compras manuales confirmadas.</p>'):purchaseView==='unavailable'?(unavailable.map(row=>purchaseItem(row,'unavailable')).join('')||'<p class="subtle">No hay productos marcados sin existencias.</p>'):(other.map(row=>purchaseItem(row,'readonly')).join('')||'<p class="subtle">Sin productos en esta vista.</p>');
 return sectionTitle('Compras manuales','Controla lo comprado, lo que falta y lo que hoy no existe, sin duplicar proveedores.')+arslanPurchaseProgressCard()+
 `<label class="shop-search">${uiIcon('search',21)}<input id="searchRows" type="search" placeholder="Buscar producto" autocomplete="off"></label>
 <div class="purchase-tabs" role="group" aria-label="Filtros de compras">${filters.map(([k,label])=>`<button type="button" class="purchase-filter ${purchaseView===k?'active':''}" data-action="purchasefilter" data-key="${k}" aria-pressed="${purchaseView===k}">${label} <span class="filter-count">${counts[k]}</span></button>`).join('')}</div>
 ${purchaseView==='additional'?'<div class="notice green"><b>Pedidos recibidos después de enviar.</b> Compra solo lo que falte para ese destino.':purchaseView==='unavailable'?'<div class="notice amber"><b>Productos cerrados sin compra.</b> «Sin existencias hoy» se libera al cambiar de jornada; «Fin de campaña» permanece hasta reabrirlo.':'<div class="notice green"><b>Compras sin duplicados.</b> Lo enviado o reservado al proveedor no se compra otra vez.'}</div>
 <div class="card purchases-list"><div class="sectionline"><h2>${title}</h2>${pill((purchaseView==='additional'?additional.filter(r=>r.pending>0).length:purchaseView==='manual'?bought.length:purchaseView==='pending'?pending.length:purchaseView==='unavailable'?unavailable.length:other.length)+' productos')}</div>
 ${purchaseView==='pending'?`<div class="purchase-bulk"><div class="tools">${btn('manual-copy-pending','Copiar TXT pendiente','','small')}${btn('manual-download-pending','Descargar TXT','','small')}${btn('manual-wa-pending','WhatsApp pendientes','','small green')}</div><details><summary>Acciones masivas · confirmar antes de comprar</summary><div class="tools">${btn('buyall','Marcar pendientes normales como comprados','','small dark')}</div></details><p class="subtle">${exportable?'El TXT excluye los productos marcados sin existencias.':'Todo resuelto.'}</p></div>`:''}<div class="items">${list}</div></div>
 ${purchaseView==='pending'&&bought.length?`<details class="card purchase-completed"><summary>✓ Comprados manualmente · ${bought.length} productos</summary><div class="items">${bought.map(row=>purchaseItem(row,'manual')).join('')}</div></details>`:''}
 ${purchaseView==='manual'&&bought.length?`<div class="card"><div class="tools">${btn('manual-undo-all','Deshacer todas (si no hay reservas ni bajadas)','','small red')}</div></div>`:''}
 <div class="card surplus-card"><div class="sectionline"><div><h2>Compra de más · asignar por local</h2><p class="subtle">Solo reparte el sobrante confirmado; el pedido original no cambia.</p></div>${pill(surplus(state).length+' productos')}</div>${surplus(state).length?surplus(state).map(arslanSurplusEditor).join(''):'<p class="subtle">No hay sobrantes confirmados.</p>'}</div>`;
};

function arslanSurplusInputs(key){
 const by={};for(const input of document.querySelectorAll('[data-surplus-qty]'))if(input.dataset.surplusKey===key){const q=Number(String(input.value).replace(',','.'));if(!Number.isFinite(q)||q<0)throw Error('Cantidad extra inválida');by[input.dataset.surplusDest]=fix(q);}return by;
}
function arslanPaintSurplusSuggestion(key,by){for(const input of document.querySelectorAll('[data-surplus-qty]'))if(input.dataset.surplusKey===key)input.value=String(by[input.dataset.surplusDest]||0).replace('.',',');}

const arslanPurchaseOriginalHandleAction=handleAction;
handleAction=async function(action,key,target,dest){
 try{
  if(action==='purchasefilter'&&key==='unavailable'){purchaseView='unavailable';render();return;}
  if(action==='purchase-unavailable-day'||action==='purchase-end-season'){
   if(CLOUD_ENABLED&&!cloudCanEdit())throw Error('La nube debe estar lista para cambiar existencias');
   const row=pendingPurchases(state).find(item=>sameProductKey(state,item.key,key));if(!row)throw Error('Producto no encontrado');
   const season=action==='purchase-end-season';
   if(!confirm(season?`¿Marcar ${row.product} como FIN DE CAMPAÑA? Permanecerá cerrado también en jornadas nuevas hasta que lo reabras.`:`¿Marcar ${row.product} como SIN EXISTENCIAS HOY? La cantidad pendiente dejará de aparecer en la lista de compra de esta jornada.`))return;
   arslanSetPurchaseAvailability(state,row.key,season?ARSLAN_PURCHASE_AVAILABILITY.SEASON:ARSLAN_PURCHASE_AVAILABILITY.DAY);
   purchaseView='unavailable';commit(season?'Producto marcado FIN DE CAMPAÑA':'Producto marcado SIN EXISTENCIAS HOY');return;
  }
  if(action==='purchase-reopen'){
   if(CLOUD_ENABLED&&!cloudCanEdit())throw Error('La nube debe estar lista para reabrir el producto');
   arslanClearPurchaseAvailability(state,key);purchaseView='pending';commit('Producto devuelto a Compras pendientes');return;
  }
  if(action==='supplier-reject'){
   if(CLOUD_ENABLED&&!cloudCanEdit())throw Error('La nube debe estar lista para corregir el proveedor');
   const split=key.indexOf('\u0001');if(split<0)throw Error('Referencia de proveedor inválida');const provider=key.slice(0,split),productKey=key.slice(split+1);
   const row=totals(state).find(item=>sameProductKey(state,item.key,productKey));
   if(!confirm(`¿Confirmas que ${provider} NO TIENE ${row?.product||productKey}? La línea enviada quedará en el historial y la cantidad volverá a Compras pendientes.`))return;
   const result=arslanRejectSupplierLine(state,provider,productKey);commit(`${result.quantity} ${row?.product||''} devueltos a Compras pendientes; ${provider} queda registrado sin existencias`);return;
  }
  if(action==='supplier-rejected-purchase'){purchaseView='pending';tab='compras';toastMessage='Referencia devuelta por proveedor: busca el producto en Pendientes';render();return;}
  if(action==='surplus-step'){
   const split=target.lastIndexOf(':'),place=target.slice(0,split),delta=Number(target.slice(split+1));
   const input=[...document.querySelectorAll('[data-surplus-qty]')].find(el=>el.dataset.surplusKey===key&&el.dataset.surplusDest===place);if(!input)throw Error('Control de sobrante no encontrado');
   const current=Number(String(input.value).replace(',','.'))||0;input.value=String(fix(Math.max(0,current+delta))).replace('.',',');return;
  }
  if(action==='surplus-suggest'){
   const row=surplus(state).find(item=>sameProductKey(state,item.key,key));if(!row)throw Error('Ya no existe ese sobrante');arslanPaintSurplusSuggestion(key,distributeSurplus(row.extra,{fractional:Math.abs(row.extra%1)>1e-8}));return;
  }
  if(action==='surplus-save'){
   if(CLOUD_ENABLED&&!cloudCanEdit())throw Error('La nube debe estar lista para distribuir sobrantes');
   const result=arslanSetSurplusAllocation(state,key,arslanSurplusInputs(key));commit(`Sobrante distribuido: ${result.assigned} asignados · ${result.unassigned} sin asignar`);return;
  }
  if(action==='surplus-clear'){
   if(CLOUD_ENABLED&&!cloudCanEdit())throw Error('La nube debe estar lista para corregir sobrantes');
   if(!confirm('¿Quitar la distribución del sobrante? No se desharán bajadas ni cargas; si existen, la operación se bloqueará al guardar otra distribución.'))return;
   arslanClearSurplusAllocation(state,key);commit('Distribución del sobrante eliminada; la compra extra sigue registrada');return;
  }
  return await arslanPurchaseOriginalHandleAction(action,key,target,dest);
 }catch(error){toastMessage='ERROR: '+(error?.message||String(error));render();}
};

// Mostrar inmediatamente los nuevos estados sin tocar la jornada.
if(typeof render==='function')render();
