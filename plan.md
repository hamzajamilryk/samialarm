# Plan: XLSX Alarm Report Transformer

## Goal
CLI tool that reads an input `.xlsx`, processes the first sheet only, and writes a new
`.xlsx` with **three sheets**: `Alarm Details`, `Summary`, `Dashboard`.

## Dependencies
- `exceljs` — read input workbook, write all three output sheets (styling, formulas,
  and — critically — embedding chart images, which SheetJS/`xlsx` cannot do). Replaces
  the previously-planned `xlsx` package for both read and write.
- `chartjs-node-canvas` (+ its peer dep `chart.js`) — render the two bar charts to PNG
  buffers off-screen, which are then embedded as images in the Dashboard sheet.
- `canvas` (transitive, native dep of `chartjs-node-canvas`) — needs Cairo/Pango present
  to build. On macOS: `brew install pixman cairo pango`. Flag this in the README as a
  one-time setup step; if `npm install` fails on `canvas`, that's the reason.

**Decision (confirmed with user):** charts are rendered as static PNG images embedded in
the sheet, not native/editable Excel chart objects — simpler and far more reliable than
the available native-Excel-chart libraries for Node.

**Decision (confirmed with user):** the `Domain Wise Alarm Distribution` chart's
Domain→count data is aggregated directly from `Alarm Details` inline while building the
Dashboard sheet (not added to the `Summary` sheet layout).

---

## Sheet 1: `Alarm Details`

### Output columns (in order)
1. `Alarm Source` — copied as-is
2. `Domain` — copied as-is
3. `Name` — copied as-is
4. `Location Information` — copied as-is
5. `Specific Problem` — calculated (see below)
6. `Last Occured(NT)` — copied as-is
7. `Age` — calculated (see below)
8. `Remarks` — always empty

