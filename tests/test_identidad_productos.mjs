import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const motor=readFileSync(new URL('../motor.mjs',import.meta.url),'utf8')
 .replace(/\bexport\s+(?=(?:const|function|class|let)\b)/g,'');
const identity=readFileSync(new URL('../identidad-productos.js',import.meta.url),'utf8');
const operations=readFileSync(new URL('../identidad-productos-operaciones.js',import.meta.url),'utf8');
const api=new Function('structuredClone',motor+'\n'+identity+'\n'+operations+`;return {
 createState,importBlocks,totals,matchCatalog,normalizedProductName,normalizedProductKey,
 sameProductKey,parseOrderLine,confirmProduct,suggest,assignSupplier,quickAssign,destinationLines,
 arslanIdentityUnit,arslanIdentityDuplicateSummary
};`)(structuredClone);

let passed=0;
const test=(name,fn)=>{fn();passed++;console.log('OK '+name);};
const state=()=>{
 const value=api.createState();
 for(const product of ['AGUACATE PRIMERA','AGUACATE LISO','AGUACATE TROPICAL','LIMON PRIMERA'])
  if(!value.catalog.includes(product))value.catalog.push(product);
 return value;
};

test('AGUACATE GRANEL de tres tiendas, plurales, orden y CAJA/SACO se muestra una sola vez',()=>{
 const s=state();
 api.importBlocks(s,`PEDIDO SP\n2 AGUACATE GRANEL\nPEDIDO SL\n1 CAJA AGUACATES GRANEL\nPEDIDO ST\n2 SACOS GRANEL AGUACATE`);
 const rows=api.totals(s).filter(row=>row.product==='AGUACATE GRANEL');
 assert.equal(rows.length,1);
 assert.equal(rows[0].unit,'BULTO');
 assert.equal(rows[0].total,5);
 assert.deepEqual(rows[0].by,{SP:2,SL:1,ST:2});
 assert.deepEqual(new Set(rows[0].sourceUnits),new Set(['BULTO','CAJA','SACO']));
});

test('CEBOLLA NORMAL en BULTO y SACO se agrupa como paquetes, pero KG sigue separado',()=>{
 const s=state();
 api.importBlocks(s,`PEDIDO SP\n8 CEBOLLA NORMAL\nPEDIDO ST\n1 SACO CEBOLLA NORMAL\n3 KG CEBOLLA NORMAL`);
 const rows=api.totals(s).filter(row=>row.product==='CEBOLLA NORMAL');
 assert.equal(rows.length,2);
 assert.equal(rows.find(row=>row.unit==='BULTO').total,9);
 assert.equal(rows.find(row=>row.unit==='KG').total,3);
});

test('Unidades equivalentes antiguas convergen sin tocar líneas originales',()=>{
 const s=state();
 assert.equal(api.arslanIdentityUnit(' cajas '),'BULTO');
 assert.equal(api.arslanIdentityUnit('SACOS'),'BULTO');
 assert.equal(api.arslanIdentityUnit('bultos'),'BULTO');
 assert.equal(api.arslanIdentityUnit('KGS'),'KG');
 assert.equal(api.sameProductKey(s,'CEBOLLA NORMAL|SACO','CEBOLLA NORMAL|BULTO'),true);
 assert.equal(api.sameProductKey(s,'CEBOLLA NORMAL|KG','CEBOLLA NORMAL|BULTO'),false);
});

test('Reconoce nombres reales equivalentes sin crear productos nuevos',()=>{
 const s=state();
 assert.equal(api.matchCatalog('LECHUGA ICEBERG',s),'ICEBERG');
 assert.equal(api.matchCatalog('PLÁTANO MACHO VERDE',s),'MACHO VERDE');
 assert.equal(api.matchCatalog('PLATANO MACHO MADURO',s),'MACHO MADURO');
 assert.equal(api.matchCatalog('PUERRO',s),'PUERROS');
 assert.equal(api.matchCatalog('ÑAME',s),'YAME');
 assert.equal(api.matchCatalog('CEBOLLA MORADA',s),'CEBOLLA ROJA');
});

test('Reconoce errata corta únicamente cuando existe un candidato claro',()=>{
 const s=state();
 assert.equal(api.matchCatalog('AGUACAT GRANEL',s),'AGUACATE GRANEL');
 assert.equal(api.matchCatalog('TOMATE ROSE',s),'TOMATE ROSA');
 assert.equal(api.parseOrderLine('2 AGUACAT GRANEL',s).review,false);
});

