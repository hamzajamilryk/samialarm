# Alarm Report Processor — Project Reference

Browser-only web app: a non-technical person opens a URL, drops in an input `.xlsx`
telecom alarm export, clicks a button, and downloads a processed output `.xlsx` with
three sheets (`Alarm Details`, `Summary`, `Dashboard` with native Excel charts). No
install, no server, no file ever leaves the browser.

This doc exists so a future session (or a future you) has full context without having
to re-derive decisions from git history or re-discover the gotchas below the hard way.

## Who it's for / how it's used

Built for a non-technical end user (not the developer) who receives an alarm export
from a telecom NMS/alarm system and needs a processed report with a summary and
dashboard, without opening a terminal or installing anything. Delivery mechanism:
deploy as a static site (Vercel), hand them a URL.

## Requirements (as given)

### Input
- An `.xlsx` file. Only the **first sheet** is processed, regardless of name.
- Real-world source: telecom NMS "Current Alarms" export. Real column headers observed
  (note some differ from what was initially assumed — see Gotchas):
  `Alarm Source`, `Domain`, `Name`, `Location Information`, `Last Occurred (NT)`,
  `Cleared On (NT)`, `Severity`, `NE Type`, `Alarm ID`, `MO Name`, `Occurrence Times`,
  `First Occurred (NT)`, `Acknowledged On (ST)`, `Cleared By`, `Acknowledged By`,
  `Clearance Status`, `RRU Name`, `CELL Name`, `Acknowledgement Status`, `BBU Name`,
  `eNodeB ID`, `gNodeB ID`, `Log Serial Number`, `User Label`,
  `Equipment Alarm Serial Number`, `Additional Information`, `Maintenance Status`,
  `Subnet`. Only 5 of these are actually required; extras are ignored.
- Real export files can have hundreds of fully-blank trailing rows after the real data
  (Excel artifact) — these must be filtered out, not treated as data.

### Output: Sheet 1 — `Alarm Details`
Columns, in order:
1. `Alarm Source` — copied as-is
2. `Domain` — copied as-is
3. `Name` — copied as-is
4. `Location Information` — copied as-is
5. `Specific Problem` — **calculated**. `Location Information` is a comma-separated
   `Key=Value` list, e.g. `Cabinet No.=0, Subrack No.=161, ..., Specific Problem=Reception
   Power Too Low`. Extract the value for the key `Specific Problem` (case-insensitive
   key match, split each segment on the *first* `=` so a value containing `=` is kept
   intact). Empty string if the key is absent or the field is empty. In the real
   dataset, roughly 2/3 of rows have this key and 1/3 don't — that's expected, not a bug.
6. `Last Occurred(NT)` — copied as-is (output header spelling; see Gotchas for why this
   differs from the source column name)
7. `Age` — **calculated**: whole calendar days between `Last Occurred (NT)` and "today"
   (the day the app is run), i.e. `floor((today - lastOccurred) / 1 day)` using
   calendar-day truncation (time-of-day ignored). Blank/unparseable source date → blank
   Age (not an error, not 0). Future dates are allowed to produce a negative Age
   (not clamped).
8. `Remarks` — always empty (a column for the end user to fill in manually later)

### Output: Sheet 2 — `Summary`
Table "Overall Active Alarm Summary", grouped from Alarm Details rows by `Name`:
- `Name` — unique alarm name
- `Alarm Count` — number of Alarm Details rows with this Name
- `Affected Sites Count` — count of **distinct** `Alarm Source` values among rows with
  this Name
- One row per unique Name, sorted by `Alarm Count` descending (ties broken
  alphabetically by Name).
- Layout: row 1 = merged title "Overall Active Alarm Summary", row 2 = column headers,
  row 3+ = data.

