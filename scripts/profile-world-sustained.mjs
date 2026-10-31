// Optional external Playwright harness; no runtime dependency is added.
// Start Vite, then set PLAYWRIGHT_MODULE to its installed index.mjs if needed.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const output=process.env.WORLD_REPORT_DIR ?? '.world-review.local';
mkdirSync(output,{recursive:true});
import {writeFileSync} from 'node:fs';
const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),headless:true,args:['--disable-background-timer-throttling']});
try {
const page=await browser.newPage({viewport:{width:1280,height:900}});const errors=[];
page.on('pageerror',e=>{errors.push(String(e));console.log('PAGE ERROR',String(e))});page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.log(m.text())}});
await page.route('**/src/main.ts*',async route=>{const response=await route.fetch();await route.fulfill({response,body:(await response.text()).replace('void experience.start();','window.__experience = experience; void experience.start();')})});
await page.goto(process.env.WORLD_URL ?? 'http://127.0.0.1:5173'); await page.waitForFunction(()=>window.__experience?.cameras,null,{timeout:120000});await page.waitForTimeout(2000);
const results=[];
for(const name of ['residential','overview']){
 await page.evaluate(name=>{const e=window.__experience;e.physics.reset(e.carState,e.world.road.spawn(.015));e.physics.render(e.studio.vehicle);e.cameras.setMode('miniature');e.cameras.reseed();if(name==='overview'){e.cameras.setDevelopmentOrbit(true);e.camera.position.set(164,160,-128);e.controls.target.set(28,0,27);e.controls.update()}},name);await page.waitForTimeout(2000);
 results.push(await page.evaluate(async name=>{const e=window.__experience,frames=[];let last=performance.now(),start=last;await new Promise(resolve=>{function frame(t){frames.push(t-last);last=t;if(t-start<15000)requestAnimationFrame(frame);else resolve()}requestAnimationFrame(frame)});const sorted=frames.slice(5).sort((a,b)=>a-b);return {name,samples:sorted.length,meanMs:sorted.reduce((a,b)=>a+b)/sorted.length,p95Ms:sorted[Math.floor(sorted.length*.95)],maxMs:sorted.at(-1),calls:e.renderer.info.render.calls}},name));
}
const shadowImpact=await page.evaluate(()=>{const e=window.__experience,r=e.renderer,scene=e.studio.scene,camera=e.cameras.camera,enabled=r.shadowMap.enabled;
 try{r.render(scene,camera);const withShadows={...r.info.render};r.shadowMap.enabled=false;r.render(scene,camera);return {withShadows,withoutShadows:{...r.info.render}}}finally{r.shadowMap.enabled=enabled}
});
writeFileSync(output+'/sustained.json',JSON.stringify({results,shadowImpact,errors},null,2));assert.deepEqual(errors,[]);console.log(JSON.stringify({results,shadowImpact}));
}finally{await browser.close()}
