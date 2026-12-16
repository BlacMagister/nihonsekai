import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from '../src/worker.js';
import {customerRecord,importCustomer} from '../src/customer-import.mjs';
import {roster,encryptRoster,decryptRoster,fetchRoster,compareRoster,importMissing} from '../public/admin-backup.mjs';
const a={email:'member-a@example.invalid',name:'Anggota uji',best:51,banned:true,expiresAt:1700000000};
const b={email:'member-b@example.invalid',name:'Uji kedua',best:0,banned:false,expiresAt:null};
const admin='admin@example.invalid',reply=(data,status=200)=>Response.json(data,{status});
test('exports only approved fields; validates emails and protected accounts',()=>{
 const d=roster([{...a,sid:'synthetic-not-exported',hasSession:true},b]);
 assert.deepEqual(d.customers,[a,b]);assert.ok(!JSON.stringify(d).includes('synthetic-not-exported'));
 assert.throws(()=>roster([a,{...a,email:a.email.toUpperCase()}]));assert.throws(()=>roster([{...a,expiresAt:'bad'}]));
 assert.equal(customerRecord({...a,email:admin},[admin]),null);assert.equal(customerRecord({...a,sid:'no'}),null);assert.equal(customerRecord({...a,best:614}),null);
});
test('encrypted backup roundtrip, wrong password and tampering',async()=>{
 const d=roster([a,b]),pass='synthetic-passphrase-only';const text=await encryptRoster(d,pass);
 assert.ok(!text.includes(a.email));assert.ok(!text.includes(a.name));assert.deepEqual(await decryptRoster(text,pass),d);
 await assert.rejects(decryptRoster(text,'wrong-passphrase-123'));const altered=JSON.parse(text);altered.data=(altered.data[0]==='A'?'B':'A')+altered.data.slice(1);await assert.rejects(decryptRoster(JSON.stringify(altered),pass));await assert.rejects(encryptRoster(d,'short'));
});
test('all 1025 synthetic members; reject partial and repeated pages',async()=>{
 const rows=Array.from({length:1025},(_,i)=>({...b,email:'member-'+String(i).padStart(4,'0')+'@example.invalid'}));
 const fetcher=async url=>{const cursor=new URL(url,'https://example.invalid').searchParams.get('cursor');const start=cursor===null?0:rows.findIndex(r=>r.email===cursor)+1;const users=rows.slice(start,start+60);return Response.json({accessVersion:1,users,nextCursor:start+60<rows.length?users.at(-1).email:null});};
 assert.equal((await fetchRoster(fetcher)).customers.length,1025);
 await assert.rejects(fetchRoster(async url=>url.includes('?')?new Response('',{status:503}):Response.json({accessVersion:1,users:[a],nextCursor:a.email})));
 await assert.rejects(fetchRoster(async()=>Response.json({accessVersion:1,users:[a],nextCursor:a.email})));
 await assert.rejects(fetchRoster(async()=>new Response('',{status:403})));
});
test('preview and partial import stop safely',async()=>{
 const live=roster([b]),backup=roster([a,b]);assert.deepEqual(compareRoster(backup,live),{total:2,existing:1,missing:[a]});
 let calls=0;const result=await importMissing([a,b],async()=>++calls===1?Response.json({status:'imported'}):new Response('',{status:503}));
 assert.deepEqual(result,{imported:1,skipped:0,remaining:1,stopped:true});assert.equal(calls,2);
});
test('SQLite: preserve existing member, session and progress; restore exact expiry and block status',async()=>{
 const db=new DatabaseSync(':memory:');db.exec(readFileSync(new URL('../schema.sql',import.meta.url),'utf8'));
 const sql=(q,...v)=>({first:async()=>db.prepare(q).get(...v),run:async()=>({meta:db.prepare(q).run(...v)})});
 const expiry=new Map([[b.email,1900000000]]);let policyWrites=0;
 db.prepare('INSERT INTO users(email,name,sid,best,banned,at) VALUES(?,?,?,?,?,?)').run(b.email,'Existing','synthetic-sid',90,0,99);
 db.prepare('INSERT INTO progress(email,data) VALUES(?,?)').run(b.email,'{"preserve":true}');
 const original=db.prepare('SELECT * FROM users WHERE email=?').get(b.email);
 const invoke=(customer,setExpiry=async(e,t)=>{expiry.set(e,t);policyWrites++;})=>importCustomer({customer,email:customer.email,admins:[admin],sql,setExpiry,reply});
 assert.equal((await (await invoke({...b,best:99,banned:true,expiresAt:1})).json()).status,'skipped');assert.equal(policyWrites,0);
 assert.deepEqual(db.prepare('SELECT * FROM users WHERE email=?').get(b.email),original);assert.equal(expiry.get(b.email),1900000000);
 assert.equal((await (await invoke(a)).json()).status,'imported');const restored=db.prepare('SELECT * FROM users WHERE email=?').get(a.email);
 assert.equal(restored.sid,null);assert.equal(restored.best,51);assert.equal(restored.banned,1);assert.equal(expiry.get(a.email),a.expiresAt);
 assert.equal((await (await invoke(a)).json()).status,'skipped');assert.equal(policyWrites,1);
 assert.equal(db.prepare('SELECT data FROM progress WHERE email=?').get(b.email).data,'{"preserve":true}');
 const c={...a,email:'member-c@example.invalid'};await assert.rejects(invoke(c,async()=>{throw Error('policy unavailable');}));assert.equal(db.prepare('SELECT email FROM users WHERE email=?').get(c.email),undefined);
 assert.equal((await invoke({...a,email:admin})).status,400);db.close();
});
test('worker rejects anonymous, member, foreign origin and protected admin; only authorized import forwarded',async()=>{
 let forwarded=0;const user={email:admin,sid:'synthetic-sid',banned:0};
 const env={ADMIN_EMAILS:admin,DB:{prepare:()=>({bind:()=>({first:async()=>user})})},SESI:{idFromName:x=>x,get:()=>({fetch:async(url)=>{
  if(String(url).endsWith('/admin-verify'))return reply({valid:true});
  if(String(url).endsWith('/policy-get'))return reply({until:null,username:null});
  if(String(url).endsWith('/member-import')){forwarded++;return reply({status:'imported'});}
  throw Error('unexpected DO call');
 }})}};
 const call=(customer=a,origin='https://example.invalid',cookie='sid=synthetic-sid')=>worker.fetch(new Request('https://example.invalid/api/admin/import-customer',{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({customer})}),env);
 assert.equal((await call(a,'https://example.invalid','')).status,401);user.email=b.email;assert.equal((await call()).status,403);user.email=admin;
 assert.equal((await call(a,'https://foreign.invalid')).status,403);assert.equal((await call({...a,email:admin})).status,400);assert.equal(forwarded,0);
 assert.equal((await call()).status,200);assert.equal(forwarded,1);
});
