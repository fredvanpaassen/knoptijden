// Gedeelde instellingen, vertalingen en hulpfuncties.
// Wordt gebruikt door de tablet-app, het tv-scherm én het dagmail-script (Node).

export const T = {
  A: { label: 'Knoptijden Nieuwedijk Oost', name: 'Nieuwedijk Oost', short: 'NDo', lim: 60 },
  B: { label: 'Knoptijden Nieuwedijk West', name: 'Nieuwedijk West', short: 'NDw', lim: 60 },
  C: { label: 'Knoptijden Veenakkers', name: 'Veenakkers', short: 'VA', lim: 70 }
};
export const MIN = 60000;
export const MIN_LAP = 40 * MIN; // korter = waarschijnlijk geen volledige ronde

export const LANGS = { nl: 'Nederlands', pl: 'Polski', uk: 'Українська', tr: 'Türkçe', bg: 'Български', ro: 'Română' };
export const COUNTRY = { nederland: 'nl', polen: 'pl', 'oekraïne': 'uk', oekraine: 'uk', turkije: 'tr', bulgarije: 'bg', 'roemenië': 'ro', roemenie: 'ro' };

// Teksten op de tablet in de taal van de medewerker. Laten nakijken door een moedertaalspreker!
export const TX = {
  nl: { start_q: 'Timer starten?', start_yes: 'Ja, start', cancel: 'Annuleren', stop_q: 'Ronde stoppen?', stop_yes: 'Ja, stop', within: 'Binnen de tijd', over: 'Over de tijd', full_q: 'Heb je een complete ronde gedaan?', keep: 'Nee, laat doorlopen', wipe: 'Nee, verkeerd gestart — wissen', save: 'Ja, ronde opslaan', started: 'Timer gestart', saved: 'Ronde opgeslagen', wiped: 'Timer gewist' },
  pl: { start_q: 'Rozpocząć pomiar czasu?', start_yes: 'Tak, start', cancel: 'Anuluj', stop_q: 'Zakończyć rundę?', stop_yes: 'Tak, stop', within: 'W limicie czasu', over: 'Przekroczony limit czasu', full_q: 'Czy cała runda została zrobiona?', keep: 'Nie, kontynuuj', wipe: 'Nie, źle uruchomione — usuń', save: 'Tak, zapisz rundę', started: 'Pomiar rozpoczęty', saved: 'Runda zapisana', wiped: 'Pomiar usunięty' },
  uk: { start_q: 'Запустити таймер?', start_yes: 'Так, старт', cancel: 'Скасувати', stop_q: 'Завершити коло?', stop_yes: 'Так, стоп', within: 'В межах часу', over: 'Час перевищено', full_q: 'Ви пройшли повне коло?', keep: 'Ні, продовжити', wipe: 'Ні, запущено помилково — видалити', save: 'Так, зберегти коло', started: 'Таймер запущено', saved: 'Коло збережено', wiped: 'Таймер видалено' },
  tr: { start_q: 'Zamanlayıcı başlatılsın mı?', start_yes: 'Evet, başlat', cancel: 'İptal', stop_q: 'Tur bitirilsin mi?', stop_yes: 'Evet, durdur', within: 'Süre içinde', over: 'Süre aşıldı', full_q: 'Turu tamamen bitirdin mi?', keep: 'Hayır, devam et', wipe: 'Hayır, yanlış başlatıldı — sil', save: 'Evet, turu kaydet', started: 'Zamanlayıcı başladı', saved: 'Tur kaydedildi', wiped: 'Zamanlayıcı silindi' },
  bg: { start_q: 'Стартиране на таймера?', start_yes: 'Да, старт', cancel: 'Отказ', stop_q: 'Край на обиколката?', stop_yes: 'Да, стоп', within: 'В рамките на времето', over: 'Времето е превишено', full_q: 'Направи ли цяла обиколка?', keep: 'Не, продължи', wipe: 'Не, пуснат по грешка — изтрий', save: 'Да, запази обиколката', started: 'Таймерът е стартиран', saved: 'Обиколката е запазена', wiped: 'Таймерът е изтрит' },
  ro: { start_q: 'Pornești cronometrul?', start_yes: 'Da, pornește', cancel: 'Anulează', stop_q: 'Oprești tura?', stop_yes: 'Da, oprește', within: 'În timpul permis', over: 'Timp depășit', full_q: 'Ai făcut o tură completă?', keep: 'Nu, continuă', wipe: 'Nu, pornit greșit — șterge', save: 'Da, salvează tura', started: 'Cronometru pornit', saved: 'Tură salvată', wiped: 'Cronometru șters' }
};

