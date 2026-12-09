import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const strip=source=>source.replace(/\bexport\s+(?=(?:const|function|class|let)\b)/g,'');
const motor=strip(readFileSync(new URL('../motor.mjs',import.meta.url),'utf8'));
const identity=readFileSync(new URL('../identidad-productos.js',import.meta.url),'utf8');
const operations=readFileSync(new URL('../identidad-productos-operaciones.js',import.meta.url),'utf8');
const providers=readFileSync(new URL('../identidad-productos-proveedores.js',import.meta.url),'utf8');
const quick=readFileSync(new URL('../modo-rapido.js',import.meta.url),'utf8');

const prelude=`
const KEY='quick_test';const CLOUD_ENABLED=false;
let state=createState(),tab='inicio',supplier='ESMO',filter='pending',purchaseView='pending',toastMessage='';
let selectedDeliveryDest='SP',expandedOrderDest='',editingDestination='',orderView='all';
let cloudStatus='sincronizado',cloudMessage='OK',cloudEngine=null,cloudUser=null,accessUnlocked=true;
const memory=new Map();const localStorage={getItem:key=>memory.get(key)||null,setItem:(key,value)=>memory.set(key,String(value)),removeItem:key=>memory.delete(key)};
const document={querySelector:()=>null,querySelectorAll:()=>[],getElementById:()=>null};const window={};
const esc=value=>String(value??'').replace(/[&<>\"']/g,'');const enc=encodeURIComponent,dec=decodeURIComponent;
const destName=id=>state.destinations.find(item=>item.id===id)?.name||id;
const uiIcon=()=>'';const pill=(text,cls='')=>'<span class="pill '+cls+'">'+text+'</span>';
const btn=(action,text,key='',cls='')=>'<button class="btn '+cls+'" data-action="'+action+'" data-key="'+enc(key)+'">'+text+'</button>';
const sectionTitle=(title,desc)=>'<h1>'+title+'</h1><p>'+desc+'</p>';
function additionalPurchaseRows(){return [];}function nav(){return '<aside><div class="caption">NAVEGACIÓN</div></aside><nav class="bottomnav"></nav>';}
function home(){return '<div>HOME</div>';}function arslanPerfScreen(){return home();}
async function handleAction(){return;}function render(){return;}function download(){}function cloudCanEdit(){return true;}
function commit(message=''){toastMessage=message;}
const confirm=()=>true;
`;

const api=new Function('structuredClone',motor+'\n'+identity+'\n'+operations+'\n'+providers+'\n'+prelude+'\n'+quick+`;return {
 createState,importBlocks,totals,pendingPurchases,deliveryPlan,productStatus,
 arslanQuickIndex,arslanQuickView,arslanQuickBackup,arslanQuickReadBackups,
 handleAction,home,nav,getState:()=>state,setState:value=>{state=value;},getQuick:()=>ARSLAN_QUICK,
 getStorage:()=>localStorage
};`)(structuredClone);

let passed=0;const test=async(name,fn)=>{await fn();passed++;console.log('OK '+name);};

await test('El índice temporal no modifica pedidos ni movimientos',()=>{
 const s=api.createState();api.importBlocks(s,'PEDIDO SP\n2 TOMATE RAMA\n1 PERA EDEN\nPEDIDO SL\n1 BANANA');api.setState(s);
 const before=JSON.stringify(s),index=api.arslanQuickIndex(s);
 assert.equal(JSON.stringify(s),before);assert.equal(index.review.length,1);assert.ok(index.unassigned.length>=2);assert.equal(index.deliveries.length,0);
});

await test('La vista rápida usa carga progresiva y acceso visible',()=>{
 const s=api.createState();api.importBlocks(s,'PEDIDO SP\n2 TOMATE RAMA\n1 BANANA\n1 PEPINO');api.setState(s);
 api.getQuick().limit=1;const html=api.arslanQuickView();
 assert.match(html,/Modo rápido/);assert.match(html,/quick-more/);assert.match(api.home(),/ABRIR MODO RÁPIDO/);assert.match(api.nav(),/data-key="rapido"/);
});

await test('Asignar desde Modo rápido se puede deshacer sin tocar pedidos',async()=>{
 const s=api.createState();api.importBlocks(s,'PEDIDO SP\n2 TOMATE RAMA');api.setState(s);const before=JSON.stringify(s.orders);
 await api.handleAction('quick-assign','TOMATE RAMA|BULTO','','');
 assert.equal(s.allocations.filter(item=>item.status==='draft').length,1);assert.equal(JSON.stringify(s.orders),before);
 await api.handleAction('quick-undo','','','');
 assert.equal(s.allocations.filter(item=>item.status==='draft').length,0);assert.equal(JSON.stringify(s.orders),before);
});

await test('Compra rápida y deshacer conservan el historial y dejan neto cero',async()=>{
 const s=api.createState();api.importBlocks(s,'PEDIDO SP\n2 BANANA');api.setState(s);const before=JSON.stringify(s.orders);
 await api.handleAction('quick-buy','BANANA|BULTO','','');
 assert.equal(api.productStatus(s,'BANANA|BULTO').manuallyBought,2);
 await api.handleAction('quick-undo','','','');
 assert.equal(api.productStatus(s,'BANANA|BULTO').manuallyBought,0);assert.equal(JSON.stringify(s.orders),before);assert.ok(s.manual.length>=2);
});

await test('Las copias rápidas son locales, limitadas y no cambian la jornada',()=>{
 const s=api.createState();api.importBlocks(s,'PEDIDO SP\n1 TOMATE RAMA');api.setState(s);const before=JSON.stringify(s);
 for(let i=0;i<5;i++)assert.equal(api.arslanQuickBackup('Copia '+i),true);
 assert.equal(api.arslanQuickReadBackups().length,3);assert.equal(JSON.stringify(s),before);
});

const build=readFileSync(new URL('../build.mjs',import.meta.url),'utf8');
assert.match(build,/modo-rapido\.js/);assert.match(build,/modo-rapido\.css/);
console.log('MODO RÁPIDO SEGURO: '+passed+' pruebas correctas');
