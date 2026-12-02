import { describe, expect, it } from "vitest";
import { compareTests, overallPercent } from "./progress";

describe("progress", () => {
  it("overall percent uses total marks over total max", () => {
    expect(
      overallPercent([
        { name: "A", marks: 40, maxMarks: 100 },
        { name: "B", marks: 30, maxMarks: 50 },
      ]),
    ).toBe(47);
  });
  it("reports improvement from previous to recent test", () => {
    const r = compareTests(
      [{ name: "Maths", marks: 40, maxMarks: 100 }],
      [{ name: "Maths", marks: 70, maxMarks: 100 }],
    );
    expect(r.change).toBe(30);
    expect(r.trend).toBe("improved");
    expect(r.subjects[0]?.change).toBe(30);
  });
  it("reports decline", () => {
    expect(
      compareTests(
        [{ name: "Maths", marks: 80, maxMarks: 100 }],
        [{ name: "Maths", marks: 50, maxMarks: 100 }],
      ).trend,
    ).toBe("declined");
  });
});
