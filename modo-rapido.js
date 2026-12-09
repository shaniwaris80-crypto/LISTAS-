// ARSLAN LISTAS NEXT · Modo rápido seguro 2026-12-09.
// Esta capa no migra, borra ni reescribe datos existentes. Construye un índice
// temporal de tareas y reutiliza las operaciones seguras ya presentes.

const ARSLAN_QUICK={
 filter:'all',limit:24,adding:false,search:'',lastUndo:null,undoTimer:null,
 backupKey:KEY+':modo-rapido-copias-v1',maxBackups:3
};

function arslanQuickDom(){return typeof document!=='undefined'&&typeof document.querySelector==='function';}
function arslanQuickNumber(value){const n=Number(String(value??'').replace(',','.'));return Number.isFinite(n)?fix(n):0;}
function arslanQuickLabelQty(value){return String(fix(value)).replace('.',',');}
function arslanQuickSafeClone(value){try{return structuredClone(value);}catch{return JSON.parse(JSON.stringify(value));}}
function arslanQuickDestText(by){
 return Object.entries(by||{}).filter(([,q])=>Number(q)>0)
  .sort((a,b)=>destName(a[0]).localeCompare(destName(b[0]),'es'))
  .map(([dest,q])=>`${destName(dest)}: ${arslanQuickLabelQty(q)}`).join(' · ');
}
function arslanQuickReadBackups(){
 try{const parsed=JSON.parse(localStorage.getItem(ARSLAN_QUICK.backupKey)||'[]');return Array.isArray(parsed)?parsed.filter(x=>x&&x.version===1&&x.payload):[];}catch{return [];}
}
function arslanQuickBackup(reason){
 try{
  const item={version:1,createdAt:new Date().toISOString(),day:state.day,reason:String(reason||'Cambio desde Modo rápido'),
   summary:{orders:(state.orders||[]).length,allocations:(state.allocations||[]).length,manual:(state.manual||[]).length,deliveries:Object.keys(state.delivery||{}).length},
   payload:arslanQuickSafeClone(state)};
  const list=[item,...arslanQuickReadBackups()].slice(0,ARSLAN_QUICK.maxBackups);
  localStorage.setItem(ARSLAN_QUICK.backupKey,JSON.stringify(list));
  return true;
 }catch{return false;}
}
function arslanQuickDownloadBackup(index){
 const item=arslanQuickReadBackups()[Number(index)];if(!item)throw Error('La copia rápida ya no está disponible');
 download(`ARSLAN_LISTAS_COPIA_RAPIDA_${item.day}_${String(item.createdAt).replace(/[:.]/g,'-')}.json`,JSON.stringify(item.payload,null,2),'application/json');
}
function arslanQuickSetUndo(value){
 ARSLAN_QUICK.lastUndo={...value,expiresAt:Date.now()+15000};
 if(ARSLAN_QUICK.undoTimer)clearTimeout(ARSLAN_QUICK.undoTimer);
 ARSLAN_QUICK.undoTimer=setTimeout(()=>{ARSLAN_QUICK.lastUndo=null;if(tab==='rapido')render();},15500);
}
function arslanQuickUndoVisible(){return ARSLAN_QUICK.lastUndo&&Date.now()<ARSLAN_QUICK.lastUndo.expiresAt;}

