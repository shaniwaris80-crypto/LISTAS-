import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as M from '../motor.mjs';
const src=fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const script=src.match(/<script>([\s\S]*?)<\/script>/)?.[1].replace('const ARSLAN_CLOUD_ACTIVE = Boolean(', 'const ARSLAN_CLOUD_ACTIVE = false && Boolean(');
assert.ok(script, 'HTML con JS integrado');
const html={innerHTML:''};
const stored=new Map();
const testState=M.createState();
M.importBlocks(testState,fs.readFileSync(new URL('./pedidos_ejemplo_sinteticos.txt',import.meta.url),'utf8'));
stored.set('arslan_listas_reparto_seguro_v5_local_only',JSON.stringify(testState));
const downloaded=[];
let allow=false;
let pasteVal='';
const ctx=vm.createContext({
 console,
 structuredClone,
 URL,
 Blob,
 navigator:{clipboard:{writeText:async()=>{}}},
 localStorage:{getItem:(k)=>stored.get(k)||null,setItem:(k,v)=>stored.set(k,v)},
 confirm:()=>allow,
 prompt:()=> 'LIMPIAR',
 testDownload:(name)=>downloaded.push(name),
 alert:()=>{},
 window:{scrollTo(){},open(){}},
 document:{getElementById:(id)=>id==='app'?html:{value:pasteVal},addEventListener(){},querySelectorAll:()=>[]},
 setTimeout:()=>{},
});
vm.runInContext(script,ctx);
vm.runInContext('download=testDownload',ctx); // Impide descargas reales durante esta prueba aislada.
assert.match(html.innerHTML,/data-action="clearday"/);
assert.match(html.innerHTML,/>Limpiar día<\/button>/);
const before=vm.runInContext('structuredClone(state)',ctx);
assert.equal(before.orders.length,91);
assert.match(html.innerHTML,/Mi jornada/);
await vm.runInContext("handleAction('clearday','','','')",ctx);
assert.equal(vm.runInContext('state.orders.length',ctx),91, 'cancelar no borra');
allow=true;
await vm.runInContext("handleAction('clearday','','','')",ctx);
const after=vm.runInContext('structuredClone(state)',ctx);
for(const k of ['orders','allocations','manual','receipts','sentMessages','importedFingerprints'])assert.deepEqual(after[k],[],`Limpia ${k}`);
for(const k of ['delivery','load','riderAssignments'])assert.deepEqual(after[k],{},`Limpia ${k}`);
for(const k of ['catalog','destinations','aliases','riders'])assert.deepEqual(after[k],before[k],`Conserva ${k}`);
assert.equal(after.history.length,before.history.length+1,'Archiva anterior');
assert.equal(after.history.at(-1).orders.length,91,'Historial conserva los pedidos');
assert.ok(stored.has('arslan_listas_reparto_seguro_v5_local_only'), 'Se conserva la clave de jornada original');
const auto=JSON.parse(stored.get('arslan_listas_reparto_seguro_v5_local_only:pro:auto:local:local'));
assert.equal(auto[0].data.history.at(-1).orders.length,91,'Copia PRO adicional contiene la jornada archivada');
assert.match(html.innerHTML,/Día limpiado y archivado/);
assert.equal(downloaded.length,1,'Antes de limpiar se descarga una copia');
assert.match(downloaded[0],/ANTES_LIMPIAR/);
assert.match(html.innerHTML,/data-action="clearday"/);
await vm.runInContext("handleAction('clearday','','','')",ctx);
assert.equal(vm.runInContext('state.history.length',ctx),1,'No archivar jornada vacía');
pasteVal='PEDIDO ST\n2 TOMATE RAMA';
await vm.runInContext("handleAction('import','','','')",ctx);
assert.equal(vm.runInContext('state.orders.length',ctx),1);
assert.equal(vm.runInContext('state.orders[0].dest',ctx),'ST');
console.log('PRUEBAS BOTÓN INICIO: 13 condiciones correctas: visible, confirmar, cancelar, preservar datos maestros, archivar, nueva lista ST.');