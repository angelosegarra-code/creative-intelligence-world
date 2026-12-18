import {chromium,devices} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {openDatabase} from './db.mjs';
import {createApp} from './server.mjs';
let local,db;
if(!process.env.NETWORK_TEST_URL){db=await openDatabase();await db.migrate();local=await createApp({db});await new Promise(r=>local.listen(0,'127.0.0.1',r))}
const origin=process.env.NETWORK_TEST_URL||'http://127.0.0.1:'+local.address().port;
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox'],...(process.env.NETWORK_TEST_URL&&process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY}}:{})});
await mkdir('test-results',{recursive:true});
try{
 for(const [name,options] of [['desktop',{viewport:{width:1440,height:1000}}],['android',devices['Pixel 7']]]){
  const ctx=await browser.newContext({...options,ignoreHTTPSErrors:!!process.env.NETWORK_TEST_URL}),page=await ctx.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin,{waitUntil:'networkidle',timeout:120000});await page.locator('#results article').first().waitFor();
  assert.ok(await page.locator('#results article').count()>=4);
  await page.screenshot({path:`test-results/${name}-directory.png`,fullPage:true});
  await page.locator('#search-form input[name=language]').fill('French');await page.locator('#search-form button').click();await page.locator('#global-status').filter({hasText:'Directory updated.'}).waitFor();await page.getByText('New Chapter · fictional practice',{exact:true}).waitFor();assert.equal(await page.locator('#results article').count(),1);
  await page.goto(origin+'/coaches/angelo-segarra');await page.getByRole('heading',{name:'Angelo Segarra',exact:true}).waitFor();assert.equal(await page.locator('img').evaluate(img=>img.complete&&img.naturalWidth>0),true);await page.screenshot({path:`test-results/${name}-founder.png`,fullPage:true});
  await page.goto(origin+'/account');await page.locator('#login-form input[name=email]').fill('art@practice.example');await page.locator('#login-form input[name=password]').fill('incorrect-demo-password');await page.locator('#login-form button').first().click();await page.locator('#login-form .form-status').filter({hasText:'Invalid credentials'}).waitFor();await page.getByRole('button',{name:'Sign in to art coaching demo',exact:true}).click();await page.waitForURL('**/dashboard');await page.locator('#editor input[name=name]').waitFor();
  await page.locator('#editor input[name=headline]').fill('A fresh perspective for your creative life');await page.getByRole('button',{name:'Preview changes',exact:true}).click();assert.match(await page.locator('#draft-preview').innerText(),/A fresh perspective/);
  await page.getByRole('button',{name:'Save draft',exact:true}).click();await page.locator('#global-status').filter({hasText:'Draft saved to the development database. Not published.'}).waitFor();
  await page.getByRole('button',{name:'Submit saved revision',exact:true}).click();await page.getByText('Current saved revision submitted for review.',{exact:true}).waitFor();
  await page.screenshot({path:`test-results/${name}-dashboard.png`,fullPage:true});
  await page.goto(origin+'/admin');await page.getByText('Sign in with an authorized administrator account.',{exact:true}).waitFor();
  await page.goto(origin+'/dashboard');await page.getByRole('button',{name:'Sign out',exact:true}).click();await page.waitForURL('**/account');
  await page.locator('#login-form input[name=email]').fill('reviewer@network.example');await page.locator('#login-form input[name=password]').fill('Explore-possibilities-2026!');await page.locator('#login-form button').first().click();await page.waitForURL('**/dashboard');
  await page.goto(origin+'/admin');await page.locator('#admin-results article').first().waitFor();const card=page.locator('#admin-results article').filter({has:page.getByRole('heading',{name:'River Studio · fictional practice',exact:true})});await card.getByRole('button',{name:'Approve',exact:true}).click();await page.getByText('Review action recorded: approve',{exact:true}).waitFor();
  await page.screenshot({path:`test-results/${name}-admin.png`,fullPage:true});
  for(const route of ['/','/dashboard','/onboarding','/privacy','/coaches/angelo-segarra']){await page.goto(origin+route,{waitUntil:'networkidle'});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,name+' overflow '+route)}
  assert.deepEqual(errors,[],name+' browser errors');console.log(name+': directory filters, founder photograph, sign-in, draft edit/preview/save/submit, reviewer isolation/approval, sign-out and five layout routes passed');await ctx.close();
 }
}finally{await browser.close();if(local){await new Promise(r=>local.close(r));await db.close()}}
