import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {customerArchivePage} from '../src/customer-archive.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('archive includes progress and points, excludes admins and session secrets',async()=>{
 const db=new DatabaseSync(':memory:');try{
 db.exec(read('schema.sql'));db.exec(read('migrations/001_quiz_points.sql'));
 const insert=db.prepare('INSERT INTO users(email,name,sid,best) VALUES(?,?,?,?)');
 insert.run('a@example.invalid','Member','secret-session',80);insert.run('admin@example.invalid','Admin','admin-session',10);
 db.prepare('INSERT INTO progress(email,data) VALUES(?,?)').run('a@example.invalid','{"hard":["kanji:1"],"legacy":true}');
 db.prepare('INSERT INTO quiz_point_totals(email,points,at) VALUES(?,?,?)').run('a@example.invalid',1200,100);
 const sql=(q,...a)=>({all:async()=>({results:db.prepare(q).all(...a)})});
 const getSettings=async members=>({entries:members.map(email=>({email,until:123,username:'test_user'}))});
 const options={sql,cursor:'',admins:['admin@example.invalid'],getSettings};
 const result=await customerArchivePage({...options,pointsEnabled:true});
 assert.equal(result.customers.length,1);const r=result.customers[0];
 assert.equal(r.points,1200);assert.equal(r.username,'test_user');assert.equal(r.expiresAt,123);assert.equal(JSON.parse(r.progress).legacy,true);assert.ok(!JSON.stringify(result).includes('secret-session'));
 const fallback=await customerArchivePage({...options,pointsEnabled:false});assert.equal(fallback.customers[0].points,null);
 }finally{db.close();}
});
