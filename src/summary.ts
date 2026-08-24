import type { AlarmDetailRow } from "./transform";

export interface SummaryRow {
  Name: string;
  "Alarm Count": number;
  "Affected Sites Count": number;
}

/**
 * Groups Alarm Details rows by `Name`, producing one row per unique alarm
 * name with its total occurrence count and count of distinct affected
 * `Alarm Source` sites. Sorted by `Alarm Count` descending (ties broken
 * alphabetically by `Name` for stable, readable output).
 */
export function buildSummary(alarmDetailsRows: AlarmDetailRow[]): SummaryRow[] {
  const byName = new Map<string, { count: number; sites: Set<string> }>();

  for (const row of alarmDetailsRows) {
    // Trimmed for grouping only — the Alarm Details sheet itself keeps Name
    // verbatim; this just prevents stray whitespace from splitting one
    // alarm type into two rows here.
    const name = row.Name.trim();
    let entry = byName.get(name);
    if (!entry) {
      entry = { count: 0, sites: new Set<string>() };
      byName.set(name, entry);
    }
    entry.count += 1;
    const site = row["Alarm Source"].trim();
    if (site) {
      entry.sites.add(site);
    }
  }

  const result: SummaryRow[] = Array.from(byName.entries()).map(([name, entry]) => ({
    Name: name,
    "Alarm Count": entry.count,
    "Affected Sites Count": entry.sites.size,
  }));

  result.sort((a, b) => b["Alarm Count"] - a["Alarm Count"] || a.Name.localeCompare(b.Name));

  return result;
}
