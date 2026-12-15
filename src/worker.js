const reply = (data, status = 200, headers) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
const readSid = req => /(?:^|;\s*)sid=([\w-]+)/.exec(req.headers.get('Cookie') || '')?.[1] || '';
const internal = (env, email, action, data = {}) => room(env, email).fetch('https://sesi/' + action, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, ...data }) });
const cookie = (v, age) => ({ 'Set-Cookie': `sid=${v}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}` });
const room = (env, email) => env.SESI.get(env.SESI.idFromName(email));
const kick = (env, email) => internal(env, email, 'kick');

// One room per email serializes session changes and closes revoked connections.
export class Sesi {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; this.queue = Promise.resolve(); }
  fetch(req) {
    const task = this.queue.then(() => this.handle(req));
    this.queue = task.catch(() => {});
    return task;
  }
  closeSockets(validSid = null) {
    for (const ws of this.ctx.getWebSockets()) {
      try {
        if (validSid && ws.deserializeAttachment()?.sid === validSid) continue;
        ws.close(4001, 'sesi berakhir');
      } catch (_) { /* A disconnected socket must not block session revocation. */ }
    }
  }
  async handle(req) {
    const action = new URL(req.url).pathname;
    const sql = (q, ...v) => this.env.DB.prepare(q).bind(...v);
    if (action === '/live' && req.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      const email = req.headers.get('X-Sesi-Email'), sid = req.headers.get('X-Sesi-Id');
      if (!sid || !await sql('SELECT email FROM users WHERE email=? AND sid=? AND banned=0', email, sid).first())
        return reply({ error: 'Sesi berakhir' }, 401);
      const [client, server] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ sid });
      return new Response(null, { status: 101, webSocket: client });
    }
    if (req.method !== 'POST') return reply({ error: 'Metode tidak valid' }, 405);
    const { email, sid } = await req.json();
    if (action === '/login') {
      const next = crypto.randomUUID();
      // NULL = available; the existing cookie = same browser; different cookie = revoke both.
      const row = await sql(
        'UPDATE users SET sid=CASE WHEN sid IS NULL THEN ?2 WHEN sid=?1 THEN sid ELSE NULL END WHERE email=?3 AND banned=0 RETURNING sid',
        sid || '', next, email
      ).first();
      if (!row) return reply({ error: 'Email belum terdaftar atau diblokir. Hubungi admin.' }, 401);
      if (!row.sid) {
        this.closeSockets();
        return reply({ error: 'Email ini sudah aktif di perangkat lain. Semua sesi akun ini telah dikeluarkan. Silakan masuk kembali.' }, 409, cookie('', 0));
      }
      return reply({}, 200, cookie(row.sid, 2592000));
    }
    if (action === '/logout') {
      const row = await sql('UPDATE users SET sid=NULL WHERE email=? AND sid=? RETURNING email', email, sid).first();
      if (row) this.closeSockets();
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
    const admins = [...new Set(String(env.ADMIN_EMAILS || '').split(',').map(clean).filter(Boolean))];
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
      return internal(env, email, 'login', { sid });
    }

    const user = sid && await sql('SELECT * FROM users WHERE sid=? AND banned=0', sid).first();
    const admin = user && admins.includes(user.email);

    if (!path.startsWith('/api/')) {
      if (path === '/favicon.svg' || path === '/robots.txt') return env.ASSETS.fetch(req);
      if (user && path.startsWith('/admin') && !admin) return Response.redirect(url.origin + '/', 302);
      const asset = await env.ASSETS.fetch(user ? req : new URL('/login', url));
      const response = new Response(asset.body, asset);
      response.headers.set('Cache-Control', 'private, no-store');
      return response;
    }
    if (!user) return reply({ error: 'Belum login' }, 401, post && path === '/api/logout' ? cookie('', 0) : {});
    if (path === '/api/live' && req.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      const headers = new Headers(req.headers);
      headers.set('X-Sesi-Email', user.email);
      headers.set('X-Sesi-Id', sid);
      return room(env, user.email).fetch(new Request('https://sesi/live', { headers }));
    }
    if (path === '/api/progress') {
      if (!post) return new Response((await sql('SELECT data FROM progress WHERE email=?', user.email).first())?.data || '{}', { headers: { 'Content-Type': 'application/json' } });
      const data = JSON.stringify(body);
      if (data.length > 100000) return reply({ error: 'Data terlalu besar' }, 400);
      await sql('INSERT INTO progress(email,data) VALUES(?1,?2) ON CONFLICT(email) DO UPDATE SET data=?2', user.email, data).run();
      return reply({});
    }
    if (path === '/api/me') return reply({ name: user.name, admin });
    if (path === '/api/top') return reply({ top: (await sql('SELECT name, best FROM users WHERE banned=0 AND best>0' + memberOnly + ' ORDER BY best DESC, at LIMIT 20', ...admins).all()).results });
    if (post && path === '/api/logout') {
      return internal(env, user.email, 'logout', { sid });
    }
    if (post && path === '/api/score') {
      const n = body.score;
      if (!Number.isInteger(n) || n < 0 || n > 613) return reply({ error: 'Skor tidak valid' }, 400);
      await sql('UPDATE users SET at=CASE WHEN ?1>best THEN unixepoch() ELSE at END, best=MAX(best,?1) WHERE email=?2', n, user.email).run();
      return reply({});
    }
    if (!admin) return reply({ error: 'Khusus admin' }, 403);
    if (path === '/api/admin/users') return reply({ users: (await sql('SELECT email, name, best, banned FROM users WHERE 1=1' + memberOnly + ' ORDER BY name LIMIT 1000', ...admins).all()).results });
    if (post && path === '/api/admin/action') {
      const email = clean(body.email), action = body.action;
      // This check runs before any database writes or socket revocation, including add.
      if (admins.includes(email)) return reply({ error: 'Akun admin dilindungi dan tidak dapat diubah melalui pengelolaan anggota.' }, 403);
      const q = { kick: 'UPDATE users SET sid=NULL', ban: 'UPDATE users SET banned=1, sid=NULL', unban: 'UPDATE users SET banned=0', reset: 'UPDATE users SET best=0', delete: 'DELETE FROM users' };
      if (action === 'add') {
        if (!/^\S+@\S+\.\S+$/.test(email)) return reply({ error: 'Email tidak valid' }, 400);
        await sql('INSERT OR IGNORE INTO users(email,name) VALUES(?1,?2)', email, String(body.name || '').trim() || email.split('@')[0]).run();
      } else if (Object.hasOwn(q, action)) {
        await sql(`${q[action]} WHERE email=?`, email).run();
        if (['kick', 'ban', 'delete'].includes(action)) await kick(env, email);
      } else return reply({ error: 'Aksi tidak dikenal' }, 400);
      return reply({});
    }
    return reply({ error: 'Tidak ditemukan' }, 404);
  }
};
