import ExcelJS from "exceljs";
import { addNativeBarCharts, type NativeChartSpec } from "./nativeCharts";
import { buildDashboardMetrics, buildDomainDistribution, topAlarmTypes } from "./dashboard";
import { buildSummary, type SummaryRow } from "./summary";
import { REQUIRED_INPUT_COLUMNS, type AlarmDetailRow } from "./transform";

export class WorkbookError extends Error {}

export interface ParsedSheet {
  headers: string[];
  rows: Record<string, unknown>[];
}

function cellToValue(cell: ExcelJS.Cell): unknown {
  const value = cell.value;
  if (value === null || value === undefined) return null;

  if (value instanceof Date) return value;

  if (typeof value === "object") {
    if ("result" in value) {
      // formula cell
      return (value as ExcelJS.CellFormulaValue).result ?? null;
    }
    if ("richText" in value) {
      return (value as ExcelJS.CellRichTextValue).richText.map((r) => r.text).join("");
    }
    if ("text" in value) {
      return (value as ExcelJS.CellHyperlinkValue).text;
    }
  }

  return value;
}

/**
 * Reads the first worksheet of the given file and returns its header row and
 * data rows, keyed by header name.
 */
export async function readFirstSheet(file: File): Promise<ParsedSheet> {
  const buffer = await file.arrayBuffer();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);

  const sheet = workbook.worksheets[0];
  if (!sheet) {
    throw new WorkbookError("The input file has no sheets.");
  }

  const headerRow = sheet.getRow(1);
  const headers: string[] = [];
  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    const text = cellToValue(cell);
    headers[colNumber - 1] = text === null ? "" : String(text).trim();
  });

  if (headers.filter((h) => h !== "").length === 0) {
    throw new WorkbookError("The first sheet has no header row.");
  }

  const rows: Record<string, unknown>[] = [];
  for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber++) {
    const row = sheet.getRow(rowNumber);
    if (row.cellCount === 0) continue;

    const record: Record<string, unknown> = {};
    let hasValue = false;
    headers.forEach((header, index) => {
      if (!header) return;
      const value = cellToValue(row.getCell(index + 1));
      record[header] = value;
      if (value !== null && value !== "") hasValue = true;
    });

    if (hasValue) rows.push(record);
  }

  return { headers, rows };
}

export function validateRequiredColumns(headers: string[]): void {
  const missing = REQUIRED_INPUT_COLUMNS.filter((col) => !headers.includes(col));
  if (missing.length > 0) {
    throw new WorkbookError(`The input file is missing required column(s): ${missing.join(", ")}`);
  }
}

const ALARM_DETAILS_COLUMNS: { header: string; key: keyof AlarmDetailRow; width: number }[] = [
  { header: "Alarm Source", key: "Alarm Source", width: 22 },
  { header: "Domain", key: "Domain", width: 16 },
  { header: "Name", key: "Name", width: 28 },
  { header: "Location Information", key: "Location Information", width: 50 },
  { header: "Specific Problem", key: "Specific Problem", width: 28 },
  { header: "Last Occurred(NT)", key: "Last Occurred(NT)", width: 20 },
  { header: "Age", key: "Age", width: 10 },
  { header: "Remarks", key: "Remarks", width: 20 },
];

function addAlarmDetailsSheet(workbook: ExcelJS.Workbook, rows: AlarmDetailRow[]): void {
  const sheet = workbook.addWorksheet("Alarm Details");

  sheet.columns = ALARM_DETAILS_COLUMNS.map((col) => ({
    header: col.header,
    key: col.key,
    width: col.width,
  }));
  sheet.getRow(1).font = { bold: true };

  for (const row of rows) {
    sheet.addRow(row);
  }

  const lastOccurredColIndex = ALARM_DETAILS_COLUMNS.findIndex((c) => c.key === "Last Occurred(NT)") + 1;
  sheet.getColumn(lastOccurredColIndex).numFmt = "yyyy-mm-dd hh:mm";
}

