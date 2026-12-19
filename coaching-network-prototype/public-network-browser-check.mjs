import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium,devices} from 'playwright';
import {createApp} from './server.mjs';
import {openDatabase} from './db.mjs';
import {createAccountSecurity} from '../coach-app/account-security.mjs';
const db=await openDatabase();await db.migrate();await db.query(await readFile(new URL('../coach-app/db/account-security.sql',import.meta.url),'utf8'));
const mails=[];const accountSecurity=createAccountSecurity({db,mail:async x=>mails.push(x)}),origin='http://127.0.0.1:55885';
const server=await createApp({db,demo:false,seedData:false,publicNetwork:true,accountSecurity,sharedStudioLogin:true,mail:async()=>{},origin});
await new Promise(r=>server.listen(55885,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try {
 const context=await browser.newContext(devices['Pixel 7']),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 async function fit(){assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'mobile page must fit viewport')}
 await page.goto(origin+'/account');await page.getByRole('heading',{name:'Create a professional account'}).waitFor();await fit();
 const form=page.locator('#register-form'),email='mobile-test@practice.example',pass='Fictional-mobile-password-2026!';
 await form.getByLabel('Email').fill(email);await form.getByLabel('Password (14–128 characters)').fill(pass);await form.getByRole('checkbox').check();await form.getByRole('button',{name:'Create account'}).click();await page.getByText('Check your email for verification instructions. If you already have an account, sign in or request recovery. If no message arrives, contact CI World.',{exact:true}).first().waitFor();assert.equal(mails.length,1);
 await page.goto(origin+'/account#verify='+mails[0].token);await page.waitForFunction(token=>document.querySelector('#verify-form input[name=token]').value===token&&document.querySelector('#verify-form input[name=token]').closest('label').hidden,mails[0].token);await page.getByRole('button',{name:'Verify email',exact:true}).click();await page.getByText('Email verified. You can sign in.',{exact:true}).first().waitFor();
 await page.locator('#login-form').getByLabel('Email').fill(email);await page.locator('#login-form').getByLabel('Password').fill(pass);await page.locator('#login-form').getByRole('button',{name:'Sign in',exact:true}).click();await page.getByRole('heading',{name:'Your professional webpage'}).waitFor();await fit();
 const editor=page.locator('#editor');await editor.getByLabel('Unique webpage address').fill('mobile-fictional');await editor.getByLabel('Name',{exact:true}).fill('Fictional mobile coach');await editor.getByRole('button',{name:'Save draft'}).click();await page.getByText('Draft saved. Not published.',{exact:true}).first().waitFor();
 await page.getByRole('button',{name:'Submit saved revision'}).click();await page.getByText('Confirm permission to publish this saved revision.',{exact:true}).first().waitFor();await page.locator('#public-consent').check();await page.getByRole('button',{name:'Submit saved revision'}).click();await page.getByText('Current saved revision submitted for review.',{exact:true}).first().waitFor();await fit();
 assert.equal((await db.query("SELECT state FROM coaching_network.profiles WHERE slug='mobile-fictional'")).rows[0].state,'pending');assert.deepEqual(errors,[]);
 await context.close();console.log('Mobile Chromium registration, verification, sign in, draft, explicit publication consent and pending review passed.');
}finally{await browser.close();await new Promise(r=>server.close(r));await db.close()}
