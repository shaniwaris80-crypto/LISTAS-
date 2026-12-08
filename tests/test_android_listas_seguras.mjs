import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext,runInContext,Script} from 'node:vm';
import * as M from '../motor.mjs';

const layer=readFileSync(new URL('../android-listas-seguras.js',import.meta.url),'utf8');
new Script(layer,{filename:'android-listas-seguras.js'});
const storage=new Map(),session=new Map();
const fix=n=>Math.round((Number(n)||0)*1e8)/1e8;
const fastNext=(action,before,allowed,quantity=null)=>{
 let next=Number(before);
 if(action==='bajar')next+=quantity===null?allowed-before:Number(quantity);
 else if(action==='ajustar')next+=Number(quantity);
 else if(action==='deshacer')next=0;
 if(next<0||next>allowed)throw Error('fuera de rango');return fix(next);
};
const document={
 querySelectorAll(){return [];},querySelector(){return null;},getElementById(){return null;},
 createElement(){return {className:'',dataset:{},innerHTML:'',querySelector(){return null;},querySelectorAll(){return [];},setAttribute(){},insertAdjacentElement(){}};}
};
const ctx=createContext({
 console,structuredClone,Date,Map,Set,JSON,Math,Number,String,Array,Object,RegExp,
 setTimeout(){return 0;},clearTimeout(){},requestAnimationFrame(fn){fn();return 1;},requestIdleCallback(){return 1;},
 localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)},
 sessionStorage:{getItem:k=>session.get(k)||null,setItem:(k,v)=>session.set(k,String(v)),removeItem:k=>session.delete(k)},
 document,window:{addEventListener(){}},navigator:{onLine:true},confirm:()=>true,
 KEY:'arslan_test',state:M.createState(),tab:'pedidos',selectedDeliveryDest:'SP',editingDestination:'',expandedOrderDest:'',toastMessage:'',
 CLOUD_ENABLED:true,cloudUser:{id:'testuser1234567890'},teamOwnerUid:null,cloudStatus:'sincronizado',
 cloudAdapter:{},cloudEngine:{dirty:false,conflict:null,applyConfirmedDocument(){},refresh:async()=>{}},
 canonical:M.canonical,normalizedProductName:M.normalizedProductName,sameProductKey:M.sameProductKey,
 stripWhatsAppPrefix:M.stripWhatsAppPrefix,parseOrderLine:M.parseOrderLine,deliveredFor:M.deliveredFor,deliveryPlan:M.deliveryPlan,
 fix,enc:encodeURIComponent,dec:decodeURIComponent,esc:s=>String(s),destName:id=>ctx.state.destinations.find(d=>d.id===id)?.name||id,
 handleAction:async()=>{},render(){},commit(){},download(){},cloudCanEdit:()=>true,
 arslanFastDeliveryNext:fastNext,arslanFastDeliveryCloudReady:()=>true,arslanFastDeliverySave(){},
 arslanFastDeliveryClearStorage(){},arslanFastDeliveryStatusElement:()=>null,arslanFastDeliveryPaint(){},
 arslanFastDeliveryPaintNow(){},arslanFastDeliveryRebuildOptimistic(){},arslanFastDeliveryEnqueue(){},
 arslanFastDeliveryApplyDocument:async()=>{},arslanFastDeliveryDrain:async()=>{},arslanFastDeliveryTransaction:async()=>({}),
 arslanFastDeliverySDK:async()=>({}),
 ARSLAN_FAST_DELIVERY:{queue:[],running:false,optimistic:new Map(),lastError:'',paintPending:false,sequence:0}
});
runInContext(layer,ctx);
let passed=0;const test=(name,fn)=>{fn();passed++;console.log('OK '+name);};

function setState(value){ctx.state=value;runInContext('state=globalThis.state',ctx);}

test('Añadir BANAN suma en la línea BANANA existente y no crea otra fila',()=>{
 const s=M.createState();M.importBlocks(s,'PEDIDO SP\n1 BANANA');setState(s);
 const result=runInContext("arslanSafeAddProductsToDestination('SP','0,5 BANAN')",ctx);
 assert.equal(result.merged,1);assert.equal(s.orders.length,1);assert.equal(s.orders[0].q,1.5);
});

test('Un producto distinto no se convierte en adicional porque otro ya fue enviado',()=>{
 const s=M.createState();M.importBlocks(s,'PEDIDO SP\n1 BANANA');
 M.assignSupplier(s,'BANANA|BULTO','ESMO',1);M.markSupplierSent(s,'ESMO');setState(s);
 runInContext("arslanSafeAddProductsToDestination('SP','2 BROCOLI')",ctx);
 const line=s.orders.find(x=>x.product==='BROCOLI');assert.ok(line);assert.equal(line.kind,undefined);
});

