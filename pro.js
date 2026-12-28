// ARSLAN LISTAS PRO — compatible with v5 documents and existing workspace.
// New metadata is optional and is never written simply by opening the app.
function proValidDate(value){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(String(value)))return false;
 const d=new Date(value+'T12:00:00Z');return Number.isFinite(d.valueOf())&&d.toISOString().slice(0,10)===value;
}
function proInputUnit(token){
 if(/^KG|^KILO/.test(token))return 'KG';
 if(/^CAJA/.test(token))return 'CAJA';
 if(/^SACO/.test(token))return 'SACO';
 if(/^MANOJO|^RAM/.test(token))return 'MANOJO';
 if(/^BOLSA/.test(token))return 'BOLSA';
 if(/^PAQUETE/.test(token))return 'PAQUETE';
 if(/^BANDEJA/.test(token))return 'BANDEJA';
 return 'UD';
}
function proConfig(s){return s?.proConfig&&typeof s.proConfig==='object'&&!Array.isArray(s.proConfig)?s.proConfig:{};}
function proSuppliers(s){
 const cfg=proConfig(s),custom=Array.isArray(cfg.suppliers)?cfg.suppliers:[],hidden=Array.isArray(cfg.hiddenSuppliers)?cfg.hiddenSuppliers:[];
 const active=(s?.allocations||[]).filter(a=>['draft','sent'].includes(a.status)).map(a=>a.supplier);
 return [...new Set([...SUPPLIERS.filter(x=>!hidden.includes(x)),...custom.filter(x=>!hidden.includes(x)),...active])];
}
function proSetConfig(s,patch){s.proConfig={...proConfig(s),...patch};}
function proChangeSupplier(s,name,hide=false){
 const label=String(name||'').trim().toUpperCase().replace(/\s+/g,' ');
 if(!label||label.length>70||/[\u0000-\u001f]/.test(label)||label==='COMPRA EXTERNA')throw Error('Nombre de proveedor no válido');
 const cfg=proConfig(s),suppliers=[...(Array.isArray(cfg.suppliers)?cfg.suppliers:[])],hidden=[...(Array.isArray(cfg.hiddenSuppliers)?cfg.hiddenSuppliers:[])];
 const known=proSuppliers(s).find(x=>canonical(x)===canonical(label))||suppliers.find(x=>canonical(x)===canonical(label))||SUPPLIERS.find(x=>canonical(x)===canonical(label))||label;
 if(hide&&(s.allocations||[]).some(a=>a.supplier===known&&['draft','sent'].includes(a.status)))throw Error('El proveedor tiene pedidos activos. Archívalos antes.');
 const nextHidden=hidden.filter(x=>x!==known);
 if(hide)nextHidden.push(known);else if(!SUPPLIERS.includes(known)&&!suppliers.includes(known))suppliers.push(known);
 proSetConfig(s,{suppliers,hiddenSuppliers:nextHidden});return known;
}
function proLineText(q,product,unit){
 const u=arslanIdentityUnit(unit||'BULTO');
 return u==='BULTO'?qtyLabel(q)+display(product):qtyLabel(q)+' '+u+' '+display(product);
}
combinedSupplierTXT=function(lines,s){
 const grouped=new Map();
 for(const a of lines){const key=normalizedProductKey(s,a.key),unit=key.slice(key.lastIndexOf('|')+1),product=normalizedProductName(a.product||key.split('|')[0],s),old=grouped.get(key);
  grouped.set(key,{q:fix((old?.q||0)+Number(a.q)),unit,product});}
 return [...grouped.values()].sort((a,b)=>a.product.localeCompare(b.product,'es',{numeric:true})||a.unit.localeCompare(b.unit)).map(a=>proLineText(a.q,a.product,a.unit)).join('\n');
};
destinationTXT=function(s,dest){return destinationLines(s,dest).map(row=>proLineText(row.q,row.product,row.unit)).join('\n');};
pendingManualPurchaseTXT=function(s){return pendingPurchases(s).filter(r=>r.remainingToBuy>0&&!r.unresolved).map(r=>proLineText(r.remainingToBuy,r.product,r.unit)).join('\n');};

// Preview an import on an independent snapshot. Signatures preserve row boundaries,
// quantities, destinations and units; they only block if the earlier rows still exist.
function proImportPlan(s,text,{replace=false}={}){
 const blocks=new Map(),issues=[];let dest=null;
 for(const original of String(text||'').split(/\r?\n/)){
  const line=stripWhatsAppPrefix(original);if(!line)continue;
  const header=parseHeader(line,s);
  if(header){dest=header.startsWith('UNKNOWN:')?null:header;if(!dest)issues.push('Destino no reconocido: '+header.slice(8));else if(!blocks.has(dest))blocks.set(dest,[]);continue;}
  if(!dest){issues.push('Línea sin destino: '+line);continue;}
  const parsed=parseOrderLine(line,s);if(parsed)blocks.get(dest).push(parsed);
 }
 if(!blocks.size||![...blocks.values()].some(lines=>lines.length))issues.push('No se encontró ninguna línea válida');
 if(replace&&(s.allocations.some(a=>a.status!=='cancelled')||s.manual.length||Object.keys(s.delivery||{}).length||Object.keys(s.load||{}).length||s.receipts.length))issues.push('No se pueden sustituir pedidos con operaciones de compra, carga o reparto iniciadas.');
 const parsedBlocks=[...blocks].filter(([,lines])=>lines.length).map(([dest,lines])=>({dest,lines,signature:JSON.stringify(lines.map(l=>[l.product,l.q,l.unit,l.review?canonical(l.raw):'']))}));
 const existing=new Set(s.orders.map(o=>o.id));
 const records=Array.isArray(s.proImports)?s.proImports:[];
 if(!replace){
  for(const block of parsedBlocks){
   if(records.some(r=>r.dest===block.dest&&r.signature===block.signature&&Array.isArray(r.ids)&&r.ids.some(id=>existing.has(id))))issues.push('Pedido ya importado en '+(s.destinations.find(d=>d.id===block.dest)?.name||block.dest));
  }
  // Old snapshots have no per-block import metadata. Keep their protection,
  // but permit reimport if all rows of at least one of the destinations were deleted.
  const legacy=s.importedFingerprints||[];
  if(!records.length&&legacy.includes(canonical(text))&&parsedBlocks.some(block=>s.orders.some(o=>o.dest===block.dest)))issues.push('Estas listas ya se habían pegado en esta jornada.');
 }
 return {blocks:parsedBlocks,issues,replace,count:parsedBlocks.reduce((n,b)=>n+b.lines.length,0)};
}
importBlocks=function(s,text,options={}){
 const plan=proImportPlan(s,text,options);
 if(plan.issues.length)throw Error(plan.issues.join(' · '));
 const records=Array.isArray(s.proImports)?s.proImports:[];
 for(const block of plan.blocks){
  if(plan.replace)s.orders=s.orders.filter(o=>o.dest!==block.dest);
  const added=block.lines.map(line=>({...line,dest:block.dest,...(s.allocations.some(a=>a.status==='sent')?{kind:'pedido-adicional',receivedAt:new Date().toISOString()}:{} )}));
  s.orders.push(...added);
  records.push({dest:block.dest,signature:block.signature,ids:added.map(l=>l.id)});
 }
 s.proImports=records;
 // Keep the old exact fingerprint for older clients and conflict detection.
 if(!Array.isArray(s.importedFingerprints))s.importedFingerprints=[];
 const fp=canonical(text);if(!s.importedFingerprints.includes(fp))s.importedFingerprints.push(fp);
 return {imported:plan.count,issues:[]};
};
let proPreview=null;
function proPreviewHTML(){
 if(!proPreview)return '';
 const {plan}=proPreview;
 return '<div class="card pro-preview" id="pro-preview-panel"><div class="sectionline"><h2>Vista previa del pedido</h2>'+pill(plan.count+' líneas')+'</div>'+
  (plan.issues.length?'<div class="notice red">'+plan.issues.map(esc).join(' · ')+'</div>':'<div class="notice green">Todavía no se ha guardado nada. Corrige el texto original o confirma la importación.</div>')+
  plan.blocks.map(b=>'<h3>'+esc(destName(b.dest))+'</h3><div class="pro-scroll"><table class="pro-table"><thead><tr><th>Cantidad</th><th>Producto</th><th>Unidad</th><th>Estado</th></tr></thead><tbody>'+b.lines.map(l=>'<tr><td>'+esc(l.q??'—')+'</td><td>'+esc(l.product)+'</td><td>'+esc(l.unit)+'</td><td>'+ (l.review?'⚠ Revisar':'✓ Correcto')+'</td></tr>').join('')+'</tbody></table></div>').join('')+
  '<div class="tools">'+(!plan.issues.length?btn('pro-import-confirm',plan.replace?'Confirmar sustitución':'Confirmar importación','','dark'):'')+btn('pro-preview-cancel','Volver a editar','','small')+'</div></div>';
}
const proOldPedidos=pedidos;
pedidos=function(){return proOldPedidos()+proPreviewHTML();};

