import {studySummary} from './study-activity.mjs';
import {customerArchivePage} from './customer-archive.mjs';
import {customerRecord,importCustomer} from './customer-import.mjs';
import {handleQuiz,handleProgress} from './learning-routes.mjs';
import {activeRanking,adminPage} from './learning-integrity.mjs';
import {POINTS_JOIN,POINTS_EXPR,POINTS_AT,resetQuizPoints,pointsReady} from './quiz-points.mjs';
const reply = (data, status = 200, headers) => {
  const h = new Headers(headers);
  h.set('Cache-Control', 'no-store');
  return Response.json(data, { status, headers: h });
};
const readSid = req => /(?:^|;\s*)sid=([\w-]+)/.exec(req.headers.get('Cookie') || '')?.[1] || '';
const internal = (env, email, action, data = {}) => room(env, email).fetch('https://sesi/' + action, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, ...data }) });
// The browser identity survives logout; it is never sufficient for access to an API.
const devicePattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const readDevice = req => {
  const v = /(?:^|;\s*)ns_device=([\w-]+)/.exec(req.headers.get('Cookie') || '')?.[1] || '';
  return devicePattern.test(v) ? v : '';
};
const deviceCookie = v => `ns_device=${v}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=31536000`;
const cookie = (v, age, device = '') => {
  const h = new Headers();
  h.append('Set-Cookie', `sid=${v}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`);
  if (device) h.append('Set-Cookie', deviceCookie(device));
  return h;
};
const DEVICE_KEY = 'session:browser:v1';
const ADMIN_SESSIONS_KEY = 'session:admin:v2';
const adminSidPattern = /^a2-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SESSION_AGE = 2592000;
const room = (env, email) => env.SESI.get(env.SESI.idFromName(email));
const kick = (env, email) => internal(env, email, 'kick');
const now = () => Math.floor(Date.now() / 1000);
const POLICY_ROOM = '__nihonsekai_member_access_v1__';
const expired = until => Number.isFinite(until) && until <= now();
const adminEmails = env => [...new Set(String(env.ADMIN_EMAILS || '').split(',').map(v => v.trim().toLowerCase()).filter(Boolean))];
const policy = async (env, action, data = {}) => {
  const r = await internal(env, POLICY_ROOM, 'policy-' + action, data);
  if (!r.ok) throw new Error('Pengaturan masa aktif tidak tersedia');
  return r.json();
};
const validDays = days => Number.isInteger(days) && days >= 1 && days <= 3650;
const getUntil = async (env, email) => adminEmails(env).includes(email) ? null : (await policy(env, 'get', { member: email })).until;
const usernamePattern = /^[a-z0-9_]{3,24}$/;
const reservedUsernames = new Set(['admin','administrator','nihonsekai','support','moderator','system']);
const normalizeUsername = v => typeof v === 'string' ? v.trim().toLowerCase() : '';
const expiryMessage = 'Masa aktif akses sudah berakhir. Hubungi admin untuk memperpanjang.';


