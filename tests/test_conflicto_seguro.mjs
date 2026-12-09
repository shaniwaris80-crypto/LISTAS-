import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createState} from '../motor.mjs';

const source=readFileSync(new URL('../sync-core.mjs',import.meta.url),'utf8')
 .replace(/\bexport\s+(?=(?:const|function|class|let)\b)/g,'')+'\n'+
 readFileSync(new URL('../conflicto-sync.js',import.meta.url),'utf8');
const API=new Function(source+'\nreturn {mergeStates,SyncEngine,same};')();
const clone=value=>structuredClone(value);
const baseState=()=>{const state=createState();state.day='2026-12-09';state.history=[];state.orders=[];state.allocations=[];state.manual=[];state.receipts=[];state.sentMessages=[];state.importedFingerprints=[];return state;};
let checks=0;
const ok=(name,fn)=>{fn();checks++;console.log('OK '+name);};
const okAsync=async(name,fn)=>{await fn();checks++;console.log('OK '+name);};

ok('Dos historiales append-only y cambios independientes se conservan',()=>{
 const base=baseState(),local=clone(base),remote=clone(base);
 local.history.push({id:'hist-local',action:'asignar'});
 local.allocations.push({id:'alloc-local',key:'BANANA|BULTO',supplier:'ESMO',q:2,status:'draft'});
 remote.history.push({id:'hist-remoto',action:'pedido'});
 remote.orders.push({id:'order-remoto',dest:'SL',product:'TOMATE RAMA',unit:'BULTO',q:1,review:false,issues:[],suggestions:[]});
 const merged=API.mergeStates(base,local,remote);
 assert.equal(merged.ok,true,merged.reason);
 assert.equal(merged.value.history.length,2);
 assert.ok(merged.value.history.some(x=>x.id==='hist-local'));
 assert.ok(merged.value.history.some(x=>x.id==='hist-remoto'));
 assert.ok(merged.value.allocations.some(x=>x.id==='alloc-local'));
 assert.ok(merged.value.orders.some(x=>x.id==='order-remoto'));
});

ok('Modificar el mismo pedido en dos dispositivos continúa bloqueado',()=>{
 const base=baseState();base.orders.push({id:'o1',dest:'SP',product:'BANANA',unit:'BULTO',q:1,review:false,issues:[],suggestions:[]});
 const local=clone(base),remote=clone(base);local.orders[0].q=2;remote.orders[0].q=3;
 local.history.push({id:'hl'});remote.history.push({id:'hr'});
 const merged=API.mergeStates(base,local,remote);
 assert.equal(merged.ok,false);
 assert.match(merged.reason,/mismo producto|Conflicto/i);
});

ok('Cambiar de jornada mientras otro dispositivo trabaja continúa bloqueado',()=>{
 const base=baseState(),local=clone(base),remote=clone(base);
 local.day='2026-12-10';local.history.push({id:'cierre'});
 remote.orders.push({id:'o2',dest:'ST',product:'BANANA',unit:'BULTO',q:1,review:false,issues:[],suggestions:[]});
 const merged=API.mergeStates(base,local,remote);
 assert.equal(merged.ok,false);
 assert.match(merged.reason,/jornada|Limpiar día/i);
});

ok('Pedido frente a compra manual continúa bloqueado aunque sean productos distintos',()=>{
 const base=baseState(),local=clone(base),remote=clone(base);
 local.manual.push({id:'m1',key:'BANANA|BULTO',q:1,confirmed:true});local.history.push({id:'hm'});
 remote.orders.push({id:'o1',dest:'SL',product:'TOMATE RAMA',unit:'BULTO',q:1,review:false,issues:[],suggestions:[]});remote.history.push({id:'ho'});
 const merged=API.mergeStates(base,local,remote);
 assert.equal(merged.ok,false);
 assert.match(merged.reason,/compras\/proveedores\/reparto|Conflicto/i);
});

