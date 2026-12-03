# Knoptijden — Fred van Paassen Chrysanten

Timer-app voor knoprondes op drie tuinen (Nieuwedijk Oost, Nieuwedijk West, Veenakkers), met beheer, dagmail en tv-scherm.

## Onderdelen

| Bestand | Wat |
|---|---|
| `test/index.html` + `app.js` | Tablet-app en beheer |
| `test/tv.html` + `tv.js` | TV-scherm kantine (alleen kijken) |
| `test/config.js` | Firebase-gegevens per omgeving (test/live) en vaste accounts |
| `test/common.js` | Tuinen, limieten, vertalingen, dagmail-opmaak |
| `test/style.css` | Huisstijl rood/grijs |
| `database.rules.json` | Beveiligingsregels — plakken in Firebase → Realtime Database → Rules |
| `mail/dagmail.mjs` | Script dat de dagmail verstuurt |
| `.github/workflows/dagmail.yml` | Planning dagmail (ma–za 17:00) |

## Omgevingen

- **Test**: `https://<gebruiker>.github.io/knoptijden/test/` → Firebase-project `knoptijden-test`
- **Live**: `https://<gebruiker>.github.io/knoptijden/` → Firebase-project `knoptijden-live`

De app kiest zelf de omgeving aan de hand van het adres (`/test/` = test). In test staat er een oranje balk bovenaan.

**Werkwijze:** wijzigingen eerst in `test/`, uitproberen, daarna de bestanden uit `test/` kopiëren naar de hoofdmap (live). Firebase-config voor live staat in `config.js` onder `live`.

## Rollen en accounts

Inloggen gaat via Firebase Authentication (e-mail + wachtwoord). Wat een account mag, staat in de database onder `roles/<UID>`:

| Rol | Account | Mag |
|---|---|---|
| `admin` | eigen e-mailadres (Tim, Jan) | alles |
| `tablet` | `tim+tablet@fredvanpaassen.nl` (wachtwoord = activatiecode) | timers starten/stoppen, rondes toevoegen |
| `tv` | `tim+tv@fredvanpaassen.nl` (wachtwoord = tv-code) | alleen lezen; ook gebruikt door de dagmail |

Rollen instellen: Firebase → Realtime Database → Data → `⋮` → Import JSON, met bv.:

```json
{ "roles": { "UID-van-Tim": "admin", "UID-van-Jan": "admin", "UID-tablet": "tablet", "UID-tv": "tv" } }
```

(Let op: importeren op het hoogste niveau vervangt de hele database. Doe dit alleen bij een lege database, of importeer op het knooppunt `roles`.)

## Database-opbouw

```
employees/<nummer>  { name, lang, active }          nummer = Priva-nummer of lettercode
running/<nummer>    { start, tab }                   lopende timer (tab = A/B/C)
laps/<id>           { emp, tab, ms, ts, start, by, del? }   ronde; del = {at, by, why} als verwijderd
tablets/<A|B|C>     apparaat-ID dat dit tablet is
roles/<uid>         admin | tablet | tv
```

Afspraken:
- Rondes onder **40 minuten** zijn "te kort": apart gemarkeerd, tellen niet mee in gemiddelden en niet op de tv.
- Verwijderen is alleen voor beheerders en is omkeerbaar (regel krijgt `del`, blijft bewaard).
- Tijden gebruiken de klok van de server, zodat tablets onderling gelijk lopen.

## Dagmail instellen (GitHub → Settings → Secrets and variables → Actions)

Secrets:
- `TV_CODE` — wachtwoord van het tv-account
- `SMTP_USER` — `apps@fredvanpaassen.nl`
- `SMTP_PASS` — wachtwoord van die mailbox
- `MAIL_TO` — ontvanger(s), komma-gescheiden

Variables (optioneel): `KT_ENV` (`test`/`live`), `KT_DIR` (`test`/`.`), `MAIL_HOUR` (standaard `17`).

In Microsoft 365 moet voor de mailbox **apps@** "Authenticated SMTP" aan staan (Microsoft 365-beheercentrum → Gebruikers → apps → Mail → E-mail-apps beheren). Testen: GitHub → Actions → Dagmail knoptijden → Run workflow (verstuurt direct).

## Vertalingen

De teksten op de tablet staan in `common.js` onder `TX` (nl, pl, uk, tr, bg, ro). Laat nieuwe of gewijzigde teksten nakijken door een moedertaalspreker.
