// Knoptijden — tablet- en beheer-app
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getDatabase, ref, get, set, update, remove, push, onValue, query, orderByChild, startAt, runTransaction, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js";
import { initializeAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged, inMemoryPersistence, indexedDBLocalPersistence, browserLocalPersistence } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { CONFIGS, ACCOUNTS, pickEnv } from "./config.js";
import { T, MIN, MIN_LAP, LANGS, COUNTRY, h, ini, fmt, clock, dstr, dayStart, lim, isShort, tl, tt, grad, txt, mailContent, tabletWarnings } from "./common.js";

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const ENV = pickEnv(), CFG = CONFIGS[ENV];
if (ENV === 'test') { $('#envbar').hidden = false; $('#envbar').textContent = 'TESTVERSIE — wordt later overgezet naar de definitieve app'; }
if (!CFG) { document.body.innerHTML = '<p style="padding:2rem;font-family:sans-serif">De live-omgeving is nog niet ingesteld (config.js).</p>'; throw new Error('geen config'); }

// Twee losse verbindingen: één voor het tablet (blijft ingelogd), één voor de beheerder (alleen zolang de pagina open is)
const app = initializeApp(CFG), db = getDatabase(app);
const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
const adminApp = initializeApp(CFG, 'admin'), adb = getDatabase(adminApp);
const aauth = initializeAuth(adminApp, { persistence: inMemoryPersistence });

// ── State ────────────────────────────────────────────────────────────────
const S = { emps: {}, running: {}, today: {}, all: {}, tablets: {}, status: {} };
let off = 0, tablet = null, admin = null, prevScreen = 'screen-setup', tabletUnsubs = [], adminUnsubs = [], todayUnsub = null, todayKey = 0, connected = false;
const now = () => Date.now() + off;
const VERSION = 8;
const RECENT_DAYS = 14; // wie in deze periode op deze tuin knopte, staat bovenaan
const deviceId = (() => { let id = localStorage.getItem('kt_device'); if (!id) { id = 'dev-' + Math.random().toString(36).slice(2) + '-' + Date.now(); localStorage.setItem('kt_device', id); } return id; })();
const emp = id => S.emps[id] ? { id, ...S.emps[id] } : { id, name: 'Onbekend (' + id + ')', lang: 'nl' };
const arr = o => Object.entries(o || {}).map(([id, v]) => ({ id, ...v }));
const liveLaps = o => arr(o).filter(l => !l.del);
const fail = e => { console.error(e); toast('Mislukt: ' + (e.code || e.message || e)); };

// ── Schermen ─────────────────────────────────────────────────────────────
function show(id) { $$('.screen').forEach(s => s.classList.remove('active')); $('#' + id).classList.add('active'); window.scrollTo(0, 0); }
function goAdmin() { prevScreen = $('.screen.active').id; if (admin) { show('screen-admin'); renderAdmin(); } else { show('screen-login'); $('#login-err').textContent = ''; $('#login-pwd').value = ''; $('#login-email').focus(); } }

// ── Tablet: activeren ────────────────────────────────────────────────────
function renderSetup(msg) {
  if (msg) $('#setup-msg').textContent = msg;
  $('#setup-opts').innerHTML = Object.entries(T).map(([k, c]) => `<button class="opt-btn" data-pick="${k}"><strong>Tablet ${k} — ${c.label}</strong><span>Maximaal ${c.lim} minuten per ronde</span><div class="limit-badge">Max ${c.lim} min</div></button>`).join('');
  show('screen-setup');
}
function pickTablet(k) {
  modal(`<h2 style="font-size:18px;margin-bottom:10px">Tablet ${k} activeren</h2><p>${T[k].label}</p><input type="password" id="act-code" placeholder="Activatiecode" style="margin-top:10px"><div class="err" id="act-err"></div>`,
    [{ label: 'Terug' }, { label: 'Activeren', cls: 'btn-primary', keep: true, fn: () => activate(k) }]);
  $('#act-code').onkeydown = e => { if (e.key === 'Enter') activate(k); };
}
async function activate(k) {
  const code = $('#act-code').value, err = $('#act-err');
  if (!code) return;
  err.textContent = 'Bezig...';
  try {
    await signInWithEmailAndPassword(auth, ACCOUNTS.tablet, code); // code altijd opnieuw controleren
    const role = (await get(ref(db, 'roles/' + auth.currentUser.uid))).val();
    if (role !== 'tablet') { err.textContent = 'Dit account is geen tablet-account.'; return; }
    const res = await runTransaction(ref(db, 'tablets/' + k), cur => (cur && cur !== deviceId) ? undefined : deviceId);
    if (!res.committed) { err.textContent = 'Tablet ' + k + ' is al in gebruik op een ander apparaat. Laat de beheerder hem eerst vrijgeven.'; return; }
    localStorage.setItem('kt_tablet', k); closeModal(); startTablet(k);
  } catch (e) {
    err.textContent = ['auth/invalid-credential', 'auth/wrong-password', 'auth/invalid-login-credentials'].includes(e.code) ? 'Verkeerde activatiecode.' : 'Fout: ' + (e.code || e.message);
  }
}

