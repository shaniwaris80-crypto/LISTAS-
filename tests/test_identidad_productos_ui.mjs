import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const motor=read('motor.mjs').replace(/\bexport\s+(?=(?:const|function|class|let)\b)/g,'');
const identity=read('identidad-productos.js');
const operations=read('identidad-productos-operaciones.js');
const providers=read('identidad-productos-proveedores.js');
const api=new Function('structuredClone',motor+'\n'+identity+'\n'+operations+'\n'+providers+`;return {
 createState,importBlocks,totals,supplierLines,supplierDraftTXT,sameProductKey
};`)(structuredClone);

const state=api.createState();
state.allocations.push(
 {id:'a1',key:'AGUACATE GRANEL|CAJA',supplier:'ESMO',q:2,status:'draft'},
 {id:'a2',key:'AGUACATES GRANEL|SACO',supplier:'ESMO',q:1,status:'draft'}
);
const rows=api.supplierLines(state,'ESMO',false);
assert.equal(rows.length,1);
assert.equal(rows[0].product,'AGUACATE GRANEL');
assert.equal(rows[0].key,'AGUACATE GRANEL|BULTO');
assert.equal(rows[0].q,3);
assert.deepEqual(rows[0].sourceIds,['a1','a2']);
assert.equal(api.supplierDraftTXT(state,'ESMO'),'3AGUACATE GRANEL');

const ui=read('identidad-productos-ui.js');
assert.match(ui,/arslanIdentityUnit\(line\.unit\)/);
assert.match(ui,/sameProductKey\(state,item\.key,row\.key\).*status==='draft'/s);
assert.match(ui,/action==='unassign'/);
assert.match(ui,/Duplicados unificados/);
assert.match(ui,/KG, manojos y unidades permanecen separados/);

console.log('IDENTIDAD EN PROVEEDORES Y UI: 12 comprobaciones correctas');