// One room per email serializes session changes and closes revoked connections.
export class Sesi {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; this.queue = Promise.resolve(); }
  fetch(req) {
    const task = this.queue.then(() => this.handle(req));
    this.queue = task.catch(() => {});
    return task;
  }
  closeSockets(validSid = null) {
    const keep = new Set(Array.isArray(validSid) ? validSid : validSid ? [validSid] : []);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        if (keep.has(ws.deserializeAttachment()?.sid)) continue;
        ws.close(4001, 'sesi berakhir');
      } catch (_) { /* A disconnected socket must not block session revocation. */ }
    }
  }
  // Only configured administrators use this extra two-slot registry. Existing
  // member session logic, database schema, and expiry/username keys are unchanged.
  async adminSessions(email) {
    const row = await this.env.DB.prepare('SELECT sid FROM users WHERE email=? AND banned=0').bind(email).first();
    if (!row) return null;
    const stored = await this.ctx.storage.get(ADMIN_SESSIONS_KEY);
    if (Array.isArray(stored)) return stored.filter(s => s.expiresAt > now());
    // Adopt the old single-device admin SID lazily, without logging anyone out.
    if (!row.sid) return [];
    const binding = await this.ctx.storage.get(DEVICE_KEY);
    return [{sid:row.sid, device:binding?.sid === row.sid ? binding.device : '', expiresAt: now()+SESSION_AGE}];
  }
  async saveAdminSessions(email, sessions) {
    // Registry is authoritative, and D1 retains its first session for legacy lookup.
    await this.ctx.storage.put(ADMIN_SESSIONS_KEY, sessions);
    await this.env.DB.prepare('UPDATE users SET sid=? WHERE email=?').bind(sessions[0]?.sid ?? null, email).run();
    this.closeSockets(sessions.map(s=>s.sid));
  }
  async adminAction(action, email, sid, device) {
    const sessions = await this.adminSessions(email);
    if (!sessions) return reply({error:'Sesi berakhir'},401);
    const i = sessions.findIndex(s=>s.sid===sid && !!sid);
    if (action === '/admin-verify') return i>=0 ? reply({valid:true}) : reply({error:'Sesi berakhir'},401);
    if (action === '/admin-logout') {
      if (i>=0) await this.saveAdminSessions(email,sessions.filter((_,j)=>j!==i));
      return reply({},200,cookie('',0));
    }
    if (action === '/admin-bind-device') {
      if (i<0) return reply({error:'Sesi berakhir'},401);
      const browser = devicePattern.test(sessions[i].device || '') ? sessions[i].device : crypto.randomUUID();
      sessions[i] = {...sessions[i],device:browser};
      await this.saveAdminSessions(email,sessions);
      return reply({device:browser});
    }
    if (action === '/admin-login') {
      // Worker has already verified the configured admin PIN on every login.
      const d = devicePattern.test(device || '') ? device : '';
      const j = i>=0 ? i : d ? sessions.findIndex(s=>s.device===d) : -1;
      const browser = d || (j>=0 && devicePattern.test(sessions[j].device || '') ? sessions[j].device : crypto.randomUUID());
      if (j<0 && sessions.length>=2) {
        await this.saveAdminSessions(email,[]);
        return reply({error:'Batas 2 perangkat admin terlampaui. Semua sesi admin telah dikeluarkan. Silakan masuk kembali.'},409,cookie('',0,browser));
      }
      const next = i>=0 ? sessions[i].sid : 'a2-'+crypto.randomUUID();
      const entry = {sid:next,device:browser,expiresAt:now()+SESSION_AGE};
      if (j>=0) sessions[j]=entry; else sessions.push(entry);
      await this.saveAdminSessions(email,sessions);
      return reply({},200,cookie(next,SESSION_AGE,browser));
    }
    return reply({error:'Tidak ditemukan'},404);
  }
  async handle(req) {
    const action = new URL(req.url).pathname;
    // Only internal Worker calls can reach a Durable Object. Dedicated instance stores
    // optional expiry metadata; old member records without a setting are unlimited.
    if (action.startsWith('/policy-') && req.method === 'POST') {
      const { member, until, username, members } = await req.json();
      if (action === '/policy-list') {
        const values = await this.ctx.storage.list({ prefix: 'member:' });
        return reply({ entries: [...values].map(([key, value]) => [key.slice(7), value]) });
      }
      if (action === '/policy-members') {
        if (!Array.isArray(members) || members.length>60 || !members.every(v=>typeof v==='string')) return reply({error:'Daftar anggota tidak valid'},400);
        const emails=[...new Set(members)], keys=emails.flatMap(email=>['member:'+email,'username:member:'+email]);
        const values=keys.length?await this.ctx.storage.get(keys):new Map();
        return reply({entries:emails.map(email=>({email,until:values.get('member:'+email)??null,username:values.get('username:member:'+email)??null}))});
      }
      if (action === '/policy-usernames') {
        const emails = Array.isArray(members) ? members.slice(0,20).filter(v=>typeof v==='string') : [];
        const keys = emails.map(email=>'username:member:'+email);
        const entries = keys.length ? await this.ctx.storage.get(keys) : new Map();
        return reply({entries:[...entries].map(([key,value])=>[key.slice('username:member:'.length),value])});
      }
      if (typeof member !== 'string' || adminEmails(this.env).includes(member)) return reply({error:'Akun tidak valid'},400);
      const key = 'member:' + member;
      if (action === '/policy-get') {
        const values=await this.ctx.storage.get([key,'username:member:'+member]);
        return reply({until:values.get(key)??null,username:values.get('username:member:'+member)??null});
      }
      if (action === '/policy-username') {
        const value=normalizeUsername(username);
        if(!usernamePattern.test(value)||reservedUsernames.has(value))return reply({error:'Username harus 3–24 karakter (huruf, angka, atau garis bawah) dan bukan nama khusus.'},400);
        const memberKey='username:member:'+member, ownerKey='username:owner:'+value;
        const current=await this.ctx.storage.get([memberKey,ownerKey]);
        const previous=current.get(memberKey), owner=current.get(ownerKey);
        if(owner&&owner!==member)return reply({error:'Username sudah digunakan anggota lain.'},409);
        if(previous===value&&owner===member)return reply({username:value});
        // The registry is one serialized, strongly consistent Durable Object. No D1
        // schema or member rows change; writes/deletes are coalesced atomically.
        const writes=[this.ctx.storage.put({[memberKey]:value,[ownerKey]:member})];
        if(previous&&previous!==value)writes.push(this.ctx.storage.delete('username:owner:'+previous));
        await Promise.all(writes);
        return reply({username:value});
      }
      if (action === '/policy-set') {
        if (until !== null && (!Number.isSafeInteger(until) || until <= 0)) return reply({error:'Masa aktif tidak valid'},400);
        if (until === null) await this.ctx.storage.delete(key);
        else await this.ctx.storage.put(key, until);
        return reply({});
      }
      return reply({error:'Tidak ditemukan'},404);
    }
    const sql = (q, ...v) => this.env.DB.prepare(q).bind(...v);
    if (action === '/live' && req.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      const email = req.headers.get('X-Sesi-Email'), sid = req.headers.get('X-Sesi-Id');
      const valid = sid && (adminEmails(this.env).includes(email)
        ? (await this.adminSessions(email))?.some(s=>s.sid===sid)
        : await sql('SELECT email FROM users WHERE email=? AND sid=? AND banned=0', email, sid).first());
      if (!valid) return reply({ error: 'Sesi berakhir' }, 401);
      if (expired(await getUntil(this.env, email))) return reply({error: expiryMessage}, 401);
      const [client, server] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ sid });
      return new Response(null, { status: 101, webSocket: client });
    }
    if (req.method !== 'POST') return reply({ error: 'Metode tidak valid' }, 405);
    const payload=await req.json();
    const { email, sid, name, days, mode, username, device } = payload;
    if (action === '/quiz-start' || action === '/quiz-finish' || action === '/study-stats') {
      const isAdmin=adminEmails(this.env).includes(email);
      const valid=sid&&(isAdmin?(await this.adminSessions(email))?.some(s=>s.sid===sid):await sql('SELECT email FROM users WHERE email=? AND sid=? AND banned=0',email,sid).first());
      if(!valid)return reply({error:'Sesi berakhir'},401);
      if(expired(await getUntil(this.env,email)))return reply({error:expiryMessage,expired:true},401);
      if(action==='/study-stats'){
        const enabled=await pointsReady(sql);
        const score=await sql(enabled?'SELECT u.best,'+POINTS_EXPR+' AS points FROM users u'+POINTS_JOIN+'WHERE u.email=?':'SELECT best FROM users WHERE email=?',email).first();
        return reply({...await studySummary(this.ctx.storage,now()),best:score?.best??0,points:enabled?score?.points??0:null});
      }
      return handleQuiz({storage:this.ctx.storage,action,email,sid,body:payload,sql,reply,now:now(),isAdmin,pointsEnabled:await pointsReady(sql)});
    }
    if (action.startsWith('/admin-')) {
      if (!adminEmails(this.env).includes(email)) return reply({error:'Khusus admin'},403);
      return this.adminAction(action,email,sid,device);
    }
    if (action === '/member-username') {
      if(adminEmails(this.env).includes(email))return reply({error:'Khusus anggota.'},403);
      if(!sid||!await sql('SELECT email FROM users WHERE email=? AND sid=? AND banned=0',email,sid).first())return reply({error:'Sesi berakhir'},401);
      if(expired(await getUntil(this.env,email)))return reply({error:expiryMessage,expired:true},401);
      return internal(this.env,POLICY_ROOM,'policy-username',{member:email,username});
    }
    if (action === '/member-import') {
      return importCustomer({customer:payload.customer,email,admins:adminEmails(this.env),sql,reply,setExpiry:(member,until)=>policy(this.env,'set',{member,until})});
    }
    if (action === '/member-add' || action === '/member-duration') {
      if (adminEmails(this.env).includes(email)) return reply({ error:'Akun admin dilindungi.' },403);
      const exists = await sql('SELECT email FROM users WHERE email=?', email).first();
      if (action === '/member-add' && exists) return reply({ error:'Email sudah terdaftar. Akses tidak diubah.' },409);
      if (action === '/member-duration' && !exists) return reply({ error:'Anggota tidak ditemukan.' },404);
      if (!['unlimited','replace','extend'].includes(mode) || (mode !== 'unlimited' && !validDays(days)) || (action === '/member-add' && mode === 'extend')) return reply({error:'Pilih 1–3650 hari atau tanpa batas.'},400);
      const old = await getUntil(this.env, email);
      const until = mode === 'unlimited' ? null : (mode === 'extend' ? Math.max(now(), old ?? 0) : now()) + days * 86400;
      // Revoke any stale session before reactivation. Never alter score or progress.
      if (exists && expired(old)) {
        await sql('UPDATE users SET sid=NULL WHERE email=?', email).run();
        this.closeSockets();
      }
      await policy(this.env, 'set', {member:email, until});
      if (!exists) await sql('INSERT INTO users(email,name) VALUES(?1,?2)', email, name).run();
      return reply({until});
    }
    if (action === '/expire') {
      if (expired(await getUntil(this.env, email))) {
        const row = await sql('UPDATE users SET sid=NULL WHERE email=? AND sid=? RETURNING email', email, sid).first();
        if (row) this.closeSockets();
      }
      return reply({});
    }
    if (action === '/bind-device') {
      // Upgrade legacy sessions lazily, only when an existing SID proves access.
      if (!sid || !await sql('SELECT email FROM users WHERE email=? AND sid=? AND banned=0', email, sid).first())
        return reply({error:'Sesi berakhir'},401);
      const binding = await this.ctx.storage.get(DEVICE_KEY);
      const id = binding?.sid === sid && devicePattern.test(binding?.device || "") ? binding.device : crypto.randomUUID();
      if (binding?.sid !== sid || binding.device !== id) await this.ctx.storage.put(DEVICE_KEY, {sid, device:id});
      return reply({device:id});
    }
    if (action === '/login') {
      if (expired(await getUntil(this.env, email))) return reply({error:expiryMessage},403,cookie('',0));
      const binding = await this.ctx.storage.get(DEVICE_KEY);
      const browser = devicePattern.test(device || '') ? device : (binding?.sid === sid && devicePattern.test(binding?.device || "") ? binding.device : crypto.randomUUID());
      const sameBrowserSid = binding?.device === browser ? binding.sid : '';
      const next = crypto.randomUUID();
      // Same valid cookie: resume. Same remembered browser with lost SID: rotate.
      // Different browser: atomically revoke both; it must submit login again.
      const row = await sql(
        "UPDATE users SET sid=CASE WHEN sid IS NULL THEN ?2 WHEN sid=?1 THEN sid WHEN sid=?4 AND ?4<>'' THEN ?2 ELSE NULL END WHERE email=?3 AND banned=0 RETURNING sid",
        sid || '', next, email, sameBrowserSid || ''
      ).first();
      if (!row) return reply({ error: 'Email belum terdaftar atau diblokir. Hubungi admin.' }, 401);
      if (!row.sid) {
        await this.ctx.storage.delete(DEVICE_KEY);
        this.closeSockets();
        return reply({ error: 'Email ini sudah aktif di perangkat lain. Semua sesi akun ini telah dikeluarkan. Silakan masuk kembali.' }, 409, cookie('', 0, browser));
      }
      await this.ctx.storage.put(DEVICE_KEY, {sid:row.sid, device:browser});
      this.closeSockets(row.sid);
      return reply({}, 200, cookie(row.sid, 2592000, browser));
    }
    if (action === '/logout') {
      const row = await sql('UPDATE users SET sid=NULL WHERE email=? AND sid=? RETURNING email', email, sid).first();
      if (row) {
        this.closeSockets();
        await this.ctx.storage.delete(DEVICE_KEY);
      }
      return reply({}, 200, cookie('', 0));
    }
    if (action === '/kick') {
      const active = await sql('SELECT sid FROM users WHERE email=? AND banned=0', email).first();
      this.closeSockets(active?.sid || null);
      return reply({});
    }
    return reply({ error: 'Tidak ditemukan' }, 404);
  }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), path = url.pathname, post = req.method === 'POST';
    const sql = (q, ...v) => env.DB.prepare(q).bind(...v);
    const clean = v => String(v || '').trim().toLowerCase();
    const admins = adminEmails(env);
    // Keep configured administrators out of member queries without deleting their records.
    const memberOnly = admins.length ? ` AND LOWER(TRIM(email)) NOT IN (${admins.map(() => '?').join(',')})` : '';
    const sid = readSid(req);
    const body = post ? (await req.json().catch(() => null)) || {} : {};

    if (post && path === '/api/login') {
      const email = clean(body.email);
      if (!email) return reply({ error: 'Masukkan email' }, 400);
      if (admins.includes(email)) {
        if (!env.ADMIN_KEY || body.key !== env.ADMIN_KEY) return reply({ error: 'Masukkan kunci admin', needKey: true }, 401);
        await sql('INSERT OR IGNORE INTO users(email,name) VALUES(?1,?2)', email, email.split('@')[0]).run();
      }
      return internal(env, email, admins.includes(email) ? 'admin-login' : 'login', { sid, device:readDevice(req) });
    }

    let user = sid && await sql('SELECT * FROM users WHERE sid=? AND banned=0', sid).first();
    // Existing primary/legacy admin SID must be confirmed by its room; secondary
    // tokens are discoverable only through configured admin rooms, never member data.
    if (user && admins.includes(user.email)) {
      const check = await internal(env,user.email,'admin-verify',{sid});
      if (check.status===401) user=null;
      else if (!check.ok) return reply({error:'Pemeriksaan sesi belum tersedia'},503);
    }
    if (!user && adminSidPattern.test(sid)) {
      for (const email of admins) {
        const check = await internal(env,email,'admin-verify',{sid});
        if (check.ok) {
          user=await sql('SELECT * FROM users WHERE email=? AND banned=0',email).first();
          if (user) break;
        } else if (check.status!==401) return reply({error:'Pemeriksaan sesi belum tersedia'},503);
      }
    }
    if (post && path === '/api/logout') {
      if (!user) return reply({}, 200, cookie('', 0));
      return internal(env, user.email, admins.includes(user.email) ? 'admin-logout' : 'logout', {sid});
    }
    const admin = user && admins.includes(user.email);
    let until = null, username = null;
    if (user && !admin) {
      const settings=await policy(env,'get',{member:user.email});
      until=settings.until;username=settings.username??null;
      if (expired(until)) {
        await internal(env, user.email, 'expire', {sid});
        if (path.startsWith('/api/')) return reply({error:expiryMessage,expired:true},401,cookie('',0));
        user = null;
      }
    }

    if (!path.startsWith('/api/')) {
      if (path === '/favicon.svg' || path === '/robots.txt') return env.ASSETS.fetch(req);
      if (user && path.startsWith('/admin') && !admin) return Response.redirect(url.origin + '/', 302);
      const asset = await env.ASSETS.fetch(user ? req : new URL('/login', url));
      const response = new Response(asset.body, asset);
      response.headers.set('Cache-Control', 'private, no-store');
      if (!user && !readDevice(req)) response.headers.append('Set-Cookie',deviceCookie(crypto.randomUUID()));
      return response;
    }
    if (!user) return reply({ error: 'Belum login' }, 401);
    if (path === '/api/live' && req.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      const headers = new Headers(req.headers);
      headers.set('X-Sesi-Email', user.email);
      headers.set('X-Sesi-Id', sid);
      return room(env, user.email).fetch(new Request('https://sesi/live', { headers }));
    }
    if(path==='/api/study-stats'){
      if(req.method!=='GET')return reply({error:'Metode tidak valid'},405);
      return internal(env,user.email,'study-stats',{sid});
    }
    if (path === '/api/progress') return handleProgress({req,body,user,sql,reply});
    if (path === '/api/quiz/start' || path === '/api/quiz/finish') {
      if(!post)return reply({error:'Metode tidak valid'},405);
      return internal(env,user.email,path.endsWith('/start')?'quiz-start':'quiz-finish',{sid,ids:body.ids,mode:body.mode,attempt:body.attempt,answers:body.answers});
    }
    if (path === '/api/me') {
      let headers;
      if (!readDevice(req)) {
        const r = await internal(env, user.email, admin ? 'admin-bind-device' : 'bind-device', {sid});
        if (!r.ok) return r;
        const {device} = await r.json();
        if (devicePattern.test(device || '')) headers = {'Set-Cookie':deviceCookie(device)};
      }
      return reply({ name: user.name, admin, expiresAt: until, username }, 200, headers);
    }
    if (path === '/api/username') {
      if(!post)return reply({error:'Metode tidak valid'},405);
      if(admin)return reply({error:'Khusus anggota'},403);
      const value=normalizeUsername(body.username);
      if(!usernamePattern.test(value)||reservedUsernames.has(value))return reply({error:'Username harus 3–24 karakter (huruf, angka, atau garis bawah) dan bukan nama khusus.'},400);
      return internal(env,user.email,'member-username',{sid,username:value});
    }
    if (path === '/api/top') {
      if(req.method!=='GET')return reply({error:'Metode tidak valid'},405);
      const top=[], checkedAt=now(), pointsMode=await pointsReady(sql);
      // Fetch further batches when higher-ranked members have expired.
      for(let offset=0;top.length<20;offset+=60){
        const rows=(await sql(pointsMode ? 'SELECT email,name,best,points FROM (SELECT u.email,u.name,u.best,u.banned,'+POINTS_EXPR+' AS points,'+POINTS_AT+' AS points_at FROM users u'+POINTS_JOIN+') WHERE banned=0 AND points>0' + memberOnly + ' ORDER BY points DESC, points_at, email LIMIT 60 OFFSET ?' : 'SELECT email,name,best FROM users WHERE banned=0 AND best>0' + memberOnly + ' ORDER BY best DESC, at, email LIMIT 60 OFFSET ?', ...admins,offset).all()).results;
        if(!rows.length)break;
        const settings=(await policy(env,'members',{members:rows.map(u=>u.email)})).entries;
        top.push(...activeRanking(rows,settings,checkedAt).slice(0,20-top.length));
        if(rows.length<60)break;
      }
      return reply({top,pointsMode});
    }
    if(path==='/api/score')return reply({error:'Skor langsung tidak lagi diterima. Muat ulang untuk kuis terverifikasi.'},410);
    if (!admin) return reply({ error: 'Khusus admin' }, 403);
    if(path==='/api/admin/learning-archive'){
      if(req.method!=='GET')return reply({error:'Metode tidak valid'},405);
      const cursor=url.searchParams.get('cursor')??'';
      if(cursor.length>320)return reply({error:'Cursor tidak valid'},400);
      return reply(await customerArchivePage({sql,cursor,admins,pointsEnabled:await pointsReady(sql),getSettings:members=>policy(env,'members',{members})}));
    }
    if (path === '/api/admin/users') {
      if(req.method!=='GET')return reply({error:'Metode tidak valid'},405);
      const cursor=url.searchParams.get('cursor')??'';
      if(cursor.length>320)return reply({error:'Cursor tidak valid'},400);
      const pointsMode=await pointsReady(sql);
      const rows=(await sql(pointsMode ? 'SELECT email,name,best,points,banned,hasSession FROM (SELECT u.email,u.name,u.best,u.banned,u.sid IS NOT NULL AS hasSession,'+POINTS_EXPR+' AS points FROM users u'+POINTS_JOIN+') WHERE email>?' + memberOnly + ' ORDER BY email LIMIT 61' : 'SELECT email,name,best,banned,sid IS NOT NULL AS hasSession FROM users WHERE email>?' + memberOnly + ' ORDER BY email LIMIT 61',cursor,...admins).all()).results;
      const {page,nextCursor}=adminPage(rows,60);
      const settings=page.length?(await policy(env,'members',{members:page.map(u=>u.email)})).entries:[];
      const entries=new Map(settings.map(x=>[x.email,x]));
      return reply({accessVersion:1,nextCursor,users:page.map(u=>({...u,expiresAt:entries.get(u.email)?.until??null}))});
    }
    if (path === '/api/admin/import-customer') {
      if(!post)return reply({error:'Metode tidak valid'},405);
      if(req.headers.get('Origin')!==url.origin||!/^application\/json(?:;|$)/i.test(req.headers.get('Content-Type')||''))return reply({error:'Permintaan impor tidak valid'},403);
      const customer=customerRecord(body.customer,admins);
      if(!customer)return reply({error:'Data anggota tidak valid atau akun dilindungi.'},400);
      return internal(env,customer.email,'member-import',{customer});
    }
    if (post && path === '/api/admin/action') {
      const email = clean(body.email), action = body.action;
      // This check runs before any database writes or socket revocation, including add.
      if (admins.includes(email)) return reply({ error: 'Akun admin dilindungi dan tidak dapat diubah melalui pengelolaan anggota.' }, 403);
      const q = { kick: 'UPDATE users SET sid=NULL', ban: 'UPDATE users SET banned=1, sid=NULL', unban: 'UPDATE users SET banned=0', reset: 'UPDATE users SET best=0', delete: 'DELETE FROM users' };
      if (action === 'add') {
        if (!/^\S+@\S+\.\S+$/.test(email)) return reply({ error: 'Email tidak valid' }, 400);
        const mode = body.mode ?? 'unlimited';
        return internal(env, email, 'member-add', { name: String(body.name || '').trim().slice(0,120) || email.split('@')[0], mode, days:body.days });
      } else if (action === 'duration') {
        return internal(env, email, 'member-duration', { mode:body.mode, days:body.days });
      } else if (Object.hasOwn(q, action)) {
        if(action==='reset'&&await pointsReady(sql))await resetQuizPoints(env.DB,email);
        else await sql(`${q[action]} WHERE email=?`, email).run();
        if (['kick', 'ban', 'delete'].includes(action)) await kick(env, email);
      } else return reply({ error: 'Aksi tidak dikenal' }, 400);
      return reply({});
    }
    return reply({ error: 'Tidak ditemukan' }, 404);
  }
};



