(() => {
  const $ = id => document.getElementById(id);
  const el = (tag, text, props) => Object.assign(document.createElement(tag), { textContent: text }, props);
  let me = null, socket, retry, checking, leaving = false, loggingOut = false;
  function out(manual = false, expired = false) {
    if (leaving) return;
    leaving = true;
    clearTimeout(retry);
    if (socket) socket.close();
    location.replace(manual ? '/?logout=1' : expired ? '/?expired=1' : '/?keluar=1');
  }
  async function api(p, body) {
    const r = await fetch('/api/' + p, {
      cache: 'no-store',
      ...(body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    });
    const d = { ...(await r.json().catch(() => ({}))), ok: r.ok, status: r.status };
    if (r.status === 401 && !loggingOut) out(false, d.expired === true);
    return d;
  }
  async function logout() {
    if (leaving || loggingOut) return;
    loggingOut = true;
    const buttons = document.querySelectorAll('[data-logout]');
    buttons.forEach(b => b.disabled = true);
    try {
      // Try to save pending progress first, without delaying logout indefinitely.
      if (window.nsSaveProgress) await Promise.race([window.nsSaveProgress().catch(() => {}), new Promise(resolve => setTimeout(resolve, 1500))]);
      const r = await api('logout', {});
      if (r.ok || r.status === 401) return out(true);
      throw new Error('Logout gagal');
    } catch (_) {
      loggingOut = false;
      buttons.forEach(b => b.disabled = false);
      const message = 'Logout belum berhasil. Periksa koneksi dan coba lagi.';
      if (typeof showToast === 'function') showToast(message); else alert(message);
      check();
      if (!socket || socket.readyState === WebSocket.CLOSED) listen();
    }
  }
  async function loadRank() {
    try {
      const { top = [] } = await api('top');
      $('rank-list')?.replaceChildren(...top.map(u => el('li', `${u.name}: ${u.best} benar`)));
    } catch (_) {}
  }
  async function check() {
    if (leaving || loggingOut || checking) return checking;
    checking = (async () => {
      try {
        const r = await api('me');
        if (!r.ok || leaving || (me && me.name === r.name && me.admin === r.admin)) return;
        me = r;
        const box = $('account');
        if (!box) return;
        const button = el('button', 'Logout', { className: 'btn-pill', type: 'button' });
        button.dataset.logout = '';
        box.replaceChildren(el('p', `Masuk sebagai ${me.name}`), button);
        box.append(el('a', 'Request fitur ke admin', {
          href: 'https://wa.me/6285719955269?text=' + encodeURIComponent('Halo admin, saya anggota NihonSekai dan ingin mengusulkan fitur.\nUsulan fitur: '),
          target: '_blank', rel: 'noopener noreferrer', className: 'btn-pill'
        }));
        if (me.admin) box.append(el('a', 'Buka halaman admin', { href: '/admin' }));
      } catch (_) {}
    })();
    try { await checking; } finally { checking = null; }
  }
  function listen() {
    if (leaving || loggingOut || (socket && socket.readyState < WebSocket.CLOSING)) return;
    clearTimeout(retry);
    socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/live`);
    socket.onclose = async e => {
      if (leaving || loggingOut) return;
      if (e.code === 4001) {
        // Verify server state: a delayed close cannot log out a newer valid session.
        await check();
        if (leaving) return;
      } else await check();
      if (!leaving && !loggingOut) retry = setTimeout(listen, 3000);
    };
  }
  document.addEventListener('click', e => {
    if (e.target.closest('[data-logout]')) logout();
  });
  const finish = window.showResult;
  if (typeof finish === 'function') {
    window.showResult = async (...args) => {
      finish(...args);
      try { await api('score', { score: qzCorrect }); loadRank(); } catch (_) {}
    };
  }
  document.querySelector('[data-tab="rank"]')?.addEventListener('click', loadRank);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { check(); listen(); } });
  window.addEventListener('focus', check);
  window.addEventListener('pageshow', check);
  setInterval(() => { if (!document.hidden) check(); }, 15000);
  check();
  listen();
})();