// ── Tablet: in gebruik ───────────────────────────────────────────────────
// ── Vangnet: alles eerst op de tablet bewaren, daarna versturen ─────────
// Elke start/stop gaat eerst in een wachtrij op de tablet zelf (localStorage) en wordt pas
// weggestreept als de database hem heeft. Zo gaat er niets verloren bij wegvallende wifi,
// een herstart of een lege accu. De namen en lopende timers worden ook lokaal bewaard,
// zodat de app zonder wifi gewoon opstart. Medewerkers merken hier niets van.
const loadJSON = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (e) { return d; } };
let outbox = loadJSON('kt_outbox', []);
function saveOutbox() { try { localStorage.setItem('kt_outbox', JSON.stringify(outbox)); } catch (e) { } reportStatus(); }
function saveCache() { if (!tablet) return; try { localStorage.setItem('kt_cache', JSON.stringify({ emps: S.emps, running: S.running, today: S.today })); } catch (e) { } }
function applyOp(op) { // wat nog in de wachtrij staat alvast tonen
  if (op.type === 'start') S.running[op.emp] = { start: op.start, tab: op.tab };
  else if (op.type === 'stop') { delete S.running[op.emp]; S.today[op.key] = { emp: op.emp, tab: op.tab, ms: op.ms, ts: op.ts, start: op.start, by: 'tablet' }; }
  else if (op.type === 'wipe') delete S.running[op.emp];
}
function enqueue(op) {
  op.id = Date.now() + '-' + Math.random().toString(36).slice(2, 7);
  outbox.push(op); saveOutbox(); applyOp(op); saveCache(); renderPersons(); renderLaps(); flush();
}
let flushing = false;
async function flush() {
  if (flushing || !auth.currentUser) return; flushing = true;
  try {
    while (outbox.length) { await sendOp(outbox[0]); outbox.shift(); saveOutbox(); }
    flushing = false;
  } catch (e) { console.error('wachtrij', e); setTimeout(() => { flushing = false; flush(); }, 15000); }
}
async function sendOp(op) {
  try {
    if (op.type === 'start') await set(ref(db, 'running/' + op.emp), { start: op.start, tab: op.tab });
    else if (op.type === 'stop') await update(ref(db), { ['laps/' + op.key]: { emp: op.emp, tab: op.tab, ms: op.ms, ts: op.ts, start: op.start, by: 'tablet' }, ['running/' + op.emp]: null });
    else if (op.type === 'wipe') await remove(ref(db, 'running/' + op.emp));
  } catch (e) {
    const denied = auth.currentUser && /permission/i.test((e.code || '') + ' ' + (e.message || ''));
    if (!denied) throw e;
    // geweigerd = al eerder verwerkt, of iemand liep al op een ander tablet: niet opnieuw proberen
    if (op.type === 'stop') await remove(ref(db, 'running/' + op.emp)).catch(() => { });
  }
}
// tablet meldt zich elke 2 minuten (voor de waarschuwing in de dagmail)
function reportStatus() { if (!tablet || !auth.currentUser) return; set(ref(db, 'status/' + tablet), { seen: serverTimestamp(), pending: outbox.length, version: VERSION }).catch(() => { }); }
setInterval(reportStatus, 2 * 60000);

function startTablet(k) {
  tablet = k; stopTablet(false); tablet = k;
  $('#timer-title').textContent = 'Knoptijden — ' + T[k].name;
  $('#timer-sub').textContent = 'Tijdslimiet: ' + T[k].lim + ' minuten per ronde · versie ' + VERSION;
  tabletUnsubs.push(
    onValue(ref(db, '.info/serverTimeOffset'), s => { off = s.val() || 0; }),
    onValue(ref(db, '.info/connected'), s => { connected = !!s.val(); setSync(); }),
    onValue(ref(db, 'employees'), s => { S.emps = s.val() || {}; saveCache(); renderPersons(); renderLaps(); }, fail),
    onValue(ref(db, 'running'), s => { S.running = s.val() || {}; outbox.forEach(applyOp); saveCache(); renderPersons(); if (admin) renderRunning(); }, fail),
    onValue(ref(db, 'tablets/' + k), s => { if (s.val() !== deviceId) released(); })
  );
  // eerst tonen wat lokaal bewaard is (werkt ook zonder wifi), daarna bijwerken uit de database
  const c = loadJSON('kt_cache', null);
  if (c) { S.emps = c.emps || {}; S.running = c.running || {}; S.today = c.today || {}; }
  outbox.forEach(applyOp);
  subscribeToday();
  renderPersons(); renderLaps(); show('screen-timer');
  flush(); reportStatus();
}
function subscribeToday() {
  if (todayUnsub) todayUnsub();
  todayKey = dayStart(now());
  // laatste 14 dagen: vandaag voor de lijst onderaan, de rest voor het slim sorteren van de namen
  todayUnsub = onValue(query(ref(db, 'laps'), orderByChild('ts'), startAt(dayStart(now(), RECENT_DAYS - 1))), s => { S.today = s.val() || {}; outbox.forEach(applyOp); saveCache(); renderPersons(); renderLaps(); }, fail);
}
function stopTablet(clear = true) { tabletUnsubs.forEach(u => u()); tabletUnsubs = []; if (todayUnsub) { todayUnsub(); todayUnsub = null; } if (clear) tablet = null; }
function released() { if (!tablet) return; stopTablet(); localStorage.removeItem('kt_tablet'); closeModal(); renderSetup('Dit tablet is vrijgegeven door de beheerder. Kies opnieuw de locatie.'); }
function setSync() { $('#sync-dot').classList.toggle('off', !connected); if (connected) flush(); } // bewust geen tekst: medewerkers hoeven hier niets mee