await okAsync('SyncEngine combina automáticamente el falso conflicto y publica una sola versión',async()=>{
 const base=baseState(),local=clone(base),remoteData=clone(base);
 local.history.push({id:'hl'});local.allocations.push({id:'a1',key:'BANANA|BULTO',supplier:'ESMO',q:1,status:'draft'});
 remoteData.history.push({id:'hr'});remoteData.orders.push({id:'o1',dest:'SL',product:'TOMATE RAMA',unit:'BULTO',q:1,review:false,issues:[],suggestions:[]});
 let remote={revision:2,data:clone(remoteData)},updates=0;
 const engine=new API.SyncEngine({
  adapter:{async read(){return clone(remote);},async update(next,expected){assert.equal(expected,2);updates++;remote={revision:3,data:clone(next)};return clone(remote);}},
  initialState:local,meta:{revision:1,base:clone(base),schema:1},hasLocal:true,setDelay:600000,onApply(){},persist(){}
 });
 await engine.start();
 assert.equal(engine.conflict,null);
 assert.equal(engine.dirty,true);
 await engine.flush();
 assert.equal(engine.status,'sincronizado');
 assert.equal(updates,1);
 assert.equal(remote.data.history.length,2);
 assert.ok(remote.data.allocations.some(x=>x.id==='a1'));
 assert.ok(remote.data.orders.some(x=>x.id==='o1'));
 engine.stop();
});

await okAsync('Resolver conflicto seguro conserva ambas copias y no publica si el mismo producto cambió',async()=>{
 const base=baseState();base.orders.push({id:'o1',dest:'SP',product:'BANANA',unit:'BULTO',q:1,review:false,issues:[],suggestions:[]});
 const local=clone(base),remoteData=clone(base);local.orders[0].q=2;remoteData.orders[0].q=3;
 let updates=0;
 const engine=new API.SyncEngine({adapter:{async read(){return {revision:4,data:clone(remoteData)};},async update(){updates++;throw Error('No debe publicar');}},initialState:local,meta:{revision:3,base:clone(base)},hasLocal:true,onApply(){},persist(){}});
 engine.conflict={base:clone(base),local:clone(local),remote:{revision:4,data:clone(remoteData)}};engine.status='conflicto';
 const result=await engine.resolveConflictSafely();
 assert.equal(result.ok,false);
 assert.equal(updates,0);
 assert.ok(engine.conflict);
 assert.equal(engine.status,'conflicto');
});

await okAsync('Resolver conflicto seguro publica cambios independientes tras respaldarlos en la interfaz',async()=>{
 const base=baseState(),local=clone(base),remoteData=clone(base);
 local.history.push({id:'hl'});local.allocations.push({id:'a1',key:'BANANA|BULTO',supplier:'ESMO',q:1,status:'draft'});
 remoteData.history.push({id:'hr'});remoteData.orders.push({id:'o1',dest:'SL',product:'TOMATE RAMA',unit:'BULTO',q:1,review:false,issues:[],suggestions:[]});
 let remote={revision:5,data:clone(remoteData)},updates=0;
 const engine=new API.SyncEngine({adapter:{async read(){return clone(remote);},async update(next,expected){assert.equal(expected,5);updates++;remote={revision:6,data:clone(next)};return clone(remote);}},initialState:local,meta:{revision:4,base:clone(base)},hasLocal:true,onApply(){},persist(){}});
 engine.conflict={base:clone(base),local:clone(local),remote:clone(remote)};engine.status='conflicto';
 const result=await engine.resolveConflictSafely();
 assert.equal(result.ok,true,result.reason);
 assert.equal(updates,1);
 assert.equal(engine.status,'sincronizado');
 assert.ok(remote.data.allocations.some(x=>x.id==='a1'));
 assert.ok(remote.data.orders.some(x=>x.id==='o1'));
 assert.equal(remote.data.history.length,2);
 engine.stop();
});

ok('La interfaz exige copia doble antes de combinar y mantiene opciones avanzadas',()=>{
 const ui=readFileSync(new URL('../conflicto-seguro-ui.js',import.meta.url),'utf8');
 assert.match(ui,/cloud-merge-safe/);
 assert.match(ui,/cloud-backup-conflict/);
 assert.match(ui,/ARSLAN_CONFLICTO_DISPOSITIVO/);
 assert.match(ui,/ARSLAN_CONFLICTO_FIREBASE/);
 assert.match(ui,/cloud-use-remote/);
 assert.match(ui,/cloud-publish-local/);
});

console.log('CONFLICTO SEGURO: '+checks+' pruebas correctas');