test('No mezcla variedades, calibres, maduración ni calidad',()=>{
 const s=state();
 const pairs=[
  ['GOLDEN 24|CAJA','GOLDEN 28|BULTO'],
  ['TOMATE RAMA|BULTO','TOMATE ROSA|BULTO'],
  ['MACHO VERDE|BULTO','MACHO MADURO|BULTO'],
  ['AGUACATE GRANEL|BULTO','AGUACATE LISO|BULTO'],
  ['CEBOLLA NORMAL|SACO','CEBOLLA DULCE|BULTO'],
  ['LIMON PRIMERA|BULTO','LIMON SEGUNDA|BULTO']
 ];
 for(const [a,b] of pairs)assert.equal(api.sameProductKey(s,a,b),false,a+' no debe mezclarse con '+b);
});

test('Crear producto usa el existente equivalente y no duplica catálogo',()=>{
 const s=state(),before=s.catalog.length;
 const line={id:'manual_iceberg',raw:'1 LECHUGA ICEBERG',sourceName:'LECHUGA ICEBERG',product:'LECHUGA ICEBERG',q:1,unit:'BULTO',dest:'SP',review:true,issues:['PRODUCTO_NO_EN_CATALOGO'],suggestions:[]};
 s.orders.push(line);
 const result=api.confirmProduct(s,line.id,'LECHUGA ICEBERG',{create:true,remember:true});
 assert.equal(result,'ICEBERG');
 assert.equal(line.product,'ICEBERG');
 assert.equal(s.catalog.length,before);
});

test('No deja crear un nombre genérico ambiguo como AGUACATE',()=>{
 const s=state();
 const line={id:'ambiguous',raw:'1 AGUACATE',sourceName:'AGUACATE',product:'AGUACATE',q:1,unit:'BULTO',dest:'SP',review:true,issues:['PRODUCTO_NO_EN_CATALOGO'],suggestions:[]};
 s.orders.push(line);
 assert.throws(()=>api.confirmProduct(s,line.id,'AGUACATE',{create:true}),/Nombre ambiguo/);
});

test('Las sugerencias respetan calibres y proponen el producto parecido correcto',()=>{
 const s=state();
 assert.ok(api.suggest('AGUACAT GRANE',s.catalog).includes('AGUACATE GRANEL'));
 assert.deepEqual(api.suggest('GOLDEN 29',s.catalog).filter(name=>/GOLDEN (24|28)/.test(name)),[]);
});

test('Asignación con una clave antigua no crea otro borrador y se puede desasignar',()=>{
 const s=state();
 api.importBlocks(s,`PEDIDO SP\n1 SACO CEBOLLA NORMAL\nPEDIDO SL\n2 CEBOLLA NORMAL`);
 const row=api.totals(s).find(item=>item.product==='CEBOLLA NORMAL'&&item.unit==='BULTO');
 assert.equal(row.total,3);
 api.assignSupplier(s,'CEBOLLA NORMAL|SACO','ESMO',3);
 assert.equal(s.allocations.length,1);
 assert.equal(s.allocations[0].key,row.key);
 assert.equal(api.quickAssign(s,row.key,'ESMO'),'DESASIGNADO');
 assert.equal(s.allocations.length,0);
});

test('El pedido individual también agrupa nombres y unidades equivalentes',()=>{
 const s=state();
 api.importBlocks(s,`PEDIDO SP\n2 AGUACATE GRANEL\n1 CAJA AGUACATES GRANEL`);
 const rows=api.destinationLines(s,'SP');
 assert.equal(rows.length,1);
 assert.equal(rows[0].product,'AGUACATE GRANEL');
 assert.equal(rows[0].unit,'BULTO');
 assert.equal(rows[0].q,3);
});

test('El diagnóstico de duplicados no modifica los datos',()=>{
 const s=state();
 api.importBlocks(s,`PEDIDO SP\n2 AGUACATE GRANEL\nPEDIDO SL\n1 SACO AGUACATES GRANEL`);
 const before=JSON.stringify(s),report=api.arslanIdentityDuplicateSummary(s);
 assert.equal(JSON.stringify(s),before);
 const group=report.find(item=>item.product==='AGUACATE GRANEL');
 assert.ok(group);
 assert.equal(group.total,3);
 assert.equal(group.lines,2);
});

console.log('IDENTIDAD DE PRODUCTOS: '+passed+' pruebas correctas');