function arslanQuickIndex(snapshot=state){
 const totalRows=totals(snapshot),purchaseRows=pendingPurchases(snapshot),plan=deliveryPlan(snapshot);
 const additionalRows=typeof additionalPurchaseRows==='function'?additionalPurchaseRows(snapshot):[];
 const additionalPending=new Map();for(const row of additionalRows)if(row.pending>0)additionalPending.set(row.key,fix((additionalPending.get(row.key)||0)+row.pending));
 const review=(snapshot.orders||[]).filter(line=>line&&line.review&&Number(line.q)>0).map(line=>({
  kind:'review',id:line.id,key:canonical(normalizedProductName(line.product,snapshot))+'|'+(typeof arslanIdentityUnit==='function'?arslanIdentityUnit(line.unit):line.unit||'BULTO'),
  product:line.product,unit:line.unit||'BULTO',qty:Number(line.q)||0,dest:line.dest,
  title:line.product,detail:`${destName(line.dest)} · ${line.unit||'BULTO'} · ${line.q??'?'} · revisar nombre o cantidad`,priority:10
 }));
 const unassigned=unassignedProducts(snapshot).filter(row=>!row.unresolved).map(row=>({
  kind:'assign',key:row.key,product:row.product,unit:row.unit,qty:row.total,by:row.by,title:row.product,
  detail:`${row.unit} · ${arslanQuickDestText(row.by)}`,priority:20
 }));
 const supplierDrafts=SUPPLIERS.filter(name=>name!=='COMPRA EXTERNA').map(name=>{
  const lines=supplierLines(snapshot,name,false);return lines.length?{kind:'supplier',supplier:name,qty:lines.length,
   title:name,detail:`${lines.length} producto${lines.length===1?'':'s'} pendiente${lines.length===1?'':'s'} de enviar`,priority:30}:null;
 }).filter(Boolean);
 const purchases=purchaseRows.map(row=>({...row,remainingToBuy:fix(Math.max(0,row.remainingToBuy-(additionalPending.get(row.key)||0)))}))
  .filter(row=>row.remainingToBuy>1e-8&&!row.unresolved).map(row=>({
   kind:'purchase',key:row.key,product:row.product,unit:row.unit,qty:row.remainingToBuy,by:row.by,title:row.product,
   detail:`Falta comprar ${arslanQuickLabelQty(row.remainingToBuy)} ${row.unit} · ${arslanQuickDestText(row.by)}`,priority:40
  }));
 const additionalTasks=additionalRows.filter(row=>row.pending>1e-8).map(row=>({
  kind:'purchase',subtype:'additional',key:row.key,product:row.product,unit:row.unit,qty:row.pending,dest:row.dest,title:row.product,
  detail:`Pedido adicional · ${destName(row.dest)} · falta comprar ${arslanQuickLabelQty(row.pending)} ${row.unit}`,priority:35
 }));
 const deliveries=plan.eligible.filter(row=>row.remaining>1e-8).map(row=>({
  kind:'delivery',key:row.key,product:row.product,unit:row.unit,qty:row.remaining,dest:row.dest,delivered:row.delivered,allowed:row.allowed,
  title:row.product,detail:`${destName(row.dest)} · ${arslanQuickLabelQty(row.delivered)} / ${arslanQuickLabelQty(row.allowed)} ${row.unit}`,priority:50
 }));
 const incidents=[];
 for(const row of plan.needsReview||[])incidents.push({kind:'incident',subtype:'shortage',key:row.key,title:row.product,detail:'Compra insuficiente: distribuye la cantidad antes de repartir',priority:5,page:'reparto'});
 for(const row of plan.blocked||[])incidents.push({kind:'incident',subtype:'blocked',key:row.key,title:row.product,detail:'Pedido todavía sin compra ni envío confirmado',priority:6,page:'compras'});
 const duplicateVariants=typeof arslanIdentityDuplicateSummary==='function'?arslanIdentityDuplicateSummary(snapshot).filter(group=>(group.sourceNames||[]).length>1||(group.sourceUnits||[]).length>1):[];
 for(const group of duplicateVariants.slice(0,12))incidents.push({kind:'incident',subtype:'grouped',key:group.key,title:group.product,
  detail:`Agrupado de forma segura: ${(group.sourceNames||[]).join(' / ')} · ${(group.sourceUnits||[]).join(' / ')}`,priority:8,page:'pedidos'});
 if(CLOUD_ENABLED&&cloudStatus!=='sincronizado')incidents.unshift({kind:'incident',subtype:'sync',title:'Sincronización pendiente',detail:cloudMessage||cloudStatus,priority:1,page:'cuenta'});
 const rows=[...review,...unassigned,...supplierDrafts,...additionalTasks,...purchases,...deliveries,...incidents]
  .sort((a,b)=>a.priority-b.priority||String(a.title).localeCompare(String(b.title),'es',{numeric:true}));
 return {
  rows,review,unassigned,supplierDrafts,purchases,additionalTasks,deliveries,incidents,duplicateVariants,totalRows,plan,
  counts:{all:rows.length,review:review.length,assign:unassigned.length,supplier:supplierDrafts.reduce((sum,row)=>sum+row.qty,0),purchase:purchases.length+additionalTasks.length,delivery:deliveries.length,incident:incidents.length}
 };
}