const SUMMARY_TITLE = "Overall Active Alarm Summary";
const SUMMARY_COLUMNS: { header: string; key: keyof SummaryRow; width: number }[] = [
  { header: "Name", key: "Name", width: 40 },
  { header: "Alarm Count", key: "Alarm Count", width: 16 },
  { header: "Affected Sites Count", key: "Affected Sites Count", width: 20 },
];

function addSummarySheet(workbook: ExcelJS.Workbook, summaryRows: SummaryRow[]): void {
  const sheet = workbook.addWorksheet("Summary");
  sheet.columns = SUMMARY_COLUMNS.map((col) => ({ key: col.key, width: col.width }));

  const titleRow = sheet.addRow([SUMMARY_TITLE]);
  sheet.mergeCells(titleRow.number, 1, titleRow.number, SUMMARY_COLUMNS.length);
  titleRow.font = { bold: true, size: 14 };

  const headerRow = sheet.addRow(SUMMARY_COLUMNS.map((col) => col.header));
  headerRow.font = { bold: true };

  for (const row of summaryRows) {
    sheet.addRow(row);
  }
}

const TILE_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEFF3FF" } };

// Fixed row layout for the Dashboard sheet (1-indexed, matching Excel row numbers).
const TITLE_ROW = 1;
const TILE_LABEL_ROW = 3;
const TILE_VALUE_ROW = 4;
const CHART1_ANCHOR_ROW = 6; // "Top 10 Alarm Types" — pulls straight from the Summary sheet
const CHART1_SPAN_ROWS = 13;
const CHART2_ANCHOR_ROW = CHART1_ANCHOR_ROW + CHART1_SPAN_ROWS + 1; // "Domain Wise Alarm Distribution"
const CHART2_SPAN_ROWS = 13;
const DOMAIN_TABLE_HEADING_ROW = CHART2_ANCHOR_ROW + CHART2_SPAN_ROWS + 1;
const DOMAIN_TABLE_HEADER_ROW = DOMAIN_TABLE_HEADING_ROW + 1;
const DOMAIN_TABLE_DATA_START_ROW = DOMAIN_TABLE_HEADER_ROW + 1;

