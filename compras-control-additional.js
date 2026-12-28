// Integrar «sin existencias» con pedidos adicionales sin modificar el pedido.

const ARSLAN_PURCHASE_ORIGINAL_ADDITIONAL_ROWS=additionalPurchaseRows;
additionalPurchaseRows=function(snapshot){
 return ARSLAN_PURCHASE_ORIGINAL_ADDITIONAL_ROWS(snapshot).map(row=>{
  const availability=arslanPurchaseAvailability(snapshot,row.key);
  if(!availability)return row;
  return {...row,availability,unavailableQty:row.pending,pending:0,ready:false};
 });
};

additionalPurchaseItem=function(row){
 const id=row.key+'@'+row.dest,inputId='additional-'+encodeURIComponent(id),value=purchaseDrafts['additional:'+id]??String(row.pending).replace('.',',');
 const availability=row.availability?pill(arslanPurchaseAvailabilityLabel(row.availability),'err'):'';
 const controls=row.availability?`<div class="availability-actions"><span>${row.unavailableQty||row.qty} ${esc(row.unit)} cerrados como no disponibles para esta jornada.</span>${btn('purchase-reopen','Volver a pendientes',row.key,'small dark')}</div>`:
  row.pending>0?`<div class="additional-controls"><button type="button" class="qty-step" data-action="additional-step" data-key="${enc(id)}" data-target="-1">−</button><input id="${esc(inputId)}" data-additional-qty data-additional-key="${esc(id)}" type="text" inputmode="decimal" autocomplete="off" value="${esc(value)}" aria-label="Cantidad de compra adicional de ${esc(row.product)}"><button type="button" class="qty-step" data-action="additional-step" data-key="${enc(id)}" data-target="1">+</button>${btn('additional-buy','✓ Comprado',id,'small dark')}</div><div class="availability-actions"><span>No se ha podido comprar:</span><button type="button" class="btn small" data-action="purchase-unavailable-day" data-key="${enc(row.key)}">Sin existencias hoy</button><button type="button" class="btn small red" data-action="purchase-end-season" data-key="${enc(row.key)}">Fin de campaña</button></div>`:
  row.ready?pill('Cubierto · listo para reparto','ok'):pill('Comprado · revisa distribución de faltantes','warn');
 return `<div class="item searchable additional-item ${row.availability?'purchase-unavailable':''}" data-search="${esc(row.product+' '+destName(row.dest))}"><div class="icon-tile">${uiIcon('package',23)}</div><div class="grow"><div class="product">${esc(row.product)}</div><div class="details">${esc(destName(row.dest))} · ${esc(row.unit)} · Pedido adicional: <b>${row.qty}</b></div>${availability}${row.purchased>0?pill(row.purchased+' compra manual confirmada','ok'):''}${controls}${row.purchased>0&&!row.availability?btn('additional-undo','Deshacer compra adicional',id,'small'):''}</div></div>`;
};