### Output: Sheet 3 — `Dashboard`
Top tiles (row 3 = labels, row 4 = values):
- **Total Active Alarms** = sum of `Summary.Alarm Count` (i.e. total row count)
- **Alarm Types** = row count of `Summary` (distinct Name count)
- **Affected Sites** = sum of `Summary.Affected Sites Count`. ⚠️ This is a straight
  column sum, so a site with 2 different alarm types is counted twice, not once
  overall — this is the literal reading of the original spec ("sum of unique Affected
  Sites count in Summary Sheet"), flagged to the user as a possible ambiguity, not
  changed without confirmation.
- **Average Aging (days)** = average of `Alarm Details.Age`, rows with blank Age
  excluded, rounded to 1 decimal. "N/A" if no row has a computable Age.

Two **native, editable Excel bar charts** (not images — see Gotchas for why this
mattered):
- **Top 10 Alarm Types**: top 10 Summary rows by Alarm Count descending. X = Name
  (`Alarm Name` axis title), Y = Alarm Count (`Alarm Count` axis title). Data is bound
  directly to `'Summary'!$A$3:$A$…` / `$B$3:$B$…` — genuinely linked, not a snapshot.
- **Domain Wise Alarm Distribution**: Alarm Details rows grouped by `Domain`, counted.
  X = Domain, Y = Alarm Count. No sheet had Domain counts anywhere, so a small labeled
  backing table ("Domain Distribution (chart source data)") is written at the bottom of
  the Dashboard sheet itself and the chart is bound to that.
- Chart styling (matched to a reference image the user provided): bordered chart box
  (thin black line, white fill), bold serif ("Times New Roman") title and axis titles,
  value-axis gridlines, data labels shown above each bar (`outEnd` position, one
  consistent style — see Gotchas for why per-bar label color/position wasn't
  replicated), blue bars (`#3B6FF0`), category labels rotated -45° for long names.
  Chart size: 13 rows tall × 8 columns wide (0-indexed anchor), tuned down from an
  initial 20×9 after user feedback that it looked too large.

## Architecture

**Client-side only, no backend.** Everything — reading the input file, all
calculations, writing the output file, chart generation — runs in the browser. Chosen
over a backend web app or Electron desktop app specifically because:
- Free static hosting (Vercel/Netlify/Cloudflare Pages) needs no server maintenance and
  has no cold-start delay, unlike a small backend on a free tier.
- The end user's data never leaves their machine (privacy plus for alarm/network data).
- Simplest possible UX for a non-technical person: open a link, drag a file, click a
  button, download — no install, no terminal.

**Hosting:** Vercel (connected to the GitHub repo `hamzajamilryk/samialarm`), auto
Vite detection, default build command (`npm run build`) and output dir (`dist`) are
correct as-is — no `vercel.json` needed. Every push to `main` auto-redeploys.

**Delivery was split into 3 phases**, each producing one additional output sheet,
verified against a real sample file before starting the next:
1. Phase 1 — app shell + `Alarm Details` sheet
2. Phase 2 — `Summary` sheet
3. Phase 3 — `Dashboard` sheet (tiles + charts; charts were reworked from PNG images to
   native Excel charts, then restyled, after user feedback — see Gotchas)

## Tech stack

- **Vite** + **TypeScript** — build tooling, browser bundle. `tsc --noEmit` runs as
  part of `npm run build` for type-checking (Vite/esbuild doesn't type-check on its
  own).
- **ExcelJS** (`exceljs`) — reads the input `.xlsx` in-browser, writes all three output
  sheets (cell data, styling, merged cells, column widths). Cannot write native chart
  objects — only images (see Gotchas).
- **JSZip** (`jszip`) — used directly (not just as ExcelJS's transitive dependency) to
  post-process the ExcelJS-generated `.xlsx` zip and inject hand-written native chart
  XML parts. See `src/nativeCharts.ts`.
- **Vitest** — unit tests, run via `npm test`.
- No UI framework — plain HTML/CSS/TS, single page, no routing.

## Project structure

```
index.html              Single page: drop zone, file input, Process button, status, download link
src/
  main.ts                UI wiring only: file select/drag-drop -> read -> transform -> write -> download
  style.css               Page styling
  transform.ts             Pure functions: extractSpecificProblem(), calculateAge(), mapAlarmRow()
                            Also: AlarmDetailRow type, REQUIRED_INPUT_COLUMNS
  summary.ts                Pure function: buildSummary() — groups Alarm Details by Name
  dashboard.ts               Pure functions: buildDashboardMetrics(), buildDomainDistribution(),
                              topAlarmTypes() — all the Dashboard tile/chart data logic
  workbook.ts                 ExcelJS orchestration: readFirstSheet(), validateRequiredColumns(),
                              buildOutputWorkbook() (builds all 3 sheets, calls into nativeCharts.ts
                              for the Dashboard's charts). Dashboard sheet row-layout constants
                              (CHART1_ANCHOR_ROW etc.) live here.
  nativeCharts.ts              addNativeBarCharts(): post-processes the ExcelJS xlsx buffer via
                              JSZip to inject real OOXML chart parts. See Gotchas for how this works.
  *.test.ts                     Unit tests, one per module with pure logic (transform, summary,
                              dashboard). No tests for main.ts/workbook.ts/nativeCharts.ts directly
                              (DOM/zip-dependent — verified manually/via scratch scripts instead,
                              see Verification below).
plan.md                         Original phased implementation plan (historical — read this file,
                              about.md, for current state)
```

## Key implementation gotchas (read before touching related code)

**1. Source column name typo.** The original spec said the input column is
`Last Occured(NT)` (missing an "r", no space). The real source files use
`Last Occurred (NT)` (correct spelling, space before the parenthesis). This caused a
"missing all 5 required columns" error initially (a *different* bug — the user's file
had its header row not on row 1 — masked this one until that was fixed). The fix:
`src/transform.ts` has `INPUT_LAST_OCCURRED_COLUMN = "Last Occurred (NT)"` as the
lookup key, kept separate from the *output* column key/header
(`"Last Occured(NT)"`, later corrected in the codebase to `"Last Occurred(NT)"` — one
"r", no space — matching neither the original typo'd spec nor the source header
exactly; this was a deliberate on-disk edit made outside the assistant's own changes,
treated as intentional). **If you see two different spellings of "Occur(r)ed" in this
codebase, that's not a bug — it's input-side vs. output-side, on purpose.**

**2. Whitespace in grouping keys.** The real dataset has a `Domain` value of
`"Project team "` (trailing space). `Name`/`Domain`/`Alarm Source` are used as
exact-match grouping keys in `summary.ts` and `dashboard.ts`; untrimmed values could
silently split one category into two rows/bars if an untrimmed and trimmed variant of
the same value both appeared. Fixed by `.trim()`-ing at the grouping-key level only —
the `Alarm Details` sheet itself still shows `Domain`/`Name` verbatim (untrimmed), since
that sheet's spec is "as it is". Also found: real export files can have ~800+ fully
blank trailing rows (sheet `max_row` far exceeds real data) — `workbook.ts`'s
`readFirstSheet()` already filters rows with no non-empty cell, so this isn't an issue,
just worth knowing it's there if row counts ever look inflated during debugging.

**3. Why native charts required hand-written OOXML.** ExcelJS has no API for writing
chart objects — only images (`workbook.addImage` + `sheet.addImage`). Phase 3 initially
shipped with charts rendered via Chart.js to an in-browser `<canvas>`, exported as PNG,
and embedded as images. The user rejected this: images don't show values on hover, and
don't look like a "real" editable Excel chart. Since no well-maintained npm library
writes native xlsx charts (browser-compatible or otherwise), the fix was to
post-process ExcelJS's output directly: `src/nativeCharts.ts` unzips the generated
`.xlsx` with JSZip, injects hand-written `xl/charts/chart1.xml` / `chart2.xml` (full
`c:chartSpace`/`c:barChart` OOXML, category/value cell references + cached values),
`xl/drawings/drawing1.xml` (anchors the charts on the Dashboard sheet) + its `.rels`,
adds a `.rels` file for the Dashboard worksheet pointing at the drawing, inserts a
`<drawing r:id="..."/>` element into the worksheet XML just before `</worksheet>`, and
registers the new parts in `[Content_Types].xml`. `chart.js` and the PNG-rendering
module (`src/charts.ts`) were then deleted entirely — no longer used or shipped.
**Chart.js dependency and `src/charts.ts` no longer exist; if you see references to
them anywhere, they're stale.**

**4. Domain chart needs its own backing cells.** Native charts must reference real
worksheet cells (formula ranges), not just an in-memory array. `Summary` sheet has no
`Domain` column (deliberate — see plan.md's original decision discussion), so the
"Domain Wise Alarm Distribution" chart's data is written as a small table directly on
the `Dashboard` sheet (below both charts) and the chart references that range
(`'Dashboard'!$A$…:$A$…`). The "Top 10 Alarm Types" chart, by contrast, references the
`Summary` sheet's own cells directly (`'Summary'!$A$3:$A$…`) since that data already
exists there.

**5. Verifying native chart XML without Excel installed.** No Excel, no LibreOffice
available in the dev environment. Verification approach used (repeat this if you touch
`nativeCharts.ts`): (a) `xmllint --noout` on every generated XML part for
well-formedness, (b) read the output back with **openpyxl** (Python, `pip install
openpyxl` in a venv — completely independent of the code that wrote the file) to
confirm chart type, title, axis titles, category/value cell references, cached
values, data-label config, and border/fill all parsed correctly. This caught nothing
wrong in the end, but is the right independent check to redo after any XML template
change — don't skip it and assume the XML is right just because `xmllint` says it's
well-formed (well-formed ≠ schema-valid ≠ what Excel expects).

**6. OOXML element ordering is strict.** `c:chart`, `c:plotArea`, `c:ser`, `c:catAx`,
`c:valAx`, `c:chartSpace` etc. all have a fixed child-element order in the schema
(e.g. in `c:ser`: `idx, order, tx, spPr, dLbls, cat, val`). Get this wrong and Excel
either silently drops the offending part or shows a "we found a problem with some
content" repair prompt. If adding new chart features, check the CT_* schema order in
ECMA-376 Part 1 (or an existing real Excel-generated chart XML) before inserting a new
element — don't just append at the end.

**7. Deliberate simplification: no per-bar label color/position.** The user's
reference chart image shows white data-label text centered inside tall bars, and blue
text above short bars — likely from manual styling or PowerPoint auto-fit behavior on
the original. Replicating that would require per-point (`c:dLbl` per index) XML with
conditional styling computed from each value against the axis scale — fragile for
arbitrary data. Implemented instead: one consistent label style (`outEnd` position
above every bar), explicitly called out to the user as a simplification, not silently
dropped.

**8. `npm install --no-save`** was used a few times during development to pull in
`canvas`/`chartjs-node-canvas` purely for local Node-side chart verification (before
the switch to native charts) — these are **not** and should **not** be added to
`package.json`; a later plain `npm install` prunes them automatically since they're
untracked. If `node_modules` ever has stray packages not in `package.json`, that's
expected/safe, not a sign of a broken install.

## Testing

- `npm test` — Vitest, 33 unit tests across `transform.test.ts`, `summary.test.ts`,
  `dashboard.test.ts`. Covers: `Specific Problem` extraction edge cases (missing key,
  empty input, whitespace, `=` inside a value, case-insensitive key), `Age` calculation
  edge cases (same day, missing/invalid date, future date, whole-day rounding),
  `Summary` grouping (count + distinct-site dedup, sort order, tie-breaking, whitespace
  trimming), `Dashboard` metrics/domain-distribution/top-N logic.
- `npm run build` — `tsc --noEmit` (type-check) then `vite build` (bundle). Both must
  pass; this is the closest thing to a CI gate right now (there is no CI configured).
- No automated browser tests (no `claude-in-chrome` available in this environment, and
  the user hasn't set up Playwright/etc.). Each phase and each Dashboard change was
  instead verified by: running the actual pipeline code against the user's real sample
  file via a throwaway Node script (using Node's built-in `File`/`Blob`, which match
  the browser APIs the code uses) with `npx tsx`, and — for the native chart XML —
  independently re-parsing the result with `openpyxl`. **If you make a UI-only change
  (not touched yet, since `main.ts` is thin), it should still be checked in a real
  browser via `npm run dev`** — this hasn't happened yet for this project and is a gap.

## Known open items / things to revisit

- Bundle size ~1MB (~290KB gzipped) — mostly ExcelJS + JSZip. Not a problem at current
  scale/usage (an internal tool for one non-technical user), flagged by Vite's build
  warning but intentionally not optimized (code-splitting would be premature effort
  here).
- `affectedSites` Dashboard tile double-counts sites that report more than one alarm
  type (see Output: Sheet 3 above) — implemented per the literal spec, flagged to user,
  not resolved either way.
- No automated end-to-end/browser test exists; all verification so far has been
  Node-script-based (see Testing). If this project grows a CI pipeline, that's the gap
  to fill first.
- Deployment: GitHub repo exists (`hamzajamilryk/samialarm`) but as of this writing
  only the initial scaffold commit was pushed — the actual app (Phases 1–3) was still
  local/uncommitted, pending the user's go-ahead to commit+push before connecting
  Vercel.
