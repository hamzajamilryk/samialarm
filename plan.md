# Plan: Alarm Report Web App

## Goal
A client-side-only web app: a non-technical person opens a URL, drags in an input
`.xlsx`, clicks a button, and downloads an output `.xlsx` with three sheets:
`Alarm Details`, `Summary`, `Dashboard`. No install, no compiling, no server round-trip
— all processing happens in the browser, so the input file never leaves their machine.

## Architecture
- **Client-side only.** Reading, transforming, and writing the `.xlsx` all happen in
  browser JS — no backend, no file upload to a server.
- **Hosting:** static site on a free host (Vercel, Netlify, or Cloudflare Pages —
  default to Vercel unless told otherwise). Free at this scale, no cold starts since
  there's no server/functions involved, just static files.
- **Libraries:** `exceljs` (read + write `.xlsx`, works in-browser) and `chart.js`
  (renders bar charts straight to an in-page `<canvas>`, which is then exported as a PNG
  and embedded into the Dashboard sheet). Using the browser's native canvas avoids the
  native `canvas` npm package entirely — no build-tool/Cairo dependency at all.
- **UI:** one simple page — file drop/select input, a "Process" button, a status area,
  and a download link/button once done. No routing, no backend, minimal styling.

### Future enhancement (not now)
Native/editable Excel chart objects (instead of embedded PNG images) are possible later
without an architecture change: an `.xlsx` is just a zip of XML files, and the chart
image logic is isolated to the Dashboard-building code, so it can be swapped for
hand-written chart XML (injected via JSZip, which ExcelJS already uses and which is
browser-compatible) as a contained follow-up if ever needed.

## Delivery approach: 3 verifiable phases
Each phase produces one additional output sheet. We build, verify, and confirm each
phase against a real sample file before starting the next — no phase begins until the
previous one is approved.

---

### Phase 1 — `Alarm Details` sheet
Scope: basic web app shell (upload input, run processing, download output) producing a
single-sheet output workbook.

Output columns (in order):
1. `Alarm Source` — copied as-is
2. `Domain` — copied as-is
3. `Name` — copied as-is
4. `Location Information` — copied as-is
5. `Specific Problem` — calculated from `Location Information`
6. `Last Occured(NT)` — copied as-is
7. `Age` — calculated (`today - Last Occured(NT)`, whole days)
8. `Remarks` — always empty

**`Specific Problem` logic:** `Location Information` is a comma-separated list of
`Key=Value` pairs, e.g.:
```
Cabinet No.=0, Subrack No.=161, Slot No.=0, Port No.=Port 0(West), Sub Port No.=NULL, Board Type=MRRU, Specific Problem=Reception Power Too Low
```
Split on `,`, split each segment on the first `=`, trim whitespace, case-insensitively
match the key `Specific Problem`. Empty string if not found or `Location Information` is
empty/missing.

**`Age` logic:** parse `Last Occured(NT)` to a `Date` (ExcelJS auto-converts real Excel
date cells; also handle date strings). `Age = floor((today - lastOccurred) / 86400000)`,
whole calendar days. Blank/unparseable date → `Age` left blank, not an error.

**Column lookup:** by exact header name, not position. Missing required column → clear
on-page error message (not a silent blank sheet).

**Edge cases:** empty `Location Information`/missing key → empty `Specific Problem`;
extra whitespace around `=`/`,`; blank `Last Occured(NT)` → blank `Age`; future-dated
`Last Occured(NT)` → negative `Age` allowed, not clamped; zero data rows → header-only
output sheet; missing header row on input's first sheet → clear error, no crash.

**Verification:** run against a real sample input file, confirm the downloaded `.xlsx`
opens correctly and every column matches expectations, including the edge cases above.

---

### Phase 2 — `Summary` sheet
Scope: add the second output sheet, computed from the `Alarm Details` rows generated in
Phase 1 (same in-memory data, not re-read from the output file).

Table: **Overall Active Alarm Summary**, grouped by `Name`.

| Column | Meaning |
|---|---|
| `Name` | unique alarm name |
| `Alarm Count` | number of `Alarm Details` rows with this `Name` |
| `Affected Sites Count` | count of distinct `Alarm Source` values among rows with this `Name` |

- One row per unique `Name`, sorted descending by `Alarm Count`.
- Grouping logic as a pure, independently testable function so Phase 3 can reuse it.

**Verification:** confirm counts against the Phase-1 sheet by manual spot-check on the
sample file (e.g. filter/count in Excel and compare).

---

### Phase 3 — `Dashboard` sheet
Scope: add the third output sheet: summary tiles + two bar charts.

**Top tiles:**
- **Total Active Alarms** — sum of `Summary.Alarm Count`.
- **Alarm Types** — row count of `Summary` (distinct `Name` count).
- **Affected Sites** — sum of `Summary.Affected Sites Count`. (Note: this sums
  per-alarm distinct-site counts, so a site reporting 2 different alarm types is counted
  twice — that's the literal spec; flag if a single globally-deduplicated site count
  across all alarms is actually wanted instead.)
- **Average Aging** — average of `Alarm Details.Age` (blanks excluded), rounded to 1
  decimal.

**Chart 1 — Top 10 Alarm Types (bar):** top 10 `Summary` rows by `Alarm Count`
descending; X = `Name`, Y = `Alarm Count`.

**Chart 2 — Domain Wise Alarm Distribution (bar):** `Alarm Details` rows grouped by
`Domain`, counted — aggregated inline for the Dashboard, not stored on `Summary`; X =
`Domain`, Y = occurrence count.

Both charts rendered via Chart.js to an off-screen/in-page `<canvas>`, exported as PNG,
embedded as images in the Dashboard sheet via ExcelJS.

**Edge cases:** zero data rows → tiles show 0, charts skipped or show "no data"; fewer
than 10 unique alarm names → chart just shows what exists.

**Verification:** confirm tile numbers match manual calculation from the sample file,
and both charts render correctly and match the underlying data.

---

## Project structure (indicative, browser app)
```
src/
  transform.ts     # extractSpecificProblem(), calculateAge(), mapAlarmRow()  [Phase 1]
  summary.ts        # buildSummary(alarmDetailsRows)                          [Phase 2]
  dashboard.ts        # tile calculations, domain aggregation, chart rendering [Phase 3]
  workbook.ts          # ExcelJS read/write helpers, shared across phases
  main.ts               # UI wiring: file input -> process -> trigger download
index.html
```
(Bundler/framework choice — e.g. plain Vite + TS — to be settled at Phase 1 kickoff.)

## Testing
- Unit tests for `extractSpecificProblem()` and `calculateAge()` (Phase 1).
- Unit tests for `buildSummary()` grouping/counting correctness (Phase 2).
- Unit tests for dashboard tile math and domain aggregation (Phase 3).
- Each phase additionally verified manually end-to-end in the browser against a real
  sample file before moving on.

## Out of scope
- Processing any sheet other than the first from the input file.
- Any backend/server component.
- Config file / column-mapping customization.
- Native/editable Excel chart objects (see Future enhancement above).
