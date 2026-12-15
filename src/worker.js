const reply = (data, status = 200, headers) => Response.json(data, { status, headers });
const cookie = (v, age) => ({ 'Set-Cookie': `sid=${v}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}` });
const room = (env, email) => env.SESI.get(env.SESI.idFromName(email));
const kick = (env, email) => room(env, email).fetch('https://sesi/kick');

// Satu ruang per email: memegang koneksi aktif dan memutusnya seketika
export class Sesi {
  constructor(ctx) { this.ctx = ctx; }
  fetch(req) {
    if (req.headers.get('Upgrade') === 'websocket') {
      const [client, server] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(server);
      return new Response(null, { status: 101, webSocket: client });
    }
    for (const ws of this.ctx.getWebSockets()) ws.close(4001, 'diganti');
    return new Response('ok');
  }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), path = url.pathname, post = req.method === 'POST';
    const sql = (q, ...v) => env.DB.prepare(q).bind(...v);
    const clean = v => String(v || '').trim().toLowerCase();
    const admins = String(env.ADMIN_EMAILS || '').split(',').map(clean);
    const body = post ? (await req.json().catch(() => null)) || {} : {};

    if (post && path === '/api/login') {
      const email = clean(body.email);
      if (admins.includes(email)) {
        if (!env.ADMIN_KEY || body.key !== env.ADMIN_KEY) return reply({ error: 'Masukkan kunci admin', needKey: true }, 401);
        await sql('INSERT OR IGNORE INTO users(email,name) VALUES(?1,?2)', email, email.split('@')[0]).run();
      }
      const sid = crypto.randomUUID();
      if (!await sql('UPDATE users SET sid=? WHERE email=? AND banned=0 RETURNING email', sid, email).first())
        return reply({ error: 'Email belum terdaftar atau diblokir. Hubungi admin.' }, 401);
      await kick(env, email);
      return reply({}, 200, cookie(sid, 2592000));
    }

    const sid = /(?:^|; )sid=([\w-]+)/.exec(req.headers.get('Cookie') || '')?.[1];
    const user = sid && await sql('SELECT * FROM users WHERE sid=? AND banned=0', sid).first();
    const admin = user && admins.includes(user.email);

    if (!path.startsWith('/api/')) {
      if (path === '/favicon.svg' || path === '/robots.txt') return env.ASSETS.fetch(req);
      if (!user) return env.ASSETS.fetch(new URL('/login', url));
      if (path.startsWith('/admin') && !admin) return Response.redirect(url.origin + '/', 302);
      return env.ASSETS.fetch(req);
    }
    if (!user) return reply({ error: 'Belum login' }, 401);
    if (path === '/api/live' && req.headers.get('Upgrade') === 'websocket') return room(env, user.email).fetch(req);
    if (path === '/api/progress') {
      if (!post) return new Response((await sql('SELECT data FROM progress WHERE email=?', user.email).first())?.data || '{}', { headers: { 'Content-Type': 'application/json' } });
      const data = JSON.stringify(body);
      if (data.length > 100000) return reply({ error: 'Data terlalu besar' }, 400);
      await sql('INSERT INTO progress(email,data) VALUES(?1,?2) ON CONFLICT(email) DO UPDATE SET data=?2', user.email, data).run();
      return reply({});
    }
    if (path === '/api/me') return reply({ name: user.name, admin });
    if (path === '/api/top') return reply({ top: (await sql('SELECT name, best FROM users WHERE banned=0 AND best>0 ORDER BY best DESC, at LIMIT 20').all()).results });
    if (post && path === '/api/logout') {
      await sql('UPDATE users SET sid=NULL WHERE email=?', user.email).run();
      return reply({}, 200, cookie('', 0));
    }
    if (post && path === '/api/score') {
      const n = body.score;
      if (!Number.isInteger(n) || n < 0 || n > 613) return reply({ error: 'Skor tidak valid' }, 400);
      await sql('UPDATE users SET at=CASE WHEN ?1>best THEN unixepoch() ELSE at END, best=MAX(best,?1) WHERE email=?2', n, user.email).run();
      return reply({});
    }
    if (!admin) return reply({ error: 'Khusus admin' }, 403);
    if (path === '/api/admin/users') return reply({ users: (await sql('SELECT email, name, best, banned FROM users ORDER BY name LIMIT 1000').all()).results });
    if (post && path === '/api/admin/action') {
      const email = clean(body.email), action = body.action;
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
