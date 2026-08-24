import { describe, expect, it } from "vitest";
import { calculateAge, extractSpecificProblem, mapAlarmRow } from "./transform";

describe("extractSpecificProblem", () => {
  it("extracts the value for a normal Location Information string", () => {
    const input =
      "Cabinet No.=0, Subrack No.=161, Slot No.=0, Port No.=Port 0(West), Sub Port No.=NULL, Board Type=MRRU, Specific Problem=Reception Power Too Low";
    expect(extractSpecificProblem(input)).toBe("Reception Power Too Low");
  });

  it("returns empty string when the key is missing", () => {
    const input = "Cabinet No.=0, Subrack No.=161, Board Type=MRRU";
    expect(extractSpecificProblem(input)).toBe("");
  });

  it("returns empty string for an empty input", () => {
    expect(extractSpecificProblem("")).toBe("");
  });

  it("returns empty string for null/undefined input", () => {
    expect(extractSpecificProblem(null)).toBe("");
    expect(extractSpecificProblem(undefined)).toBe("");
  });

  it("handles extra whitespace around keys/values", () => {
    const input = "Cabinet No. = 0 ,  Specific Problem =   Reception Power Too Low  ";
    expect(extractSpecificProblem(input)).toBe("Reception Power Too Low");
  });

  it("is case-insensitive on the key", () => {
    const input = "specific PROBLEM=Reception Power Too Low";
    expect(extractSpecificProblem(input)).toBe("Reception Power Too Low");
  });

  it("handles a value that itself contains '='", () => {
    const input = "Cabinet No.=0, Specific Problem=Ratio=0.5 Exceeded";
    expect(extractSpecificProblem(input)).toBe("Ratio=0.5 Exceeded");
  });
});

describe("calculateAge", () => {
  const today = new Date(2026, 7, 24); // 2026-08-24, local time, midnight

  it("returns 0 for the same day", () => {
    expect(calculateAge(new Date(2026, 7, 24, 15, 30), today)).toBe(0);
  });

  it("returns the number of whole days elapsed", () => {
    expect(calculateAge(new Date(2026, 7, 14), today)).toBe(10);
  });

  it("returns null for a missing/blank date", () => {
    expect(calculateAge(null, today)).toBeNull();
    expect(calculateAge(undefined, today)).toBeNull();
    expect(calculateAge("", today)).toBeNull();
  });

  it("returns null for an unparseable date string", () => {
    expect(calculateAge("not-a-date", today)).toBeNull();
  });

  it("allows negative age for a future date", () => {
    expect(calculateAge(new Date(2026, 7, 30), today)).toBe(-6);
  });

  it("parses a date-only string", () => {
    expect(calculateAge("2026-08-14T00:00:00", today)).toBe(10);
  });
});

describe("mapAlarmRow", () => {
  const now = new Date(2026, 7, 24);

  it("maps a full row correctly", () => {
    const raw = {
      "Alarm Source": "Site-001",
      Domain: "RAN",
      Name: "Low Signal",
      "Location Information":
        "Cabinet No.=0, Subrack No.=161, Specific Problem=Reception Power Too Low",
      "Last Occurred (NT)": new Date(2026, 7, 20),
    };

    const result = mapAlarmRow(raw, now);

    expect(result).toMatchObject({
      "Alarm Source": "Site-001",
      Domain: "RAN",
      Name: "Low Signal",
      "Specific Problem": "Reception Power Too Low",
      Age: 4,
      Remarks: "",
    });
  });

  it("leaves Specific Problem and Age blank when source data is missing", () => {
    const raw = {
      "Alarm Source": "Site-002",
      Domain: "Transmission",
      Name: "Link Down",
      "Location Information": "Cabinet No.=1",
      "Last Occurred (NT)": null,
    };

    const result = mapAlarmRow(raw, now);

    expect(result["Specific Problem"]).toBe("");
    expect(result.Age).toBeNull();
    expect(result.Remarks).toBe("");
  });
});