function arslanQuickFilterRows(index){
 const aliases={all:null,review:'review',assign:'assign',supplier:'supplier',purchase:'purchase',delivery:'delivery',incident:'incident'};
 const kind=aliases[ARSLAN_QUICK.filter]??null;
 let rows=kind?index.rows.filter(row=>row.kind===kind):index.rows;
 const search=canonical(ARSLAN_QUICK.search);
 if(search)rows=rows.filter(row=>canonical(`${row.title||''} ${row.detail||''} ${row.supplier||''} ${row.dest?destName(row.dest):''}`).includes(search));
 return rows;
}
function arslanQuickKindLabel(kind){return ({review:'REVISAR',assign:'SIN PROVEEDOR',supplier:'SIN ENVIAR',purchase:'COMPRAR',delivery:'REPARTIR',incident:'INCIDENCIA'})[kind]||kind;}
function arslanQuickRow(row){
 const tone=row.kind==='review'||row.kind==='incident'?'err':row.kind==='delivery'?'ok':row.kind==='supplier'?'warn':'';
 let actions='';
 if(row.kind==='review')actions=`<button type="button" class="btn small dark" data-action="quick-open-order" data-key="${enc(row.dest)}">Revisar en Pedidos</button>`;
 if(row.kind==='assign')actions=`<button type="button" class="btn small green" data-action="quick-assign" data-key="${enc(row.key)}">＋ ${esc(supplier)}</button><button type="button" class="btn small" data-action="quick-open-providers">Elegir proveedor</button>`;
 if(row.kind==='supplier')actions=`<button type="button" class="btn small dark" data-action="quick-open-provider" data-key="${enc(row.supplier)}">Abrir ${esc(row.supplier)}</button>`;
 if(row.kind==='purchase')actions=row.subtype==='additional'?`<button type="button" class="btn small dark" data-action="quick-open-additional" data-key="${enc(row.dest)}">Abrir pedido adicional</button>`:`<button type="button" class="btn small green" data-action="quick-buy" data-key="${enc(row.key)}">Comprar ${esc(arslanQuickLabelQty(row.qty))}</button><button type="button" class="btn small" data-action="quick-open-purchases">Ver detalle</button>`;
 if(row.kind==='delivery'){
  const step=Math.min(1,row.qty),minus=row.delivered>0?1:0;
  actions=`<div class="quick-delivery-controls"><button type="button" class="btn small" data-action="quick-delivery" data-key="${enc(row.key)}" data-dest="${enc(row.dest)}" data-target="-1" ${minus?'':'disabled'} aria-label="Quitar una unidad bajada de ${esc(row.product)}">−</button><strong>${esc(arslanQuickLabelQty(row.delivered))} / ${esc(arslanQuickLabelQty(row.allowed))}</strong><button type="button" class="btn small green" data-action="quick-delivery" data-key="${enc(row.key)}" data-dest="${enc(row.dest)}" data-target="${step}" aria-label="Bajar una unidad de ${esc(row.product)}">＋</button></div><button type="button" class="btn small" data-action="quick-open-delivery" data-key="${enc(row.dest)}">Abrir destino</button>`;
 }
 if(row.kind==='incident')actions=`<button type="button" class="btn small ${row.subtype==='sync'?'red':'dark'}" data-action="quick-open-page" data-key="${enc(row.page||'auditoria')}">Revisar</button>`;
 return `<article class="quick-task quick-task-${row.kind}" data-search="${esc(`${row.title||''} ${row.detail||''}`)}"><div class="quick-task-main"><span class="pill ${tone}">${esc(arslanQuickKindLabel(row.kind))}</span><div class="quick-task-copy"><strong>${esc(row.title||'Tarea')}</strong><small>${esc(row.detail||'')}</small></div>${row.qty!==undefined?`<b class="quick-task-qty">${esc(arslanQuickLabelQty(row.qty))}</b>`:''}</div><div class="quick-task-actions">${actions}</div></article>`;
}
function arslanQuickAddForm(){
 if(!ARSLAN_QUICK.adding)return `<button type="button" class="btn dark quick-add-trigger" data-action="quick-add-open">＋ Añadir producto a una lista</button>`;
 const destinations=(state.destinations||[]).slice().sort((a,b)=>a.kind==='tienda'&&b.kind!=='tienda'?-1:a.kind!=='tienda'&&b.kind==='tienda'?1:a.name.localeCompare(b.name,'es'));
 return `<div class="card quick-add-card"><div class="sectionline"><h2>Añadir producto</h2>${pill('No sustituye la lista')}</div><label for="quickAddDest">Tienda o restaurante</label><select id="quickAddDest">${destinations.map(dest=>`<option value="${esc(dest.id)}">${esc(dest.name)}</option>`).join('')}</select><label for="quickAddText">Producto y cantidad</label><textarea id="quickAddText" placeholder="2 AGUACATE PRIMERA&#10;1 TOMATE RAMA"></textarea><p class="subtle">Si el producto ya existe se suma de forma segura. Si fue enviado, la nueva cantidad queda como adicional.</p><div class="tools"><button type="button" class="btn dark" data-action="quick-add-save">Guardar productos</button><button type="button" class="btn" data-action="quick-add-cancel">Cancelar</button></div></div>`;
}
function arslanQuickBackupsHTML(){
 const backups=arslanQuickReadBackups();
 return `<details class="card quick-backups"><summary><strong>Copias rápidas locales</strong> · ${backups.length}</summary><p class="subtle">Se crean antes de acciones delicadas del Modo rápido. No cambian Firebase y no se restauran automáticamente.</p><div class="items">${backups.map((item,index)=>`<div class="item"><div class="grow"><b>${esc(item.reason)}</b><div class="details">${esc(new Date(item.createdAt).toLocaleString('es-ES'))} · ${item.summary.orders} líneas</div></div><button type="button" class="btn small" data-action="quick-download-backup" data-key="${index}">Descargar</button></div>`).join('')||'<p class="subtle">Todavía no hay copias rápidas.</p>'}</div><div class="tools"><button type="button" class="btn small" data-action="quick-backup-now">Crear copia ahora</button></div></details>`;
}
function arslanQuickView(){
 const index=arslanQuickIndex(state),rows=arslanQuickFilterRows(index),visible=rows.slice(0,ARSLAN_QUICK.limit),remaining=Math.max(0,rows.length-visible.length);
 const filters=[['all','Todo'],['review','Revisar'],['assign','Proveedor'],['supplier','Enviar'],['purchase','Comprar'],['delivery','Repartir'],['incident','Incidencias']];
 const undo=arslanQuickUndoVisible()?`<div class="quick-undo" role="status"><span><b>${esc(ARSLAN_QUICK.lastUndo.label||'Última acción guardada')}</b><small>Puedes deshacerla durante unos segundos.</small></span><button type="button" class="btn small" data-action="quick-undo">Deshacer</button></div>`:'';
 return sectionTitle('Modo rápido','Solo muestra lo que requiere una acción. No duplica ni sustituye tu jornada.')+
 `<div class="quick-hero"><div><strong>${index.counts.all}</strong><span>tareas pendientes</span></div><p>Índice temporal: producto + unidad + destino. Tus líneas originales permanecen intactas.</p></div>${undo}${arslanQuickAddForm()}
 <label class="shop-search quick-search">${uiIcon('search',21)}<input id="quickSearch" type="search" value="${esc(ARSLAN_QUICK.search)}" placeholder="Buscar producto, tienda o proveedor" autocomplete="off"></label>
 <div class="quick-filters" role="group" aria-label="Filtrar tareas">${filters.map(([key,label])=>`<button type="button" class="${ARSLAN_QUICK.filter===key?'active':''}" data-action="quick-filter" data-key="${key}"><span>${esc(label)}</span><b>${esc(index.counts[key]??index.counts.incident)}</b></button>`).join('')}</div>
 <div class="quick-list">${visible.map(arslanQuickRow).join('')||'<div class="card"><p class="subtle">No hay tareas en este filtro. La jornada está al día.</p></div>'}</div>
 ${remaining?`<button type="button" class="btn quick-more" data-action="quick-more">Mostrar ${Math.min(24,remaining)} más · quedan ${remaining}</button>`:''}
 ${arslanQuickBackupsHTML()}`;
}

