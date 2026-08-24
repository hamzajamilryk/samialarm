import { describe, expect, it } from "vitest";
import { buildSummary } from "./summary";
import type { AlarmDetailRow } from "./transform";

function row(overrides: Partial<AlarmDetailRow>): AlarmDetailRow {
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

describe("buildSummary", () => {
  it("returns one row per unique Name with counts", () => {
    const rows = [
      row({ Name: "Link Down", "Alarm Source": "SITE-A" }),
      row({ Name: "Link Down", "Alarm Source": "SITE-B" }),
      row({ Name: "Low Signal", "Alarm Source": "SITE-A" }),
    ];

    const summary = buildSummary(rows);

    expect(summary).toEqual([
      { Name: "Link Down", "Alarm Count": 2, "Affected Sites Count": 2 },
      { Name: "Low Signal", "Alarm Count": 1, "Affected Sites Count": 1 },
    ]);
  });

  it("dedupes Affected Sites Count for repeated Alarm Source on the same Name", () => {
    const rows = [
      row({ Name: "Link Down", "Alarm Source": "SITE-A" }),
      row({ Name: "Link Down", "Alarm Source": "SITE-A" }),
      row({ Name: "Link Down", "Alarm Source": "SITE-A" }),
    ];

    const summary = buildSummary(rows);

    expect(summary).toEqual([{ Name: "Link Down", "Alarm Count": 3, "Affected Sites Count": 1 }]);
  });

  it("sorts by Alarm Count descending", () => {
    const rows = [
      row({ Name: "Rare Alarm", "Alarm Source": "SITE-A" }),
      row({ Name: "Common Alarm", "Alarm Source": "SITE-A" }),
      row({ Name: "Common Alarm", "Alarm Source": "SITE-B" }),
      row({ Name: "Common Alarm", "Alarm Source": "SITE-C" }),
    ];

    const summary = buildSummary(rows);

    expect(summary.map((r) => r.Name)).toEqual(["Common Alarm", "Rare Alarm"]);
  });

  it("breaks ties alphabetically by Name", () => {
    const rows = [
      row({ Name: "Zebra Alarm", "Alarm Source": "SITE-A" }),
      row({ Name: "Alpha Alarm", "Alarm Source": "SITE-A" }),
    ];

    const summary = buildSummary(rows);

    expect(summary.map((r) => r.Name)).toEqual(["Alpha Alarm", "Zebra Alarm"]);
  });

  it("returns an empty array for no rows", () => {
    expect(buildSummary([])).toEqual([]);
  });

  it("trims whitespace so it doesn't split one Name/Alarm Source into two groups", () => {
    const rows = [
      row({ Name: "Link Down", "Alarm Source": "SITE-A" }),
      row({ Name: "Link Down ", "Alarm Source": " SITE-A" }),
    ];

    const summary = buildSummary(rows);

    expect(summary).toEqual([{ Name: "Link Down", "Alarm Count": 2, "Affected Sites Count": 1 }]);
  });

  it("does not count a blank Alarm Source as an affected site", () => {
    const rows = [row({ Name: "Link Down", "Alarm Source": "" })];

    const summary = buildSummary(rows);

    expect(summary).toEqual([{ Name: "Link Down", "Alarm Count": 1, "Affected Sites Count": 0 }]);
  });
});