export const h = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const ini = n => String(n).split(' ').filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase();
export const fmt = ms => { const t = Math.max(0, Math.floor(ms / 1000)), hh = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = t % 60; return (hh ? hh + ':' + String(m).padStart(2, '0') : String(m).padStart(2, '0')) + ':' + String(s).padStart(2, '0'); };
export const clock = ts => new Date(ts).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
export const dstr = ts => new Date(ts).toLocaleDateString('nl-NL');
export const dayStart = (nowTs, o = 0) => { const d = new Date(nowTs); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - o); return d.getTime(); };
export const lim = l => (T[l.tab] ? T[l.tab].lim : 60) * MIN;
export const isShort = l => l.ms < MIN_LAP;

// tekst in eigen taal, met klein Nederlands eronder
export const tl = (e, k) => { const L = TX[e.lang] || TX.nl; return e.lang && e.lang !== 'nl' ? `${h(L[k])}<small class="nl">${h(TX.nl[k])}</small>` : h(TX.nl[k]); };
export const tt = (e, k) => (TX[e.lang] || TX.nl)[k];

export function lerp(a, b, t) { const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16); return '#' + [16, 8, 0].map(s => Math.round((x >> s & 255) + ((y >> s & 255) - (x >> s & 255)) * t).toString(16).padStart(2, '0')).join(''); }
export function grad(p) { if (p <= .7) return lerp('#0A5C3A', '#6FD4A8', p / .7); if (p <= 1) return lerp('#6FD4A8', '#E07020', (p - .7) / .3); return lerp('#E07020', '#9B1C1C', Math.min((p - 1) / .3, 1)); }
export function txt(hex) { const v = parseInt(hex.slice(1), 16); return (.299 * (v >> 16 & 255) + .587 * (v >> 8 & 255) + .114 * (v & 255)) > 160 ? '#1a1a1a' : '#fff'; }

// ── Dagmail: inhoud met inline opmaak (werkt in Outlook) ─────────────────────
// laps: rondes van die dag (zonder verwijderde), emps: {id:{name,lang,active}}
// Waarschuwingen over tablets (voor de dagmail): nog niet verstuurde tijden of lang niet online
export function tabletWarnings(status, nowTs) {
  const out = [];
  Object.entries(status || {}).forEach(([k, st]) => {
    if (!st || !st.seen || !T[k]) return;
    const when = st.seen >= dayStart(nowTs) ? 'sinds ' + clock(st.seen) : 'sinds ' + dstr(st.seen) + ' ' + clock(st.seen);
    if (st.pending > 0) out.push(`Tablet ${T[k].short} heeft ${st.pending} tijd${st.pending > 1 ? 'en' : ''} die nog niet verstuurd ${st.pending > 1 ? 'zijn' : 'is'} (laatst online ${clock(st.seen)}).`);
    else if (nowTs - st.seen > 60 * MIN) out.push(`Tablet ${T[k].short} is ${when} niet meer online geweest.`);
  });
  return out;
}

