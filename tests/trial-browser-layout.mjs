import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
const req=createRequire(import.meta.url);
const { chromium }=req(process.env.ORDERDESK_QA_PLAYWRIGHT);
const chrome=process.env.ORDERDESK_QA_CHROME;
assert.ok(chrome,"Use a trusted Chrome already installed.");
const output=process.env.ORDERDESK_QA_CAPTURE;
const root=new URL("../",import.meta.url);
const files=new Map([["/","index.html"],["/styles.css","styles.css"],["/trial-layout.css","trial-layout.css"],["/sandbox.js","sandbox.js"],["/sandbox-core.mjs","sandbox-core.mjs"],["/app.js","app.js"]]);
for(const a of ["orderdesk-icon.png","01-dashboard.png","02-mapping.png","03-review.png","04-fulfillment.png","05-publish.png","06-statement.png","orderdesk-guide.mp4"])files.set("/assets/"+a,"assets/"+a);
const mime={".png":"image/png",".mp4":"video/mp4",".css":"text/css",".html":"text/html",".js":"text/javascript",".mjs":"text/javascript"};
const s=createServer(async(r,w)=>{
 const rel=files.get(new URL(r.url,"http://127.0.0.1").pathname);
 if(!rel||r.method!=="GET")return w.writeHead(404).end();
 try {const b=await readFile(new URL(rel,root));w.writeHead(200,{"Content-Type":mime[path.extname(rel)],"Cache-Control":"no-store"}).end(b);}
 catch{w.writeHead(500).end();}
});
await new Promise((ok,bad)=>{s.once("error",bad);s.listen(0,"127.0.0.1",ok);});
const origin="http://127.0.0.1:"+s.address().port;
let browser;
const evidence=[];
const expectFocus=async(page,text)=>assert.match(await page.evaluate(()=>document.activeElement?.textContent??""),text);
const checkLayout=async(page,width)=>{
 const m=await page.evaluate(()=>({page:document.documentElement.scrollWidth, viewport:innerWidth,
  panel:document.querySelector(".od-workspace").clientWidth, content:document.querySelector(".od-workspace").scrollWidth,
  buttons:[...document.querySelectorAll(".od-step-btn")].map(b=>({w:Math.round(b.getBoundingClientRect().width),h:b.getBoundingClientRect().height})),
  horizontalWindow:scrollX}));
 assert.equal(m.viewport,width);
 assert.ok(m.page<=width,JSON.stringify(m));
 assert.ok(m.content<=m.panel,JSON.stringify(m));
 assert.equal(m.horizontalWindow,0);
 assert.ok(m.buttons.every(b=>b.w>=44&&b.h>=44),JSON.stringify(m));
 return m;
};
try{
 browser=await chromium.launch({executablePath:chrome,headless:true,chromiumSandbox:true});
 for(const width of [320,360,390,768,1280]){
  const context=await browser.newContext({viewport:{width,height:900},acceptDownloads:true,reducedMotion:width===390?"reduce":"no-preference"});
  const blocked=[],dynamic=[],errors=[];
  await context.route("**/*", async (r)=>{
   const u=r.request().url();
   if(!u.startsWith(origin+"/")&&!u.startsWith("blob:"+origin+"/")){blocked.push(u);return r.abort();}
   if(["fetch","xhr","websocket","eventsource"].includes(r.request().resourceType()))dynamic.push(u);
   return r.continue();
  });
  const page=await context.newPage();
  page.setDefaultTimeout(7000);
  page.on("pageerror",e=>errors.push(e.message));
  const sel=(x)=>page.locator(x);
  const step=(n)=>sel('[data-sb-step="'+n+'"]');
  assert.equal((await page.goto(origin+"/#sandbox",{waitUntil:"domcontentloaded"})).status(),200);
  const sample=sel("#sb-sample-clean");
  await sample.waitFor({state:"visible"});
  assert.equal(await sample.getAttribute("aria-pressed"),"false");
  assert.ok(await page.getByRole("heading",{name:/양파 8개/}).isVisible());
  if(width===1280){await sample.focus();await page.keyboard.press("Enter");}else await sample.click();
  await expectFocus(page,/검수 결과/);
  assert.equal(await sample.getAttribute("aria-pressed"),"true");
  assert.equal(await step(3).getAttribute("aria-current"),"step");
  const review=await checkLayout(page,width);
  await sel("#sb-goto-fulfill-btn").click();
  await expectFocus(page,/보낼 수량/);
  assert.equal(await step(4).getAttribute("aria-current"),"step");
  assert.equal(await sel("#sb-confirm-publish-btn").isDisabled(),true);
  const shipment=await checkLayout(page,width);
  const row=sel("#sb-ff-body tr").filter({hasText:"양파 10kg"});
  const field=row.getByRole("textbox",{name:/양파 10kg/});
  assert.equal(await field.inputValue(),"8");
  assert.equal(await row.getByRole("cell").count(),9);
  await field.scrollIntoViewIfNeeded();
  const bb=await field.boundingBox();
  assert.ok(bb&&bb.x>=0&&bb.x+bb.width<=width&&bb.height>=44,{width,bb});
  await field.fill("5");
  await field.press("Tab");
  await row.getByText(/부분 \(8→5\)/).waitFor();
  assert.equal(await field.inputValue(),"5");
  assert.equal(await row.locator('td[data-label="공급가액"]').textContent(),"90,000");
  assert.equal(await row.locator('td[data-label="부가세"]').textContent(),"9,000");
  assert.equal(await row.locator('td[data-label="합계"]').textContent(),"99,000");
  assert.equal(await sel("#sb-ff-total").textContent(),"708,400원");
  assert.equal(await sel("#sb-confirm-publish-btn").isDisabled(),true);
  if(output&&[390,1280].includes(width)){
   await page.screenshot({path:path.join(output,"shipment-"+width+".png")});
  }
  await step(5).click();
  await expectFocus(page,/거래명세서 미리보기/);
  assert.equal(await sel("#sb-dl-clean").isDisabled(),true);
  await sel("#sb-back-fulfill-btn").click();
  await sel("#sb-fulfill-check").check();
  assert.equal(await sel("#sb-confirm-publish-btn").isEnabled(),true);
  await sel("#sb-confirm-publish-btn").click();
  await expectFocus(page,/거래명세서 미리보기/);
  assert.equal(await sel("#sb-dl-clean").isEnabled(),true);
  const item=sel("#sb-statement-card tr").filter({hasText:"양파 10kg"});
  assert.equal(await item.locator('td[data-label="출고"]').textContent(),"5");
  assert.equal(await item.locator('td[data-label="합계"]').textContent(),"99,000원");
  const result=await checkLayout(page,width);
  if(output&&[390,1280].includes(width)) await page.screenshot({path:path.join(output,"result-"+width+".png")});
  const [download]=await Promise.all([page.waitForEvent("download"),sel("#sb-dl-clean").click()]);
  assert.equal(download.suggestedFilename(),"orderdesk-trial-cleaned.csv");
  const csv=await readFile(await download.path(),"utf8");
  assert.match(csv,/"한빛식자재","양파 10kg",8,5,18000,"별도",90000,9000,99000/);
  await sel("#sb-back-fulfill-btn").click();
  await field.fill("9");
  await field.press("Tab");
  assert.equal(await sel("#sb-confirm-publish-btn").isDisabled(),true);
  assert.equal(await sel("#sb-fulfill-check").isDisabled(),true);
  await step(5).click();
  assert.equal(await sel("#sb-dl-clean").isDisabled(),true);
  const motion=await sample.evaluate(e=>({duration:getComputedStyle(e).transitionDuration, reduction:matchMedia("(prefers-reduced-motion: reduce)").matches}));
  if(width===390)assert.deepEqual(motion,{duration:"0s",reduction:true});
  evidence.push({width,review,shipment,result,motion,case:"8→5, 99,000 for onions, 708,400 for sample"});
  assert.deepEqual(blocked,[]);assert.deepEqual(dynamic,[]);assert.deepEqual(errors,[]);
  await context.close();
 }
 console.log(JSON.stringify({evidence,checks:"same state semantics, saved CSV and responsive geometry",externalRequests:0,dynamicRequests:0},null,2));
}finally{
 await browser?.close();
 await new Promise(ok=>s.close(ok));
}
