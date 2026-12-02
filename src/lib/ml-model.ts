/**
 * Real ML pipeline: synthetic student dataset -> preprocessing -> 80/20 split ->
 * Logistic Regression (gradient descent) -> evaluation. Pure + seeded, so results are reproducible.
 */
export const FEATURES = [
  "attendance",
  "avg_marks",
  "min_subject",
  "study_hours",
  "prev_score",
  "assignments",
] as const;
export type Row = { x: number[]; y: 0 | 1 };

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Generate N student records. Some values are deliberately missing (NaN) and some rows duplicated, to show preprocessing. */
export function generateDataset(
  n = 1000,
  seed = 42,
): { rows: (number[] | null)[]; labels: (0 | 1)[] } {
  const r = rng(seed);
  const rows: number[][] = [];
  const labels: (0 | 1)[] = [];
  for (let i = 0; i < n; i++) {
    const ability = r();
    const attendance = Math.min(100, 50 + ability * 45 + r() * 15);
    const avg = Math.min(100, 15 + ability * 70 + (r() - 0.5) * 20);
    const minSub = Math.max(0, avg - r() * 30);
    const hours = Math.round(ability * 6 + r() * 3);
    const prev = Math.min(100, avg + (r() - 0.5) * 25);
    const assign = Math.min(100, 30 + ability * 60 + r() * 10);
    const row = [attendance, avg, minSub, hours, prev, assign];
    if (r() < 0.03) row[4] = NaN; // missing prev_score
    const pass: 0 | 1 = minSub >= 33 && attendance >= 75 ? 1 : 0;
    rows.push(row);
    labels.push(pass);
    if (r() < 0.02) {
      rows.push([...row]);
      labels.push(pass);
    } // duplicate
  }
  return { rows, labels };
}

export type Prepared = {
  train: Row[];
  test: Row[];
  total: number;
  missing: number;
  duplicates: number;
  mean: number[];
  std: number[];
};

export function preprocess(rows: (number[] | null)[], labels: (0 | 1)[], seed = 7): Prepared {
  const seen = new Set<string>();
  let duplicates = 0;
  let missing = 0;
  const clean: Row[] = [];
  rows.forEach((x, i) => {
    if (!x) return;
    const k = x.join(",");
    if (seen.has(k)) {
      duplicates++;
      return;
    }
    seen.add(k);
    clean.push({ x: [...x], y: labels[i] ?? 0 });
  });
  const d = FEATURES.length;
  // fill missing with column mean
  for (let j = 0; j < d; j++) {
    const vals = clean.map((c) => c.x[j] ?? NaN).filter((v) => !Number.isNaN(v));
    const m = vals.reduce((a, b) => a + b, 0) / vals.length;
    for (const c of clean)
      if (Number.isNaN(c.x[j])) {
        c.x[j] = m;
        missing++;
      }
  }
  // standardise
  const mean = Array.from(
    { length: d },
    (_, j) => clean.reduce((a, c) => a + (c.x[j] ?? 0), 0) / clean.length,
  );
  const std = Array.from(
    { length: d },
    (_, j) =>
      Math.sqrt(
        clean.reduce((a, c) => a + ((c.x[j] ?? 0) - (mean[j] ?? 0)) ** 2, 0) / clean.length,
      ) || 1,
  );
  for (const c of clean) c.x = c.x.map((v, j) => (v - (mean[j] ?? 0)) / (std[j] ?? 1));
  // shuffle + 80/20 split
  const r = rng(seed);
  for (let i = clean.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [clean[i], clean[j]] = [clean[j]!, clean[i]!];
  }
  const cut = Math.floor(clean.length * 0.8);
  return {
    train: clean.slice(0, cut),
    test: clean.slice(cut),
    total: clean.length,
    missing,
    duplicates,
    mean,
    std,
  };
}

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

export type Model = { w: number[]; b: number; lossHistory: number[] };

export function trainLogistic(train: Row[], { lr = 0.5, epochs = 300, l2 = 0.01 } = {}): Model {
  const d = train[0]?.x.length ?? 0;
  const w = new Array(d).fill(0);
  let b = 0;
  const lossHistory: number[] = [];
  for (let e = 0; e < epochs; e++) {
    const gw = new Array(d).fill(0);
    let gb = 0;
    let loss = 0;
    for (const { x, y } of train) {
      const p = sigmoid(x.reduce((a, v, j) => a + v * w[j], b));
      const err = p - y;
      gb += err;
      x.forEach((v, j) => (gw[j] += err * v));
      loss += -(y * Math.log(p + 1e-9) + (1 - y) * Math.log(1 - p + 1e-9));
    }
    for (let j = 0; j < d; j++) w[j] -= lr * (gw[j] / train.length + l2 * w[j]);
    b -= lr * (gb / train.length);
    if (e % 10 === 0) lossHistory.push(loss / train.length);
  }
  return { w, b, lossHistory };
}

export const predictProb = (m: Model, x: number[]) =>
  sigmoid(x.reduce((a, v, j) => a + v * (m.w[j] ?? 0), m.b));

export function evaluate(m: Model, rows: Row[]) {
  let tp = 0,
    tn = 0,
    fp = 0,
    fn = 0;
  for (const { x, y } of rows) {
    const p = predictProb(m, x) >= 0.5 ? 1 : 0;
    if (p && y) tp++;
    else if (!p && !y) tn++;
    else if (p) fp++;
    else fn++;
  }
  const acc = (tp + tn) / Math.max(1, rows.length);
  const precision = tp / Math.max(1, tp + fp);
  const recall = tp / Math.max(1, tp + fn);
  const f1 = (2 * precision * recall) / Math.max(1e-9, precision + recall);
  return { tp, tn, fp, fn, accuracy: acc, precision, recall, f1 };
}

export function runPipeline() {
  const { rows, labels } = generateDataset();
  const prep = preprocess(rows, labels);
  const model = trainLogistic(prep.train);
  return { prep, model, train: evaluate(model, prep.train), test: evaluate(model, prep.test) };
}

/** Predict pass probability for raw (unscaled) features using the trained pipeline. */
export function predictRaw(p: ReturnType<typeof runPipeline>, raw: number[]) {
  return predictProb(
    p.model,
    raw.map((v, j) => (v - (p.prep.mean[j] ?? 0)) / (p.prep.std[j] ?? 1)),
  );
}