// Acceso visible sin reemplazar los módulos completos.
if(typeof nav==='function'){
 const arslanQuickOriginalNav=nav;
 nav=function(){
  let html=arslanQuickOriginalNav();
  const side=`<button type="button" class="${tab==='rapido'?'active':''}" data-action="goto" data-key="rapido">${uiIcon('check',19)}<span>Modo rápido</span></button>`;
  if(!html.includes('data-key="rapido"'))html=html.replace('<div class="caption">NAVEGACIÓN</div>','<div class="caption">NAVEGACIÓN</div>'+side);
  const mobile=`<button type="button" aria-label="Abrir Modo rápido" aria-current="${tab==='rapido'?'page':'false'}" class="${tab==='rapido'?'active':''}" data-action="goto" data-key="rapido">${uiIcon('check',23)}<span>Rápido</span></button>`;
  if(!html.includes('aria-label="Abrir Modo rápido"'))html=html.replace('</nav>',mobile+'</nav>');
  return html;
 };
}
if(typeof home==='function'){
 const arslanQuickOriginalHome=home;
 home=function(){
  const index=arslanQuickIndex(state);
  const launch=`<button type="button" class="quick-launch" data-action="goto" data-key="rapido"><span class="quick-launch-icon">${uiIcon('check',27)}</span><span><strong>ABRIR MODO RÁPIDO</strong><small>${index.counts.all} tareas · ${index.counts.incident} incidencias · solo pendientes</small></span><b>›</b></button>`;
  return launch+arslanQuickOriginalHome();
 };
}
if(typeof arslanPerfScreen==='function'){
 const arslanQuickOriginalPerfScreen=arslanPerfScreen;
 arslanPerfScreen=function(){return tab==='rapido'?arslanQuickView():arslanQuickOriginalPerfScreen();};
}

