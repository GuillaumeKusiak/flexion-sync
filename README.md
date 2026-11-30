# Flexion Sync

Flexion Sync counts, for every student or group, the lessons to bill in a month, read directly from the Flexion school's Google Sheets schedule.

## Sprint 2 (current version)

After Eudes explained his schedule on 23 Nov 2026, the app reads his real format:

- **Input:** the month's sheet downloaded from Google Sheets as **Microsoft Excel (.xlsx)**. CSV loses the colours, so .xlsx is required.
- **Grid:** one column per day (date in row 1), time slots written `8h - 8h50`, lesson cells merged below each slot.
- **Rules (from Eudes):** green = held, red (both shades) = not held, light blue = not confirmed yet, yellow = extra lesson (to confirm), fuchsia / orange / white / “Aula” / lunch / meetings = not lessons. A struck-through name in a group = absent student; the group lesson still counts once.
- **To bill** = green lessons + late cancellations marked by staff in the *To check* tab (how they are written in the sheet is still an open question).
- **Privacy:** the file is unzipped and read in the browser. Nothing is sent or stored; only the chosen language is remembered.
- **Languages:** Portuguese (default), French, English, picked from the browser language.

```bash
npm test           # 65 unit tests (Sprint 1 + Sprint 2)
npm run lint
npm run build      # dist/index.html, one self-contained file
npm run fixtures   # regenerate the anonymised .xlsx samples (needs python3 + openpyxl)
```

Files added in Sprint 2: `src/xlsx.js` (reader), `src/grid.js` (rules), `scripts/make_fixtures.py`, `data/exemplo-2026-10.xlsx`, `tests/fixtures/mini.xlsx`, `tests/xlsx.test.js`, `tests/grid.test.js`, `tests/i18n2.test.js`, `tests/privacy2.test.js`.

Never commit a real schedule: `.gitignore` excludes `private/` and `*.real.xlsx`.

---

# Sprint 1 notes (kept for history)

Flexion Sync turns the Flexion school's Google Sheets schedule into monthly hours and amounts due per student, so that Eudes's daughters no longer count hours by hand.

This is the Sprint 1 prototype (Agile Project Management, ITS, team: Hugo, Maria, Pierre Louis, Guillaume, Ahza). It runs fully in the browser and uses **anonymised, fictitious data only**.

## Run it

Requirements: Node.js 20 or later. Python 3.9+ is only needed to regenerate the sample data.

```bash
npm test          # 43 unit tests (node:test, no dependency to install)
npm run lint      # syntax check of every source file
npm run build     # writes dist/index.html, one self-contained file
```

Open `dist/index.html` in a browser. Sign in with one of the demo accounts (for example `filha1.demo@flexion.test`), then **Importar → Usar a planilha de exemplo**.

## What works in Sprint 1

| Item | In the prototype |
|---|---|
| PB-01 Import | CSV exported from Google Sheets, column mapping in `config/sheet-mapping.json`, report of rejected rows with the reason |
| PB-02 Hours | Monthly total per student, São Paulo time zone, hh:mm and decimal, names normalised (case, spaces, accents) |
| PB-03 Overview | Month selector, table student / lessons / hours / rate / amount, lesson detail, empty and error states, phone layout |
| PB-04 Rate | Default rate plus a rate per student, amount = hours × rate in R$, computed in cents |
| PB-05 Access | Allow-list of named accounts (`config/allowed-accounts.json`), protected screens, 30-minute session expiry. **Google sign-in is simulated** |
| SP-01 Spike | PIX copy-and-paste code (BR Code with CRC16) and a wa.me ready-to-send link |

Not yet done: direct connection to the Google Sheets API (service account), real Google sign-in, database, staging deployment on Vercel. These are planned for Sprint 2 with the Next.js / Supabase stack chosen in the Fieldwork 2 report.

## How the sheet must be structured

One row per lesson, with a header row:

| Data | Início | Fim | Aluno | Professor | Observação |
|---|---|---|---|---|---|
| 05/10/2026 | 18:00 | 19:30 | Aluno 01 | Prof. A | |

- **Data**: `dd/mm/aaaa`, `aaaa-mm-dd`, or a date-time in UTC (`2026-11-01T00:30:00Z`), converted to São Paulo time.
- **Início / Fim**: `18:00`, `18h30`, `18h` or `18.30`. A bare `18` is refused because it is ambiguous.
- **Aluno**: required. `Ana Souza`, `ana  souza ` and `Ána Souza` are the same student.
- **Professor**, **Observação**: optional.
- Comma, semicolon and tab separators are all accepted.

Rows are never dropped silently. A row is rejected, with its sheet row number and reason, when the student is missing, the date or a time cannot be read, the end is before the start, the lesson is longer than 6 hours, or it repeats an earlier row.

Temporary rule until PB-06: every lesson row counts as taught, including rows marked as cancelled or make-up.

**Needs Validation:** this layout follows Eudes's description. It must be checked against a real copy of the sheet. If the headers are different, only `config/sheet-mapping.json` changes.

## Folders

```
src/core.js        logic shared by the page and the tests
src/i18n.js        all screen text (pt-BR default, en)
src/app.js         screens
src/index.html     page template; src/style.css
config/            column mapping, allowed accounts (demo)
data/              anonymised sample month and reference totals
scripts/           build, sample generator, independent Python cross-check
tests/             unit tests
.github/workflows  CI (lint, test, build)
```

## Privacy

No real student data in the repository, logs or tests (DoD 4). Student names are placeholders (`Aluno 01` to `Aluno 14`), the accounts end in `.test`, and the PIX key and phone number in the spike are fictitious. `tests/privacy.test.js` checks this.
