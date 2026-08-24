export interface AlarmDetailRow {
  "Alarm Source": string;
  Domain: string;
  Name: string;
  "Location Information": string;
  "Specific Problem": string;
  "Last Occurred(NT)": Date | string | null;
  Age: number | null;
  Remarks: string;
}

// The source column is genuinely spelled/spaced "Last Occurred (NT)" in real
// exports; the output column is kept as "Last Occured(NT)" per the original spec.
const INPUT_LAST_OCCURRED_COLUMN = "Last Occurred (NT)";

export const REQUIRED_INPUT_COLUMNS = [
  "Alarm Source",
  "Domain",
  "Name",
  "Location Information",
  INPUT_LAST_OCCURRED_COLUMN,
] as const;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Extracts the "Specific Problem" value from a "Location Information" string
 * of the form "Key1=Value1, Key2=Value2, ...". Returns "" if the key is
 * absent or the input is empty.
 */
export function extractSpecificProblem(locationInformation: unknown): string {
  if (typeof locationInformation !== "string" || locationInformation.trim() === "") {
    return "";
  }

  const pairs = locationInformation.split(",");
  for (const pair of pairs) {
    const eqIndex = pair.indexOf("=");
    if (eqIndex === -1) continue;
    const key = pair.slice(0, eqIndex).trim();
    const value = pair.slice(eqIndex + 1).trim();
    if (key.toLowerCase() === "specific problem") {
      return value;
    }
  }

  return "";
}

function toDate(value: unknown): Date | null {
  if (value instanceof Date) {
    return isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = new Date(value);
    return isNaN(parsed.getTime()) ? null : parsed;
  }
  if (typeof value === "number") {
    const parsed = new Date(value);
    return isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/**
 * Calculates whole calendar days between `lastOccurred` and `now` (default:
 * current date). Returns null if `lastOccurred` can't be parsed to a date.
 */
export function calculateAge(lastOccurred: unknown, now: Date = new Date()): number | null {
  const parsed = toDate(lastOccurred);
  if (!parsed) return null;

  const diffMs = startOfDay(now).getTime() - startOfDay(parsed).getTime();
  return Math.round(diffMs / MS_PER_DAY);
}

/**
 * Maps a raw input row (keyed by header name) to an output Alarm Details row.
 */
export function mapAlarmRow(raw: Record<string, unknown>, now: Date = new Date()): AlarmDetailRow {
  const locationInformation = raw["Location Information"];
  const lastOccurred = raw[INPUT_LAST_OCCURRED_COLUMN];

  return {
    "Alarm Source": toDisplayString(raw["Alarm Source"]),
    Domain: toDisplayString(raw["Domain"]),
    Name: toDisplayString(raw["Name"]),
    "Location Information": toDisplayString(locationInformation),
    "Specific Problem": extractSpecificProblem(locationInformation),
    "Last Occurred(NT)": toDate(lastOccurred) ?? toDisplayString(lastOccurred),
    Age: calculateAge(lastOccurred, now),
    Remarks: "",
  };
}

function toDisplayString(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString();
  return String(value);
}
