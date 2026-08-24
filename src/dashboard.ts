import type { AlarmDetailRow } from "./transform";
import type { SummaryRow } from "./summary";

export interface DashboardMetrics {
  totalActiveAlarms: number;
  alarmTypes: number;
  affectedSites: number;
  /** Rounded to 1 decimal; null when no rows have a computable Age. */
  averageAging: number | null;
}

/**
 * Computes the Dashboard's top summary tiles.
 *
 * Note: `affectedSites` sums each alarm type's distinct-site count from
 * `Summary`, so a site reporting more than one alarm type is counted once
 * per alarm type, not once overall — matching the literal spec ("sum of
 * unique Affected Sites count in Summary Sheet").
 */
export function buildDashboardMetrics(
  alarmDetailsRows: AlarmDetailRow[],
  summaryRows: SummaryRow[]
): DashboardMetrics {
  const totalActiveAlarms = summaryRows.reduce((sum, r) => sum + r["Alarm Count"], 0);
  const alarmTypes = summaryRows.length;
  const affectedSites = summaryRows.reduce((sum, r) => sum + r["Affected Sites Count"], 0);

  const ages = alarmDetailsRows.map((r) => r.Age).filter((a): a is number => a !== null);
  const averageAging = ages.length > 0 ? Math.round((ages.reduce((s, a) => s + a, 0) / ages.length) * 10) / 10 : null;

  return { totalActiveAlarms, alarmTypes, affectedSites, averageAging };
}

export interface DomainCount {
  domain: string;
  count: number;
}

/** Groups Alarm Details rows by Domain, counting occurrences, sorted descending. */
export function buildDomainDistribution(alarmDetailsRows: AlarmDetailRow[]): DomainCount[] {
  const byDomain = new Map<string, number>();
  for (const row of alarmDetailsRows) {
    // Trimmed so stray whitespace in the source data doesn't split one
    // domain into two bars.
    const domain = row.Domain.trim();
    byDomain.set(domain, (byDomain.get(domain) ?? 0) + 1);
  }

  const result = Array.from(byDomain.entries()).map(([domain, count]) => ({ domain, count }));
  result.sort((a, b) => b.count - a.count || a.domain.localeCompare(b.domain));
  return result;
}

/** Top N Summary rows by Alarm Count descending (ties broken alphabetically). */
export function topAlarmTypes(summaryRows: SummaryRow[], limit = 10): SummaryRow[] {
  return summaryRows
    .slice()
    .sort((a, b) => b["Alarm Count"] - a["Alarm Count"] || a.Name.localeCompare(b.Name))
    .slice(0, limit);
}
