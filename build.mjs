import {applyProPatch} from './pro-patch.mjs';
import fs from 'node:fs';
const motor=fs.readFileSync(new URL('./motor.mjs',import.meta.url),'utf8').replace(/\bexport\s+(?=(?:const|function|class|let)\b)/g,'');
const productIdentity=fs.readFileSync(new URL('./identidad-productos.js',import.meta.url),'utf8');
const productOperations=fs.readFileSync(new URL('./identidad-productos-operaciones.js',import.meta.url),'utf8');
const productProviders=fs.readFileSync(new URL('./identidad-productos-proveedores.js',import.meta.url),'utf8');
const core=fs.readFileSync(new URL('./sync-core.mjs',import.meta.url),'utf8').replace(/\bexport\s+(?=(?:const|function|class|let)\b)/g,'');
const conflictSync=fs.readFileSync(new URL('./conflicto-sync.js',import.meta.url),'utf8');
const cloudConf=fs.readFileSync(new URL('./firebase-config.js',import.meta.url),'utf8');
const cloudAdapter=fs.readFileSync(new URL('./firebase-adapter.js',import.meta.url),'utf8');
const ui=fs.readFileSync(new URL('./ui.js',import.meta.url),'utf8')
 .replace('void bootCloud();',"if(typeof window!=='undefined'&&window.location)void bootCloud();else render();");
const purchaseControlCore=fs.readFileSync(new URL('./compras-control-core.js',import.meta.url),'utf8');
const purchaseControlSafety=fs.readFileSync(new URL('./compras-control-safety.js',import.meta.url),'utf8');
const productUi=fs.readFileSync(new URL('./identidad-productos-ui.js',import.meta.url),'utf8');
const auditedImprovements=fs.readFileSync(new URL('./mejoras-auditoria.js',import.meta.url),'utf8');
const performanceLayer=fs.readFileSync(new URL('./rendimiento.js',import.meta.url),'utf8');
const fastDeliveryLayer=fs.readFileSync(new URL('./reparto-rapido.js',import.meta.url),'utf8')
 .replace("if(typeof window!=='undefined'){","if(typeof window!=='undefined'&&typeof window.addEventListener==='function'){")
 .replace(" setInterval(()=>{if(ARSLAN_FAST_DELIVERY.queue.length&&!ARSLAN_FAST_DELIVERY.running&&arslanFastDeliveryCloudReady())void arslanFastDeliveryDrain();},2500);"," if(typeof setInterval==='function')setInterval(()=>{if(ARSLAN_FAST_DELIVERY.queue.length&&!ARSLAN_FAST_DELIVERY.running&&arslanFastDeliveryCloudReady())void arslanFastDeliveryDrain();},2500);")
 .replace("if(typeof document==='undefined')return null;","if(typeof document==='undefined'||typeof document.querySelector!=='function')return null;")
 .replace("if(typeof document==='undefined')return;","if(typeof document==='undefined'||typeof document.querySelector!=='function'||typeof document.querySelectorAll!=='function')return;");
const androidSafeLayer=fs.readFileSync(new URL('./android-listas-seguras.js',import.meta.url),'utf8');
const quickModeLayer=fs.readFileSync(new URL('./modo-rapido.js',import.meta.url),'utf8');
const conflictUi=fs.readFileSync(new URL('./conflicto-seguro-ui.js',import.meta.url),'utf8');
const purchaseControlUi=fs.readFileSync(new URL('./compras-control-ui.js',import.meta.url),'utf8');
const purchaseControlAdditional=fs.readFileSync(new URL('./compras-control-additional.js',import.meta.url),'utf8');
const css=fs.readFileSync(new URL('./estilos.css',import.meta.url),'utf8');
const auditedCss=fs.readFileSync(new URL('./mejoras-auditoria.css',import.meta.url),'utf8');
const performanceCss=fs.readFileSync(new URL('./rendimiento.css',import.meta.url),'utf8');
const fastDeliveryCss=fs.readFileSync(new URL('./reparto-rapido.css',import.meta.url),'utf8');
const androidSafeCss=fs.readFileSync(new URL('./android-listas-seguras.css',import.meta.url),'utf8');
const quickModeCss=fs.readFileSync(new URL('./modo-rapido.css',import.meta.url),'utf8');
const purchaseControlCss=fs.readFileSync(new URL('./compras-control.css',import.meta.url),'utf8');
// Los pedidos ficticios se usan SOLO en tests. NUNCA se incluyen en la web real.
const fixture='';
const js=motor+'\n'+productIdentity+'\n'+productOperations+'\n'+productProviders+'\n'+core+'\n'+conflictSync+'\n'+cloudConf+'\n'+cloudAdapter+'\n'+ui.replace('__FIXTURE__',JSON.stringify(fixture).replaceAll('<','\\u003C'))+'\n'+purchaseControlCore+'\n'+purchaseControlSafety+'\n'+productUi+'\n'+auditedImprovements+'\n'+performanceLayer+'\n'+fastDeliveryLayer+'\n'+androidSafeLayer+'\n'+quickModeLayer+'\n'+conflictUi+'\n'+purchaseControlUi+'\n'+purchaseControlAdditional;
fs.writeFileSync(new URL('./index.html',import.meta.url),applyProPatch(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#0b813b"><title>ARSLAN LISTAS NEXT — Gestión diaria</title><style>${css}\n${auditedCss}\n${performanceCss}\n${fastDeliveryCss}\n${androidSafeCss}\n${quickModeCss}\n${purchaseControlCss}</style></head><body><div id="app"></div><script>${js}</script></body></html>`));
console.log('index.html generado');