// Confirmed supplier sends cover purchases and authorize distribution immediately.
// Physical receipt is optional; only an explicit closed shortage reduces coverage.
// This also applies to existing receiptRequired records without migrating data.
function proReceiptQty(s,a){return fix((s.receipts||[]).filter(r=>r.allocationId===a.id).reduce((n,r)=>n+Number(r.q||0),0));}
function proSentCovered(s,a){return a.receiptClosed===true?Math.min(a.q,proReceiptQty(s,a)):a.q;}
function proSupplierAuthorized(s,a){return proSentCovered(s,a);}
const proLegacyMarkSent=markSupplierSent;
markSupplierSent=function(s,supplier){
 const drafts=(s.allocations||[]).filter(a=>a.supplier===supplier&&a.status==='draft');
 const packet=proLegacyMarkSent(s,supplier);
 for(const a of drafts){a.receiptRequired=true;a.receiptClosed=false;}
 return packet;
};
const proLegacyProductStatus=productStatus;
productStatus=function(s,key){
 const result=proLegacyProductStatus(s,key);
 const sent=(s.allocations||[]).filter(a=>a.status==='sent'&&sameProductKey(s,a.key,key));
 const covered=fix(sent.reduce((n,a)=>n+proSentCovered(s,a),0));
 const authorized=fix(result.manuallyBought+sent.reduce((n,a)=>n+proSupplierAuthorized(s,a),0));
 return {...result,assignedSent:covered,authorized,status:authorized>0?'REPARTO_HABILITADO':sent.length?'PENDIENTE_RECEPCION':result.assignedDraft>0?'ASIGNADO_SIN_ENVIAR':'SIN_GESTIONAR',remainingToAuthorize:fix(Math.max(0,result.requested-authorized))};
};
authorizedQty=function(s,key){return productStatus(s,key).authorized;};
const proLegacyReceive=receiveSupplier;
receiveSupplier=function(s,allocationId,q){
 const a=s.allocations.find(x=>x.id===allocationId&&x.status==='sent');
 if(!a||a.receiptClosed===true)throw Error('Recepción cerrada o inexistente');
 if(!Number.isFinite(Number(q))||Number(q)<0.001||Math.abs(Number(q)-fix(q))>1e-8)throw Error('Cantidad no válida');
 proLegacyReceive(s,allocationId,Number(q));
 const last=s.receipts[s.receipts.length-1];last.createdAt=new Date().toISOString();last.actor=cloudUser?.id||'local';
};
function proAssertSupplierReduction(s,key,reduction){
 const after=fix(Math.max(0,productStatus(s,key).authorized-reduction));
 if(arslanQuantityForPaths(s,'delivery',key)>after+1e-8)throw Error('Hay mercancía ya bajada que depende del envío. Corrige primero esas bajadas.');
 if(arslanQuantityForPaths(s,'load',key)>after+1e-8)throw Error('Hay mercancía cargada que depende del envío. Corrige primero la carga.');
 const extra=Object.values(arslanSurplusAllocation(s,key)).reduce((n,q)=>n+Number(q||0),0);
 if(extra>fix(Math.max(0,after-qtyRequested(s,key)))+1e-8)throw Error('Corrige primero la distribución de sobrantes.');
}
function proCloseReception(s,allocationId){
 const a=s.allocations.find(x=>x.id===allocationId&&x.status==='sent');if(!a||a.receiptClosed)throw Error('Recepción no disponible');
 if(!a.receiptRequired)throw Error('Pedido anterior a PRO: conserva su autorización y corrígelo desde el envío original.');
 proAssertSupplierReduction(s,a.key,fix(a.q-proReceiptQty(s,a)));
 a.receiptClosed=true;a.receiptClosedAt=new Date().toISOString();a.receiptMissing=fix(a.q-proReceiptQty(s,a));return a.receiptMissing;
}
const proLegacyReopen=reopenSupplierSent;
reopenSupplierSent=function(s,supplier){
 const relevant=(s.allocations||[]).filter(a=>a.status==='sent'&&a.supplier===supplier);
 if(relevant.some(a=>proReceiptQty(s,a)>0||a.receiptClosed))throw Error('Hay recepciones registradas o cerradas. No se puede reabrir el envío.');
 return proLegacyReopen(s,supplier);
};
const proLegacyReject=arslanRejectSupplierLine;
arslanRejectSupplierLine=function(s,supplier,key,opts={}){
 const matches=(s.allocations||[]).filter(a=>a.supplier===supplier&&a.status==='sent'&&sameProductKey(s,a.key,key));
 if(matches.length&&matches.every(a=>a.receiptRequired)){
  if(matches.some(a=>proReceiptQty(s,a)>0))throw Error('Ya hay recepción parcial. Cierra la recepción en Recepción de proveedores.');
  proAssertSupplierReduction(s,key,fix(matches.reduce((n,a)=>n+proSupplierAuthorized(s,a),0)));
  for(const a of matches){a.status='rejected';a.rejectionReason=opts.reason||'SIN_EXISTENCIAS_PROVEEDOR';a.rejectedAt=new Date().toISOString();}
  return {supplier,key,quantity:fix(matches.reduce((n,a)=>n+a.q,0)),count:matches.length};
 }
 return proLegacyReject(s,supplier,key,opts);
};
function proReception(){
 const lines=(state.allocations||[]).filter(a=>a.status==='sent');
 return sectionTitle('Recepción de proveedores','Control físico opcional. Los envíos confirmados ya cuentan como comprados y habilitan el reparto. Cierra la recepción solo si confirmas un faltante real.')+
 '<div class="card"><div class="sectionline"><h2>Recepciones de hoy</h2>'+pill(lines.length+' líneas')+'</div>'+
 (lines.length?lines.map(a=>{
  const got=proReceiptQty(state,a),remaining=fix(Math.max(0,a.q-got)),name=normalizedProductName(a.key.split('|')[0],state);
  const unit=normalizedProductKey(state,a.key).split('|').pop(),legacy=!a.receiptRequired;
  return '<div class="item"><div class="grow"><div class="product">'+esc(name)+'</div><div class="details">'+esc(a.supplier)+' · '+esc(unit)+' · Recibido '+esc(got)+' / '+esc(a.q)+'</div>'+
   (legacy?pill('Envío confirmado · reparto habilitado','warn'):a.receiptClosed?pill('Recepción cerrada · faltan '+remaining,remaining?'warn':'ok'):pill(remaining?'Enviado · recepción opcional':'Recibido',remaining?'warn':'ok'))+
   (!a.receiptClosed&&remaining>0?'<div class="tools">'+btn('pro-receive','Recibir cantidad',a.id,'small dark')+(!legacy?btn('pro-receive-close','Cerrar lo recibido',a.id,'small'):'')+'</div>':'')+'</div></div>';
 }).join(''):'<p class="subtle">No hay pedidos enviados.</p>')+'</div>';
}
const proOldGlobal=globalView;
globalView=function(){return '<div class="tools">'+btn('goto','Recepción física','recepcion','dark')+btn('goto','Gestionar proveedores','configuracion','small')+'</div>'+proOldGlobal();};