### `Specific Problem`
`Location Information` is a comma-separated list of `Key=Value` pairs, e.g.:
```
Cabinet No.=0, Subrack No.=161, Slot No.=0, Port No.=Port 0(West), Sub Port No.=NULL, Board Type=MRRU, Specific Problem=Reception Power Too Low
```
- Split on `,` then split each segment on the **first** `=` (values may theoretically
  contain `=`; keys won't).
- Trim whitespace from key and value.
- Find the pair whose key (case-insensitive) is `Specific Problem`.
- If found, output its value; if not found or `Location Information` is empty/missing,
  output an empty string.

### `Age`
- `Last Occured(NT)` may come through as a JS `Date` (ExcelJS auto-converts real Excel
  date cells) or as a date string (if the source cell is text).
- Parse to a `Date`; if unparseable, leave `Age` empty and flag a warning (don't crash).
- `Age = floor((today - lastOccurred) / (1000*60*60*24))`, using calendar-day truncation
  (time-of-day component ignored/normalized) — whole days only.
- "Current date" = the date the script is run.

### Missing/renamed source columns
- Look up input columns by header name (not position), matching the exact strings
  `Alarm Source`, `Domain`, `Name`, `Location Information`, `Last Occured(NT)`.
- If a required header is missing from the input sheet, fail fast with a clear error
  listing the missing column(s), rather than silently producing blank output.

---

## Sheet 2: `Summary`

Table: **Overall Active Alarm Summary**, grouped from `Alarm Details` rows by `Name`.

| Column | Meaning |
|---|---|
| `Name` | unique alarm name (the `Name` column value) |
| `Alarm Count` | number of `Alarm Details` rows with this `Name` |
| `Affected Sites Count` | count of **distinct** `Alarm Source` values among rows with this `Name` |

- One row per unique `Name`; sort descending by `Alarm Count` (most frequent alarm first)
  for readability.
- Grouping/counting logic lives in a pure function (`buildSummary(alarmDetailsRows)`) so
  it's unit-testable independent of the sheet-writing code, and so `Dashboard` can reuse
  it without re-deriving from raw rows.

---

## Sheet 3: `Dashboard`

### Top summary tiles
- **Total Active Alarms** — sum of `Summary.Alarm Count` across all rows (i.e. total row
  count in `Alarm Details`, expressed via the Summary sheet as specified).
- **Alarm Types** — count of rows in `Summary` (= number of distinct `Name` values).
- **Affected Sites** — sum of `Summary.Affected Sites Count` across all rows.
  ⚠️ Note: this sums per-alarm distinct-site counts; a site reporting more than one
  alarm type is counted once per alarm type, not once overall. That's what "sum of
  unique Effected Sites count in Summary Sheet" literally specifies, so it's implemented
  as a straight column sum — flagging in case a true globally-unique site count across
  all alarms was actually intended.
- **Average Aging** — average of the `Age` column from `Alarm Details` (all rows, blank
  ages excluded from the average), rounded to 1 decimal.

### Chart 1: Top 10 Alarm Types (bar chart)
- Data: top 10 rows of `Summary` sorted by `Alarm Count` descending.
- X-axis: `Name`, Y-axis: `Alarm Count`.
- Rendered via `chartjs-node-canvas` to PNG, embedded as an image on the Dashboard sheet.

### Chart 2: Domain Wise Alarm Distribution (bar chart)
- Data: `Alarm Details` rows grouped by `Domain`, counting occurrences per domain —
  computed inline while building the Dashboard (not stored on `Summary`).
- X-axis: `Domain`, Y-axis: alarm occurrence count.
- Rendered the same way as Chart 1.

---

## Project structure
```
src/
  index.ts          # CLI entry: parse argv, orchestrate read -> transform -> write
  transform.ts       # extractSpecificProblem(), calculateAge(), mapAlarmRow()
  summary.ts          # buildSummary(alarmDetailsRows) -> summary rows
  dashboard.ts         # buildDashboardMetrics(), buildDomainDistribution(), chart rendering
  io.ts                # readFirstSheet(path), writeWorkbook(path, {details, summary, dashboard})
transform.test.ts       # unit tests: Specific Problem / Age extraction edge cases
summary.test.ts          # unit tests: grouping/counting correctness
dashboard.test.ts         # unit tests: tile calculations, domain aggregation, top-10 sort/truncation
```

## CLI interface
```
npm run build && node dist/index.js <input.xlsx> <output.xlsx>
# or during dev:
npm run dev -- <input.xlsx> <output.xlsx>
```
- Validate arg count; print usage and exit(1) if wrong.
- Validate input file exists and ends in `.xlsx`.

## Edge cases to handle
- `Location Information` empty, `NULL`, or missing the `Specific Problem` key → empty output.
- Extra/duplicate whitespace around `=` and `,` in `Location Information`.
- `Last Occured(NT)` blank → `Age` blank (no crash, no negative/NaN); excluded from Average Aging.
- Future-dated `Last Occured(NT)` → `Age` could be negative; kept as computed (no clamping).
- Input workbook with zero data rows → all three sheets still produced; `Summary` empty,
  `Dashboard` tiles show 0, charts skipped (or show "no data") rather than erroring.
- Fewer than 10 unique alarm `Name`s → Top 10 chart just shows however many exist.
- Input workbook where first sheet is empty/has no header row → clear error.

## Testing
- Unit tests for `extractSpecificProblem()`: normal case, missing key, empty string, extra spaces, value containing `=`.
- Unit tests for `calculateAge()`: same day (0), N days ago, missing/invalid date.
- Unit tests for `buildSummary()`: multiple rows same `Name` different `Alarm Source` (count both), same `Name` same `Alarm Source` repeated (dedupe site count, still count alarm occurrences).
- Unit tests for Dashboard tile math and domain aggregation.
- One manual end-to-end run against a small sample `.xlsx` to confirm all three sheets and both chart images render/open correctly in Excel.

## Out of scope
- Processing any sheet other than the first from the input file.
- Any UI — CLI only.
- Config file / column-mapping customization.
- Native/editable Excel chart objects (using static image charts instead, per decision above).