function elapsed(id) { const r = S.running[id]; return r ? now() - r.start : 0; }
function rowStatus(id) { const r = S.running[id]; if (!r) return 'neutral'; return elapsed(id) > T[r.tab].lim * MIN ? 'status-over' : 'neutral'; }
function btnHTML(id) {
  const r = S.running[id];
  if (!r) return `<button class="btn-start-row" data-start="${h(id)}">Start</button>`;
  if (r.tab !== tablet) return `<span class="other-tab">Loopt op ${T[r.tab]?.short || r.tab}</span>`;
  return `<button class="btn-stop-row" data-stop="${h(id)}">Stop</button>`;
}
function renderPersons() {
  if (!tablet) return;
  const act = arr(S.emps).filter(e => e.active !== false), byName = (a, b) => a.name.localeCompare(b.name, 'nl');
  const run = act.filter(e => S.running[e.id]).sort((a, b) => S.running[b.id].start - S.running[a.id].start), idle = act.filter(e => !S.running[e.id]).sort(byName);
  // slim sorteren: wie de laatste 14 dagen op deze tuin knopte eerst, daarna de rest (alfabetisch)
  const here = new Set(liveLaps(S.today).filter(l => l.tab === tablet && l.ts >= dayStart(now(), RECENT_DAYS - 1)).map(l => l.emp));
  const mine = idle.filter(e => here.has(e.id)), rest = idle.filter(e => !here.has(e.id));
  const head = t => `<div class="list-head">${t}</div>`;
  const row = e => `<div class="person-row ${rowStatus(e.id)}" id="row-${h(e.id)}">
    <div class="avatar">${h(ini(e.name))}</div><span class="name-label">${h(e.name)}${e.lang && e.lang !== 'nl' ? `<span class="lang-tag">${h(e.lang.toUpperCase())}</span>` : ''}</span>
    <span class="timer-disp" id="disp-${h(e.id)}">${fmt(elapsed(e.id))}</span><span id="btns-${h(e.id)}">${btnHTML(e.id)}</span></div>`;
  if (!act.length) { $('#persons-list').innerHTML = '<p class="empty">Nog geen medewerkers. Voeg ze toe via Beheer.</p>'; return; }
  $('#persons-list').innerHTML = (run.length ? head('Nu bezig') + run.map(row).join('') : '')
    + (mine.length ? head('Op deze tuin') + mine.map(row).join('') : '')
    + (rest.length ? head(mine.length ? 'Overige medewerkers' : 'Medewerkers') + rest.map(row).join('') : '');
}
function renderLaps() {
  if (!tablet) return;
  const t = liveLaps(S.today).filter(l => l.ts >= dayStart(now())), s = t.filter(l => !isShort(l)).sort((a, b) => a.ms / lim(a) - b.ms / lim(b)), k = t.filter(isShort);
  $('#laps-container').innerHTML = !t.length ? '<p class="empty">Nog geen rondetijden vandaag.</p>' : `<div class="scroll"><table class="lap-table"><thead><tr><th>#</th><th>Tijd</th><th>Medewerker</th><th>Locatie</th><th>Rondetijd</th></tr></thead><tbody>${
    s.map((l, i) => `<tr class="${l.ms <= lim(l) ? 'lap-row-ok' : 'lap-row-over'}"><td>${i + 1}</td><td>${clock(l.ts)}</td><td><strong>${h(emp(l.emp).name)}</strong></td><td>${T[l.tab]?.short || ''}</td><td class="mono">${fmt(l.ms)}</td></tr>`).join('')}${
    k.map(l => `<tr>${['–', clock(l.ts), '<strong>' + h(emp(l.emp).name) + '</strong>', T[l.tab]?.short || '', '<span class="mono">' + fmt(l.ms) + '</span> · te kort'].map(c => `<td style="background:#E8E4D4;color:#5a4a00">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function tick() {
  if (tablet && dayStart(now()) !== todayKey) subscribeToday(); // nieuwe dag
  if ($('#screen-timer').classList.contains('active')) Object.keys(S.running).forEach(id => {
    const d = document.getElementById('disp-' + id); if (!d) return;
    d.textContent = fmt(elapsed(id)); document.getElementById('row-' + id).className = 'person-row ' + rowStatus(id);
  });
  if (admin && $('#tp-running').style.display !== 'none') Object.keys(S.running).forEach(id => { const d = document.querySelector(`[data-rdisp="${CSS.escape(id)}"]`); if (d) d.textContent = fmt(elapsed(id)); });
}

async function askStart(id) {
  const e = emp(id);
  modal(`<div class="big-av">${h(ini(e.name))}</div><div class="big-name">${h(e.name)}</div><p class="q">${tl(e, 'start_q')}</p><p style="font-size:13px">${T[tablet].short}</p>`,
    [{ html: tl(e, 'cancel') }, { html: tl(e, 'start_yes'), cls: 'btn-primary', fn: async () => {
      if (S.running[id]) { toast(e.name + ' loopt al'); return; }
      enqueue({ type: 'start', emp: id, tab: tablet, start: now() });
      toast(tt(e, 'started') + ' — ' + e.name);
    } }]);
}
function saveLap(id, database = db, by = 'tablet') {
  const r = S.running[id]; if (!r) return;
  if (by === 'tablet') { const e = emp(id), ms = now() - r.start; enqueue({ type: 'stop', emp: id, tab: r.tab, start: r.start, ms, ts: now(), key: push(ref(db, 'laps')).key }); toast(tt(e, 'saved') + ': ' + fmt(ms)); return; }
  const e = emp(id), ms = now() - r.start, key = push(ref(database, 'laps')).key;
  return update(ref(database), { ['laps/' + key]: { emp: id, tab: r.tab, ms, ts: now(), start: r.start, by }, ['running/' + id]: null })
    .then(() => toast(tt(e, 'saved') + ': ' + fmt(ms))).catch(fail);
}
function askStop(id) {
  const e = emp(id), ms = elapsed(id), ok = ms <= T[tablet].lim * MIN;
  if (ms < MIN_LAP) {
    modal(`<div class="big-av">${h(ini(e.name))}</div><div class="big-name">${h(e.name)}</div>
      <p style="font-size:30px;font-family:monospace;color:#2C2C2A;margin:6px 0">${fmt(ms)}</p><p class="q">${tl(e, 'full_q')}</p>`,
      [{ html: tl(e, 'keep') }, { html: tl(e, 'wipe'), fn: () => { enqueue({ type: 'wipe', emp: id }); toast(tt(e, 'wiped')); } }, { html: tl(e, 'save'), cls: 'btn-dark', fn: () => saveLap(id) }]);
    return;
  }
  modal(`<div class="big-av" style="${ok ? 'background:#1D9E75;color:#fff' : 'background:#CC2200;color:#fff'}">${h(ini(e.name))}</div><div class="big-name">${h(e.name)}</div>
    <p style="font-size:30px;font-family:monospace;color:#2C2C2A;margin:6px 0">${fmt(ms)}</p><p>${tl(e, ok ? 'within' : 'over')}</p><p class="q">${tl(e, 'stop_q')}</p>`,
    [{ html: tl(e, 'cancel') }, { html: tl(e, 'stop_yes'), cls: 'btn-dark', fn: () => saveLap(id) }]);
}

// ── Beheer: inloggen ─────────────────────────────────────────────────────
async function doLogin(ev) {
  ev.preventDefault();
  const email = $('#login-email').value.trim(), pwd = $('#login-pwd').value, err = $('#login-err');
  if (!email || !pwd) { err.textContent = 'Vul e-mail en wachtwoord in.'; return; }
  err.textContent = 'Bezig...';
  try {
    const cred = await signInWithEmailAndPassword(aauth, email, pwd);
    const role = (await get(ref(adb, 'roles/' + cred.user.uid))).val();
    if (role !== 'admin') { await signOut(aauth); err.textContent = 'Dit account heeft geen beheerdersrechten.'; return; }
    admin = cred.user; $('#admin-sub').textContent = 'Ingelogd als ' + email;
    startAdmin(); show('screen-admin'); switchTab('names');
  } catch (e) {
    err.textContent = ['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/invalid-login-credentials'].includes(e.code) ? 'Verkeerd e-mailadres of wachtwoord.' : e.code === 'auth/too-many-requests' ? 'Te vaak geprobeerd, wacht even.' : 'Fout: ' + (e.code || e.message);
  }
}
function startAdmin() {
  adminUnsubs.push(
    onValue(ref(adb, '.info/serverTimeOffset'), s => { off = s.val() || 0; }),
    onValue(ref(adb, 'employees'), s => { S.emps = s.val() || {}; renderEmps(); renderHistory(); renderStats(); renderMail(); renderPersons(); }, fail),
    onValue(ref(adb, 'running'), s => { S.running = s.val() || {}; renderRunning(); renderPersons(); }, fail),
    onValue(ref(adb, 'laps'), s => { S.all = s.val() || {}; renderEmps(); renderHistory(); renderStats(); renderMail(); }, fail),
    onValue(ref(adb, 'tablets'), s => { S.tablets = s.val() || {}; renderTablets(); }, fail),
    onValue(ref(adb, 'status'), s => { S.status = s.val() || {}; renderTablets(); renderMail(); }, fail)
  );
}
async function doLogout() {
  adminUnsubs.forEach(u => u()); adminUnsubs = []; admin = null; S.all = {};
  await signOut(aauth).catch(() => {});
  if (tablet) { renderPersons(); renderLaps(); show('screen-timer'); } else renderSetup();
}

// ── Beheer: schermen ─────────────────────────────────────────────────────
let mailDay = 0;
function renderAdmin() { renderEmps(); renderHistory(); renderRunning(); renderStats(); renderMail(); renderTablets(); }
function switchTab(t) { $$('#tabs .tab').forEach(b => b.classList.toggle('active', b.dataset.tab === t)); ['names', 'history', 'running', 'stats', 'mail', 'tv', 'tablets'].forEach(x => $('#tp-' + x).style.display = x === t ? 'block' : 'none'); if (t === 'running') renderRunning(); }
// Medewerkers hebben een vaste interne sleutel. Normaal is dat het Priva-nummer; wordt een nummer
// opnieuw uitgegeven aan een nieuwe medewerker, dan krijgt die een sleutel als "9-2" (veld nr blijft 9).
// Zo blijven de oude rondes van de vorige nummer 9 op de juiste naam staan.
const empNr = e => e.nr || String(e.id).split('-')[0];
const normName = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
const nextKey = (nr, taken = {}) => { if (!S.emps[nr] && !taken[nr]) return nr; let n = 2; while (S.emps[nr + '-' + n] || taken[nr + '-' + n]) n++; return nr + '-' + n; };
const hasLaps = id => Object.values(S.all).some(l => l.emp === id) || !!S.running[id];
const langOpts = v => Object.entries(LANGS).map(([k, n]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${n}</option>`).join('');

function renderEmps() {
  if (!admin) return;
  $('#new-lang').innerHTML = langOpts('nl');
  const byName = (a, b) => a.name.localeCompare(b.name, 'nl');
  const all = arr(S.emps), act = all.filter(e => e.active !== false).sort(byName), ina = all.filter(e => e.active === false).sort(byName);
  const row = e => `<div class="emp-grid ${e.active !== false ? '' : 'inactive'}"><input type="text" value="${h(empNr(e))}" disabled title="Priva-nummer"><input type="text" value="${h(e.name)}" data-ename="${h(e.id)}"><select class="lsel" data-lang="${h(e.id)}">${langOpts(e.lang)}</select><button class="toggle ${e.active !== false ? 'on' : ''}" data-toggle="${h(e.id)}">${e.active !== false ? 'Actief' : 'Inactief'}</button>${hasLaps(e.id) ? '<span></span>' : `<button class="del-emp" data-delemp="${h(e.id)}" title="Verwijderen (heeft nog geen rondes)" aria-label="Verwijderen">✕</button>`}</div>`;
  $('#emp-list').innerHTML = !all.length ? '<p class="empty">Nog geen medewerkers. Upload de Priva-lijst hierboven.</p>'
    : act.map(row).join('') + (ina.length ? `<details style="margin-top:12px"><summary style="cursor:pointer;font-size:14px;color:var(--brand-gray-mid);margin-bottom:8px">Inactieve medewerkers (${ina.length})</summary>${ina.map(row).join('')}</details>` : '');
}
function renderHistory() {
  if (!admin) return;
  const all = liveLaps(S.all).sort((a, b) => b.ts - a.ts), removed = arr(S.all).filter(l => l.del).sort((a, b) => b.del.at - a.del.at);
  $('#history-count').textContent = all.length + ' rondetijden totaal · nieuwste eerst';
  $('#history-table').innerHTML = !all.length ? '<p class="empty">Nog geen rondetijden.</p>' : `<table class="lap-table"><thead><tr><th>Datum</th><th>Tijd</th><th>Medewerker</th><th>Locatie</th><th>Rondetijd</th><th>% limiet</th><th>Controle</th><th></th></tr></thead><tbody>${
    all.map(l => { const p = Math.round(l.ms / lim(l) * 100), sh = isShort(l), bg = sh ? '#E8E4D4' : grad(l.ms / lim(l)), tc = sh ? '#5a4a00' : txt(bg); return `<tr>${[dstr(l.ts), clock(l.ts), '<strong>' + h(emp(l.emp).name) + '</strong>', T[l.tab]?.short || '', '<span class="mono">' + fmt(l.ms) + '</span>', p + '%', sh ? '<b>Te kort (&lt;40 min)</b>' : (l.by === 'admin' ? 'gestopt door beheer' : '')].map(c => `<td style="background:${bg};color:${tc}">${c}</td>`).join('')}<td style="background:${bg};color:${tc}"><button class="del-row" data-del="${h(l.id)}" title="Regel verwijderen" aria-label="Regel verwijderen">✕</button></td></tr>`; }).join('')}</tbody></table>`;
  $('#del-count').textContent = removed.length;
  $('#del-list').innerHTML = removed.length ? removed.map(l => `<div style="display:flex;gap:10px;align-items:center;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--brand-gray-border);font-size:14px;flex-wrap:wrap"><span>${dstr(l.ts)} ${clock(l.ts)} · <b>${h(emp(l.emp).name)}</b> · ${fmt(l.ms)} · ${T[l.tab]?.short || ''}<br><small style="color:#777">Verwijderd door ${h(l.del.by)} op ${dstr(l.del.at)} ${clock(l.del.at)}${l.del.why ? ' — ' + h(l.del.why) : ''}</small></span><button class="btn" data-undo="${h(l.id)}" style="font-size:13px">Terugzetten</button></div>`).join('') : '<p class="hint">Nog niets verwijderd.</p>';
}
function askDelete(id) {
  const l = { id, ...S.all[id] };
  modal(`<h2 style="font-size:18px;margin-bottom:10px">Regel verwijderen?</h2><p><b>${h(emp(l.emp).name)}</b> · ${dstr(l.ts)} ${clock(l.ts)} · ${fmt(l.ms)}</p><input type="text" id="why" placeholder="Reden (optioneel), bv. vergeten te stoppen" style="margin-top:10px">`,
    [{ label: 'Annuleren' }, { label: 'Verwijderen', cls: 'btn-primary', fn: () => set(ref(adb, `laps/${id}/del`), { at: now(), by: admin.email, why: $('#why').value.trim() }).then(() => toast('Regel verwijderd')).catch(fail) }]);
}
function renderRunning() {
  if (!admin) return;
  const r = Object.entries(S.running).sort((a, b) => a[1].start - b[1].start);
  $('#running-list').innerHTML = r.length ? r.map(([id, x]) => { const e = now() - x.start, over = e > T[x.tab].lim * MIN; return `<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:10px 12px;margin-bottom:6px;border-radius:10px;background:${over ? '#CC2200' : '#F1EFE8'};color:${over ? '#fff' : '#2C2C2A'}">
    <span style="flex:1;min-width:160px"><b>${h(emp(id).name)}</b><br><small>${T[x.tab]?.short || ''} · gestart ${clock(x.start)}</small></span>
    <span class="mono" style="font-size:19px;font-weight:500" data-rdisp="${h(id)}">${fmt(e)}</span>
    <button class="btn btn-dark" data-astop="${h(id)}">Stoppen</button><button class="btn" data-abort="${h(id)}">Afbreken</button></div>`; }).join('') : '<p class="empty">Er lopen nu geen timers.</p>';
}
function adminStop(id) {
  const x = S.running[id], e = emp(id), ms = now() - x.start;
  modal(`<div class="big-name">${h(e.name)}</div><p style="font-size:30px;font-family:monospace;color:#2C2C2A;margin:6px 0">${fmt(ms)}</p><p>Gestart op ${T[x.tab].short}. Stoppen en de ronde opslaan?${ms < MIN_LAP ? '<br><b style="color:#CC2200">Let op: korter dan 40 minuten.</b>' : ''}</p>`,
    [{ label: 'Annuleren' }, { label: 'Stoppen en opslaan', cls: 'btn-dark', fn: () => saveLap(id, adb, 'admin') }]);
}
function adminAbort(id) {
  const x = S.running[id], e = emp(id);
  modal(`<div class="big-name">${h(e.name)}</div><p>Timer op ${T[x.tab].short} afbreken? Er wordt <b>geen</b> ronde opgeslagen.</p>`,
    [{ label: 'Annuleren' }, { label: 'Afbreken', cls: 'btn-primary', fn: () => remove(ref(adb, 'running/' + id)).then(() => toast('Timer afgebroken, niets opgeslagen')).catch(fail) }]);
}
function renderStats() {
  if (!admin) return;
  const A = liveLaps(S.all), L = A.filter(l => !isShort(l));
  if (!A.length) { $('#stats-grid').innerHTML = ''; $('#per-person-stats').innerHTML = '<p class="empty">Geen data.</p>'; return; }
  const ok = L.filter(l => l.ms <= lim(l)).length;
  $('#stats-grid').innerHTML = [['Totaal rondes', L.length], ['Vandaag', L.filter(l => l.ts >= dayStart(now())).length], ['Binnen limiet', ok], ['Te kort (&lt;40 min)', A.length - L.length], ['Gemiddeld', L.length ? fmt(L.reduce((a, l) => a + l.ms, 0) / L.length) : '–'], ['Beste % v/d limiet', L.length ? Math.round(Math.min(...L.map(l => l.ms / lim(l))) * 100) + '%' : '–']].map(([a, b]) => `<div class="stat-card"><div class="slabel">${a}</div><div class="sval">${b}</div></div>`).join('');
  const by = {}, sc = {}; L.forEach(l => (by[l.emp] = by[l.emp] || []).push(l.ms / lim(l))); A.filter(isShort).forEach(l => { sc[l.emp] = (sc[l.emp] || 0) + 1; by[l.emp] = by[l.emp] || []; });
  const rows = Object.entries(by).map(([id, p]) => ({ id, p, avg: p.length ? p.reduce((a, b) => a + b, 0) / p.length : 9 })).sort((a, b) => a.avg - b.avg);
  $('#per-person-stats').innerHTML = `<table class="lap-table"><thead><tr><th>#</th><th>Medewerker</th><th>Rondes</th><th>OK / Over</th><th>Te kort</th><th>Snelste</th><th>Langzaamste</th><th>Gem.</th></tr></thead><tbody>${rows.map((r, i) => { const n = r.p.length, bg = n ? grad(r.avg) : '#E8E4D4', tc = n ? txt(bg) : '#5a4a00', o = r.p.filter(x => x <= 1).length, pc = x => n ? Math.round(x * 100) + '%' : '–'; return `<tr>${[i + 1, '<strong>' + h(emp(r.id).name) + '</strong>', n, o + ' / ' + (n - o), sc[r.id] ? '<b>' + sc[r.id] + '</b>' : '0', pc(n ? Math.min(...r.p) : 0), pc(n ? Math.max(...r.p) : 0), pc(r.avg)].map(c => `<td style="background:${bg};color:${tc}">${c}</td>`).join('')}</tr>`; }).join('')}</tbody></table><p class="hint" style="margin-top:8px">Te korte rondes (&lt;40 min) tellen niet mee in snelste, langzaamste en gemiddelde.</p>`;
}
function renderMail() {
  if (!admin) return;
  $$('[data-day]').forEach(b => b.classList.toggle('btn-dark', +b.dataset.day === mailDay));
  const d0 = dayStart(now(), mailDay), d1 = dayStart(now(), mailDay - 1);
  const m = mailContent(liveLaps(S.all).filter(l => l.ts >= d0 && l.ts < d1), S.emps, d0, mailDay === 0 ? tabletWarnings(S.status, now()) : []);
  $('#mail-preview').innerHTML = m.count || m.warnings ? m.html : '<p class="empty">Geen rondes op deze dag — dan wordt er geen mail verstuurd.</p>';
}
function renderTablets() {
  if (!admin) return;
  $('#tablets-status').innerHTML = ['A', 'B', 'C'].map(k => { const st = S.status[k]; const seen = st && st.seen ? (now() - st.seen < 5 * MIN ? 'online' : 'laatst online ' + (st.seen >= dayStart(now()) ? clock(st.seen) : dstr(st.seen) + ' ' + clock(st.seen))) + (st.pending ? ` · <b style="color:#CC2200">${st.pending} nog niet verstuurd</b>` : '') + ` · versie ${st.version || '?'}` : ''; return `<div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:8px 0;border-bottom:1px solid var(--brand-gray-border);font-size:14px"><strong>Tablet ${k} — ${T[k].short}</strong><span style="color:var(--brand-gray-mid)">${!S.tablets[k] ? '— niet geregistreerd' : S.tablets[k] === deviceId ? 'Dit apparaat' : 'Ander apparaat'}${seen ? ' · ' + seen : ''}</span></div>`; }).join('');
  const u = new URL('tv.html', location.href).href; $('#tv-url').textContent = u; $('#tv-link').href = u;
}

// ── Namen uploaden ───────────────────────────────────────────────────────
async function readFile(f) {
  let rows;
  if (/\.xlsx?$/i.test(f.name)) {
    if (!window.XLSX) { toast('Excel-lezer is nog niet geladen, probeer opnieuw'); return; }
    const wb = XLSX.read(await f.arrayBuffer()); rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1 });
  } else { const t = await f.text(), sep = t.includes(';') ? ';' : ','; rows = t.split(/\r?\n/).map(l => l.split(sep).map(c => c.replace(/^"|"$/g, '').trim())); }
  importRows(rows, f.name);
}
function importRows(rows, src) {
  const list = []; rows = rows.filter(r => r && r.some(c => String(c ?? '').trim()));
  const hd = (rows[0] || []).map(c => String(c ?? '').trim().toLowerCase()), col = re => hd.findIndex(c => re.test(c));
  const cN = col(/^(nummer|nr|priva)/), cV = col(/^voornaam/), cA = col(/^achternaam/), cNa = col(/^naam/), cL = col(/^(land|taal)/);
  if (cN >= 0 && (cNa >= 0 || cV >= 0)) {
    rows.slice(1).forEach(r => {
      const id = String(r[cN] ?? '').trim().toUpperCase();
      const name = (cNa >= 0 ? String(r[cNa] ?? '') : [r[cV], r[cA]].map(x => String(x ?? '').trim()).join(' ')).replace(/\s+/g, ' ').trim();
      const land = cL >= 0 ? String(r[cL] ?? '').trim().toLowerCase() : '', lang = COUNTRY[land] || (LANGS[land] ? land : null);
      if (/^[0-9A-Z]{1,6}$/.test(id) && name) list.push({ id, name, lang });
    });
  }
  if (!list.length) { modal('<h2 style="font-size:18px">Geen namen gevonden</h2><p>Verwachte kolommen: Voornaam, Achternaam, Nummer, Land — of Nummer en Naam.</p>', [{ label: 'OK' }]); return; }
  const all = arr(S.emps);
  const plan = list.map(x => {
    const sameNr = all.filter(e => empNr(e) === x.id);
    const same = sameNr.find(e => normName(e.name) === normName(x.name));
    if (same) return { x, kind: same.active === false ? 'back' : 'same', e: same };
    const act = sameNr.find(e => e.active !== false);
    return act ? { x, kind: 'conflict', e: act } : { x, kind: 'new' };
  });
  const inList = new Set(list.map(x => x.id)), gone = all.filter(e => e.active !== false && !inList.has(empNr(e)));
  const of = k => plan.map((p, i) => ({ ...p, i })).filter(p => p.kind === k);
  const nw = of('new'), back = of('back'), conf = of('conflict');
  const li = (a, f) => a.length ? '<ul style="margin:4px 0 10px 18px;font-size:14px;list-style:none;padding:0">' + a.map(f).join('') + '</ul>' : '<p style="font-size:14px;color:#999;margin:4px 0 10px">geen</p>';
  modal(`<h2 style="font-size:18px;margin-bottom:6px">${list.length} namen in ${h(src)}</h2>
    <b style="font-size:14px">Nieuw (${nw.length})</b>${li(nw, p => `<li>${h(p.x.id)} — ${h(p.x.name)}</li>`)}
    ${back.length ? `<b style="font-size:14px">Weer terug, wordt actief (${back.length})</b>${li(back, p => `<li>${h(p.x.id)} — ${h(p.x.name)}</li>`)}` : ''}
    <b style="font-size:14px">Nummer heeft een andere naam (${conf.length})</b>
    ${conf.length ? `<p style="font-size:13px;color:#777;margin:2px 0 4px">Standaard: nieuwe medewerker op een vrijgekomen nummer. De oude wordt inactief en houdt zijn eigen rondes. Vink alleen aan als het dezelfde persoon is met een gecorrigeerde naam.</p>` : ''}
    ${li(conf, p => `<li style="margin-bottom:4px">${h(p.x.id)}: ${h(p.e.name)} → <b>${h(p.x.name)}</b><br><label style="font-size:13px"><input type="checkbox" data-same="${p.i}"> zelfde persoon, alleen naam aangepast</label></li>`)}
    <b style="font-size:14px">Staan niet in het bestand (${gone.length})</b>${li(gone, e => `<li>${h(empNr(e))} — ${h(e.name)}</li>`)}
    <label style="display:block;font-size:14px;margin-top:6px"><input type="radio" name="mode" value="add" checked> Alleen toevoegen en bijwerken</label>
    <label style="display:block;font-size:14px;margin-top:4px"><input type="radio" name="mode" value="replace"> Lijst vervangen: wie niet in het bestand staat wordt inactief</label>`,
    [{ label: 'Annuleren' }, { label: 'Importeren', cls: 'btn-primary', fn: () => {
      const rep = $('input[name=mode]:checked').value === 'replace', patch = {};
      const sameIdx = new Set($$('[data-same]').filter(c => c.checked).map(c => +c.dataset.same));
      const rec = (nr, name, lang, active) => ({ nr, name, lang: lang || 'nl', active });
      plan.forEach((p, i) => {
        const { x } = p;
        if (p.kind === 'same' || p.kind === 'back' || (p.kind === 'conflict' && sameIdx.has(i))) patch[p.e.id] = rec(x.id, x.name, x.lang || p.e.lang, true);
        else if (p.kind === 'conflict') { patch[p.e.id] = rec(empNr(p.e), p.e.name, p.e.lang, false); patch[nextKey(x.id, patch)] = rec(x.id, x.name, x.lang, true); }
        else patch[nextKey(x.id, patch)] = rec(x.id, x.name, x.lang, true);
      });
      if (rep) gone.forEach(e => { patch[e.id] = rec(empNr(e), e.name, e.lang, false); });
      update(ref(adb, 'employees'), patch).then(() => toast('Namenlijst bijgewerkt')).catch(fail);
    } }], true);
}