function addDashboardSheet(
  workbook: ExcelJS.Workbook,
  alarmDetailsRows: AlarmDetailRow[],
  summaryRows: SummaryRow[]
): NativeChartSpec[] {
  const sheet = workbook.addWorksheet("Dashboard");
  sheet.getColumn(1).width = 26;
  for (let col = 2; col <= 4; col++) sheet.getColumn(col).width = 22;

  const metrics = buildDashboardMetrics(alarmDetailsRows, summaryRows);

  sheet.getRow(TITLE_ROW).getCell(1).value = "Alarm Dashboard";
  sheet.getRow(TITLE_ROW).font = { bold: true, size: 16 };
  sheet.mergeCells(TITLE_ROW, 1, TITLE_ROW, 4);

  const tileLabelRow = sheet.getRow(TILE_LABEL_ROW);
  tileLabelRow.values = ["Total Active Alarms", "Alarm Types", "Affected Sites", "Average Aging (days)"];
  tileLabelRow.eachCell((cell) => {
    cell.font = { bold: true };
    cell.alignment = { horizontal: "center", wrapText: true };
    cell.fill = TILE_FILL;
  });

  const tileValueRow = sheet.getRow(TILE_VALUE_ROW);
  tileValueRow.values = [
    metrics.totalActiveAlarms,
    metrics.alarmTypes,
    metrics.affectedSites,
    metrics.averageAging ?? "N/A",
  ];
  tileValueRow.eachCell((cell) => {
    cell.font = { bold: true, size: 18 };
    cell.alignment = { horizontal: "center" };
  });

  const chartSpecs: NativeChartSpec[] = [];

  // Chart 1: Top 10 Alarm Types — data lives on the Summary sheet already.
  const top10 = topAlarmTypes(summaryRows, 10);
  if (top10.length > 0) {
    const dataStartRow = 3; // Summary sheet: row1=title, row2=headers, row3+=data
    const dataEndRow = dataStartRow + top10.length - 1;
    chartSpecs.push({
      title: "Top 10 Alarm Types",
      categoryRange: `'Summary'!$A$${dataStartRow}:$A$${dataEndRow}`,
      valueRange: `'Summary'!$B$${dataStartRow}:$B$${dataEndRow}`,
      categories: top10.map((r) => r.Name),
      values: top10.map((r) => r["Alarm Count"]),
      categoryAxisTitle: "Alarm Name",
      valueAxisTitle: "Alarm Count",
      anchor: { fromCol: 0, fromRow: CHART1_ANCHOR_ROW - 1, toCol: 8, toRow: CHART1_ANCHOR_ROW - 1 + CHART1_SPAN_ROWS },
    });
  } else {
    sheet.getRow(CHART1_ANCHOR_ROW).getCell(1).value = "Top 10 Alarm Types: no data available";
  }

  // Chart 2: Domain Wise Alarm Distribution — no existing sheet has Domain
  // counts, so write a small backing table on this sheet for the chart to
  // reference.
  const domainDist = buildDomainDistribution(alarmDetailsRows);
  if (domainDist.length > 0) {
    sheet.getRow(DOMAIN_TABLE_HEADING_ROW).getCell(1).value = "Domain Distribution (chart source data)";
    sheet.getRow(DOMAIN_TABLE_HEADING_ROW).font = { bold: true, italic: true };

    const headerRow = sheet.getRow(DOMAIN_TABLE_HEADER_ROW);
    headerRow.values = ["Domain", "Count"];
    headerRow.font = { bold: true };

    domainDist.forEach((d, i) => {
      const row = sheet.getRow(DOMAIN_TABLE_DATA_START_ROW + i);
      row.values = [d.domain, d.count];
    });

    const dataEndRow = DOMAIN_TABLE_DATA_START_ROW + domainDist.length - 1;
    chartSpecs.push({
      title: "Domain Wise Alarm Distribution",
      categoryRange: `'Dashboard'!$A$${DOMAIN_TABLE_DATA_START_ROW}:$A$${dataEndRow}`,
      valueRange: `'Dashboard'!$B$${DOMAIN_TABLE_DATA_START_ROW}:$B$${dataEndRow}`,
      categories: domainDist.map((d) => d.domain),
      values: domainDist.map((d) => d.count),
      categoryAxisTitle: "Domain",
      valueAxisTitle: "Alarm Count",
      anchor: { fromCol: 0, fromRow: CHART2_ANCHOR_ROW - 1, toCol: 8, toRow: CHART2_ANCHOR_ROW - 1 + CHART2_SPAN_ROWS },
    });
  } else {
    sheet.getRow(CHART2_ANCHOR_ROW).getCell(1).value = "Domain Wise Alarm Distribution: no data available";
  }

  return chartSpecs;
}

/**
 * Builds the output workbook — Alarm Details, Summary, and Dashboard sheets
 * (the latter with native, editable Excel bar charts) — and returns it as a
 * downloadable Blob.
 */
export async function buildOutputWorkbook(rows: AlarmDetailRow[]): Promise<Blob> {
  const workbook = new ExcelJS.Workbook();

  const summaryRows = buildSummary(rows);
  addAlarmDetailsSheet(workbook, rows);
  addSummarySheet(workbook, summaryRows);
  const chartSpecs = addDashboardSheet(workbook, rows, summaryRows);

  const buffer = await workbook.xlsx.writeBuffer();
  const finalBuffer =
    chartSpecs.length > 0 ? await addNativeBarCharts(buffer, "Dashboard", chartSpecs) : buffer;

  return new Blob([finalBuffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}
