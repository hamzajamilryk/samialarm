import { describe, expect, it } from "vitest";
import { buildDashboardMetrics, buildDomainDistribution, topAlarmTypes } from "./dashboard";
import type { AlarmDetailRow } from "./transform";
import type { SummaryRow } from "./summary";

function detailRow(overrides: Partial<AlarmDetailRow>): AlarmDetailRow {
  return {
    "Alarm Source": "SITE-A",
    Domain: "RAN",
    Name: "Some Alarm",
    "Location Information": "",
    "Specific Problem": "",
    "Last Occurred(NT)": null,
    Age: null,
    Remarks: "",
    ...overrides,
  };
}

describe("buildDashboardMetrics", () => {
  it("sums counts from the Summary rows and averages Age from Alarm Details", () => {
    const summary: SummaryRow[] = [
      { Name: "A", "Alarm Count": 3, "Affected Sites Count": 2 },
      { Name: "B", "Alarm Count": 1, "Affected Sites Count": 1 },
    ];
    const details = [
      detailRow({ Age: 2 }),
      detailRow({ Age: 4 }),
      detailRow({ Age: 6 }),
    ];

    const metrics = buildDashboardMetrics(details, summary);

    expect(metrics).toEqual({
      totalActiveAlarms: 4,
      alarmTypes: 2,
      affectedSites: 3,
      averageAging: 4,
    });
  });

  it("rounds average aging to 1 decimal", () => {
    const details = [detailRow({ Age: 1 }), detailRow({ Age: 2 }), detailRow({ Age: 2 })];
    const metrics = buildDashboardMetrics(details, []);
    expect(metrics.averageAging).toBe(1.7);
  });

  it("excludes null Age values from the average", () => {
    const details = [detailRow({ Age: 10 }), detailRow({ Age: null }), detailRow({ Age: null })];
    const metrics = buildDashboardMetrics(details, []);
    expect(metrics.averageAging).toBe(10);
  });

  it("returns null average aging and zero counts for no data", () => {
    const metrics = buildDashboardMetrics([], []);
    expect(metrics).toEqual({
      totalActiveAlarms: 0,
      alarmTypes: 0,
      affectedSites: 0,
      averageAging: null,
    });
  });
});

describe("buildDomainDistribution", () => {
  it("counts occurrences per domain, sorted descending", () => {
    const details = [
      detailRow({ Domain: "RAN" }),
      detailRow({ Domain: "RAN" }),
      detailRow({ Domain: "Core" }),
      detailRow({ Domain: "Transmission" }),
      detailRow({ Domain: "Transmission" }),
      detailRow({ Domain: "Transmission" }),
    ];

    expect(buildDomainDistribution(details)).toEqual([
      { domain: "Transmission", count: 3 },
      { domain: "RAN", count: 2 },
      { domain: "Core", count: 1 },
    ]);
  });

  it("returns an empty array for no rows", () => {
    expect(buildDomainDistribution([])).toEqual([]);
  });

  it("trims whitespace so it doesn't split one Domain into two groups", () => {
    const details = [detailRow({ Domain: "MS" }), detailRow({ Domain: "MS " }), detailRow({ Domain: " MS" })];
    expect(buildDomainDistribution(details)).toEqual([{ domain: "MS", count: 3 }]);
  });
});

describe("topAlarmTypes", () => {
  const summary: SummaryRow[] = [
    { Name: "A", "Alarm Count": 5, "Affected Sites Count": 1 },
    { Name: "B", "Alarm Count": 9, "Affected Sites Count": 1 },
    { Name: "C", "Alarm Count": 1, "Affected Sites Count": 1 },
  ];

  it("sorts by Alarm Count descending", () => {
    expect(topAlarmTypes(summary).map((r) => r.Name)).toEqual(["B", "A", "C"]);
  });

  it("truncates to the given limit", () => {
    expect(topAlarmTypes(summary, 2).map((r) => r.Name)).toEqual(["B", "A"]);
  });

  it("returns everything when there are fewer rows than the limit", () => {
    expect(topAlarmTypes(summary, 10)).toHaveLength(3);
  });

  it("handles an empty summary", () => {
    expect(topAlarmTypes([])).toEqual([]);
  });
});