// La pestaña cuenta también los adicionales cerrados como no disponibles para
// que el número y las tarjetas visibles siempre coincidan.
compras=function(){
 const all=pendingPurchases(state),additional=additionalPurchaseRows(state),subtract=new Map();
 for(const row of additional)if(row.pending>0)subtract.set(row.key,fix((subtract.get(row.key)||0)+row.pending));
 const pending=all.map(row=>({...row,remainingToBuy:fix(Math.max(0,row.remainingToBuy-(subtract.get(row.key)||0)))})).filter(row=>row.remainingToBuy>0||row.unresolved);
 const unavailable=all.filter(row=>row.availability),manualBought=all.filter(row=>row.manuallyBought>0),bought=all.filter(row=>row.manuallyBought>0||row.assignedSent>0),additionalVisible=additional.filter(row=>row.pending>0||row.purchased>0||row.availability||row.ready);
 const counts={pending:pending.length,additional:additionalVisible.length,manual:bought.length,supplier:all.filter(row=>row.supplierCovered>0).length,unavailable:unavailable.length,all:all.length};
 const filters=[['pending','Pendientes'],['additional','Pedidos adicionales'],['manual','Comprados'],['supplier','Proveedores'],['unavailable','No disponibles'],['all','Todos']];
 const other=purchaseView==='supplier'?all.filter(row=>row.supplierCovered>0):all,exportable=pendingManualPurchaseTXT(state);
 const title={pending:'Por comprar',additional:'Pedidos adicionales',manual:'Comprados y enviados',supplier:'Cubierto por proveedores',unavailable:'Sin existencias / fin de campaña',all:'Todos los productos'}[purchaseView]||'Compras';
 const list=purchaseView==='pending'?(pending.map(row=>purchaseItem(row,'pending')).join('')||'<p class="subtle">No quedan compras normales pendientes.</p>'):purchaseView==='additional'?(additionalVisible.map(additionalPurchaseItem).join('')||'<p class="subtle">Todavía no hay pedidos adicionales.</p>'):purchaseView==='manual'?(bought.map(row=>purchaseItem(row,row.manuallyBought>0?'manual':'readonly')).join('')||'<p class="subtle">No hay compras ni envíos confirmados.</p>'):purchaseView==='unavailable'?(unavailable.map(row=>purchaseItem(row,'unavailable')).join('')||'<p class="subtle">No hay productos marcados sin existencias.</p>'):(other.map(row=>purchaseItem(row,'readonly')).join('')||'<p class="subtle">Sin productos en esta vista.</p>');
 return sectionTitle('Compras manuales','Controla lo comprado, lo que falta y lo que hoy no existe, sin duplicar proveedores.')+arslanPurchaseProgressCard()+
 `<label class="shop-search">${uiIcon('search',21)}<input id="searchRows" type="search" placeholder="Buscar producto" autocomplete="off"></label>
 <div class="purchase-tabs" role="group" aria-label="Filtros de compras">${filters.map(([k,label])=>`<button type="button" class="purchase-filter ${purchaseView===k?'active':''}" data-action="purchasefilter" data-key="${k}" aria-pressed="${purchaseView===k}">${label} <span class="filter-count">${counts[k]}</span></button>`).join('')}</div>
 ${purchaseView==='additional'?'<div class="notice green"><b>Pedidos recibidos después de enviar.</b> Compra solo lo que falte para ese destino o marca la referencia como no disponible.':purchaseView==='unavailable'?'<div class="notice amber"><b>Productos cerrados sin compra.</b> «Sin existencias hoy» se libera al cambiar de jornada; «Fin de campaña» permanece hasta reabrirlo.':'<div class="notice green"><b>Compras sin duplicados.</b> Lo enviado cuenta como comprado y habilita reparto. Lo reservado sin enviar todavía no.'}</div>
 <div class="card purchases-list"><div class="sectionline"><h2>${title}</h2>${pill(counts[purchaseView]+' productos')}</div>
 ${purchaseView==='pending'?`<div class="purchase-bulk"><div class="tools">${btn('manual-copy-pending','Copiar TXT pendiente','','small')}${btn('manual-download-pending','Descargar TXT','','small')}${btn('manual-wa-pending','WhatsApp pendientes','','small green')}</div><details><summary>Acciones masivas · confirmar antes de comprar</summary><div class="tools">${btn('buyall','Marcar pendientes normales como comprados','','small dark')}</div></details><p class="subtle">${exportable?'El TXT excluye los productos marcados sin existencias.':'Todo resuelto.'}</p></div>`:''}<div class="items">${list}</div></div>
 ${purchaseView==='pending'&&manualBought.length?`<details class="card purchase-completed"><summary>✓ Comprados manualmente · ${manualBought.length} productos</summary><div class="items">${manualBought.map(row=>purchaseItem(row,'manual')).join('')}</div></details>`:''}
 ${purchaseView==='manual'&&manualBought.length?`<div class="card"><div class="tools">${btn('manual-undo-all','Deshacer solo compras manuales (si no hay reservas ni bajadas)','','small red')}</div></div>`:''}
 <div class="card surplus-card"><div class="sectionline"><div><h2>Compra de más · asignar por local</h2><p class="subtle">Solo reparte el sobrante confirmado; el pedido original no cambia.</p></div>${pill(surplus(state).length+' productos')}</div>${surplus(state).length?surplus(state).map(arslanSurplusEditor).join(''):'<p class="subtle">No hay sobrantes confirmados.</p>'}</div>`;
};

if(typeof render==='function'&&tab==='compras')render();
