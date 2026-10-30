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
const views=[['residential',.015],['store',.085],['store-approach',.055],['river',.48],['bridge',.30517578125],['bridge-river',.30517578125,[81,19,29],[53,1,52]],['mountain',.22,[55,18,25],[28,6,64]],['overview',.015,[164,160,-128],[28,0,27]],['miniature-wide',.30517578125],['cockpit',.015],['hero',.085,[7,3.5,18],[-1,1,25]]];
const results=[];
for(const [name,u,pos,target] of views){
 await page.evaluate(({name,u,pos,target})=>{const e=window.__experience;e.physics.reset(e.carState,e.world.road.spawn(u));e.physics.render(e.studio.vehicle);e.cameras.miniature.settings.distance=name==='miniature-wide'?280:27;e.cameras.reseed();if(pos){e.cameras.setDevelopmentOrbit(true);e.camera.position.set(...pos);e.controls.target.set(...target);e.controls.update()}else{e.cameras.setMode(name==='cockpit'?'cockpit':'miniature')}}, {name,u,pos,target});
 await page.waitForTimeout(1200);await page.screenshot({path:output+'/'+name+'.png'});
 results.push(await page.evaluate(async name=>{const e=window.__experience,frames=[];let last=performance.now();await new Promise(resolve=>{function frame(t){frames.push(t-last);last=t;if(frames.length<180)requestAnimationFrame(frame);else resolve()}requestAnimationFrame(frame)});const samples=frames.slice(5).sort((a,b)=>a-b);const mats=new Set(),textures=new Set();let triangles=0,shadows=0; e.studio.scene.traverseVisible(o=>{if(o.isMesh){triangles+=(o.geometry.index?.count??o.geometry.getAttribute('position').count)/3*(o.isInstancedMesh?o.count:1);if(o.castShadow)shadows++;for(const m of Array.isArray(o.material)?o.material:[o.material]){mats.add(m);for(const value of Object.values(m))if(value?.isTexture)textures.add(value)}}});let textureBytes=0;for(const t of textures){const i=t.image;if(i?.width)textureBytes+=i.width*i.height*4*4/3};return{name,environment:e.world.stats,triangles,materials:mats.size,textureCount:textures.size,textureBytes,shadows,render:{...e.renderer.info.render},memory:{...e.renderer.info.memory},frameMs:samples.reduce((a,b)=>a+b)/samples.length,medianMs:samples[Math.floor(samples.length*.5)],p95Ms:samples[Math.floor(samples.length*.95)],maxMs:samples.at(-1),contacts:e.physics.wheelState.map(w=>w.contact)}},name));
}

// Exercise trusted keyboard driving after resetting to the residential straight.
await page.evaluate(()=>{const e=window.__experience;e.physics.reset(e.carState);e.physics.render(e.studio.vehicle);e.cameras.setMode('miniature');e.cameras.reseed()});
await page.keyboard.press('KeyE');await page.waitForTimeout(2200);await page.keyboard.down('KeyW');await page.waitForTimeout(1500);await page.keyboard.up('KeyW');
const forward=await page.evaluate(()=>window.__experience.carState.speed);assert.ok(forward>1);
await page.keyboard.down('KeyS');await page.waitForTimeout(2500);await page.keyboard.up('KeyS');const stopped=await page.evaluate(()=>window.__experience.carState.speed);assert.ok(Math.abs(stopped)<.3);
await page.keyboard.down('KeyS');await page.waitForTimeout(1000);await page.keyboard.up('KeyS');const reverse=await page.evaluate(()=>window.__experience.carState.speed);assert.ok(reverse< -1);
await page.evaluate(()=>{const e=window.__experience;e.physics.reset(e.carState);e.physics.render(e.studio.vehicle);e.cameras.reseed()});await page.waitForTimeout(1800);
assert.ok(await page.evaluate(()=>window.__experience.physics.wheelState.every(w=>w.contact)));
const extra=await page.evaluate(()=>{const e=window.__experience,g=e.renderer.getContext(),ext=g.getExtension('WEBGL_debug_renderer_info');return {gpu:ext?g.getParameter(ext.UNMASKED_RENDERER_WEBGL):g.getParameter(g.RENDERER),sky:{width:e.studio.scene.background.image.width,height:e.studio.scene.background.image.height},environment:{width:e.studio.scene.environment.image.width,height:e.studio.scene.environment.image.height,type:e.studio.scene.environment.type}}});
await page.evaluate(()=>window.__experience.dispose());
writeFileSync(output+'/profile.json',JSON.stringify({results,errors,driving:{forward,stopped,reverse,reset:true},extra},null,2));
await browser.close();assert.deepEqual(errors,[]);console.log('PASS screenshots, performance, native driving/reverse/reset and disposal; report: '+output+'/profile.json');






} finally { await browser.close(); }