// ── CSV ──────────────────────────────────────────────────────────────────
async function exportCSV() {
  let data = admin ? S.all : null;
  if (!data) { try { data = (await get(ref(db, 'laps'))).val() || {}; } catch (e) { return fail(e); } }
  const L = liveLaps(data).sort((a, b) => a.ts - b.ts);
  if (!L.length) { toast('Geen rondetijden om te exporteren'); return; }
  const rows = [['Datum', 'Tijd', 'Nummer', 'Medewerker', 'Locatie', 'Tablet', 'Rondetijd', 'Seconden', 'Limiet (min)', '% van limiet', 'Status', 'Controle']];
  L.forEach(l => rows.push([dstr(l.ts), clock(l.ts), empNr(emp(l.emp)), emp(l.emp).name, T[l.tab]?.name || '', l.tab, fmt(l.ms), Math.round(l.ms / 1000), T[l.tab]?.lim || '', Math.round(l.ms / lim(l) * 100), l.ms <= lim(l) ? 'OK' : 'Over limiet', isShort(l) ? 'Te kort' : '']));
  const csv = '﻿' + rows.map(r => r.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(';')).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = 'knoptijden.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ── Modal & toast ────────────────────────────────────────────────────────
function closeModal() { $('#modal').classList.remove('open'); }
function modal(html, btns, wide) {
  $('#modal-card').className = 'modal-card' + (wide ? ' wide' : ''); $('#modal-body').innerHTML = html; const box = $('#modal-btns'); box.innerHTML = '';
  btns.forEach(b => { const e = document.createElement('button'); e.className = 'btn ' + (b.cls || ''); if (b.html) e.innerHTML = b.html; else e.textContent = b.label; e.onclick = () => { if (b.fn) b.fn(); if (!b.keep) closeModal(); }; box.appendChild(e); });
  $('#modal').classList.add('open'); const inp = $('#modal-body input[type=text],#modal-body input[type=password]'); (inp || box.lastChild).focus();
}
let toastT; function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2400); }

