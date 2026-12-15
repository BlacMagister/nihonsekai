const $ = id => document.getElementById(id);
const api = (p, body) => fetch('/api/' + p, body && { method: 'POST', body: JSON.stringify(body) })
  .then(async r => ({ ...(await r.json().catch(() => ({}))), ok: r.ok, status: r.status }));
const el = (tag, text, props) => Object.assign(document.createElement(tag), { textContent: text }, props);
const out = () => location.replace('/?keluar=1');
let me = null;
async function loadRank() {
  const { top = [] } = await api('top');
  $('rank-list').replaceChildren(...top.map(u => el('li', `${u.name}: ${u.best} benar`)));
}
async function check() {
  const r = await api('me');
  if (r.status === 401) return out();
  if (!r.ok) return;
  me = r;
  const box = $('account');
  box.replaceChildren(el('p', `Masuk sebagai ${me.name}`), el('button', 'Keluar', { className: 'btn-pill', onclick: async () => { await api('logout', {}); location.replace('/'); } }));
  box.append(el('a', 'Request fitur ke admin', {
    href: 'https://wa.me/6285719955269?text=' + encodeURIComponent('Halo admin, saya anggota NihonSekai dan ingin mengusulkan fitur.\nUsulan fitur: '),
    target: '_blank', rel: 'noopener noreferrer', className: 'btn-pill'
  }));
  if (me.admin) box.append(el('a', 'Buka halaman admin', { href: '/admin' }));
}
function listen() {
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/live`);
  ws.onclose = async e => { if (e.code === 4001) return out(); await check().catch(() => {}); setTimeout(listen, 3000); };
}
const finish = window.showResult;
window.showResult = async () => { finish(); await api('score', { score: qzCorrect }); loadRank(); };
document.querySelector('[data-tab="rank"]').addEventListener('click', loadRank);
document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
check();
listen();
