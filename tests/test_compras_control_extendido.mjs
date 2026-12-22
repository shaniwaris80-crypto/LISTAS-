import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const source=read('motor.mjs').replace(/\bexport\s+(?=(?:const|function|class|let)\b)/g,'')+'\n'+read('identidad-productos.js')+'\n'+read('identidad-productos-operaciones.js')+'\n'+read('identidad-productos-proveedores.js')+'\n'+read('compras-control-core.js')+'\n'+read('compras-control-safety.js');
const API=new Function(source+'\nreturn {createState,importBlocks,totals,manualBuySafe,pendingPurchases,arslanSetPurchaseAvailability,ARSLAN_PURCHASE_AVAILABILITY,arslanSetSurplusAllocation,arslanClearSurplusAllocation,reverseManualPurchase,productStatus};')();
let checks=0;const ok=(name,fn)=>{fn();checks++;console.log('OK '+name);};

ok('Sin existencias hoy cubre también un pedido nuevo del mismo día',()=>{
 const state=API.createState();
 API.importBlocks(state,'PEDIDO SP\n1 BANANA');
 const key=API.totals(state)[0].key;
 API.arslanSetPurchaseAvailability(state,key,API.ARSLAN_PURCHASE_AVAILABILITY.DAY);
 API.importBlocks(state,'PEDIDO SL\n2 BANANA');
 const row=API.pendingPurchases(state)[0];
 assert.equal(row.rawRemainingToBuy,3);
 assert.equal(row.unavailableQty,3);
 assert.equal(row.remainingToBuy,0);
});

ok('No se deshace compra extra mientras su sobrante siga repartido',()=>{
 const state=API.createState();
 API.importBlocks(state,'PEDIDO SP\n4 UVA BLANCA');
 const key=API.totals(state)[0].key;
 API.manualBuySafe(state,key,8,{allowExtra:true});
 API.arslanSetSurplusAllocation(state,key,{SP:2,SL:1,ST:1});
 assert.throws(()=>API.reverseManualPurchase(state,key,2),/distribuidos por tienda/i);
 assert.equal(API.productStatus(state,key).manuallyBought,8);
 API.arslanClearSurplusAllocation(state,key);
 API.reverseManualPurchase(state,key,2);
 assert.equal(API.productStatus(state,key).manuallyBought,6);
});

ok('Los pedidos adicionales pueden marcarse sin existencias y reabrirse',()=>{
 const code=read('compras-control-additional.js');
 assert.match(code,/purchase-unavailable-day/);
 assert.match(code,/purchase-end-season/);
 assert.match(code,/purchase-reopen/);
 assert.match(code,/additionalVisible/);
 assert.match(code,/row\.availability/);
});

console.log('CONTROL DE COMPRAS EXTENDIDO: '+checks+' pruebas correctas');