// ── Events ───────────────────────────────────────────────────────────────
document.addEventListener('click', e => {
  const t = e.target.closest('button,[data-go]'); if (!t) return; const d = t.dataset;
  if (d.go === 'admin') goAdmin();
  if (d.pick) pickTablet(d.pick);
  if (d.start) askStart(d.start);
  if (d.stop) askStop(d.stop);
  if (d.tab) switchTab(d.tab);
  if (d.del) askDelete(d.del);
  if (d.undo) set(ref(adb, `laps/${d.undo}/del`), null).then(() => toast('Regel teruggezet')).catch(fail);
  if (d.astop) adminStop(d.astop);
  if (d.abort) adminAbort(d.abort);
  if (d.toggle) { const m = { id: d.toggle, ...S.emps[d.toggle] };
    if (m.active === false) { const other = arr(S.emps).find(e => e.active !== false && e.id !== m.id && empNr(e) === empNr(m)); if (other) { toast('Nummer ' + empNr(m) + ' is nu van ' + other.name + '. Zet die eerst op inactief.'); return; } }
    set(ref(adb, `employees/${d.toggle}/active`), m.active === false).catch(fail); }
  if (d.delemp) { const m = S.emps[d.delemp]; modal(`<h2 style="font-size:18px">${h(m.name)} verwijderen?</h2><p>Deze medewerker heeft nog geen rondes, dus er gaat niets verloren.</p>`, [{ label: 'Annuleren' }, { label: 'Verwijderen', cls: 'btn-primary', fn: () => { if (hasLaps(d.delemp)) { toast('Heeft inmiddels rondes — zet op inactief'); return; } remove(ref(adb, 'employees/' + d.delemp)).then(() => toast('Verwijderd')).catch(fail); } }]); }
  if (d.day) { mailDay = +d.day; renderMail(); }
  if (d.rel) modal(`<h2 style="font-size:18px">Tablet ${d.rel} vrijgeven?</h2><p>Dat apparaat moet daarna opnieuw een locatie kiezen.</p>`, [{ label: 'Annuleren' }, { label: 'Vrijgeven', cls: 'btn-primary', fn: () => remove(ref(adb, 'tablets/' + d.rel)).then(() => toast('Tablet ' + d.rel + ' vrijgegeven')).catch(fail) }]);
  if (d.act === 'csv') exportCSV();
});
document.addEventListener('change', e => { const id = e.target.dataset && e.target.dataset.lang; if (id && admin) set(ref(adb, `employees/${id}/lang`), e.target.value).then(() => toast('Taal aangepast: ' + LANGS[e.target.value])).catch(fail); });
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
$('#login-form').addEventListener('submit', doLogin);
$('#login-back').onclick = () => show(prevScreen === 'screen-login' ? 'screen-setup' : prevScreen);
$('#logout-btn').onclick = doLogout;
$('#add-btn').onclick = () => {
  const nr = $('#new-nr').value.trim().toUpperCase(), n = $('#new-name').value.trim();
  if (!/^[0-9A-Z]{1,6}$/.test(nr) || !n) { toast('Vul een nummer (cijfers/letters) en naam in'); return; }
  const act = arr(S.emps).find(e => e.active !== false && empNr(e) === nr);
  if (act) { toast('Nummer ' + nr + ' is in gebruik door ' + act.name + '. Zet die eerst op inactief.'); return; }
  set(ref(adb, 'employees/' + nextKey(nr)), { nr, name: n, lang: $('#new-lang').value, active: true }).then(() => { $('#new-nr').value = ''; $('#new-name').value = ''; toast('Toegevoegd'); }).catch(fail);
};
$('#save-names').onclick = () => {
  const patch = {}; $$('[data-ename]').forEach(i => { const id = i.dataset.ename, v = i.value.trim(); if (v && S.emps[id] && v !== S.emps[id].name) patch[id + '/name'] = v; });
  if (!Object.keys(patch).length) { toast('Geen wijzigingen'); return; }
  update(ref(adb, 'employees'), patch).then(() => toast('Opgeslagen en gesynchroniseerd naar alle tablets')).catch(fail);
};
$('#file-in').onchange = e => { if (e.target.files[0]) readFile(e.target.files[0]); e.target.value = ''; };
const dr = $('#drop'); dr.ondragover = e => { e.preventDefault(); dr.classList.add('over'); }; dr.ondragleave = () => dr.classList.remove('over'); dr.ondrop = e => { e.preventDefault(); dr.classList.remove('over'); if (e.dataTransfer.files[0]) readFile(e.dataTransfer.files[0]); };
$('#reset-tab').onclick = () => modal('<h2 style="font-size:18px">Dit tablet resetten?</h2><p>Je moet daarna opnieuw een locatie kiezen en de activatiecode invoeren.</p>', [{ label: 'Annuleren' }, { label: 'Resetten', cls: 'btn-primary', fn: async () => {
  const k = tablet; stopTablet(); localStorage.removeItem('kt_tablet');
  if (k && S.tablets[k] === deviceId) await remove(ref(adb, 'tablets/' + k)).catch(() => {});
  await signOut(auth).catch(() => {}); await doLogout();
} }]);