test('El mismo producto enviado entra como pedido adicional sin alterar el original',()=>{
 const s=M.createState();M.importBlocks(s,'PEDIDO SP\n1 BANANA');
 M.assignSupplier(s,'BANANA|BULTO','ESMO',1);M.markSupplierSent(s,'ESMO');setState(s);
 runInContext("arslanSafeAddProductsToDestination('SP','2 BANANA')",ctx);
 assert.equal(s.orders.length,2);assert.equal(s.orders[0].q,1);
 assert.equal(s.orders[1].q,2);assert.equal(s.orders[1].kind,'pedido-adicional');
});

test('Si el borrador cubría el total, añadir amplía ese mismo proveedor antes de enviar',()=>{
 const s=M.createState();M.importBlocks(s,'PEDIDO SP\n1 BANANA');M.assignSupplier(s,'BANANA|BULTO','ESMO',1);setState(s);
 const result=runInContext("arslanSafeAddProductsToDestination('SP','1 BANANA')",ctx);
 assert.equal(result.draftExtended,1);assert.equal(s.orders.length,1);assert.equal(s.orders[0].q,2);
 assert.equal(s.allocations.find(a=>a.status==='draft').q,2);
});

test('Borrar una lista limpia solo elimina su destino y guarda recuperación',()=>{
 storage.clear();const s=M.createState();M.importBlocks(s,'PEDIDO SP\n1 BANANA\nPEDIDO SL\n2 TOMATE RAMA');setState(s);
 const result=runInContext("arslanSafeDeleteDestinationList('SP',{skipConfirm:true})",ctx);
 assert.equal(result,true);assert.ok(s.orders.every(x=>x.dest!=='SP'));assert.ok(s.orders.some(x=>x.dest==='SL'));
 assert.ok(storage.get('arslan_test:ultima-lista-borrada-v1'));
});

test('Deshacer borrado restaura solo la lista eliminada y conserva las demás',()=>{
 const s=ctx.state;const restored=runInContext("arslanSafeUndoDestinationDelete({skipConfirm:true})",ctx);
 assert.equal(restored,1);assert.ok(s.orders.some(x=>x.dest==='SP'));assert.ok(s.orders.some(x=>x.dest==='SL'));
});

test('No permite borrar si el producto ya está asignado a proveedor',()=>{
 storage.clear();const s=M.createState();M.importBlocks(s,'PEDIDO SP\n1 BANANA');M.assignSupplier(s,'BANANA|BULTO','ESMO',1);setState(s);
 const before=JSON.stringify(s.orders);
 assert.throws(()=>runInContext("arslanSafeDeleteDestinationList('SP',{skipConfirm:true})",ctx),/asignados a proveedor/);
 assert.equal(JSON.stringify(s.orders),before);
});

test('El toque rápido usa la fila cacheada y no calcula deliveryPlan',()=>{
 const s=M.createState();setState(s);ctx.tab='reparto';runInContext("tab='reparto'",ctx);
 runInContext("ARSLAN_FAST_DELIVERY.queue=[];ARSLAN_FAST_DELIVERY.optimistic.clear();ARSLAN_ANDROID_SAFE.deliveryRows.clear();ARSLAN_ANDROID_SAFE.deliveryRows.set('BANANA|BULTO@SP',{line:'BANANA|BULTO@SP',key:'BANANA|BULTO',dest:'SP',delivered:0,allowed:3,product:'BANANA',unit:'BULTO',item:null});deliveryPlan=()=>{throw Error('NO_DEBE_CALCULAR');};",ctx);
 runInContext("arslanFastDeliveryEnqueue('ajustar','BANANA|BULTO','SP',1)",ctx);
 assert.equal(runInContext('ARSLAN_FAST_DELIVERY.queue.length',ctx),1);
 assert.equal(runInContext("ARSLAN_FAST_DELIVERY.optimistic.get('BANANA|BULTO@SP').delivered",ctx),1);
});

test('El repintado optimista tampoco recalcula el plan completo',()=>{
 assert.doesNotThrow(()=>runInContext('arslanFastDeliveryPaintNow()',ctx));
});

const build=readFileSync(new URL('../build.mjs',import.meta.url),'utf8');
assert.match(build,/android-listas-seguras\.js/);assert.match(build,/android-listas-seguras\.css/);
console.log('ANDROID Y LISTAS SEGURAS: '+passed+' pruebas correctas');
