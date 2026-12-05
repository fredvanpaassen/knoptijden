// Dagmail knoptijden — draait via GitHub Actions (zie .github/workflows/dagmail.yml)
// Leest de rondes van vandaag met het (alleen-lezen) tv-account en mailt het overzicht.
import { initializeApp } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth';
import { getDatabase, ref, get, query, orderByChild, startAt, endAt } from 'firebase/database';
import nodemailer from 'nodemailer';

const env = process.env;
const DIR = env.KT_DIR || 'test';                       // map met de app-code: 'test' of '.' (live)
const { CONFIGS, ACCOUNTS } = await import(`../${DIR}/config.js`);
const { mailContent, dayStart, tabletWarnings } = await import(`../${DIR}/common.js`);
const KT_ENV = env.KT_ENV || 'test';
const MAIL_HOUR = +(env.MAIL_HOUR || 17);
const force = env.FORCE === 'true';

// GitHub plant in UTC en kan wat later starten; we draaien twee keer en versturen alleen in het juiste uur (NL-tijd)
const hourNL = +new Date().toLocaleString('nl-NL', { timeZone: 'Europe/Amsterdam', hour: '2-digit', hour12: false });
if (!force && hourNL !== MAIL_HOUR) { console.log(`Nu ${hourNL}:00 in NL, mail gaat om ${MAIL_HOUR}:00 — overslaan.`); process.exit(0); }

const app = initializeApp(CONFIGS[KT_ENV]);
await signInWithEmailAndPassword(getAuth(app), ACCOUNTS.tv, env.TV_CODE);
const db = getDatabase(app);

const d0 = dayStart(Date.now()), d1 = dayStart(Date.now(), -1);
const [lapsSnap, empSnap, statusSnap] = await Promise.all([
  get(query(ref(db, 'laps'), orderByChild('ts'), startAt(d0), endAt(d1 - 1))),
  get(ref(db, 'employees')),
  get(ref(db, 'status'))
]);
const warnings = tabletWarnings(statusSnap.val() || {}, Date.now());
const laps = Object.values(lapsSnap.val() || {}).filter(l => !l.del);
const emps = empSnap.val() || {};

if (!laps.length && !warnings.length && !force) { console.log('Geen rondes en geen waarschuwingen vandaag — geen mail.'); process.exit(0); }
const m = mailContent(laps, emps, d0, warnings);

const transport = nodemailer.createTransport({
  host: env.SMTP_HOST || 'smtp.gmail.com', port: +(env.SMTP_PORT || 587), secure: false,
  auth: { user: env.SMTP_USER, pass: env.SMTP_PASS }
});
await transport.sendMail({
  from: `Knoptijden <${env.MAIL_FROM || env.SMTP_USER}>`,
  to: env.MAIL_TO,
  subject: (KT_ENV === 'test' ? '[TEST] ' : '') + m.subject,
  html: m.html
});
console.log('Verstuurd:', m.subject);
process.exit(0);