// ── Terug-knop van Android afvangen ──────────────────────────────────────
// Zonder dit sluit "terug" de app, en als de app is vastgezet blijft de tablet op een leeg scherm hangen.
// Twee manieren tegelijk, omdat Chrome websites hier bewust beperkt:
//  1. CloseWatcher (nieuwere Chrome): speciaal bedoeld om "terug" op te vangen.
//  2. Extra stappen in de geschiedenis, aangevuld bij elke tik (Chrome telt alleen stappen van een echte aanraking).
function onBack() {
  if ($('#modal').classList.contains('open')) closeModal();
  else if (['screen-admin', 'screen-login'].includes($('.screen.active').id)) { if (admin && $('.screen.active').id === 'screen-admin') doLogout(); else show(tablet ? 'screen-timer' : 'screen-setup'); }
}
let watcher = null;
function armWatcher() {
  if (!('CloseWatcher' in window) || watcher) return;
  try { watcher = new CloseWatcher(); watcher.onclose = () => { watcher = null; onBack(); armWatcher(); }; } catch (e) { watcher = null; }
}
let backDepth = 0;
const armBack = () => { armWatcher(); while (backDepth < 3) { history.pushState({ kt: Date.now() + backDepth }, ''); backDepth++; } };
['click', 'touchend', 'pointerup', 'keydown'].forEach(ev => document.addEventListener(ev, armBack, true));
window.addEventListener('popstate', () => { backDepth = Math.max(0, backDepth - 1); onBack(); });
armWatcher();

// ── Opstarten ────────────────────────────────────────────────────────────
let booted = false;
onAuthStateChanged(auth, async user => {
  if (booted) return; booted = true;
  const saved = localStorage.getItem('kt_tablet');
  if (!user || user.email !== ACCOUNTS.tablet || !saved || !T[saved]) { renderSetup(); return; }
  try {
    const reg = (await Promise.race([get(ref(db, 'tablets/' + saved)), new Promise((_, rej) => setTimeout(() => rej(new Error('offline')), 5000))])).val();
    if (reg === deviceId) startTablet(saved);
    else { localStorage.removeItem('kt_tablet'); renderSetup('Dit tablet is vrijgegeven. Kies opnieuw de locatie.'); }
  } catch (e) {
    // offline bij opstarten: gewoon doorgaan met de bewaarde locatie
    startTablet(saved);
  }
});
setInterval(tick, 500);