export function mailContent(laps, emps, dayTs, warnings = []) {
  const emp = id => emps[id] || { name: 'Onbekend (' + id + ')' };
  const L = laps.filter(l => !isShort(l)), K = laps.filter(isShort).sort((a, b) => a.ts - b.ts), by = {};
  L.forEach(l => (by[l.emp] = by[l.emp] || []).push(l));
  const nm = (a, b) => a.e.name.localeCompare(b.e.name, 'nl');
  const ppl = Object.entries(by).map(([id, ls]) => ({ e: emp(id), ls: ls.sort((a, b) => a.ts - b.ts), slow: ls.some(l => l.ms > lim(l)) }));
  const slow = ppl.filter(p => p.slow).sort(nm), good = ppl.filter(p => !p.slow).sort(nm);
  const day = new Date(dayTs).toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' });
  const locs = ls => [...new Set(ls.map(l => T[l.tab]?.short || l.tab))].join(', ');
  const subjParts = [slow.length ? slow.length + ' medewerker' + (slow.length > 1 ? 's' : '') + ' te traag' : '', K.length ? K.length + ' te korte ronde' + (K.length > 1 ? 's' : '') : ''].filter(Boolean);
  if (warnings.length) subjParts.unshift('let op: tablet');
  const subject = `Knoptijden ${day} — ${subjParts.join(' · ') || 'iedereen binnen de tijd'}`;
  const th = 'text-align:left;font-weight:normal;color:#777;padding:4px 6px;border-bottom:1px solid #eee;font-size:13px';
  const thr = th + ';text-align:right', td = 'padding:5px 6px;border-bottom:1px solid #f2f2f2;font-size:13px', tdr = td + ';text-align:right;font-family:monospace;white-space:nowrap';
  const h4 = c => `font-size:15px;margin:18px 0 8px;padding-bottom:4px;border-bottom:2px solid ${c};color:${c === '#D3D1C7' ? '#2C2C2A' : c}`;
  const table = (head, rows) => `<table style="width:100%;border-collapse:collapse" cellpadding="0" cellspacing="0"><tr>${head}</tr>${rows}</table>`;
  let body = (warnings.length ? `<div style="background:#FFF4E0;border:1px solid #EF9F27;border-radius:8px;padding:10px 12px;margin-bottom:12px;font-size:14px"><b>Let op</b><br>${warnings.map(h).join('<br>')}</div>` : '') + `<p style="font-size:14px">${L.length} volledige rondes door ${ppl.length} medewerkers${K.length ? ', plus ' + K.length + ' te korte' : ''}.</p>`;
  if (slow.length) body += `<h4 style="${h4('#CC2200')}">Actie nodig — te traag</h4>` + slow.map(p => `<div style="margin-bottom:12px;padding:10px 12px;background:#FBF4F2;border-radius:8px"><b style="font-size:14px">${h(p.e.name)}</b>${table(`<th style="${th}">Tijd</th><th style="${th}">Locatie</th><th style="${thr}">Rondetijd</th><th style="${thr}">Limiet</th><th style="${thr}">%</th>`, p.ls.map(l => { const s = l.ms > lim(l), st = s ? ';color:#CC2200;font-weight:bold' : ''; return `<tr><td style="${td}${st}">${clock(l.ts)}</td><td style="${td}${st}">${T[l.tab]?.short || ''}</td><td style="${tdr}${st}">${fmt(l.ms)}</td><td style="${tdr}${st}">${T[l.tab]?.lim} min</td><td style="${tdr}${st}">${Math.round(l.ms / lim(l) * 100)}%</td></tr>`; }).join(''))}</div>`).join('');
  if (K.length) body += `<h4 style="${h4('#8a6d00')}">Controleren — te korte rondes (onder 40 min)</h4><p style="font-size:13px;color:#777;margin:0 0 6px">Waarschijnlijk geen volledige ronde gelopen. Telt niet mee in de gemiddelden.</p>` + table(`<th style="${th}">Medewerker</th><th style="${th}">Tijd</th><th style="${th}">Locatie</th><th style="${thr}">Rondetijd</th>`, K.map(l => `<tr><td style="${td}">${h(emp(l.emp).name)}</td><td style="${td}">${clock(l.ts)}</td><td style="${td}">${T[l.tab]?.short || ''}</td><td style="${tdr};color:#8a6d00;font-weight:bold">${fmt(l.ms)}</td></tr>`).join(''));
  body += `<h4 style="${h4('#D3D1C7')}">Binnen de tijd — gemiddelde</h4>` + (good.length ? table(`<th style="${th}">Medewerker</th><th style="${th}">Locatie</th><th style="${thr}">Rondes</th><th style="${thr}">Gemiddeld</th><th style="${thr}">% limiet</th>`, good.map(p => { const a = p.ls.reduce((s, l) => s + l.ms, 0) / p.ls.length, pc = p.ls.reduce((s, l) => s + l.ms / lim(l), 0) / p.ls.length; return `<tr><td style="${td}">${h(p.e.name)}</td><td style="${td}">${locs(p.ls)}</td><td style="${tdr}">${p.ls.length}</td><td style="${tdr}">${fmt(a)}</td><td style="${tdr}">${Math.round(pc * 100)}%</td></tr>`; }).join('')) : '<p style="font-size:14px">Niemand.</p>');
  const html = `<div style="max-width:640px;margin:0 auto;background:#fff;border:1px solid #D3D1C7;border-radius:8px;overflow:hidden;font-family:Segoe UI,Arial,sans-serif;color:#2C2C2A"><div style="background:#CC2200;color:#fff;padding:16px 20px"><div style="font-size:17px;font-weight:bold">${h(subject)}</div><div style="font-size:12px;opacity:.85;margin-top:3px">Fred van Paassen Chrysanten — automatisch dagoverzicht</div></div><div style="padding:18px 20px">${body}</div></div>`;
  return { subject, html, count: laps.length, warnings: warnings.length };
}
