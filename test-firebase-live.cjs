/* Explicit opt-in; production Firebase is contacted only with newly created QA identities.
   No existing account, UID, customer or workspace is accessed. Cleanup deletes only test paths. */
const fs=require('node:fs'),http=require('node:http'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {chromium,devices}=require('playwright');
if(process.env.ARSLAN_LIVE_QA!=='1')throw Error('Explicit live QA opt-in required');
const source=fs.readFileSync(__dirname+'/index.html','utf8');
const server=http.createServer((req,res)=>{res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(source);});
const timeout=(p,label,ms=45000)=>Promise.race([p,new Promise((_,reject)=>{let t=setTimeout(()=>reject(Error(label+' timed out')),ms);t.unref();})]);
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 const contexts=[],accounts=[];let ownerUid;
 const url='http://127.0.0.1:'+server.address().port+'/';
 const tag=crypto.randomUUID().replaceAll('-',''),password=crypto.randomBytes(24).toString('hex');
 async function make(kind){
  const c=await browser.newContext({...devices['Pixel 7'],acceptDownloads:true});contexts.push(c);
  const p=await c.newPage();p.on('dialog',d=>d.accept());await p.goto(url);
  await p.waitForFunction(()=>!!cloudAdapter,{timeout:45000});
  const email='arslan-qa-'+kind+'-'+tag+'@example.com';
  const rec={p,email,c};accounts.push(rec);
  await timeout(p.evaluate(async({email,password})=>{accessUnlocked=true;await cloudAdapter.signUp(email,password);},{email,password}), 'signup');
  rec.created=true;
  await p.waitForFunction(()=>cloudUser?.id&&cloudEngine&&cloudStatus==='esperando_origen',{timeout:45000});
  rec.uid=await p.evaluate(()=>cloudUser.id);return rec;
 }
 const status=(p,rev)=>p.waitForFunction(r=>cloudStatus==='sincronizado'&&cloudEngine.revision>=r,rev,{timeout:45000});
 try{
  const owner=await make('owner');ownerUid=owner.uid;
  const worker=await make('worker');
  assert.notEqual(owner.uid,worker.uid);
  const revision=await timeout(owner.p.evaluate(async()=>{
   importBlocks(state,'PEDIDO SP\n3 TOMATE RAMA\nPEDIDO SL\n2 TOMATE RAMA\nPEDIDO ST\n2 BANANA');
   const tomato=totals(state).find(x=>x.product==='TOMATE RAMA'),banana=totals(state).find(x=>x.product==='BANANA');
   manualBuySafe(state,tomato.key,5);manualBuySafe(state,banana.key,2);
   state.qaMarker='isolated-firebase-test';
   const doc=await cloudAdapter.create(state);
   await cloudEngine.refresh(true);
   return doc.revision;
  }),'create');
  assert.equal(revision,1);await status(owner.p,1);
  // Before the owner grants access, the other freshly created account must not read the test workspace.
  const denied=await timeout(worker.p.evaluate(async uid=>{
   cloudAdapter.setWorkspaceOwner(uid);try{await cloudAdapter.read();return false;}catch(e){return /permission/i.test(e.code+' '+e.message);}
  },owner.uid),'unauthorized read');assert.equal(denied,true);
  await timeout(owner.p.evaluate(uid=>cloudAdapter.addMember(uid),worker.uid),'grant member');
  await worker.p.evaluate(uid=>{localStorage.setItem(KEY+':team:'+cloudUser.id,uid);},owner.uid);
  await worker.p.reload();await worker.p.waitForFunction(()=>cloudUser&&cloudEngine&&cloudStatus==='sincronizado',{timeout:45000});
  await worker.p.evaluate(()=>{accessUnlocked=true;render();});
  assert.equal(await worker.p.evaluate(()=>state.orders.length),3);
  assert.equal(await worker.p.evaluate(()=>state.qaMarker),'isolated-firebase-test');
  // Simultaneous mutations of different destinations are committed exactly once.
  const op={action:'ajustar',key:'TOMATE RAMA|BULTO',quantity:1,expectedDelivered:0,expectedAllowed:3};
  async function mutate(p,dest,allowed){return timeout(p.evaluate(async({op,dest,allowed})=>cloudAdapter.mutateDelivery({...op,dest,expectedAllowed:allowed,day:state.day,historyLength:state.history.length}),{op,dest,allowed}),'delivery CAS');}
  const [a,b]=await Promise.all([mutate(owner.p,'SP',3),mutate(worker.p,'SL',2)]);
  assert.equal(a.changed,true);assert.equal(b.changed,true);
  await Promise.all([status(owner.p,3),status(worker.p,3)]);
  const remote=await owner.p.evaluate(()=>cloudAdapter.read());
  assert.equal(remote.data.delivery['TOMATE RAMA|BULTO@SP'],1);assert.equal(remote.data.delivery['TOMATE RAMA|BULTO@SL'],1);
  const duplicate=await mutate(worker.p,'SP',3);assert.equal(duplicate.changed,false);
  // Disconnect the worker SDK, keep a local edit, reconnect, then verify the owner receives it.
  await worker.p.evaluate(async()=>{
   const {appSDK,dbSDK}=await arslanFastDeliverySDK();dbSDK.goOffline(dbSDK.getDatabase(appSDK.getApp('arslan-listas-next')));
   state.qaOfflineMarker='retained';cloudEngine.keepLocal(state);
  });
  assert.equal(await worker.p.evaluate(()=>JSON.parse(localStorage.getItem(KEY+':user:'+cloudUser.id+':team:'+teamOwnerUid)).state.qaOfflineMarker),'retained');
  await worker.p.evaluate(async()=>{const {appSDK,dbSDK}=await arslanFastDeliverySDK();dbSDK.goOnline(dbSDK.getDatabase(appSDK.getApp('arslan-listas-next')));void cloudEngine.refresh(true);});
  await Promise.all([status(owner.p,4),status(worker.p,4)]);
  assert.equal(await owner.p.evaluate(()=>state.qaOfflineMarker),'retained');
  await worker.p.reload();await status(worker.p,4);assert.equal(await worker.p.evaluate(()=>state.qaOfflineMarker),'retained');
  // Real queued delivery survives closing the page completely (sessionStorage is gone).
  const queueSaved=await worker.p.evaluate(async()=>{
   accessUnlocked=true;tab='reparto';selectedDeliveryDest='SP';render();
   const {appSDK,dbSDK}=await arslanFastDeliverySDK();dbSDK.goOffline(dbSDK.getDatabase(appSDK.getApp('arslan-listas-next')));
   arslanFastDeliveryEnqueue('ajustar','TOMATE RAMA|BULTO','SP',1);
   return ARSLAN_FAST_DELIVERY.queue.length===1&&!!localStorage.getItem(proQueuePrefix()+ARSLAN_FAST_DELIVERY.queue[0].id);
  });
  assert.equal(queueSaved,true);
  await worker.p.close();worker.p=await worker.c.newPage();await worker.p.goto(url);
  await Promise.all([owner.p.waitForFunction(()=>state.delivery['TOMATE RAMA|BULTO@SP']===2,null,{timeout:45000}),worker.p.waitForFunction(()=>state.delivery['TOMATE RAMA|BULTO@SP']===2&&ARSLAN_FAST_DELIVERY.queue.length===0,null,{timeout:45000})]).catch(async e=>{console.log('Queue diagnostics',await worker.p.evaluate(()=>({status:cloudStatus,revision:cloudEngine?.revision,queue:ARSLAN_FAST_DELIVERY.queue.map(x=>({status:x.status,expected:x.expectedDelivered})),error:ARSLAN_FAST_DELIVERY.lastError,delivered:state.delivery['TOMATE RAMA|BULTO@SP']})));throw e;});
  const finalDoc=await owner.p.evaluate(()=>cloudAdapter.read());
  assert.equal(finalDoc.data.delivery['TOMATE RAMA|BULTO@SP'],2);
  assert.equal(await worker.p.evaluate(()=>ARSLAN_FAST_DELIVERY.queue.length),0);
  // Same baseline, two separate browser contexts, concurrent supplier drafts.
  await owner.p.evaluate(async()=>{
   accessUnlocked=true;importBlocks(state,'PEDIDO SP\n3 MANGO\n2 PEPINO\n1 PINA\n4 ZANAHORIA');
   cloudEngine.keepLocal(state);await cloudEngine.flush();
  });
  await Promise.all([owner.p.waitForFunction(()=>state.orders.length===7&&cloudStatus==='sincronizado'),worker.p.waitForFunction(()=>state.orders.length===7&&cloudStatus==='sincronizado')]);
  const prepare=(p,choices)=>p.evaluate(choices=>{
   accessUnlocked=true;for(const [product,provider] of choices){const row=totals(state).find(r=>r.product===product);if(!row)throw Error('Missing fixture product');quickAssign(state,row.key,provider);}
   proLog(state,'QA','Concurrent assignment');cloudEngine.keepLocal(state);clearTimeout(cloudEngine.timer);
  },choices);
  await Promise.all([prepare(owner.p,[['MANGO','ESMO'],['PEPINO','ESMO'],['PINA','MONTENEGRO']]),prepare(worker.p,[['MANGO','ESMO'],['PEPINO','MONTENEGRO'],['ZANAHORIA','MONTENEGRO']])]);
  await Promise.all([owner.p.evaluate(()=>cloudEngine.flush()),worker.p.evaluate(()=>cloudEngine.flush())]);
  const converged=()=>cloudStatus==='sincronizado'&&state.allocations.length===4&&proOpenAssignmentReviews(state).length===1;
  await Promise.all([owner.p.waitForFunction(converged,null,{timeout:45000}),worker.p.waitForFunction(converged,null,{timeout:45000})]);
  const negotiated=await owner.p.evaluate(()=>({mango:supplierDraftTXT(state,'ESMO'),monty:supplierDraftTXT(state,'MONTENEGRO'),review:proOpenAssignmentReviews(state)[0],total:state.allocations.filter(a=>a.key==='MANGO|BULTO').reduce((n,a)=>n+a.q,0)}));
  assert.equal(negotiated.total,3);assert.match(negotiated.mango,/3MANGO/);assert.doesNotMatch(negotiated.mango,/PEPINO/);assert.doesNotMatch(negotiated.monty,/PEPINO/);
  assert.match(negotiated.monty,/1PINA/);assert.match(negotiated.monty,/4ZANAHORIA/);
  await owner.p.evaluate(async()=>{proResolveAssignment(state,proOpenAssignmentReviews(state)[0].id,true);cloudEngine.keepLocal(state);await cloudEngine.flush();});
  await Promise.all([owner.p.waitForFunction(()=>proOpenAssignmentReviews(state).length===0&&cloudStatus==='sincronizado'),worker.p.waitForFunction(()=>proOpenAssignmentReviews(state).length===0&&cloudStatus==='sincronizado')]);
  assert.equal(await owner.p.evaluate(()=>state.allocations.filter(a=>a.key==='PEPINO|BULTO').reduce((n,a)=>n+a.q,0)),2);
  console.log('PASS concurrent supplier assignments: same intent deduplicated, divergent intent reviewed per product, independent products retained and supplier TXT correct.');
  // The actual confirmation must authorize the same quantity on the other phone.
  await owner.p.evaluate(async()=>{markSupplierSent(state,'ESMO');cloudEngine.keepLocal(state);await cloudEngine.flush();});
  await worker.p.waitForFunction(()=>cloudStatus==='sincronizado'&&state.allocations.some(a=>a.key==='MANGO|BULTO'&&a.status==='sent')&&authorizedQty(state,'MANGO|BULTO')===3,null,{timeout:45000});
  assert.equal(await worker.p.evaluate(()=>deliveryPlan(state).eligible.find(r=>r.key==='MANGO|BULTO'&&r.dest==='SP').allowed),3);
  assert.equal(await worker.p.evaluate(()=>state.receipts.length),0);
  assert.equal(await worker.p.evaluate(()=>pendingPurchases(state).find(r=>r.key==='MANGO|BULTO').remainingToBuy),0);
  console.log('PASS supplier confirmation instantly authorizes distribution on second device without receipts or duplicate purchases.');
  await timeout(owner.p.evaluate(uid=>cloudAdapter.revokeMember(uid),worker.uid),'revoke');
  // A transaction can abort locally without contacting the server if a cached revision is stale.
  // Prove the deployed security rule with a direct valid write to the synthetic document only.
  const revoked=await timeout(worker.p.evaluate(async({ownerUid,doc})=>{
   const {appSDK,dbSDK}=await arslanFastDeliverySDK();
   const db=dbSDK.getDatabase(appSDK.getApp('arslan-listas-next'));
   const ref=dbSDK.ref(db,'arslanListas/'+ARSLAN_FIREBASE_WORKSPACE+'/'+ownerUid+'/document');
   try{await dbSDK.set(ref,{...doc,revision:doc.revision+1,data:{...doc.data,qaForbiddenWrite:true}});return false;}catch(e){return /permission/i.test(e.code+' '+e.message);}
  },{ownerUid,doc:finalDoc}),'revoked write');
  assert.equal(revoked,true);
  await worker.p.reload();await worker.p.waitForFunction(()=>cloudStatus==='permiso_denegado',null,{timeout:45000});
  console.log('PASS production Firebase: synthetic identities, owner/member rules, permission rejection, real RTDB CAS, simultaneous delivery, duplicate rejection, reconnect, reload and durable delivery queue after closing the page.');
 }finally{
  let cleanupOK=true;
  for(const rec of accounts.reverse()){
   if(!rec.created)continue;
   try{await timeout(rec.p.evaluate(async({email,ownerUid})=>{
    if(cloudEngine)cloudEngine.stop();
    const [appSDK,authSDK,dbSDK]=await Promise.all([import(FIREBASE_SDK_BASE+'/firebase-app.js'),import(FIREBASE_SDK_BASE+'/firebase-auth.js'),import(FIREBASE_SDK_BASE+'/firebase-database.js')]);
    const app=appSDK.getApp('arslan-listas-next'),auth=authSDK.getAuth(app),user=auth.currentUser;
    if(!user||user.email!==email||!email.endsWith('@example.com')||!email.startsWith('arslan-qa-'))throw Error('Unexpected cleanup identity');
    if(user.uid===ownerUid){
     const root='arslanListas/'+ARSLAN_FIREBASE_WORKSPACE+'/'+user.uid;
     const db=dbSDK.getDatabase(app);
     // Rules allow deletion only at document/member paths; never delete parent.
     const members=await dbSDK.get(dbSDK.ref(db,root+'/members'));
     for(const id of Object.keys(members.val()||{}))await dbSDK.remove(dbSDK.ref(db,root+'/members/'+id));
     await dbSDK.remove(dbSDK.ref(db,root+'/document'));
    }
    await authSDK.deleteUser(user);
   },{email:rec.email,ownerUid}),'cleanup',25000);}
   catch(e){cleanupOK=false;console.error('QA cleanup failed:',e.message);}
  }
  await browser.close();server.close();
  if(!cleanupOK)throw Error('Isolated QA cleanup incomplete');
 }
})().catch(e=>{console.error('LIVE QA FAILED:',e.stack||e.message);server.close();process.exitCode=1;});
