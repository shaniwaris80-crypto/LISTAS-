import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const source=read('motor.mjs').replace(/\bexport\s+(?=(?:const|function|class|let)\b)/g,'')+'\n'+read('identidad-productos.js')+'\n'+read('identidad-productos-operaciones.js')+'\n'+read('identidad-productos-proveedores.js')+'\n'+read('compras-control-core.js')+'\n'+read('compras-control-safety.js');
const API=new Function(source+'\nreturn {createState,importBlocks,totals,pendingPurchases,manualBuySafe,surplus,arslanSetSurplusAllocation,arslanSurplusAllocation,arslanClearSurplusAllocation,deliveryPlan,deliveryProgress,deliver,arslanSetPurchaseAvailability,arslanClearPurchaseAvailability,arslanPurchaseAvailability,arslanPurchaseProgress,ARSLAN_PURCHASE_AVAILABILITY,newDay,assignSupplier,markSupplierSent,arslanRejectSupplierLine,arslanRejectedSupplierLines,productStatus,unassignedProducts,supplierLines,manualBuy};')();
let checks=0;
const ok=(name,fn)=>{fn();checks++;console.log('OK '+name);};

ok('La sobrecompra se asigna manualmente por tienda y habilita reparto extra',()=>{
 const state=API.createState();
 API.importBlocks(state,'PEDIDO SP\n2 UVA BLANCA\nPEDIDO SL\n2 UVA BLANCA');
 const row=API.totals(state).find(item=>item.product==='UVA BLANCA');
 API.manualBuySafe(state,row.key,8,{allowExtra:true});
 assert.equal(API.surplus(state)[0].extra,4);
 const saved=API.arslanSetSurplusAllocation(state,row.key,{SP:2,SL:1,ST:1});
 assert.deepEqual(saved.by,{SP:2,SL:1,ST:1});
 const plan=API.deliveryPlan(state);
 assert.equal(plan.eligible.find(item=>item.dest==='SP').allowed,4);
 assert.equal(plan.eligible.find(item=>item.dest==='SL').allowed,3);
 assert.equal(plan.eligible.find(item=>item.dest==='ST').allowed,1);
 assert.equal(API.deliveryProgress(state,'SP').total,1);
 assert.throws(()=>API.arslanSetSurplusAllocation(state,row.key,{SP:5}),/supera el sobrante/i);
});

ok('No se puede retirar una distribución extra que ya se ha bajado',()=>{
 const state=API.createState();
 API.importBlocks(state,'PEDIDO SP\n1 UVA ROJA');
 const row=API.totals(state)[0];
 API.manualBuySafe(state,row.key,3,{allowExtra:true});
 API.arslanSetSurplusAllocation(state,row.key,{SP:2});
 API.deliver(state,row.key,'SP',3);
 assert.throws(()=>API.arslanClearSurplusAllocation(state,row.key),/ya tiene 3 bajado/i);
 assert.equal(API.arslanSurplusAllocation(state,row.key).SP,2);
});

ok('Sin existencias hoy cierra solo la cantidad pendiente y se puede reabrir',()=>{
 const state=API.createState();
 API.importBlocks(state,'PEDIDO SP\n2 BANANA');
 const row=API.totals(state)[0];
 API.arslanSetPurchaseAvailability(state,row.key,API.ARSLAN_PURCHASE_AVAILABILITY.DAY);
 let pending=API.pendingPurchases(state)[0];
 assert.equal(pending.rawRemainingToBuy,2);
 assert.equal(pending.unavailableQty,2);
 assert.equal(pending.remainingToBuy,0);
 assert.equal(API.arslanPurchaseProgress(state).percentage,100);
 assert.throws(()=>API.manualBuy(state,row.key,1),/Volver a pendientes/i);
 API.arslanClearPurchaseAvailability(state,row.key);
 pending=API.pendingPurchases(state)[0];
 assert.equal(pending.remainingToBuy,2);
});

ok('Fin de campaña persiste y sin existencias hoy se limpia al abrir otra jornada',()=>{
 const state=API.createState();
 API.importBlocks(state,'PEDIDO SP\n1 BANANA\n1 UVA BLANCA');
 const banana=API.totals(state).find(item=>item.product==='BANANA');
 const grapes=API.totals(state).find(item=>item.product==='UVA BLANCA');
 API.arslanSetPurchaseAvailability(state,banana.key,API.ARSLAN_PURCHASE_AVAILABILITY.SEASON);
 API.arslanSetPurchaseAvailability(state,grapes.key,API.ARSLAN_PURCHASE_AVAILABILITY.DAY);
 API.newDay(state,'2026-12-23');
 assert.ok(API.arslanPurchaseAvailability(state,banana.key));
 assert.equal(API.arslanPurchaseAvailability(state,grapes.key),null);
 assert.ok(state.history.at(-1).purchaseAvailability);
});

ok('Una línea que el proveedor no tiene vuelve a pendientes sin borrar el envío',()=>{
 const state=API.createState();
 API.importBlocks(state,'PEDIDO SP\n3 BANANA');
 const row=API.totals(state)[0];
 API.assignSupplier(state,row.key,'ESMO',3);
 API.markSupplierSent(state,'ESMO');
 const result=API.arslanRejectSupplierLine(state,'ESMO',row.key);
 assert.equal(result.quantity,3);
 assert.equal(API.productStatus(state,row.key).assignedSent,0);
 assert.equal(API.pendingPurchases(state)[0].remainingToBuy,3);
 assert.equal(API.unassignedProducts(state).length,1);
 assert.equal(API.supplierLines(state,'ESMO').length,0);
 assert.equal(API.arslanRejectedSupplierLines(state,'ESMO').length,1);
 assert.equal(state.allocations[0].status,'rejected');
});

ok('No se rechaza un envío que ya respalda mercancía bajada',()=>{
 const state=API.createState();
 API.importBlocks(state,'PEDIDO SP\n2 BANANA');
 const row=API.totals(state)[0];
 API.assignSupplier(state,row.key,'ESMO',2);API.markSupplierSent(state,'ESMO');API.deliver(state,row.key,'SP',1);
 assert.throws(()=>API.arslanRejectSupplierLine(state,'ESMO',row.key),/mercancía bajada/i);
 assert.equal(state.allocations[0].status,'sent');
});

ok('La barra llega al 100 % con comprado y no disponible sin mezclar cantidades',()=>{
 const state=API.createState();
 API.importBlocks(state,'PEDIDO SP\n2 BANANA\n4 UVA BLANCA');
 const banana=API.totals(state).find(item=>item.product==='BANANA'),grapes=API.totals(state).find(item=>item.product==='UVA BLANCA');
 API.manualBuySafe(state,banana.key,2);
 API.arslanSetPurchaseAvailability(state,grapes.key,API.ARSLAN_PURCHASE_AVAILABILITY.DAY);
 const progress=API.arslanPurchaseProgress(state);
 assert.equal(progress.total,2);assert.equal(progress.complete,2);assert.equal(progress.percentage,100);assert.equal(progress.unavailable,1);
});

ok('La interfaz contiene los cuatro flujos operativos solicitados',()=>{
 const ui=read('compras-control-ui.js');
 assert.match(ui,/Progreso de compras/);
 assert.match(ui,/purchase-unavailable-day/);
 assert.match(ui,/purchase-end-season/);
 assert.match(ui,/supplier-reject/);
 assert.match(ui,/surplus-save/);
 assert.match(ui,/Guardar reparto extra/);
});

console.log('CONTROL DE COMPRAS: '+checks+' pruebas correctas');
