// Offline, synthetic browser smoke tests. No production requests or credentials.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
const root=resolve('public');
const types={'.html':'text/html','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.svg':'image/svg+xml'};
const server=createServer(async(req,res)=>{
 try{
  const u=new URL(req.url,'http://127.0.0.1'),path=u.pathname==='/'?'/index.html':u.pathname==='/admin'?'/admin.html':u.pathname==='/login'?'/login.html':u.pathname;
  const file=resolve(root,'.'+decodeURIComponent(path));if(!file.startsWith(root+sep))throw Error('outside');
  const body=await readFile(file);
  res.writeHead(200,{'Content-Type':(types[extname(file)]||'application/octet-stream')+'; charset=utf-8'});res.end(body);
 }catch{if(!res.headersSent)res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true});
const member={email:'member@example.invalid',name:'Synthetic member',best:50,banned:0,expiresAt:null,points:1250};
const day=Math.floor((Date.now()/1000+25200)/86400);
const progress={box:{1:[3,day]},streak:2,day,best:80,hard:['kanji:2']};
const stats={day,days:[{day,quizzes:3,answers:40,correct:35}],best:50,points:1250};
async function open(width,admin=false){
 const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce',acceptDownloads:true});const page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.routeWebSocket('**/api/live',ws=>{ws.onMessage(()=>{});});
 await page.route('**/*',async r=>{
  const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();
  if(!u.pathname.startsWith('/api/'))return r.continue();
  const result={
   '/api/me':{name:member.name,admin,expiresAt:null,username:'test_user'},
   '/api/progress':progress,
   '/api/top':{pointsMode:true,top:[{name:'@test_user',best:50,points:1250}]},
   '/api/study-stats':stats,
   '/api/admin/users':{accessVersion:1,nextCursor:null,users:[member]},
   '/api/admin/learning-archive':{archiveVersion:1,pointsEnabled:true,nextCursor:null,customers:[{email:member.email,name:member.name,best:50,banned:false,expiresAt:null,username:'test_user',points:1250,pointsAt:1,scoreAt:1,progress:JSON.stringify(progress)}]}
  }[u.pathname];
  return r.fulfill({status:result?200:404,contentType:'application/json',headers:{ETag:'"synthetic"','X-NS-Account':'a'.repeat(64)},body:JSON.stringify(result??{error:'Unknown synthetic route'})});
 });
 await page.goto(origin+(admin?'/admin':'/'));
 return {context,page,errors};
}
async function noOverflow(page){assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow');}
try{
 for(const width of [360,1280]){
  const {context,page,errors}=await open(width);
  await page.waitForFunction(()=>window.nsProgressReady?.());
  console.log('Testing study and ranking at '+width+' px');
  await page.locator('#ns-open').click();await page.locator('[data-go="study"]').click();
  await page.waitForFunction(()=>document.getElementById('study-level').textContent==='Level 6');
  assert.equal(await page.locator('#study-missions progress').first().getAttribute('max'),'30');
  assert.equal(await page.locator('#study-stamps .earned').count(),2);
  await noOverflow(page);
  await page.locator('#ns-open').click();await page.locator('[data-go="rank"]').click();
  await page.locator('#rank-list .rank-row').first().waitFor();assert.match(await page.locator('#rank-list').innerText(),/1[. ]250/);
  await noOverflow(page);assert.deepEqual(errors,[]);await context.close();
 }
 const {context,page,errors}=await open(360,true);
 await page.locator('#backup-learning-export').waitFor();
 const download=page.waitForEvent('download');await page.locator('#backup-learning-export').click();const file=await download;
 assert.match(file.suggestedFilename(),/arsip-belajar.*\.nsbackup\.json$/);
 await page.locator('#backup-file').setInputFiles(await file.path());await page.locator('#backup-preview').click();
 await page.waitForFunction(()=>document.getElementById('backup-status').textContent.includes('Arsip belajar valid'));
 assert.ok(await page.locator('#backup-import').isDisabled());await noOverflow(page);
 assert.deepEqual(errors,[]);await context.close();
 console.log('Offline Chromium smoke passed at 360 and 1280 px.');
}finally{await browser.close();await new Promise(r=>server.close(r));}
