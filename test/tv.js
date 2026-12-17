// Knoptijden — tv-scherm (alleen kijken)
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getDatabase, ref, get, onValue, query, orderByChild, startAt } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js";
import { initializeAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged, indexedDBLocalPersistence, browserLocalPersistence } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { CONFIGS, ACCOUNTS, pickEnv } from "./config.js";
import { T, MIN, h, fmt, dayStart, lim, isShort, grad, txt } from "./common.js";

const $ = s => document.querySelector(s);
const ENV = pickEnv(), CFG = CONFIGS[ENV];
if (ENV === 'test') { $('#envbar').hidden = false; $('#envbar').textContent = 'TESTVERSIE'; }
const app = initializeApp(CFG), db = getDatabase(app);
const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });

let off = 0, emps = {}, running = {}, laps = {}, lapsUnsub = null, weekKey = 0, connected = true;
const now = () => Date.now() + off;
const DAYS = 7;

function showCode(msg) { $('#screen-tv').hidden = true; $('#code-box').hidden = false; $('#tv-err').textContent = msg || ''; $('#tv-code').focus(); }
async function start() {
  const role = (await get(ref(db, 'roles/' + auth.currentUser.uid))).val();
  if (role !== 'tv' && role !== 'admin') { await signOut(auth); showCode('Dit account mag het tv-scherm niet openen.'); return; }
  $('#code-box').hidden = true; $('#screen-tv').hidden = false;
  onValue(ref(db, '.info/serverTimeOffset'), s => { off = s.val() || 0; });
  onValue(ref(db, '.info/connected'), s => { connected = !!s.val(); });
  onValue(ref(db, 'employees'), s => { emps = s.val() || {}; render(); });
  onValue(ref(db, 'running'), s => { running = s.val() || {}; render(); });
  subscribeLaps();
  try { if ('wakeLock' in navigator) await navigator.wakeLock.request('screen'); } catch (e) { /* niet ondersteund */ }
}
function subscribeLaps() {
  if (lapsUnsub) lapsUnsub();
  weekKey = dayStart(now(), DAYS - 1);
  lapsUnsub = onValue(query(ref(db, 'laps'), orderByChild('ts'), startAt(weekKey)), s => { laps = s.val() || {}; render(); });
}
const name = id => emps[id]?.name || '';

function render() {
  $('#tv-clock').textContent = new Date(now()).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
  $('#tv-sync').textContent = connected ? '' : 'Geen verbinding';
  const L = Object.values(laps).filter(l => !l.del && !isShort(l) && l.ms <= lim(l) && l.ts >= dayStart(now(), DAYS - 1));
  const today = dayStart(now());
  $('#tv-cols').innerHTML = Object.entries(T).map(([k, c]) => {
    const run = Object.entries(running).filter(([, r]) => r.tab === k).sort((a, b) => a[1].start - b[1].start);
    const best = {}; L.filter(l => l.tab === k).forEach(l => { if (!best[l.emp] || l.ms < best[l.emp].ms) best[l.emp] = l; });
    const done = Object.values(best).sort((a, b) => a.ms - b.ms);
    return `<div class="tv-col"><h2>${c.name}</h2><div class="lim">Limiet ${c.lim} minuten</div>
      <h3>Nu bezig</h3>${run.length ? run.map(([id, r]) => `<div class="tv-row" style="background:#3d3d3a"><span class="n">${h(name(id))}</span><span class="t">${fmt(now() - r.start)}</span></div>`).join('') : '<p style="color:#888;font-size:15px">Niemand</p>'}
      <h3>Beste ronde afgelopen 7 dagen</h3>${done.length ? done.map((l, i) => { const bg = grad(l.ms / lim(l)), isToday = l.ts >= today; return `<div class="tv-row" style="background:${bg};color:${txt(bg)}"><span class="rk">${i + 1}</span><span class="n">${h(name(l.emp))}</span><span style="font-size:14px;${isToday ? 'background:#CC2200;color:#fff;padding:2px 7px;border-radius:5px' : 'opacity:.85'}">${isToday ? 'vandaag' : new Date(l.ts).toLocaleDateString('nl-NL', { weekday: 'short' })}</span><span class="t">${fmt(l.ms)}</span></div>`; }).join('') : '<p style="color:#888;font-size:15px">Geen rondes binnen de tijd deze week</p>'}</div>`;
  }).join('');
}

$('#code-box').addEventListener('submit', async e => {
  e.preventDefault(); $('#tv-err').textContent = 'Bezig...';
  try { await signInWithEmailAndPassword(auth, ACCOUNTS.tv, $('#tv-code').value); await start(); }
  catch (err) { $('#tv-err').textContent = err.code && err.code.startsWith('auth/') ? 'Verkeerde code.' : 'Fout: ' + (err.code || err.message); }
});

let booted = false;
onAuthStateChanged(auth, user => { if (booted) return; booted = true; if (user) start().catch(e => showCode('Fout: ' + (e.code || e.message))); else showCode(); });
setInterval(() => { if (dayStart(now(), DAYS - 1) !== weekKey && lapsUnsub) subscribeLaps(); if (!$('#screen-tv').hidden) render(); }, 1000);
// eens per 6 uur volledig verversen (nieuwe versie van de pagina oppikken)
setTimeout(() => location.reload(), 6 * 3600 * 1000);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