function arslanQuickBind(){
 if(!arslanQuickDom()||tab!=='rapido')return;
 const input=document.getElementById('quickSearch');
 if(input&&!input.dataset.quickBound){
  input.dataset.quickBound='1';
  input.addEventListener('input',()=>{
   ARSLAN_QUICK.search=input.value;
   const word=canonical(input.value);
   document.querySelectorAll('.quick-task').forEach(row=>{row.hidden=word&&!canonical(row.dataset.search||'').includes(word);});
  });
 }
}

const arslanQuickOriginalHandleAction=handleAction;
handleAction=async function(action,key,target,dest){
 try{
  if(action==='quick-filter'){ARSLAN_QUICK.filter=key||'all';ARSLAN_QUICK.limit=24;render();return;}
  if(action==='quick-more'){ARSLAN_QUICK.limit+=24;render();return;}
  if(action==='quick-add-open'){ARSLAN_QUICK.adding=true;render();setTimeout(()=>document.getElementById?.('quickAddText')?.focus?.(),0);return;}
  if(action==='quick-add-cancel'){ARSLAN_QUICK.adding=false;render();return;}
  if(action==='quick-add-save'){
   if(CLOUD_ENABLED&&!cloudCanEdit())throw Error('La nube debe estar lista para añadir productos');
   const place=document.getElementById('quickAddDest')?.value,text=document.getElementById('quickAddText')?.value||'';
   if(!place||!text.trim())throw Error('Elige un destino y escribe al menos un producto');
   arslanQuickBackup('Antes de añadir productos a '+destName(place));
   const result=typeof arslanSafeAddProductsToDestination==='function'?arslanSafeAddProductsToDestination(place,text):null;
   if(!result)throw Error('No está disponible la adición segura de productos');
   ARSLAN_QUICK.adding=false;
   commit(`Lista actualizada: ${result.merged||0} sumados · ${result.added||0} añadidos${result.additional?' · '+result.additional+' adicionales':''}`);return;
  }
  if(action==='quick-assign'){
   if(CLOUD_ENABLED&&!cloudCanEdit())throw Error('La nube debe estar lista para asignar proveedor');
   const before=arslanQuickSafeClone((state.allocations||[]).filter(item=>sameProductKey(state,item.key,key)&&item.status!=='cancelled'));
   arslanQuickBackup('Antes de asignar '+key+' a '+supplier);
   quickAssign(state,key,supplier);
   arslanQuickSetUndo({type:'allocation',key,before,label:'Producto asignado a '+supplier});
   commit('Asignado a '+supplier+' desde Modo rápido');return;
  }
  if(action==='quick-buy'){
   if(CLOUD_ENABLED&&!cloudCanEdit())throw Error('La nube debe estar lista para confirmar la compra');
   const row=pendingPurchases(state).find(item=>sameProductKey(state,item.key,key));
   if(!row||!(row.remainingToBuy>0))throw Error('Este producto ya está cubierto');
   const qty=fix(row.remainingToBuy);
   if(!confirm(`¿Confirmar compra de ${arslanQuickLabelQty(qty)} ${row.unit} de ${row.product}?`))return;
   arslanQuickBackup('Antes de comprar '+row.product);
   manualBuySafe(state,row.key,qty);
   arslanQuickSetUndo({type:'manual',key:row.key,qty,label:`Compra confirmada: ${arslanQuickLabelQty(qty)} ${row.product}`});
   commit('Compra manual confirmada desde Modo rápido');return;
  }
  if(action==='quick-delivery'){
   return await arslanQuickOriginalHandleAction('deliver-step',key,target,dest);
  }
  if(action==='quick-undo'){
   const undo=arslanQuickUndoVisible()?ARSLAN_QUICK.lastUndo:null;if(!undo)throw Error('Ya no hay una acción rápida disponible para deshacer');
   if(CLOUD_ENABLED&&!cloudCanEdit())throw Error('La nube debe estar lista para deshacer');
   if(undo.type==='allocation'){
    const sent=(state.allocations||[]).some(item=>sameProductKey(state,item.key,undo.key)&&item.status==='sent');if(sent)throw Error('El proveedor ya fue marcado enviado; no se deshará automáticamente');
    state.allocations=(state.allocations||[]).filter(item=>!sameProductKey(state,item.key,undo.key)||item.status==='cancelled');
    state.allocations.push(...arslanQuickSafeClone(undo.before||[]));
   }else if(undo.type==='manual')reverseManualPurchase(state,undo.key,undo.qty);
   else throw Error('Esta acción debe corregirse desde su módulo completo');
   ARSLAN_QUICK.lastUndo=null;if(ARSLAN_QUICK.undoTimer)clearTimeout(ARSLAN_QUICK.undoTimer);
   commit('Última acción del Modo rápido deshecha con historial');return;
  }
  if(action==='quick-open-order'){tab='pedidos';orderView='all';expandedOrderDest=key;editingDestination='';toastMessage='';render();setTimeout(()=>{const safe=typeof CSS!=='undefined'&&CSS.escape?CSS.escape(key):key;document.querySelector?.(`[data-destination="${safe}"]`)?.scrollIntoView?.({block:'start'});},0);return;}
  if(action==='quick-open-providers'){tab='global';filter='pending';toastMessage='';render();return;}
  if(action==='quick-open-provider'){supplier=key;tab='global';filter='draft';toastMessage='';render();return;}
  if(action==='quick-open-purchases'){tab='compras';purchaseView='pending';toastMessage='';render();return;}
  if(action==='quick-open-additional'){tab='compras';purchaseView='additional';toastMessage='';render();return;}
  if(action==='quick-open-delivery'){selectedDeliveryDest=key;tab='reparto';toastMessage='';render();return;}
  if(action==='quick-open-page'){tab=key||'auditoria';toastMessage='';render();return;}
  if(action==='quick-backup-now'){arslanQuickBackup('Copia manual desde Modo rápido');toastMessage='Copia rápida guardada en este dispositivo';render();return;}
  if(action==='quick-download-backup'){arslanQuickDownloadBackup(key);return;}
  return await arslanQuickOriginalHandleAction(action,key,target,dest);
 }catch(error){toastMessage='ERROR: '+(error?.message||String(error));render();}
};

const arslanQuickOriginalRender=render;
render=function(options={}){arslanQuickOriginalRender(options);if(tab==='rapido')arslanQuickBind();};

// Reaplicar navegación y tarjeta de acceso. No modifica la jornada.
if(typeof render==='function')render();
