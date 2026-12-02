import { describe, expect, it } from "vitest";
import { evaluateStudent, gradeFor } from "./result-rules";

const subj = (name: string, marks: number, maxMarks = 100) => ({ name, marks, maxMarks });

describe("pass/fail rules", () => {
  it("passes a subject at exactly 33%", () => {
    const r = evaluateStudent({ name: "A", attendance: 90, subjects: [subj("Maths", 33)] });
    expect(r.status).toBe("pass");
  });

  it("fails a subject at 32%", () => {
    const r = evaluateStudent({ name: "A", attendance: 90, subjects: [subj("Maths", 32)] });
    expect(r.status).toBe("fail");
    expect(r.failedSubjects).toEqual(["Maths"]);
  });

  it("fails when any one subject is below 33% even if the total is high", () => {
    const r = evaluateStudent({
      name: "A",
      attendance: 95,
      subjects: [subj("Maths", 99), subj("Science", 98), subj("Hindi", 20)],
    });
    expect(r.status).toBe("fail");
  });

  it("fails with attendance at 74%", () => {
    const r = evaluateStudent({ name: "A", attendance: 74, subjects: [subj("Maths", 80)] });
    expect(r.status).toBe("fail");
    expect(r.attendanceOk).toBe(false);
  });

  it("passes with attendance at exactly 75%", () => {
    const r = evaluateStudent({ name: "A", attendance: 75, subjects: [subj("Maths", 80)] });
    expect(r.status).toBe("pass");
  });

  it("uses subject max marks for percentage (17/50 = 34% passes)", () => {
    const r = evaluateStudent({ name: "A", attendance: 80, subjects: [subj("PE", 17, 50)] });
    expect(r.subjects[0]?.percent).toBe(34);
    expect(r.status).toBe("pass");
  });

  it("maps grade boundaries", () => {
    expect(gradeFor(91)).toBe("A1");
    expect(gradeFor(90.9)).toBe("A2");
    expect(gradeFor(33)).toBe("D");
    expect(gradeFor(32.9)).toBe("E");
  });
});

describe("level pass rules", () => {
  const ev = (level: string, marks: number, attendance = 90) =>
    evaluateStudent({ name: "A", attendance, level, subjects: [subj("X", marks)] }).status;
  it("school passes at 33%", () => expect(ev("school", 33)).toBe("pass"));
  it("college fails at 34% and passes at 35%", () => {
    expect(ev("college", 34)).toBe("fail");
    expect(ev("college", 35)).toBe("pass");
  });
  it("engineering fails at 39% and passes at 40%", () => {
    expect(ev("engineering", 39)).toBe("fail");
    expect(ev("engineering", 40)).toBe("pass");
  });
  it("postgrad fails at 49% and passes at 50%", () => {
    expect(ev("postgrad", 49)).toBe("fail");
    expect(ev("postgrad", 50)).toBe("pass");
  });
  it("engineering fails with 74% attendance", () => expect(ev("engineering", 90, 74)).toBe("fail"));
});