// Prices: per-product records (EUR), preserve previous prices and supplier quotes.
// Percent markup and cost+amount are distinct, and sell price is never below cost.
const PRO_DEFAULT_WEIGHTS={'MACHO MADURO':22,'MACHO VERDE':22,'BANANA':20,'YUCA':18,'TOMATE RAMA':8,'TOMATE DANIELA':8,'CEBOLLA ROJA':10,'CEBOLLA NORMAL':15};
const PRO_HOOKS=['MANZANA GOLDEN 28','NARANJA ZUMO','PERA CONFERENCIA'];
function proPriceRecords(s){return Array.isArray(s.proPrices)?s.proPrices:[];}
function proPriceCalc(cost,weight,margin,{mode='amount',round99=true,hook=null}={}){
 if(!Number.isFinite(cost)||cost<0||!Number.isFinite(weight)||weight<=0||!Number.isFinite(margin)||margin<0)throw Error('Coste, peso y margen deben ser válidos');
 const base=cost/weight,target=mode==='percent'?base*(1+margin/100):base+margin;
 const proposed=round99?Math.max(.99,Math.ceil(target-.99-1e-9)+.99):Math.ceil(target*100-1e-8)/100;
 const price=hook!==null?hook:proposed;return {costPerUnit:Math.round(base*1000)/1000,proposed:Math.round(price*100)/100,belowCost:price<base-1e-8};
}
function proSavePrice(s,record){
 const product=canonical(record.product);
 if(!product||!s.catalog.some(x=>canonical(x)===product))throw Error('Selecciona un producto del diccionario');
 const cost=Number(record.cost),weight=Number(record.weight),margin=Number(record.margin),mode=record.mode==='percent'?'percent':'amount';
 const result=proPriceCalc(cost,weight,margin,{mode,hook:record.hook?0.99:null,round99:record.round99!==false});
 const supplied=record.sale===''||record.sale==null?result.proposed:Number(record.sale);
 if(!Number.isFinite(supplied)||supplied<=0)throw Error('Precio de venta inválido');
 if(supplied<cost/weight-1e-8&&!record.confirmBelow)throw Error('El precio está por debajo del coste. Confírmalo expresamente.');
 const row={id:id('precio'),product,supplier:String(record.supplier||'COMPRA EXTERNA'),cost,weight,margin,mode,unit:record.unit==='UD'?'UD':'KG',sale:Math.round(supplied*100)/100,costUnit:result.costPerUnit,day:s.day,at:new Date().toISOString(),actor:cloudUser?.id||'local'};
 const old=proPriceRecords(s).findLast?.(r=>r.product===product)??[...proPriceRecords(s)].reverse().find(r=>r.product===product);
 if(old)row.previousSale=old.sale;
 s.proPrices=[...proPriceRecords(s),row];return row;
}
function proLatestPrices(s){const latest=new Map();for(const r of proPriceRecords(s))latest.set(r.product,r);return [...latest.values()].sort((a,b)=>a.product.localeCompare(b.product,'es'));}
function proChangedPricesTXT(s){
 return proLatestPrices(s).filter(r=>r.day===s.day).map(r=>{
  const before=[...proPriceRecords(s)].reverse().find(x=>x.product===r.product&&x.day!==s.day);
  const firstToday=proPriceRecords(s).find(x=>x.product===r.product&&x.day===s.day);
  const prior=before?.sale??firstToday?.previousSale??null;
  if(prior===r.sale)return '';
  return (prior==null?'+':r.sale>prior?'↑':'↓')+' '+r.product+' '+r.sale.toFixed(2).replace('.',',')+' €/'+r.unit;
 }).filter(Boolean).join('\n');
}
function proPriceInput(id,label,value='',type='text'){return '<label class="pro-field">'+esc(label)+'<input id="'+id+'" type="'+type+'" value="'+esc(value)+'" '+(type==='number'?'step="any" min="0" inputmode="decimal"':'')+'></label>';}
function proPrices(){
 const latest=proLatestPrices(state);
 return sectionTitle('Precios y márgenes','Coste por caja, saco o pieza; calcula el precio por kilo o unidad. Cada cambio queda fechado.')+
 '<div class="card"><h2>Registrar coste y precio</h2><div class="pro-form">'+
 '<label class="pro-field">Producto<select id="pro-price-product">'+state.catalog.map(p=>'<option>'+esc(p)+'</option>').join('')+'</select></label>'+
 '<label class="pro-field">Proveedor<select id="pro-price-supplier">'+proSuppliers(state).map(p=>'<option>'+esc(p)+'</option>').join('')+'</select></label>'+
 proPriceInput('pro-price-cost','Coste total (€)','','number')+proPriceInput('pro-price-weight','Peso o piezas por bulto',1,'number')+
 '<label class="pro-field">Unidad de venta<select id="pro-price-unit"><option>KG</option><option>UD</option></select></label>'+
 proPriceInput('pro-price-margin','Margen',0.45,'number')+
 '<label class="pro-field">Tipo de margen<select id="pro-price-mode"><option value="amount">€/unidad sobre coste</option><option value="percent">% sobre coste</option></select></label>'+
 proPriceInput('pro-price-sale','Precio venta manual (opcional)','','number')+
 '</div><div class="tools"><label><input id="pro-price-round" type="checkbox" checked> Redondear a ,99</label><label><input id="pro-price-hook" type="checkbox"> Gancho 0,99 €</label></div><div class="tools">'+btn('pro-price-calc','Calcular','','small')+btn('pro-price-save','Guardar precio','','dark')+'</div><p id="pro-price-result" class="subtle" role="status"></p></div>'+
 '<div class="card"><div class="sectionline"><h2>Precios actuales</h2>'+pill(latest.length+' productos')+'</div><div class="tools">'+btn('pro-prices-txt','TXT de cambios de hoy','','small dark')+btn('pro-report-xlsx','Excel precios','prices','small')+'</div>'+
 (latest.length?'<div class="pro-scroll"><table class="pro-table"><thead><tr><th>Producto</th><th>Coste/u</th><th>Venta</th><th>Cambio</th><th>Proveedor</th></tr></thead><tbody>'+latest.map(r=>'<tr><td>'+esc(r.product)+'</td><td>'+esc(r.costUnit.toFixed(2))+'</td><td>'+esc(r.sale.toFixed(2))+' €/'+esc(r.unit)+'</td><td>'+esc(r.previousSale==null?'Nuevo':r.sale===r.previousSale?'Igual':r.sale>r.previousSale?'↑':'↓')+'</td><td>'+esc(r.supplier)+'</td></tr>').join('')+'</tbody></table></div>':'<p class="subtle">Todavía no se han registrado precios. No se inventan los precios históricos.</p>')+'</div>'+
 '<div class="card"><h2>Comparar proveedores</h2><div class="pro-scroll"><table class="pro-table"><thead><tr><th>Producto</th><th>Proveedor</th><th>Coste/u</th><th>Fecha</th></tr></thead><tbody>'+[...new Map(proPriceRecords(state).map(r=>[r.product+'|'+r.supplier+'|'+r.unit,r])).values()].sort((a,b)=>a.product.localeCompare(b.product,'es')||a.costUnit-b.costUnit).map(r=>'<tr><td>'+esc(r.product)+'</td><td>'+esc(r.supplier)+'</td><td>'+esc(r.costUnit.toFixed(2))+' €/'+esc(r.unit)+'</td><td>'+esc(r.day)+'</td></tr>').join('')+'</tbody></table></div></div>';
}
function proReadPrice(){
 const get=id=>document.getElementById(id)?.value??'';
 if(get('pro-price-cost')===''||get('pro-price-weight')===''||get('pro-price-margin')==='')throw Error('Introduce coste, peso y margen');
 return {product:get('pro-price-product'),supplier:get('pro-price-supplier'),cost:Number(get('pro-price-cost')),weight:Number(get('pro-price-weight')),unit:get('pro-price-unit'),margin:Number(get('pro-price-margin')),mode:get('pro-price-mode'),sale:get('pro-price-sale'),round99:document.getElementById('pro-price-round')?.checked,hook:document.getElementById('pro-price-hook')?.checked};
}
function proFormat(s,product){
 const records=Array.isArray(proConfig(s).formats)?proConfig(s).formats:[];
 return records.find(x=>x.product===canonical(product))||{product:canonical(product),weight:PRO_DEFAULT_WEIGHTS[canonical(product)]||1,unit:['COLIFLOR','ICEBERG','PUERROS'].includes(canonical(product))?'UD':'KG'};
}
function proSaveFormat(s,product,weight,unit){
 const name=canonical(product),w=Number(weight);
 if(!s.catalog.some(x=>canonical(x)===name)||!Number.isFinite(w)||w<=0||!['KG','UD'].includes(unit))throw Error('Formato o peso inválido');
 const formats=(Array.isArray(proConfig(s).formats)?proConfig(s).formats:[]).filter(x=>x.product!==name);
 formats.push({product:name,weight:w,unit});proSetConfig(s,{formats});
}
function proPriceDefaults(){
 const product=document.getElementById('pro-price-product')?.value;if(!product)return;
 const existing=proLatestPrices(state).find(r=>r.product===product),weight=document.getElementById('pro-price-weight'),unit=document.getElementById('pro-price-unit');
 if(weight)weight.value=String(existing?.weight??proFormat(state,product).weight);
 if(unit)unit.value=existing?.unit??proFormat(state,product).unit;
 const hook=document.getElementById('pro-price-hook');if(hook)hook.checked=PRO_HOOKS.includes(canonical(product));
}

