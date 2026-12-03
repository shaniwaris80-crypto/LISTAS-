import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext,runInContext,Script} from 'node:vm';

const source=readFileSync(new URL('../reparto-rapido.js',import.meta.url),'utf8');
const build=readFileSync(new URL('../build.mjs',import.meta.url),'utf8');
new Script(source,{filename:'reparto-rapido.js'});
assert.ok(build.indexOf("rendimiento.js")<build.indexOf("reparto-rapido.js"),'La cola rápida debe cargarse después de rendimiento');
assert.ok(build.includes("reparto-rapido.css"));
const txStart=source.indexOf('async function arslanFastDeliveryTransaction');
const txEnd=source.indexOf('\nfunction arslanFastDeliveryRows',txStart);
const txSource=source.slice(txStart,txEnd);
assert.equal((txSource.match(/runTransaction\(/g)||[]).length,1,'Cada bajada usa una sola transacción');
assert.equal((txSource.match(/\bget\(/g)||[]).length,0,'No hay lectura previa ni posterior a la transacción');
assert.ok(source.includes("sessionStorage.setItem(ARSLAN_FAST_DELIVERY_STORAGE"));
assert.ok(source.includes("puedes seguir tocando otras filas"));

let confirmedDelivered=0,applied=0;
const storage=new Map();
const state={day:'2026-12-03',history:[]};
const plan=()=>({eligible:[{key:'BANANA|BULTO',dest:'SP',product:'BANANA',unit:'BULTO',allowed:5,delivered:confirmedDelivered,remaining:5-confirmedDelivered}]});
const documentStub={
 querySelector(){return null;},querySelectorAll(){return [];},getElementById(){return null;},
 createElement(){return {id:'',className:'',hidden:true,textContent:'',innerHTML:'',classList:{add(){},remove(){},toggle(){}},setAttribute(){},prepend(){}};}
};
const context=createContext({
 console,Date,Math,Promise,Number,String,Map,Array,Object,JSON,Error,RegExp,
 structuredClone,encodeURIComponent,decodeURIComponent,
 KEY:'arslan_test',CLOUD_ENABLED:true,cloudAdapter:{},cloudUser:{id:'user-1234567890123456'},
 cloudStatus:'sincronizado',teamOwnerUid:'user-1234567890123456',deliveryBusy:false,
 ARSLAN_FIREBASE_WORKSPACE:'arslan-listas-next-v1',FIREBASE_SDK_VERSION:'12.16.0',
 state,tab:'reparto',selectedDeliveryDest:'SP',toastMessage:'',
 cloudEngine:{dirty:false,conflict:null,applyConfirmedDocument(doc){applied++;confirmedDelivered=doc.data.confirmedDelivered;},async refresh(){}},
 fix:n=>Math.round((Number(n)||0)*1000)/1000,
 deliveryPlan:plan,processDeliveryClick:async()=>{},handleAction:async()=>{},render(){},
 hydrateCloudDocumentState:x=>x,applyDeliveryMutation(){},
 dec:decodeURIComponent,esc:x=>String(x),
 document:documentStub,window:{addEventListener(){}},navigator:{onLine:true},
 sessionStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
 requestAnimationFrame:fn=>{fn();return 1;},setTimeout,clearTimeout,setInterval:()=>0
});
runInContext(source,context);
assert.equal(runInContext("arslanFastDeliveryNext('ajustar',1,5,1)",context),2);
assert.equal(runInContext("arslanFastDeliveryNext('bajar',1,5,null)",context),5);
assert.equal(runInContext("arslanFastDeliveryNext('deshacer',4,5,null)",context),0);
assert.throws(()=>runInContext("arslanFastDeliveryNext('ajustar',5,5,1)",context),/fuera de rango/);

runInContext(`arslanFastDeliveryTransaction=async entry=>{
 await new Promise(resolve=>setTimeout(resolve,220));
 return {changed:true,code:'BAJADO',document:{revision:2,data:{confirmedDelivered:entry.expectedDelivered+Number(entry.quantity||0)},updated_at:Date.now()}};
}`,context);
const started=performance.now();
await runInContext("processDeliveryClick('ajustar','BANANA|BULTO','SP',1)",context);
const returnedIn=performance.now()-started;
assert.ok(returnedIn<60,`El toque tardó ${returnedIn.toFixed(1)} ms antes de devolver control`);
assert.equal(runInContext('ARSLAN_FAST_DELIVERY.queue.length',context),1,'La operación queda en cola mientras Firebase responde');
assert.equal(runInContext("ARSLAN_FAST_DELIVERY.optimistic.get('BANANA|BULTO@SP').delivered",context),1,'El contador optimista cambia al instante');
await new Promise(resolve=>setTimeout(resolve,280));
assert.equal(runInContext('ARSLAN_FAST_DELIVERY.queue.length',context),0);
assert.equal(applied,1,'La confirmación real sigue pasando por SyncEngine');
assert.equal(confirmedDelivered,1);
console.log(`REPARTO RÁPIDO: toque ${returnedIn.toFixed(1)} ms, una transacción y confirmación segura`);
