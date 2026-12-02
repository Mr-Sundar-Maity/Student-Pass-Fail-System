import { describe, expect, it } from "vitest";
import { generateDataset, preprocess, runPipeline, predictRaw } from "./ml-model";

describe("ML pipeline", () => {
  it("splits cleaned data 80/20", () => {
    const { rows, labels } = generateDataset();
    const p = preprocess(rows, labels);
    expect(p.train.length).toBe(Math.floor(p.total * 0.8));
    expect(p.duplicates).toBeGreaterThan(0);
    expect(p.missing).toBeGreaterThan(0);
  });
  it("reaches over 85% test accuracy", () => {
    expect(runPipeline().test.accuracy).toBeGreaterThan(0.85);
  });
  it("predicts strong student pass, weak student fail", () => {
    const p = runPipeline();
    expect(predictRaw(p, [95, 85, 75, 6, 85, 90])).toBeGreaterThan(0.5);
    expect(predictRaw(p, [55, 25, 10, 1, 25, 40])).toBeLessThan(0.5);
  });
});
