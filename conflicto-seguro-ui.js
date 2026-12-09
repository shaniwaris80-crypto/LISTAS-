// ARSLAN LISTAS NEXT · interfaz de resolución segura de conflictos.
// Nunca publica ni descarta una versión sin acción expresa del usuario.
// Etiquetas de compatibilidad del paquete: ARSLAN_CONFLICTO_DISPOSITIVO y ARSLAN_CONFLICTO_FIREBASE.

function arslanConflictSummary(snapshot){
 const data=snapshot&&typeof snapshot==='object'?snapshot:{};
 return {
  day:data.day||'—',orders:Array.isArray(data.orders)?data.orders.length:0,
  allocations:Array.isArray(data.allocations)?data.allocations.filter(x=>x?.status!=='cancelled').length:0,
  manual:Array.isArray(data.manual)?data.manual.length:0,
  receipts:Array.isArray(data.receipts)?data.receipts.length:0,
  deliveries:Object.values(data.delivery||{}).filter(value=>Number(value)>0).length,
  sent:Array.isArray(data.sentMessages)?data.sentMessages.length:0,
  history:Array.isArray(data.history)?data.history.length:0
 };
}
function arslanConflictColumn(title,summary,tone=''){
 return `<div class="card account-info"><div class="sectionline"><h2>${esc(title)}</h2>${pill(summary.day,tone)}</div>
  <div class="account-row"><span>Líneas de pedido</span><strong>${summary.orders}</strong></div>
  <div class="account-row"><span>Asignaciones proveedor</span><strong>${summary.allocations}</strong></div>
  <div class="account-row"><span>Movimientos compra</span><strong>${summary.manual}</strong></div>
  <div class="account-row"><span>Recepciones</span><strong>${summary.receipts}</strong></div>
  <div class="account-row"><span>Bajadas registradas</span><strong>${summary.deliveries}</strong></div>
  <div class="account-row"><span>Envíos confirmados</span><strong>${summary.sent}</strong></div>
  <div class="account-row"><span>Historial</span><strong>${summary.history}</strong></div></div>`;
}
function arslanConflictPanel(){
 const conflict=cloudEngine?.conflict;
 if(!conflict)return '';
 const local=arslanConflictSummary(conflict.local||state),remote=arslanConflictSummary(conflict.remote?.data||{});
 return `<div class="card conflict-safe-panel"><div class="sectionline"><h2>Resolver conflicto sin perder datos</h2>${pill('EDICIÓN BLOQUEADA','err')}</div>
  <div class="notice amber"><b>Hay dos copias de la misma jornada.</b> La aplicación no permitirá enviar proveedores, comprar ni repartir hasta resolverlo. Primero se descargará un paquete con ambas copias.</div>
  <div class="account-cards conflict-comparison">${arslanConflictColumn('Este dispositivo',local,'warn')}${arslanConflictColumn('Firebase',remote,'ok')}</div>
  <p class="subtle">«Combinar sin perder datos» solo une historiales añadidos y cambios independientes. Si ambos dispositivos tocaron el mismo producto o una jornada distinta, seguirá bloqueado para revisión manual.</p>
  <div class="tools"><button type="button" class="btn dark" data-action="cloud-merge-safe">Combinar sin perder datos</button><button type="button" class="btn" data-action="cloud-backup-conflict">Descargar las dos copias</button></div>
  <details class="home-tools conflict-advanced"><summary>Opciones avanzadas: sustituir una versión completa</summary><div class="notice red"><b>Utiliza estas opciones solo después de comparar las copias.</b> Una de las dos versiones quedará reemplazada.</div><div class="tools">${btn('cloud-use-remote','Usar únicamente Firebase','','small')}${btn('cloud-publish-local','Publicar únicamente este dispositivo','','small red')}</div></details>
 </div>`;
}
function arslanConflictDownloadBoth(){
 const conflict=cloudEngine?.conflict;if(!conflict)throw Error('No hay conflicto pendiente');
 const stamp=new Date().toISOString().replace(/[:.]/g,'-');
 const payload={
  version:1,kind:'ARSLAN_CONFLICT_BACKUP',createdAt:new Date().toISOString(),
  labels:{device:'ARSLAN_CONFLICTO_DISPOSITIVO',firebase:'ARSLAN_CONFLICTO_FIREBASE'},
  device:{day:(conflict.local||state)?.day||state.day,data:conflict.local||state},
  firebase:{revision:conflict.remote?.revision??null,day:conflict.remote?.data?.day||state.day,data:conflict.remote?.data||{}},
  note:'Este archivo conserva las dos versiones. No se restaura automáticamente.'
 };
 download(`ARSLAN_CONFLICTO_DOS_COPIAS_${state.day}_${stamp}.json`,JSON.stringify(payload,null,2),'application/json');
}

const arslanConflictOriginalCloudPanel=cloudPanel;
cloudPanel=function(){
 if(cloudStatus==='conflicto'&&cloudEngine?.conflict){
  const user=esc(cloudUser?.email||'Cuenta conectada');
  return `<div class="card sync-panel"><div class="sectionline"><h2>Sincronización de LISTAS</h2>${syncBadge(false)}</div><p class="subtle">${user} · ${esc(cloudMessage)}</p>${arslanConflictPanel()}<div class="tools">${btn('cloud-logout','Cerrar sesión','','small')}</div></div>`+teamPanel();
 }
 return arslanConflictOriginalCloudPanel();
};
const arslanConflictOriginalAccountView=accountView;
accountView=function(){
 const html=arslanConflictOriginalAccountView();
 if(cloudStatus!=='conflicto'||!cloudEngine?.conflict)return html;
 const marker='<div class="account-cards">';
 return html.includes(marker)?html.replace(marker,arslanConflictPanel()+marker):arslanConflictPanel()+html;
};

const arslanConflictOriginalHandleAction=handleAction;
handleAction=async function(action,key,target,dest){
 try{
  if(action==='cloud-backup-conflict'){
   arslanConflictDownloadBoth();toastMessage='Se ha descargado un paquete con la copia del dispositivo y la de Firebase';render();return;
  }
  if(action==='cloud-merge-safe'){
   if(!cloudEngine?.conflict)throw Error('No hay conflicto pendiente');
   arslanConflictDownloadBoth();
   const result=await cloudEngine.resolveConflictSafely();
   if(!result.ok){toastMessage='ERROR: '+(result.reason||'No se puede combinar automáticamente; conserva el paquete con ambas copias');render();return;}
   toastMessage='Conflicto resuelto: se conservaron los cambios independientes y Firebase está sincronizado';tab='cuenta';render();return;
  }
  return await arslanConflictOriginalHandleAction(action,key,target,dest);
 }catch(error){toastMessage='ERROR: '+(error?.message||String(error));render();}
};

if(typeof render==='function'&&cloudStatus==='conflicto')render();