// History, analytics, backup and audit. New fields live alongside the old schema.
function proLog(s,action,detail,operationId=null){
 const event={id:id('evt'),at:new Date().toISOString(),day:s.day,action:String(action),detail:String(detail||'').slice(0,240),actor:cloudUser?.email||cloudUser?.id||'local'};
 if(operationId)event.operationId=String(operationId);
 s.proAudit=[...(Array.isArray(s.proAudit)?s.proAudit:[]),event];
}
const proOldCommit=commit;
commit=function(message='Cambios guardados'){
 if(cloudCanEdit()){proLog(state,'CAMBIO',message);proAutoBackup(state);}
 return proOldCommit(message);
};
const proOldDeliveryMutation=applyDeliveryMutation;
applyDeliveryMutation=function(s,operation){
 if(operation.operationId&&Array.isArray(s.proAudit)&&s.proAudit.some(e=>e.operationId===operation.operationId))return {changed:false,code:'YA_CONFIRMADO'};
 const result=proOldDeliveryMutation(s,operation);
 if(result.changed)proLog(s,'REPARTO',operation.action+' '+operation.key+' '+operation.dest+' · '+result.cantidad,operation.operationId);
 return result;
};
const proOldDemandMutation=adjustDestinationDemand;
adjustDestinationDemand=function(s,key,dest,change,options){
 const result=proOldDemandMutation(s,key,dest,change,options);
 if(result.changed)proLog(s,'PEDIDO',key+' · '+dest+' · '+change);
 return result;
};
function proBackupKey(){return KEY+':pro:auto:'+ (cloudUser?.id||'local')+':'+(teamOwnerUid||cloudUser?.id||'local');}
function proBackups(){
 try{const parsed=JSON.parse(localStorage.getItem(proBackupKey())||'[]');return Array.isArray(parsed)?parsed:[];}catch{return [];}
}
function proAutoBackup(s,force=false){
 try{
  const records=proBackups(),now=Date.now();
  if(!force&&records[0]?.day===s.day&&now-records[0].at<300000)return false;
  const entry={id:id('backup'),at:now,day:s.day,data:structuredClone(s)};
  // Multiple copies, bounded. A storage error is visible rather than deleting the current copy.
  localStorage.setItem(proBackupKey(),JSON.stringify([entry,...records].slice(0,4)));
  return true;
 }catch(e){if(force)throw Error('No hay espacio para otra copia en este dispositivo. Descarga el JSON.');return false;}
}
const proOldNewDay=newDay;
newDay=function(s,newDate){
 if(!proValidDate(newDate))throw Error('Fecha inválida');
 const imports=structuredClone(s.proImports||[]),audit=structuredClone(s.proAudit||[]),fp=structuredClone(s.importedFingerprints||[]);
 const result=proOldNewDay(s,newDate),entry=s.history[s.history.length-1];
 entry.proImports=imports;entry.proAudit=audit;entry.importedFingerprints=fp;entry.destinations=structuredClone(s.destinations);
 s.proImports=[];s.proAudit=[];return result;
};
const PRO_OPERATION_FIELDS=['orders','allocations','manual','receipts','delivery','load','shortageAllocation','riderAssignments','sentMessages','importedFingerprints','purchaseAvailability','surplusAllocation','proImports','proAudit'];
function proHasActivity(s){return PRO_OPERATION_FIELDS.some(k=>!['proAudit','importedFingerprints','proImports','purchaseAvailability','riderAssignments'].includes(k)&&s[k]&&Object.keys(s[k]).length);}
function proRestoreHistory(s,index){
 const old=s.history?.[index];if(!old||!proValidDate(old.day))throw Error('Jornada no disponible');
 if(proHasActivity(s))throw Error('La jornada actual tiene actividad. Archívala antes de recuperar otra.');
 const preservedSeason=Object.fromEntries(Object.entries(s.purchaseAvailability||{}).filter(([,v])=>v?.status===ARSLAN_PURCHASE_AVAILABILITY.SEASON));
 for(const k of PRO_OPERATION_FIELDS){
  const fallback=['orders','allocations','manual','receipts','sentMessages','importedFingerprints','proImports','proAudit'].includes(k)?[]:{};
  s[k]=structuredClone(old[k]??fallback);
 }
 s.purchaseAvailability={...preservedSeason,...s.purchaseAvailability};
 // Restore archived destinations and catalog only by appending, never deleting current settings.
 for(const d of old.destinations||[])if(!s.destinations.some(x=>x.id===d.id))s.destinations.push(structuredClone(d));
 for(const o of s.orders)if(!s.destinations.some(d=>d.id===o.dest))s.destinations.push({id:o.dest,name:o.dest,kind:'restaurante'});
 s.day=old.day;proLog(s,'RECUPERACION','Jornada recuperada sin eliminar el archivo original');return s;
}
let proHistFilter='all',proHistDest='all',proHistSupplier='all',proHistRange='all';
function proHistoricSnapshots(s){
 const archives=(s.history||[]).map((h,i)=>({i,day:h.day,h})).filter(x=>proValidDate(x.day));
 return [{i:-1,day:s.day,h:s},...archives.reverse()];
}
function proHistoricRows(s,snap=s,dest='all',supplierFilter='all'){
 const rows=[];
 for(const o of snap.orders||[]){
  if(dest!=='all'&&o.dest!==dest)continue;
  if(supplierFilter!=='all'&&!(snap.allocations||[]).some(a=>a.supplier===supplierFilter&&sameProductKey(s,a.key,canonical(o.product)+'|'+(o.unit||'BULTO'))))continue;
  rows.push([snap.day,s.destinations.find(d=>d.id===o.dest)?.name||o.dest,o.product,o.q??'',o.unit||'BULTO',o.review?'REVISAR':'OK']);
 }return rows;
}
function proMatchingSnapshots(s){
 const snapshots=proHistoricSnapshots(s);
 if(proHistFilter!=='all')return snapshots.filter(x=>String(x.i)===proHistFilter);
 const seen=new Set(),all=snapshots.filter(x=>{if(seen.has(x.day))return false;seen.add(x.day);return true;});
 if(proHistRange==='all')return all;
 const today=new Date(s.day+'T12:00:00Z');
 if(proHistRange==='month')return all.filter(x=>x.day.slice(0,7)===s.day.slice(0,7));
 const start=new Date(today);start.setUTCDate(start.getUTCDate()-6);
 return all.filter(x=>x.day>=start.toISOString().slice(0,10)&&x.day<=s.day);
}
function proReportData(kind){
 if(kind==='prices')return [['PRODUCTO','PROVEEDOR','COSTE','PESO/PIEZAS','COSTE/UNIDAD','PRECIO VENTA','UNIDAD','FECHA'],...proLatestPrices(state).map(r=>[r.product,r.supplier,r.cost,r.weight,r.costUnit,r.sale,r.unit,r.day])];
 if(kind==='suppliers')return [['FECHA','PROVEEDOR','PRODUCTO','UNIDAD','ENVIADO','RECIBIDO','ESTADO'],...proMatchingSnapshots(state).flatMap(({h})=>(h.allocations||[]).filter(a=>proHistSupplier==='all'||a.supplier===proHistSupplier).map(a=>[h.day,a.supplier,a.key.split('|')[0],a.key.split('|').pop(),a.q,proReceiptQty(h,a),a.status]))];
 return [['FECHA','DESTINO','PRODUCTO','CANTIDAD','UNIDAD','ESTADO'],...proMatchingSnapshots(state).flatMap(({h})=>proHistoricRows(state,h,proHistDest,proHistSupplier))];
}
function proHistory(){
 const snaps=proHistoricSnapshots(state),matching=proMatchingSnapshots(state),rows=proReportData('orders').slice(1),quantities={};
 for(const r of rows)quantities[r[4]]=fix((quantities[r[4]]||0)+Number(r[3]||0));
 const historySuppliers=[...new Set([...proSuppliers(state),...snaps.flatMap(({h})=>(h.allocations||[]).map(a=>a.supplier))])];
 return sectionTitle('Historial y estadísticas','Consulta jornadas completas, filtra por local o proveedor y exporta los datos sin modificarlos.')+
 '<div class="card"><div class="pro-form"><label class="pro-field">Jornada<select id="pro-history-day"><option value="all">Todas</option>'+snaps.map(x=>'<option value="'+x.i+'" '+(proHistFilter===String(x.i)?'selected':'')+'>'+esc(x.day+(x.i===-1?' · actual':' · archivo '+(x.i+1)))+'</option>').join('')+'</select></label>'+
 '<label class="pro-field">Periodo<select id="pro-history-range">'+[['all','Todo'],['week','Últimos 7 días'],['month','Este mes']].map(([k,l])=>'<option value="'+k+'" '+(proHistRange===k?'selected':'')+'>'+l+'</option>').join('')+'</select></label>'+
 '<label class="pro-field">Destino<select id="pro-history-dest"><option value="all">Todos</option>'+state.destinations.map(d=>'<option value="'+esc(d.id)+'" '+(proHistDest===d.id?'selected':'')+'>'+esc(d.name)+'</option>').join('')+'</select></label>'+
 '<label class="pro-field">Proveedor<select id="pro-history-supplier"><option value="all">Todos</option>'+historySuppliers.map(p=>'<option value="'+esc(p)+'" '+(proHistSupplier===p?'selected':'')+'>'+esc(p)+'</option>').join('')+'</select></label></div>'+
 '<div class="grid"><div class="stat"><b>'+matching.length+'</b><span>Jornadas</span></div><div class="stat"><b>'+rows.length+'</b><span>Líneas</span></div></div>'+
 '<p class="subtle">'+Object.entries(quantities).map(([u,n])=>esc(qtyLabel(n)+' '+u)).join(' · ')+'</p><div class="tools">'+btn('pro-report-xlsx','Excel pedidos','orders','small dark')+btn('pro-report-xlsx','Excel proveedores','suppliers','small')+btn('pro-report-pdf','Imprimir / PDF','orders','small')+btn('pro-report-pdf','PDF proveedores','suppliers','small')+'</div>'+
 '<div class="pro-scroll"><table class="pro-table"><thead><tr><th>Fecha</th><th>Local</th><th>Producto</th><th>Cantidad</th><th>Unidad</th></tr></thead><tbody>'+rows.slice(0,200).map(r=>'<tr>'+r.slice(0,5).map(c=>'<td>'+esc(c)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'+(rows.length>200?'<p class="subtle">Vista limitada a 200 líneas; el Excel y PDF incluyen todas.</p>':'')+'</div>'+
 '<div class="card"><h2>Jornadas archivadas</h2>'+snaps.filter(x=>x.i>=0).map(x=>'<div class="item"><div class="grow"><b>'+esc(x.day)+'</b><div class="details">'+(x.h.orders||[]).length+' líneas · '+(x.h.sentMessages||[]).length+' envíos</div></div>'+btn('pro-history-download','JSON',String(x.i),'small')+btn('pro-history-restore','Recuperar',String(x.i),'small')+'</div>').join('')+'</div>'+
 '<div class="card"><h2>Registro de operaciones</h2><p class="subtle">Las acciones realizadas desde PRO muestran la cuenta que las registró. No se inventan movimientos anteriores.</p>'+matching.flatMap(({h})=>h.proAudit||[]).sort((a,b)=>String(b.at).localeCompare(String(a.at))).slice(0,150).map(a=>'<div class="item"><div class="grow"><b>'+esc(a.action)+' · '+esc(a.detail)+'</b><div class="details">'+esc(a.actor)+' · '+esc(a.at)+'</div></div></div>').join('')+'</div>';
}

// Standalone valid XLSX (uncompressed OOXML ZIP; no external CDN or dependency).
function proXml(s){return String(s??'').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[x]));}
function proZip(files){
 const encoder=new TextEncoder(),parts=[],central=[];let offset=0;
 const crc=bytes=>{let c=0xffffffff;for(const b of bytes){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;};
 const buf=(size)=>{const a=new Uint8Array(size);return [a,new DataView(a.buffer)];};
 for(const [filename,content] of Object.entries(files)){
  const name=encoder.encode(filename),data=encoder.encode(content),sum=crc(data),[lh,lv]=buf(30),[ch,cv]=buf(46);
  lv.setUint32(0,0x04034b50,true);lv.setUint16(4,20,true);lv.setUint16(6,0x800,true);lv.setUint32(14,sum,true);lv.setUint32(18,data.length,true);lv.setUint32(22,data.length,true);lv.setUint16(26,name.length,true);
  cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x800,true);cv.setUint32(16,sum,true);cv.setUint32(20,data.length,true);cv.setUint32(24,data.length,true);cv.setUint16(28,name.length,true);cv.setUint32(42,offset,true);
  parts.push(lh,name,data);central.push(ch,name);offset+=lh.length+name.length+data.length;
 }
 const [end,ev]=buf(22);ev.setUint32(0,0x06054b50,true);ev.setUint16(8,Object.keys(files).length,true);ev.setUint16(10,Object.keys(files).length,true);ev.setUint32(12,central.reduce((n,a)=>n+a.length,0),true);ev.setUint32(16,offset,true);
 return new Blob([...parts,...central,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
function proXlsx(rows){
 const col=i=>{let n=i+1,c='';while(n){n--;c=String.fromCharCode(65+n%26)+c;n=Math.floor(n/26);}return c;};
 const sheet='<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+rows.map((r,i)=>'<row r="'+(i+1)+'">'+r.map((v,j)=>typeof v==='number'&&Number.isFinite(v)?'<c r="'+col(j)+(i+1)+'"><v>'+v+'</v></c>':'<c r="'+col(j)+(i+1)+'" t="inlineStr"><is><t xml:space="preserve">'+proXml(v)+'</t></is></c>').join('')+'</row>').join('')+'</sheetData></worksheet>';
 return proZip({
  '[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
  '_rels/.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
  'xl/workbook.xml':'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="ARSLAN LISTAS" sheetId="1" r:id="rId1"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
  'xl/worksheets/sheet1.xml':sheet
 });
}
function proPrintReport(kind,rows){
 const w=window.open('','_blank');if(!w)throw Error('Permite ventanas emergentes para imprimir el PDF');
 w.document.write('<!doctype html><html lang="es"><meta charset="utf-8"><title>Informe ARSLAN LISTAS</title><style>@page{size:A4 landscape;margin:12mm}body{font:12px system-ui;color:#111}h1{font-size:21px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #bbb;padding:6px;text-align:left}th{background:#e8f4eb}thead{display:table-header-group}tr{break-inside:avoid}button{margin:10px 0}@media print{button{display:none}}</style><h1>ARSLAN LISTAS PRO · '+esc(kind==='suppliers'?'Proveedores':'Pedidos')+'</h1><p>'+esc(state.day)+'</p><button onclick="window.print()">Imprimir / Guardar PDF</button><table><thead><tr>'+rows[0].map(v=>'<th>'+esc(v)+'</th>').join('')+'</tr></thead><tbody>'+rows.slice(1).map(r=>'<tr>'+r.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></html>');w.document.close();w.opener=null;
}

// Settings and dashboard.
function proSettings(){
 return sectionTitle('Configuración y copias','Gestiona proveedores, diccionario y respaldos sin tocar las listas ya guardadas.')+
 '<div class="card"><h2>Proveedores</h2><div class="tools">'+btn('pro-supplier-add','Añadir / reactivar proveedor','','dark')+'</div>'+proSuppliers(state).filter(x=>x!=='COMPRA EXTERNA').map(p=>'<div class="item"><b class="grow">'+esc(p)+'</b>'+btn('pro-supplier-hide','Archivar',p,'small')+'</div>').join('')+'</div>'+
 '<div class="card"><h2>Diccionario de productos</h2><div class="tools">'+btn('pro-catalog-add','Añadir producto','','dark')+'</div><label class="pro-field">Buscar<input type="search" id="pro-catalog-search" placeholder="Producto"></label><div class="pro-catalog-list">'+state.catalog.map(p=>'<div class="pro-catalog-row" data-catalog="'+esc(canonical(p))+'"><b>'+esc(p)+'</b><span>'+esc(proFormat(state,p).weight+' '+proFormat(state,p).unit+'/bulto')+'</span>'+btn('pro-format-edit','Formato',p,'small')+'</div>').join('')+'</div></div>'+
 '<div class="card"><h2>Copias automáticas en este dispositivo</h2><p class="subtle">Una copia como máximo cada 5 minutos de trabajo, hasta cuatro versiones. Descarga un JSON fuera de este dispositivo para mayor seguridad.</p><div class="tools">'+btn('pro-backup-now','Guardar copia local','','dark')+btn('export','Descargar jornada JSON','','small')+'</div>'+proBackups().map(b=>'<div class="item"><b class="grow">'+esc(b.day+' · '+new Date(b.at).toLocaleString('es-ES'))+'</b>'+btn('pro-backup-download','JSON',b.id,'small')+'</div>').join('')+'</div>'+
 '<div class="card"><h2>Instalar en el móvil</h2><p class="subtle">iPhone: Safari → Compartir → Añadir a pantalla de inicio. Android: Chrome → menú → Instalar aplicación. La sincronización necesita conexión.</p></div>';
}
const proOldHome=home;
home=function(){
 const progress=arslanPurchaseProgress(state),plan=deliveryPlan(state),rows=pendingPurchases(state),waiting=(state.allocations||[]).filter(a=>a.status==='sent'&&a.receiptRequired&&!a.receiptClosed&&proReceiptQty(state,a)<a.q).length;
 return '<div class="card pro-dashboard"><h2>Control de la jornada</h2><div class="pro-kpis">'+[['Productos',totals(state).length],['Resueltos',progress.complete],['Por comprar',rows.filter(r=>r.remainingToBuy>0).length],['Sin existencias',progress.unavailable],['Por recibir',waiting],['Revisar',state.orders.filter(r=>r.review).length]].map(([label,n])=>'<div><b>'+n+'</b><span>'+label+'</span></div>').join('')+'</div><div class="sectionline"><b>Gestión de compras</b><strong>'+progress.percentage+'%</strong></div><div class="purchase-progress-track" role="progressbar" aria-label="Gestión de compras" aria-valuenow="'+progress.percentage+'" aria-valuemin="0" aria-valuemax="100"><span style="width:'+progress.percentage+'%"></span></div><h3>Reparto por destino</h3>'+state.destinations.filter(d=>d.kind==='tienda'||state.orders.some(o=>o.dest===d.id)).map(d=>{const p=deliveryProgress(state,d.id);return '<div class="sectionline"><b>'+esc(d.name)+'</b><span>'+p.completos+'/'+p.total+' productos</span></div><div class="purchase-progress-track"><span style="width:'+p.porcentaje+'%"></span></div>';}).join('')+'<div class="tools">'+btn('goto','Recepción','recepcion','small dark')+btn('goto','Precios','precios','small')+btn('goto','Historial','historial','small')+btn('goto','Configuración','configuracion','small')+'</div></div>'+proOldHome();
};
const proOldMas=mas;
mas=function(){return proOldMas()+'<div class="card"><h2>Herramientas PRO</h2><div class="tools">'+btn('goto','Recepción de proveedor','recepcion','dark')+btn('goto','Precios y márgenes','precios','small')+btn('goto','Historial e informes','historial','small')+btn('goto','Configuración','configuracion','small')+'</div></div>';};

let proUndo=null,proInAction=false;
function proUndoComparable(s){const c=structuredClone(s);delete c.proAudit;return JSON.stringify(c);}
const proOldAction=handleAction;
handleAction=async function(action,key,target,dest){
 try{
  const editing=['pro-import-confirm','pro-supplier-add','pro-supplier-hide','pro-catalog-add','pro-format-edit','pro-receive','pro-receive-close','pro-price-save','pro-history-restore','pro-undo'].includes(action);
  if(editing&&!cloudCanEdit())throw Error('Espera a que tu cuenta y la sincronización estén listas.');
  if(action==='pro-preview'||action==='pro-preview-replace'){
   const raw=document.getElementById('paste')?.value||'';proPreview={raw,day:state.day,replace:action==='pro-preview-replace',plan:proImportPlan(structuredClone(state),raw,{replace:action==='pro-preview-replace'})};render();document.getElementById('pro-preview-panel')?.scrollIntoView?.({block:'start'});return;
  }
  if(action==='pro-preview-cancel'){proPreview=null;render();return;}
  if(action==='pro-import-confirm'){
   if(!proPreview||proPreview.day!==state.day)throw Error('La jornada ha cambiado. Prepara otra vista previa');
   const raw=document.getElementById('paste')?.value||proPreview.raw;
   if(raw!==proPreview.raw)throw Error('El texto cambió. Vuelve a revisar la vista previa.');
   const before=structuredClone(state);
   if(proPreview.replace&&!confirm('¿Sustituir las listas incluidas, sin compras o reparto iniciados?'))return;
   const result=importBlocks(state,raw,{replace:proPreview.replace});
   proPreview=null;const paste=document.getElementById('paste');if(paste)paste.value='';commit('Importadas '+result.imported+' líneas');proUndo={before,after:proUndoComparable(state),day:state.day,scope:proBackupKey()};proPaintUndo();return;
  }
  if(action==='pro-supplier-add'){const value=prompt('Nombre del proveedor (reutiliza un nombre existente para reactivarlo):');if(value===null)return;const p=proChangeSupplier(state,value);commit('Proveedor activado: '+p);return;}
  if(action==='pro-supplier-hide'){if(!confirm('¿Archivar '+key+'? Su historial permanece.'))return;proChangeSupplier(state,key,true);if(supplier===key)supplier=proSuppliers(state).find(p=>p!=='COMPRA EXTERNA')||'ESMO';commit('Proveedor archivado: '+key);return;}
  if(action==='pro-catalog-add'){const value=prompt('Nombre completo y variedad del producto:');if(value===null)return;const name=canonical(value);if(!name||name.length>100)throw Error('Nombre no válido');const existing=arslanIdentityResolve(name,state,{allowTypo:false});if(existing)throw Error('Ya existe '+existing);state.catalog.push(name);state.catalog.sort((a,b)=>a.localeCompare(b,'es'));arslanIdentityInvalidate(state);commit('Producto añadido al diccionario: '+name);return;}
  if(action==='pro-format-edit'){const format=proFormat(state,key),w=prompt('Peso en kg o piezas por bulto:',String(format.weight));if(w===null)return;const u=prompt('Unidad de venta: KG o UD',format.unit);if(u===null)return;proSaveFormat(state,key,num(w),canonical(u));commit('Formato actualizado: '+key);return;}
  if(action==='pro-receive'){const a=state.allocations.find(x=>x.id===key);if(!a)throw Error('Envío no encontrado');const v=prompt('Cantidad realmente recibida (máximo '+fix(a.q-proReceiptQty(state,a))+'):',String(fix(a.q-proReceiptQty(state,a))));if(v===null)return;receiveSupplier(state,key,num(v));commit('Recepción registrada de '+a.supplier+' · '+a.key);return;}
  if(action==='pro-receive-close'){if(!confirm('¿Cerrar esta recepción? Solo la mercancía recibida se mantiene cubierta; lo que falta vuelve a compras.'))return;const missing=proCloseReception(state,key);commit('Recepción cerrada · '+missing+' devueltos a compras');return;}
  if(action==='pro-price-calc'||action==='pro-price-save'){
   const r=proReadPrice(),calc=proPriceCalc(r.cost,r.weight,r.margin,{mode:r.mode,hook:r.hook?0.99:null,round99:r.round99});
   const result=document.getElementById('pro-price-result');if(result)result.textContent='Coste '+calc.costPerUnit.toFixed(3)+' €/unidad · Venta propuesta '+calc.proposed.toFixed(2)+' €'+(calc.belowCost?' · Por debajo del coste':'');
   if(action==='pro-price-calc')return;
   const sale=r.sale===''?calc.proposed:Number(r.sale);if(sale<r.cost/r.weight-1e-8){if(!confirm('El precio elegido está por debajo del coste. ¿Confirmar gancho o pérdida?'))return;r.confirmBelow=true;}
   const saved=proSavePrice(state,r);commit('Precio guardado: '+saved.product+' · '+saved.sale.toFixed(2)+' €');return;
  }
  if(action==='pro-prices-txt'){const t=proChangedPricesTXT(state);if(!t)throw Error('No hay cambios de precio hoy');download('PRECIOS_CAMBIOS_'+state.day+'.txt',t);return;}
  if(action==='pro-report-xlsx'){const rows=proReportData(key);download('ARSLAN_'+key+'_'+state.day+'.xlsx',proXlsx(rows),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');return;}
  if(action==='pro-report-pdf'){proPrintReport(key,proReportData(key));return;}
  if(action==='pro-history-download'){const h=state.history[Number(key)];if(!h)throw Error('Jornada inexistente');download('JORNADA_'+h.day+'.json',JSON.stringify(h,null,2),'application/json');return;}
  if(action==='pro-history-restore'){if(proHasActivity(state))throw Error('Archiva la jornada actual antes de recuperar una anterior.');if(!confirm('¿Recuperar la jornada archivada? La copia histórica quedará intacta.'))return;download('ANTES_RECUPERAR_'+state.day+'.json',JSON.stringify(state,null,2),'application/json');proRestoreHistory(state,Number(key));commit('Jornada recuperada');return;}
  if(action==='pro-backup-now'){proAutoBackup(state,true);toastMessage='Copia local guardada';render();return;}
  if(action==='pro-backup-download'){const b=proBackups().find(x=>x.id===key);if(!b)throw Error('Copia no encontrada');download('ARSLAN_COPIA_'+b.day+'.json',JSON.stringify(b.data,null,2),'application/json');return;}
  if(action==='pro-undo'){
   if(!proUndo||proUndo.scope!==proBackupKey()||proUndo.day!==state.day||proUndo.after!==proUndoComparable(state))throw Error('La jornada ha cambiado; no se puede deshacer sin pisar cambios posteriores. Utiliza la corrección específica.');
   if(!confirm('¿Deshacer la última edición segura?'))return;
   const audit=state.proAudit;state=structuredClone(proUndo.before);state.proAudit=audit;proUndo=null;commit('Última edición deshecha');return;
  }
  if(['team-join','cloud-logout','clearday','newday'].includes(action)&&ARSLAN_FAST_DELIVERY.queue?.length)throw Error('Hay bajadas pendientes de confirmar. Reintenta la sincronización primero.');
  const undoable=['assign','unassign','destadd','quick-add-save','suggest','create','qty','editname','destqty'].includes(action)&&cloudCanEdit();
  const canUndo=undoable&&Object.keys(state.delivery||{}).length===0&&Object.keys(state.load||{}).length===0&&state.manual.length===0&&state.allocations.every(a=>a.status==='draft'||a.status==='cancelled');
  const before=canUndo?structuredClone(state):null;
  await proOldAction(action,key,target,dest);
  if(before&&before.day===state.day&&proUndoComparable(before)!==proUndoComparable(state)&&!toastMessage.startsWith('ERROR')){
   // Never snapshot-undo a change after final purchases, loads or deliveries.
   const safe=Object.keys(before.delivery||{}).length===0&&Object.keys(before.load||{}).length===0&&before.manual.length===0&&before.allocations.every(a=>a.status==='draft'||a.status==='cancelled');
   if(safe){proUndo={before,after:proUndoComparable(state),day:state.day,scope:proBackupKey()};proPaintUndo();}
  }
 }catch(e){toastMessage='ERROR: '+(e?.message||String(e));render();}
};
function proPaintUndo(){
 const undo=document.getElementById?.('pro-undo-bar');if(undo)undo.remove?.();
 if(['inicio','mas'].includes(tab)&&proUndo&&proUndo.scope===proBackupKey()&&proUndo.day===state.day&&cloudCanEdit()&&proUndo.after===proUndoComparable(state)){
  const main=document.querySelector?.('.shell main');if(main&&document.createElement){const bar=document.createElement('div');bar.id='pro-undo-bar';bar.className='notice amber pro-undo-toast';bar.innerHTML='Última edición disponible para deshacer. '+btn('pro-undo','Deshacer','','small');main.prepend(bar);}
 }
}
// Keep the same visible row after local actions AND incoming remote updates.
let proRenderedTab=null;
function proViewIdentity(el){
 if(!el)return '';
 if(el.id)return 'id:'+el.id;
 const d=el.dataset||{};
 if(d.productKey)return 'product:'+d.productKey+'|'+(d.purchaseType||'');
 if(d.deliveryKey)return 'delivery:'+d.deliveryKey+'|'+(d.deliveryDest||d.dest||'');
 if(d.search)return 'search:'+d.search+'|'+(d.dest||'');
 if(d.destination)return 'destination:'+d.destination;
 if(d.provider)return 'provider:'+d.provider;
 if(el.matches?.('.item')){const c=el.querySelector('[data-key][data-dest]');if(c)return 'line:'+c.dataset.key+'|'+c.dataset.dest;}
 if(d.action&&d.key)return 'action:'+d.action+'|'+d.key+'|'+(d.dest||'');
 return '';
}
const PRO_SCROLL_ROWS='[data-product-key],[data-delivery-key],.delivery-pending .item,.delivery-completed .item,[data-search],[data-destination],[data-provider]';
function proDetailsIdentity(el,i){const parent=el.closest('[data-product-key],[data-provider],[data-destination],[data-search]');return proViewIdentity(el)||((parent?proViewIdentity(parent):String(i))+'|'+el.className);}
function proCaptureViewport(){
 if(typeof window==='undefined'||typeof document.elementsFromPoint!=='function'||proRenderedTab!==tab||tab==='global')return null;
 const main=document.querySelector('.shell main');
 if(!main)return null;
 const top=window.scrollY;
 const rows=[];
 if(top>2){
  // Sample visible rows only: avoid measuring the entire list on every touch.
  for(const y of [125,210,320,430,540]){
   if(y>=window.innerHeight-65)continue;
   for(const hit of document.elementsFromPoint(Math.min(window.innerWidth-20,Math.round(window.innerWidth*.55)),y)){
    const row=hit.closest?.('[data-product-key]')||hit.closest?.(PRO_SCROLL_ROWS);
    const key=proViewIdentity(row);
    if(key&&!rows.some(x=>x.key===key)){rows.push({key,top:row.getBoundingClientRect().top});break;}
   }
  }
 }
 const details=new Set([...main.querySelectorAll('details')].flatMap((el,i)=>el.open?[proDetailsIdentity(el,i)]:[]));
 const search=document.getElementById('searchRows')||document.getElementById('pro-catalog-search');
 const active=search&&document.activeElement===search;
 return {top,left:window.scrollX,rows,details,search:search?{id:search.id,value:search.value,active,start:active?search.selectionStart:null,end:active?search.selectionEnd:null}:null};
}
function proRestoreViewport(view){
 if(!view)return;
 const main=document.querySelector('.shell main');if(!main)return;
 if(view.search){
  const search=document.getElementById(view.search.id);
  if(search){
   search.value=view.search.value;
   const word=canonical(search.value);
   const catalog=search.id==='pro-catalog-search';
   for(const el of main.querySelectorAll(catalog?'.pro-catalog-row':'.searchable'))el.hidden=!canonical(catalog?el.dataset.catalog:el.dataset.search).includes(word);
   if(view.search.active){try{search.focus({preventScroll:true});search.setSelectionRange(view.search.start,view.search.end);}catch{}}
  }
 }
 for(const [i,el] of [...main.querySelectorAll('details')].entries()){
  if(view.details.has(proDetailsIdentity(el,i)))el.open=true;
 }
 let top=view.top;
 if(view.rows.length){
  const pool=main.querySelectorAll(PRO_SCROLL_ROWS);
  for(const saved of view.rows){
   const el=[...pool].find(e=>proViewIdentity(e)===saved.key);
   if(el&&el.getClientRects().length){top=window.scrollY+el.getBoundingClientRect().top-saved.top;break;}
  }
 }
 // The browser safely clamps when the list shrinks at the very end.
 window.scrollTo(view.left,Math.max(0,top));
}
const proOldRender=render;
render=function(options={}){
 const provider=proRenderedTab===tab&&tab==='global'?captureProviderViewport(Boolean(options?.resetProviderScroll)):null;
 const view=proCaptureViewport();proOldRender(options);proPaintUndo();proRestoreViewport(view);
 if(provider)restoreProviderViewport(provider);proRenderedTab=tab;
};
document.addEventListener('change',e=>{
 const id=e.target?.id;
 if(id==='pro-price-product'){proPriceDefaults();return;}
 if(id==='pro-history-day'){proHistFilter=e.target.value;render();}
 if(id==='pro-history-range'){proHistRange=e.target.value;render();}
 if(id==='pro-history-dest'){proHistDest=e.target.value;render();}
 if(id==='pro-history-supplier'){proHistSupplier=e.target.value;render();}
});
document.addEventListener('input',e=>{if(e.target?.id==='pro-catalog-search'){const query=canonical(e.target.value);document.querySelectorAll('.pro-catalog-row').forEach(el=>el.hidden=!el.dataset.catalog.includes(query));}});
if(typeof window!=='undefined'&&window.location&&CLOUD_ENABLED&&navigator.serviceWorker&&window.location.protocol==='https:')navigator.serviceWorker.register('./sw.js').catch(()=>{});
if(typeof render==='function')render();


// Append-only metadata is merged separately; original conflict engine keeps its
// protections for orders, deliveries, changes of day and physical quantities.
const proOldMerge=mergeStates;
mergeStates=function(base,local,remote){
 if(base?.day!==local?.day||base?.day!==remote?.day)return proOldMerge(base,local,remote);
 const fields=['proImports','proAudit','proPrices','proAssignmentReviews'],B={...base},L={...local},R={...remote},extra={};
 for(const field of fields){
  const b=Array.isArray(B[field])?B[field]:[],l=Array.isArray(L[field])?L[field]:[],r=Array.isArray(R[field])?R[field]:[];
  if(!arslanConflictAppendOnly(b,l)||!arslanConflictAppendOnly(b,r))return proOldMerge(base,local,remote);
  if(field==='proPrices'){
   const left=new Set(l.slice(b.length).map(x=>x.product)),right=new Set(r.slice(b.length).map(x=>x.product));
   if([...left].some(x=>right.has(x)))return {ok:false,reason:'El mismo precio cambió en dos dispositivos',path:'precios'};
  }
  extra[field]=arslanConflictUniqueHistory(b,l,r);
  delete B[field];delete L[field];delete R[field];
 }
 const result=proOldMerge(B,L,R);if(result.ok)for(const field of fields)if(extra[field].length||field in base||field in local||field in remote)result.value[field]=extra[field];
 return result;
};
// New queue entries are durable across an app close and scoped to the exact
// authenticated account and workspace. Never take entries from another team.
const proSessionQueueSave=arslanFastDeliverySave;
let proPersistedQueueIds=new Set(),proQueueScope='';
function proQueuePrefix(){return cloudUser?KEY+':pro:queue:'+cloudUser.id+':'+(teamOwnerUid||cloudUser.id)+':':'';}
function proLoadDurableQueue(){
 const prefix=proQueuePrefix();if(!prefix)return;
 proQueueScope=prefix;proPersistedQueueIds=new Set();
 const byId=new Map();
 for(const entry of ARSLAN_FAST_DELIVERY.queue||[])if(entry.userId===cloudUser.id&&entry.ownerId===(teamOwnerUid||cloudUser.id)&&entry.id)byId.set(entry.id,entry);
 try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(!k?.startsWith(prefix))continue;const entry=JSON.parse(localStorage.getItem(k)||'null');if(entry?.id&&entry.userId===cloudUser.id&&entry.ownerId===(teamOwnerUid||cloudUser.id)){byId.set(entry.id,entry);proPersistedQueueIds.add(entry.id);}}}catch{}
 ARSLAN_FAST_DELIVERY.queue=[...byId.values()].sort((a,b)=>a.createdAt-b.createdAt);
 arslanFastDeliverySave();arslanFastDeliveryRebuildOptimistic();
}
arslanFastDeliverySave=function(){
 proSessionQueueSave();
 const prefix=proQueuePrefix();if(!prefix)return;
 if(proQueueScope!==prefix){proQueueScope=prefix;proPersistedQueueIds=new Set();}
 const ids=new Set();
 try{
  for(const entry of ARSLAN_FAST_DELIVERY.queue||[]){if(entry.userId!==cloudUser.id||entry.ownerId!==(teamOwnerUid||cloudUser.id)||!entry.id)continue;localStorage.setItem(prefix+entry.id,JSON.stringify(entry));ids.add(entry.id);}
  for(const old of proPersistedQueueIds)if(!ids.has(old))localStorage.removeItem(prefix+old);
  proPersistedQueueIds=ids;
 }catch(e){ARSLAN_FAST_DELIVERY.lastError='El almacenamiento del dispositivo está lleno. No cierres esta aplicación hasta confirmar el reparto.';}
};
const proOldBeginUser=beginCloudUser;
beginCloudUser=async function(user){
 await proOldBeginUser(user);
 if(cloudUser&&cloudEngine?.revision!==null&&cloudEngine?.base){
  try{
   const marker=proBackupKey()+':upgrade-v1';
   if(!localStorage.getItem(marker)){
    // Confirmed remote document, not a local working copy. No Firebase writes.
    const source=structuredClone(cloudEngine.base);
    if(proAutoBackup(source,true))localStorage.setItem(marker,String(cloudEngine.revision));
   }
  }catch(e){cloudMessage+=' · Descarga una copia JSON: almacenamiento local insuficiente.';updateSyncDisplay();}
 }
 proLoadDurableQueue();if(ARSLAN_FAST_DELIVERY.queue.length)arslanFastDeliveryPaint();
};
if(typeof window!=='undefined'&&typeof window.addEventListener==='function')window.addEventListener('beforeunload',event=>{
 if(ARSLAN_FAST_DELIVERY.queue?.length||cloudEngine?.dirty){event.preventDefault();event.returnValue='';}
});


// Concurrent supplier drafts: reconcile intentions per product, never sum
// competing drafts. Confirmed purchases/sends remain subject to strict CAS.
function proDraftGroup(s,key){return (s.allocations||[]).filter(a=>a.status==='draft'&&normalizedProductKey(s,a.key)===key);}
function proGroupStable(rows){return [...rows].sort((a,b)=>String(a.id).localeCompare(String(b.id)));}
function proDraftSignature(rows){
 const sums={};for(const a of rows){const p=a.supplier;sums[p]=fix((sums[p]||0)+Number(a.q||0));}
 return Object.entries(sums).sort(([a],[b])=>a.localeCompare(b));
}
function proReviewEvents(s){return Array.isArray(s.proAssignmentReviews)?s.proAssignmentReviews:[];}
function proOpenAssignmentReviews(s){
 const events=proReviewEvents(s),closed=new Set(events.filter(e=>e.type==='resolved').map(e=>e.reviewId));
 return events.filter(e=>e.type==='review'&&e.day===s.day&&!closed.has(e.id));
}
function proDraftDisputed(s,key){return proOpenAssignmentReviews(s).some(e=>sameProductKey(s,e.key,key));}
function proDraftFits(s,key,rows){
 const r=totals(s).find(r=>sameProductKey(s,r.key,key));
 if(!rows.length)return true;
 if(!r||r.unresolved||arslanPurchaseAvailability(s,key))return false;
 const other=(s.allocations||[]).filter(a=>a.status==='sent'&&sameProductKey(s,a.key,key)).reduce((n,a)=>n+proSentCovered(s,a),0);
 const bought=productStatus(s,key).manuallyBought;
 return rows.every(a=>a.status==='draft'&&Number.isFinite(a.q)&&a.q>0&&proSuppliers(s).includes(a.supplier))&&rows.reduce((n,a)=>n+a.q,0)<=r.total-other-bought+1e-8;
}
function proDraftReview(s,key,baseRows,localRows,remoteRows,activeRows){
 const fingerprint=JSON.stringify([s.day,key,...[baseRows,localRows,remoteRows].map(rows=>proGroupStable(rows).map(a=>[a.id,a.supplier,a.q]))]);
 if(proReviewEvents(s).some(e=>e.fingerprint===fingerprint))return;
 const event={id:id('assignment_review'),type:'review',day:s.day,key,fingerprint,at:new Date().toISOString()};
 if(baseRows.length)event.base=clone(baseRows);if(localRows.length)event.local=clone(localRows);
 if(remoteRows.length)event.remote=clone(remoteRows);if(activeRows.length)event.active=clone(activeRows);
 s.proAssignmentReviews=[...proReviewEvents(s),event];
}
const proStrictDraftMerge=mergeStates;
mergeStates=function(base,local,remote){
 if(!base||!local||!remote||base.day!==local.day||base.day!==remote.day)return proStrictDraftMerge(base,local,remote);
 // A catalog/alias edit can change the identity of allocation keys. Do not
 // reconcile such snapshots under different identity vocabularies.
 if(!same(base.aliases,local.aliases)||!same(base.aliases,remote.aliases)||!same(base.catalog,local.catalog)||!same(base.catalog,remote.catalog))return proStrictDraftMerge(base,local,remote);
 const keys=new Set([...base.allocations,...local.allocations,...remote.allocations].filter(a=>a.status==='draft').map(a=>normalizedProductKey(base,a.key)));
 const groups=[];
 for(const key of keys){
  const b=proDraftGroup(base,key),l=proDraftGroup(local,key),r=proDraftGroup(remote,key);
  const lc=!same(proGroupStable(b),proGroupStable(l)),rc=!same(proGroupStable(b),proGroupStable(r));
  if(!lc&&!rc)continue;
  const nonDraft=s=>proGroupStable((s.allocations||[]).filter(a=>a.status!=='draft'&&normalizedProductKey(s,a.key)===key));
  // A send, rejection or receipt-sensitive transition must not be reinterpreted
  // as a mere draft change.
  if(!same(nonDraft(base),nonDraft(local))||!same(nonDraft(base),nonDraft(remote)))continue;
  groups.push({key,b,l,r,lc,rc});
 }
 if(!groups.length)return proStrictDraftMerge(base,local,remote);
 const affected=new Set(groups.map(g=>g.key));
 const masked=s=>({...s,allocations:(s.allocations||[]).filter(a=>a.status!=='draft'||!affected.has(normalizedProductKey(s,a.key))),proAssignmentReviews:undefined});
 // Review events are append-only and use immutable snapshots; remove the
 // optional field before legacy merging (RTDB omits empty collections).
 const events=[base,local,remote].map(proReviewEvents);
 if(!arslanConflictAppendOnly(events[0],events[1])||!arslanConflictAppendOnly(events[0],events[2]))return proStrictDraftMerge(base,local,remote);
 const merged=proStrictDraftMerge(masked(base),masked(local),masked(remote));
 if(!merged.ok)return merged;
 const out=merged.value;delete out.proAssignmentReviews;
 const reviewLog=arslanConflictUniqueHistory(...events);
 if(reviewLog.length)out.proAssignmentReviews=reviewLog;
 for(const g of groups){
  let selected=g.lc?g.l:g.r;
  const divergent=g.lc&&g.rc&&!same(proDraftSignature(g.l),proDraftSignature(g.r));
  if(g.lc&&g.rc)selected=g.r;
  const valid=proDraftFits(out,g.key,selected);
  if(!valid)selected=proDraftFits(out,g.key,g.r)?g.r:[];
  out.allocations.push(...clone(selected));
  if(divergent||!valid)proDraftReview(out,g.key,g.b,g.l,g.r,selected);
 }
 return merged;
};
// For merges where no draft changed, the existing metadata merge understands
// the append-only review log as well.
function proReviewDescribe(rows){return rows?.length?rows.map(a=>esc(a.q)+' · '+esc(a.supplier)).join(' / '):'Sin asignar';}
function proAssignmentReviewPanel(){
 const rows=proOpenAssignmentReviews(state);if(!rows.length)return '';
 return '<div class="card"><h2>Asignaciones simultáneas · '+rows.length+' por revisar</h2><p class="subtle">Los demás productos siguen disponibles. Las líneas en revisión no se incluyen en pedidos para evitar duplicados.</p>'+rows.map(e=>'<div class="item"><div class="grow"><b>'+esc(e.key.split('|')[0])+'</b><p>Asignación actual: '+proReviewDescribe(proDraftGroup(state,e.key))+'</p><p>Alternativa del dispositivo: '+proReviewDescribe(e.local)+'</p><p>Alternativa de Firebase: '+proReviewDescribe(e.remote)+'</p><div class="tools">'+btn('pro-assignment-resolve','Mantener actual',e.id,'small dark')+btn('pro-assignment-local','Aplicar alternativa del dispositivo',e.id,'small')+'</div></div></div>').join('')+'</div>';
}
const proConcurrentGlobal=globalView;
globalView=function(){return proAssignmentReviewPanel()+proConcurrentGlobal();};
const proConcurrentHome=home;
home=function(){const count=proOpenAssignmentReviews(state).length;return (count?'<div class="notice amber">'+count+' asignaciones requieren revisión. '+btn('goto','Revisar proveedores','global','small dark')+'</div>':'')+proConcurrentHome();};
const proConcurrentSupplierLines=supplierLines;
supplierLines=function(s,p,includeSent=true){
 const rows=proConcurrentSupplierLines(s,p,includeSent);
 return includeSent?rows:rows.filter(a=>!proDraftDisputed(s,a.key));
};
supplierTXT=function(s,p){return combinedSupplierTXT(supplierLines(s,p,true).filter(a=>a.status!=='draft'||!proDraftDisputed(s,a.key)),s);};
const proConcurrentMarkSent=markSupplierSent;
markSupplierSent=function(s,p){
 const withheld=(s.allocations||[]).filter(a=>a.supplier===p&&a.status==='draft'&&proDraftDisputed(s,a.key));
 if(!withheld.length)return proConcurrentMarkSent(s,p);
 const old=s.allocations,ids=new Set(withheld.map(a=>a.id));
 s.allocations=old.filter(a=>!ids.has(a.id));
 try{return proConcurrentMarkSent(s,p);}finally{s.allocations=old;}
};
function proResolveAssignment(s,reviewId,useLocal){
 const review=proOpenAssignmentReviews(s).find(e=>e.id===reviewId);if(!review)throw Error('Esta revisión ya fue resuelta en otro dispositivo.');
 if(useLocal){
  const current=proDraftGroup(s,review.key);
  if(!same(proDraftSignature(current),proDraftSignature(review.active||[])))throw Error('La asignación actual ha cambiado. Revisa antes de elegir otra.');
  const alternative=clone(review.local||[]);
  if(!proDraftFits(s,review.key,alternative))throw Error('La alternativa ya no cabe en el pedido o se ha comprado/enviado. No se modificó nada.');
  s.allocations=s.allocations.filter(a=>a.status!=='draft'||!sameProductKey(s,a.key,review.key)).concat(alternative);
 }
 s.proAssignmentReviews=[...proReviewEvents(s),{id:id('assignment_resolution'),type:'resolved',day:s.day,reviewId,choice:useLocal?'device':'current',at:new Date().toISOString()}];
}
const proConcurrentAction=handleAction;
handleAction=async function(action,key,target,dest){
 try{
  if(action==='pro-assignment-resolve'||action==='pro-assignment-local'){
   if(!cloudCanEdit())throw Error('Espera a que la nube esté disponible.');
   proResolveAssignment(state,key,action==='pro-assignment-local');commit('Asignación revisada; no se ha duplicado el pedido');return;
  }
  if(['sent','whatsapp','copy','copyall','provdownload','provdownloadall'].includes(action)&&CLOUD_ENABLED&&cloudEngine?.conflict)throw Error('Resuelve primero la sincronización. No envíes una copia que podría estar desactualizada.');
  return await proConcurrentAction(action,key,target,dest);
 }catch(e){toastMessage='ERROR: '+(e?.message||String(e));render();}
};
const proReviewNewDay=newDay;
newDay=function(s,newDate){
 if(proOpenAssignmentReviews(s).length)throw Error('Antes de limpiar la jornada, resuelve las asignaciones pendientes de revisar. Se conservan las dos propuestas.');
 return proReviewNewDay(s,newDate);
};
