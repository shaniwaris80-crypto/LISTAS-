import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';

const source=readFileSync(new URL('../conflicto-seguro-ui.js',import.meta.url),'utf8');
const empty={day:'2026-12-22',orders:[],allocations:[],manual:[],receipts:[],delivery:{},sentMessages:[],history:[]};
const remote={day:'2026-12-22',orders:[{id:'pedido-1'}],allocations:[{id:'prov-1',status:'sent'}],manual:[],receipts:[],delivery:{},sentMessages:[{id:'envio-1'}],history:[]};
let downloads=0,usedRemote=0,originalCalls=0,renders=0;
const context=createContext({
 console,Date,JSON,
 LOCAL:empty,REMOTE:remote,
 cloudEngine:{
  conflict:{local:empty,remote:{revision:7,data:remote}},
  async useRemote(){usedRemote++;this.conflict=null;}
 },
 state:empty,cloudStatus:'conflicto',cloudUser:{email:'operador@example.com'},cloudMessage:'Conflicto en jornada',
 cloudPanel:()=>'<div>panel anterior</div>',accountView:()=>'<div class="account-cards"></div>',
 handleAction:async()=>{originalCalls++;},
 esc:value=>String(value??''),pill:value=>`<span>${value}</span>`,btn:(action,text)=>`<button data-action="${action}">${text}</button>`,
 syncBadge:()=>'',teamPanel:()=>'',
 download(){downloads++;},render(){renders++;},toastMessage:'',tab:'inicio'
});
runInContext(source,context,{filename:'conflicto-seguro-ui.js'});

const panel=runInContext('arslanConflictPanel()',context);
assert.match(panel,/Recuperar Firebase sin perder datos/);
assert.match(panel,/Este dispositivo está vacío/);
assert.doesNotMatch(panel,/Publicar únicamente este dispositivo/);
assert.doesNotMatch(panel,/Combinar sin perder datos/);
assert.equal(runInContext('arslanConflictRecoveryMode().safeRemoteRecovery',context),true);

await runInContext("handleAction('cloud-recover-remote-safe','','','')",context);
assert.equal(usedRemote,1,'Debe recuperar la copia remota sin escribir sobre Firebase');
assert.equal(downloads,1,'Debe descargar las dos copias antes de recuperar');
assert.equal(originalCalls,0,'No debe pasar por una acción destructiva anterior');
assert.equal(runInContext('tab',context),'cuenta');
assert.match(runInContext('toastMessage',context),/Jornada recuperada desde Firebase/);

runInContext(`cloudEngine.conflict={local:LOCAL,remote:{revision:8,data:REMOTE}};cloudStatus='conflicto';toastMessage='';`,context);
await runInContext("handleAction('cloud-publish-local','','','')",context);
assert.equal(originalCalls,0,'Una copia local vacía nunca debe publicarse sobre Firebase');
assert.match(runInContext('toastMessage',context),/Operación bloqueada/);
assert.ok(renders>=2);

console.log('CONFLICTO LOCAL VACÍO: recuperación Firebase visible y publicación vacía bloqueada');
