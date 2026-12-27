const fs=require('fs'),http=require('http'),assert=require('assert/strict');
const {chromium,webkit,devices}=require('playwright');
const engine=process.env.QA_ENGINE==='webkit'?webkit:chromium;
const source=fs.readFileSync(__dirname+'/index.html','utf8').replace('const CLOUD_ENABLED=ARSLAN_CLOUD_ACTIVE;','const CLOUD_ENABLED=false;');
const server=http.createServer((req,res)=>{res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(source);});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await engine.launch({headless:true});
 const c=await browser.newContext({...devices[process.env.QA_ENGINE==='webkit'?'iPhone 13':'Pixel 7']});
 await c.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:')?r.continue():r.abort());
 const p=await c.newPage();p.on('dialog',d=>d.accept());const errors=[];p.on('pageerror',e=>errors.push(e.message));
 try{
  await p.goto('http://127.0.0.1:'+server.address().port+'/');
  await p.evaluate(()=>{const names=state.catalog.slice(0,65);for(const dest of ['SP','SL','ST'])importBlocks(state,'PEDIDO '+dest+'\n'+names.map(x=>'3 '+x).join('\n'));tab='compras';render();});
  assert.ok(await p.locator('.purchase-item').count()>40);
  const row=p.locator('.purchase-item').nth(22);
  await row.locator('summary').click();await row.locator('[data-action="destqty"][data-target="1"]').first().scrollIntoViewIfNeeded();
  const before=await row.evaluate(el=>({top:el.getBoundingClientRect().top,y:scrollY,key:el.dataset.productKey}));
  const plus=row.locator('[data-action="destqty"][data-target="1"]').first();
  const start=Date.now();await plus.click();
  // Render completion: wait for confirmed local click; not for arbitrary timers.
  await p.waitForFunction(k=>totals(state).find(x=>x.key===k)?.total===10,before.key,{timeout:5000});
  const elapsed=Date.now()-start;
  await p.waitForTimeout(120);
  const after=await p.locator('.purchase-item').filter({has: p.locator('[data-key="'+encodeURIComponent(before.key)+'"]')}).first().evaluate(el=>({top:el.getBoundingClientRect().top,y:scrollY,open:el.querySelector('details').open}));
  assert.ok(after.y>100,'click must not return to top');assert.ok(after.open,'destination expansion stays open');
  assert.ok(Math.abs(after.top-before.top)<=35,'same product must remain at same viewport position: '+JSON.stringify({before,after}));
  await p.evaluate(()=>render());await p.waitForTimeout(120);
  const refresh=await p.evaluate(()=>scrollY);assert.ok(Math.abs(refresh-after.y)<=35,'remote-style render must not jump');
  const metrics=await p.evaluate(()=>({render:ARSLAN_PERF.lastRender.duration,rows:document.querySelectorAll('.purchase-item').length,overflow:document.documentElement.scrollWidth>innerWidth}));
  assert.equal(metrics.overflow,false);assert.ok(metrics.render<1000,'render budget 1000ms on shared runner');assert.ok(elapsed<2000,'click mutation budget 2s on shared runner');
  await p.locator('#searchRows').fill('TOMATE');await p.evaluate(()=>render());assert.equal(await p.locator('#searchRows').inputValue(),'TOMATE');assert.equal(await p.locator('.purchase-item:not([hidden])').count(),await p.locator('.purchase-item[data-search*=TOMATE]').count());
  assert.deepEqual(errors,[]);
  console.log('PASS mobile scroll: '+JSON.stringify({engine:process.env.QA_ENGINE||'chromium',elapsedMs:elapsed,renderMs:Math.round(metrics.render),rows:metrics.rows,scrollDelta:Math.round(after.top-before.top)}));
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
