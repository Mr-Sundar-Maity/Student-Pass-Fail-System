import type {
  AlgorithmId,
  ConfusionMatrix,
  DatasetRowInput,
  EvaluationMetrics,
  FeatureImpact,
  FeatureVector,
  InstitutionalRules,
  PredictionOutcome,
  RiskLevel,
} from './types';
import { classifyRisk } from './semesterRules';
import { DEFAULT_ASSESSMENT_CAPS, type AssessmentCaps } from './validation';

const FEATURE_KEYS: (keyof FeatureVector)[] = [
  'attendance',
  'internalPct',
  'assignmentPct',
  'practicalPct',
  'classTestPct',
  'previousSemesterPercentage',
  'previousBacklogs',
  'studyHours',
];

const FEATURE_LABELS: Record<keyof FeatureVector, string> = {
  attendance: 'Attendance (%)',
  internalPct: 'Internal Assessment (%)',
  assignmentPct: 'Assignment Score (%)',
  practicalPct: 'Practical / Lab (%)',
  classTestPct: 'Class Test (%)',
  previousSemesterPercentage: 'Previous Semester (%)',
  previousBacklogs: 'Prior Backlogs',
  studyHours: 'Daily Study Hours',
};

export interface Standardizer {
  means: number[];
  stds: number[];
}

export interface DecisionTreeNode {
  isLeaf: boolean;
  failProb: number;
  featureIdx?: number;
  threshold?: number;
  left?: DecisionTreeNode;
  right?: DecisionTreeNode;
}

export interface TrainedModelArtifact {
  algorithmId: AlgorithmId;
  algorithmName: string;
  version: string;
  scaler: Standardizer;
  // Linear models (Logistic Regression, SVM)
  weights?: number[];
  bias?: number;
  plattA?: number;
  plattB?: number;
  // Tree models (Decision Tree, Random Forest)
  trees?: DecisionTreeNode[];
  featureImportances: number[];
  metrics: EvaluationMetrics;
  datasetName: string;
  createdAt: string;
}

export function extractFeatureVector(
  row: {
    attendance: number;
    internalMarks: number;
    assignmentMarks: number;
    practicalMarks: number;
    classTestMarks: number;
    previousSemesterPercentage: number;
    previousBacklogs: number;
    studyHours?: number;
  },
  caps: AssessmentCaps = DEFAULT_ASSESSMENT_CAPS
): FeatureVector {
  const safePct = (val: number, max: number) => (max > 0 ? Math.max(0, Math.min(100, (val / max) * 100)) : 0);
  return {
    attendance: Math.max(0, Math.min(100, row.attendance)),
    internalPct: safePct(row.internalMarks, caps.maxInternalMarks),
    assignmentPct: safePct(row.assignmentMarks, caps.maxAssignmentMarks),
    practicalPct: safePct(row.practicalMarks, caps.maxPracticalMarks),
    classTestPct: safePct(row.classTestMarks, caps.maxClassTestMarks),
    previousSemesterPercentage: Math.max(0, Math.min(100, row.previousSemesterPercentage)),
    previousBacklogs: Math.max(0, row.previousBacklogs),
    studyHours: Math.max(0, row.studyHours ?? 2.5),
  };
}

function vectorToArray(v: FeatureVector): number[] {
  return FEATURE_KEYS.map((k) => v[k]);
}

function sigmoid(z: number): number {
  const clamped = Math.max(-35, Math.min(35, z));
  return 1 / (1 + Math.exp(-clamped));
}

function fitStandardizer(X: number[][]): Standardizer {
  const cols = X[0]?.length ?? FEATURE_KEYS.length;
  const n = Math.max(1, X.length);
  const means = new Array(cols).fill(0);
  const stds = new Array(cols).fill(1);

  for (let j = 0; j < cols; j++) {
    let sum = 0;
    for (let i = 0; i < X.length; i++) sum += X[i][j];
    means[j] = sum / n;
  }

  for (let j = 0; j < cols; j++) {
    let sq = 0;
    for (let i = 0; i < X.length; i++) {
      const diff = X[i][j] - means[j];
      sq += diff * diff;
    }
    const variance = sq / n;
    stds[j] = variance > 1e-8 ? Math.sqrt(variance) : 1;
  }

  return { means, stds };
}

function transformMatrix(X: number[][], scaler: Standardizer): number[][] {
  return X.map((row) => row.map((val, j) => (val - scaler.means[j]) / scaler.stds[j]));
}

// Deterministic PRNG (Mulberry32) so training & splits are 100% reproducible
function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Group-aware stratified split: guarantees that records sharing the same `student_id`
 * are never split across train and test sets (prevents student data leakage per PRD §5.4).
 */
export function groupAwareStratifiedSplit<T extends { student_id: string; label: number }>(
  items: T[],
  testRatio = 0.25,
  seed = 42
): { train: T[]; test: T[] } {
  const rng = createRng(seed);
  const byStudent = new Map<string, T[]>();
  for (const item of items) {
    const arr = byStudent.get(item.student_id) ?? [];
    arr.push(item);
    byStudent.set(item.student_id, arr);
  }

  const failGroups: T[][] = [];
  const passGroups: T[][] = [];
  for (const group of byStudent.values()) {
    const hasFail = group.some((g) => g.label === 1);
    if (hasFail) failGroups.push(group);
    else passGroups.push(group);
  }

  const shuffle = <U>(arr: U[]): U[] => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  const train: T[] = [];
  const test: T[] = [];

  for (const groups of [failGroups, passGroups]) {
    const shuffled = shuffle(groups);
    const testCount = Math.max(1, Math.round(shuffled.length * testRatio));
    shuffled.forEach((grp, idx) => {
      if (idx < testCount && shuffled.length > 1) {
        test.push(...grp);
      } else {
        train.push(...grp);
      }
    });
  }

  return { train, test };
}

function trainLogisticRegression(
  X: number[][],
  y: number[],
  epochs = 260,
  lr = 0.08,
  l2 = 0.01
): { weights: number[]; bias: number } {
  const n = X.length;
  const d = X[0].length;
  const weights = new Array(d).fill(0);
  let bias = 0;

  const failCount = y.filter((v) => v === 1).length;
  const passCount = Math.max(1, n - failCount);
  const failWeight = failCount > 0 ? Math.min(3.5, passCount / failCount) : 1;

  for (let epoch = 0; epoch < epochs; epoch++) {
    const gradW = new Array(d).fill(0);
    let gradB = 0;
    for (let i = 0; i < n; i++) {
      let z = bias;
      for (let j = 0; j < d; j++) z += weights[j] * X[i][j];
      const pred = sigmoid(z);
      const sampleW = y[i] === 1 ? failWeight : 1;
      const err = (pred - y[i]) * sampleW;
      gradB += err;
      for (let j = 0; j < d; j++) gradW[j] += err * X[i][j];
    }
    bias -= (lr * gradB) / n;
    for (let j = 0; j < d; j++) {
      weights[j] -= lr * (gradW[j] / n + l2 * weights[j]);
    }
  }

  return { weights, bias };
}

function trainLinearSVM(
  X: number[][],
  y: number[],
  epochs = 220,
  lambda = 0.01
): { weights: number[]; bias: number; plattA: number; plattB: number } {
  const n = X.length;
  const d = X[0].length;
  const weights = new Array(d).fill(0);
  let bias = 0;

  const failCount = y.filter((v) => v === 1).length;
  const passCount = Math.max(1, n - failCount);
  const failWeight = failCount > 0 ? Math.min(3.0, passCount / failCount) : 1;

  let step = 0;
  for (let epoch = 0; epoch < epochs; epoch++) {
    for (let i = 0; i < n; i++) {
      step += 1;
      const eta = 1 / (lambda * (step + 20));
      const target = y[i] === 1 ? 1 : -1;
      let margin = bias;
      for (let j = 0; j < d; j++) margin += weights[j] * X[i][j];
      const sampleW = y[i] === 1 ? failWeight : 1;

      for (let j = 0; j < d; j++) {
        weights[j] *= 1 - eta * lambda;
      }
      if (target * margin < 1) {
        for (let j = 0; j < d; j++) {
          weights[j] += eta * sampleW * target * X[i][j];
        }
        bias += eta * sampleW * target * 0.5;
      }
    }
  }

  // Fit simple Platt calibration (A, B) on training margins
  let plattA = -1.25;
  let plattB = 0;
  const margins = X.map((row) => {
    let m = bias;
    for (let j = 0; j < d; j++) m += weights[j] * row[j];
    return m;
  });
  for (let iter = 0; iter < 120; iter++) {
    let gA = 0;
    let gB = 0;
    for (let i = 0; i < n; i++) {
      const p = sigmoid(plattA * margins[i] + plattB);
      const diff = p - y[i];
      gA += diff * margins[i];
      gB += diff;
    }
    plattA -= (0.05 * gA) / n;
    plattB -= (0.05 * gB) / n;
  }

  return { weights, bias, plattA, plattB };
}

function giniImpurity(labels: number[]): number {
  if (labels.length === 0) return 0;
  let ones = 0;
  for (const l of labels) if (l === 1) ones++;
  const p = ones / labels.length;
  return 1 - (p * p + (1 - p) * (1 - p));
}

function buildDecisionTree(
  X: number[][],
  y: number[],
  indices: number[],
  depth: number,
  maxDepth: number,
  minSamplesSplit: number,
  featureSubsetCount: number,
  rng: () => number,
  importances: number[]
): DecisionTreeNode {
  const failCount = indices.reduce((acc, idx) => acc + (y[idx] === 1 ? 1 : 0), 0);
  const failProb = indices.length > 0 ? (failCount + 0.5) / (indices.length + 1) : 0.5;

  if (
    depth >= maxDepth ||
    indices.length < minSamplesSplit ||
    failCount === 0 ||
    failCount === indices.length
  ) {
    return { isLeaf: true, failProb };
  }

  const numFeatures = X[0].length;
  const candidateFeatures: number[] = [];
  const allFeatures = Array.from({ length: numFeatures }, (_, i) => i);
  if (featureSubsetCount >= numFeatures) {
    candidateFeatures.push(...allFeatures);
  } else {
    const pool = [...allFeatures];
    for (let k = 0; k < featureSubsetCount; k++) {
      const pick = Math.floor(rng() * pool.length);
      candidateFeatures.push(pool.splice(pick, 1)[0]);
    }
  }

  const parentGini = giniImpurity(indices.map((idx) => y[idx]));
  let bestGain = 0;
  let bestFeature = -1;
  let bestThreshold = 0;
  let bestLeft: number[] = [];
  let bestRight: number[] = [];

  for (const f of candidateFeatures) {
    const values = Array.from(new Set(indices.map((idx) => X[idx][f]))).sort((a, b) => a - b);
    if (values.length < 2) continue;

    // Sample up to 12 split thresholds evenly for speed & stability
    const step = Math.max(1, Math.floor(values.length / 12));
    for (let v = 0; v < values.length - 1; v += step) {
      const threshold = (values[v] + values[v + 1]) / 2;
      const left: number[] = [];
      const right: number[] = [];
      for (const idx of indices) {
        if (X[idx][f] <= threshold) left.push(idx);
        else right.push(idx);
      }
      if (left.length === 0 || right.length === 0) continue;

      const leftGini = giniImpurity(left.map((idx) => y[idx]));
      const rightGini = giniImpurity(right.map((idx) => y[idx]));
      const weightedGini =
        (left.length / indices.length) * leftGini + (right.length / indices.length) * rightGini;
      const gain = parentGini - weightedGini;

      if (gain > bestGain) {
        bestGain = gain;
        bestFeature = f;
        bestThreshold = threshold;
        bestLeft = left;
        bestRight = right;
      }
    }
  }

  if (bestFeature === -1 || bestGain <= 1e-5) {
    return { isLeaf: true, failProb };
  }

  importances[bestFeature] += bestGain * indices.length;

  return {
    isLeaf: false,
    failProb,
    featureIdx: bestFeature,
    threshold: bestThreshold,
    left: buildDecisionTree(
      X,
      y,
      bestLeft,
      depth + 1,
      maxDepth,
      minSamplesSplit,
      featureSubsetCount,
      rng,
      importances
    ),
    right: buildDecisionTree(
      X,
      y,
      bestRight,
      depth + 1,
      maxDepth,
      minSamplesSplit,
      featureSubsetCount,
      rng,
      importances
    ),
  };
}

function predictTreeFailProb(node: DecisionTreeNode, x: number[]): number {
  if (node.isLeaf || node.featureIdx === undefined || node.threshold === undefined) {
    return node.failProb;
  }
  if (x[node.featureIdx] <= node.threshold) {
    return node.left ? predictTreeFailProb(node.left, x) : node.failProb;
  }
  return node.right ? predictTreeFailProb(node.right, x) : node.failProb;
}

export function computeEvaluationMetrics(
  yTrue: number[],
  failProbs: number[],
  trainSize: number,
  calibrated: boolean
): EvaluationMetrics {
  let tpFail = 0;
  let fpFail = 0;
  let fnFail = 0;
  let tnPass = 0;

  for (let i = 0; i < yTrue.length; i++) {
    const actualFail = yTrue[i] === 1;
    const predFail = failProbs[i] >= 0.5;
    if (predFail && actualFail) tpFail++;
    else if (predFail && !actualFail) fpFail++;
    else if (!predFail && actualFail) fnFail++;
    else tnPass++;
  }

  const total = Math.max(1, yTrue.length);
  const accuracy = (tpFail + tnPass) / total;
  const precisionFail = tpFail + fpFail > 0 ? tpFail / (tpFail + fpFail) : 0;
  const recallFail = tpFail + fnFail > 0 ? tpFail / (tpFail + fnFail) : 0;
  const f1Fail =
    precisionFail + recallFail > 0
      ? (2 * precisionFail * recallFail) / (precisionFail + recallFail)
      : 0;

  // Exact Wilcoxon-Mann-Whitney ROC-AUC
  const posScores = failProbs.filter((_, i) => yTrue[i] === 1);
  const negScores = failProbs.filter((_, i) => yTrue[i] === 0);
  let rocAuc = 0.5;
  if (posScores.length > 0 && negScores.length > 0) {
    let wins = 0;
    for (const p of posScores) {
      for (const n of negScores) {
        if (p > n) wins += 1;
        else if (p === n) wins += 0.5;
      }
    }
    rocAuc = wins / (posScores.length * negScores.length);
  }

  const confusionMatrix: ConfusionMatrix = { tpFail, fpFail, fnFail, tnPass };

  return {
    accuracy,
    precisionFail,
    recallFail,
    f1Fail,
    rocAuc,
    confusionMatrix,
    trainSize,
    testSize: yTrue.length,
    failRateTest: posScores.length / total,
    calibrated,
    limitations: [
      'Initial models are trained on college-schema synthetic or historical benchmark records; validate against your institution’s official records before policy use.',
      'Predictions are advisory early-warning estimates and must not trigger automatic penalties, exclusions, or official grades.',
      calibrated
        ? 'Probability estimates are fitted on held-out/training margins; monitor calibration drift across semesters.'
        : 'Tree leaf proportions represent empirical node frequencies rather than calibrated true probabilities.',
    ],
  };
}

const ALGORITHM_LABELS: Record<AlgorithmId, string> = {
  logistic_regression: 'Logistic Regression',
  decision_tree: 'Decision Tree',
  random_forest: 'Random Forest',
  svm: 'Support Vector Machine',
};

export function trainCandidateModel(
  algorithmId: AlgorithmId,
  rows: DatasetRowInput[],
  options: { datasetName: string; version: string; caps?: AssessmentCaps; seed?: number }
): TrainedModelArtifact {
  const labeled = rows
    .filter((r) => r.final_subject_result === 'PASS' || r.final_subject_result === 'FAIL')
    .map((r) => ({
      student_id: r.student_id,
      label: r.final_subject_result === 'FAIL' ? 1 : 0,
      features: vectorToArray(
        extractFeatureVector(
          {
            attendance: r.attendance,
            internalMarks: r.internal_marks,
            assignmentMarks: r.assignment_marks,
            practicalMarks: r.practical_marks,
            classTestMarks: r.class_test_marks,
            previousSemesterPercentage: r.previous_semester_percentage,
            previousBacklogs: r.previous_backlogs,
            studyHours: r.study_hours,
          },
          options.caps
        )
      ),
    }));

  if (labeled.length < 12) {
    throw new Error('At least 12 labeled PASS/FAIL records are required to train and validate a model.');
  }

  const { train, test } = groupAwareStratifiedSplit(labeled, 0.25, options.seed ?? 42);
  const XTrainRaw = train.map((t) => t.features);
  const yTrain = train.map((t) => t.label);
  const XTestRaw = test.map((t) => t.features);
  const yTest = test.map((t) => t.label);

  const scaler = fitStandardizer(XTrainRaw);
  const XTrain = transformMatrix(XTrainRaw, scaler);
  const XTest = transformMatrix(XTestRaw, scaler);
  const rng = createRng((options.seed ?? 42) + algorithmId.length * 17);

  let weights: number[] | undefined;
  let bias: number | undefined;
  let plattA: number | undefined;
  let plattB: number | undefined;
  let trees: DecisionTreeNode[] | undefined;
  const featureImportances = new Array(FEATURE_KEYS.length).fill(0);
  let testFailProbs: number[] = [];
  let calibrated = false;

  if (algorithmId === 'logistic_regression') {
    const fitted = trainLogisticRegression(XTrain, yTrain);
    weights = fitted.weights;
    bias = fitted.bias;
    calibrated = true;
    const absSum = weights.reduce((a, b) => a + Math.abs(b), 0) || 1;
    weights.forEach((w, idx) => {
      featureImportances[idx] = Math.abs(w) / absSum;
    });
    testFailProbs = XTest.map((x) => {
      let z = bias!;
      for (let j = 0; j < x.length; j++) z += weights![j] * x[j];
      return sigmoid(z);
    });
  } else if (algorithmId === 'svm') {
    const fitted = trainLinearSVM(XTrain, yTrain);
    weights = fitted.weights;
    bias = fitted.bias;
    plattA = fitted.plattA;
    plattB = fitted.plattB;
    calibrated = true;
    const absSum = weights.reduce((a, b) => a + Math.abs(b), 0) || 1;
    weights.forEach((w, idx) => {
      featureImportances[idx] = Math.abs(w) / absSum;
    });
    testFailProbs = XTest.map((x) => {
      let margin = bias!;
      for (let j = 0; j < x.length; j++) margin += weights![j] * x[j];
      // Positive margin favors y=+1 (FAIL); ensure monotonic probability mapping
      return plattA! < 0 ? sigmoid(margin) : sigmoid(plattA! * margin + plattB!);
    });
  } else if (algorithmId === 'decision_tree') {
    const allIndices = Array.from({ length: XTrain.length }, (_, i) => i);
    const tree = buildDecisionTree(
      XTrain,
      yTrain,
      allIndices,
      0,
      4,
      6,
      FEATURE_KEYS.length,
      rng,
      featureImportances
    );
    trees = [tree];
    const impSum = featureImportances.reduce((a, b) => a + b, 0) || 1;
    for (let j = 0; j < featureImportances.length; j++) featureImportances[j] /= impSum;
    testFailProbs = XTest.map((x) => predictTreeFailProb(tree, x));
  } else {
    // Random Forest: 15 bootstrap trees with sqrt(d) features
    const numTrees = 15;
    const mtry = Math.max(2, Math.round(Math.sqrt(FEATURE_KEYS.length)));
    trees = [];
    for (let t = 0; t < numTrees; t++) {
      const bootIndices: number[] = [];
      for (let i = 0; i < XTrain.length; i++) {
        bootIndices.push(Math.floor(rng() * XTrain.length));
      }
      trees.push(
        buildDecisionTree(XTrain, yTrain, bootIndices, 0, 5, 5, mtry, rng, featureImportances)
      );
    }
    const impSum = featureImportances.reduce((a, b) => a + b, 0) || 1;
    for (let j = 0; j < featureImportances.length; j++) featureImportances[j] /= impSum;
    testFailProbs = XTest.map(
      (x) => trees!.reduce((acc, tree) => acc + predictTreeFailProb(tree, x), 0) / trees!.length
    );
  }

  const metrics = computeEvaluationMetrics(yTest, testFailProbs, XTrain.length, calibrated);

  return {
    algorithmId,
    algorithmName: ALGORITHM_LABELS[algorithmId],
    version: options.version,
    scaler,
    weights,
    bias,
    plattA,
    plattB,
    trees,
    featureImportances,
    metrics,
    datasetName: options.datasetName,
    createdAt: new Date().toISOString(),
  };
}

export function predictSubjectOutcome(
  artifact: TrainedModelArtifact,
  features: FeatureVector,
  rules: InstitutionalRules
): {
  prediction: PredictionOutcome;
  failProbability: number;
  passProbability: number;
  risk: RiskLevel;
  calibrated: boolean;
  explanations: FeatureImpact[];
} {
  const raw = vectorToArray(features);
  const scaled = raw.map((v, j) => (v - artifact.scaler.means[j]) / artifact.scaler.stds[j]);

  let failProbability = 0.5;
  if (artifact.algorithmId === 'logistic_regression' && artifact.weights) {
    let z = artifact.bias ?? 0;
    for (let j = 0; j < scaled.length; j++) z += artifact.weights[j] * scaled[j];
    failProbability = sigmoid(z);
  } else if (artifact.algorithmId === 'svm' && artifact.weights) {
    let margin = artifact.bias ?? 0;
    for (let j = 0; j < scaled.length; j++) margin += artifact.weights[j] * scaled[j];
    const a = artifact.plattA ?? -1;
    const b = artifact.plattB ?? 0;
    failProbability = a < 0 ? sigmoid(margin) : sigmoid(a * margin + b);
  } else if (artifact.trees && artifact.trees.length > 0) {
    failProbability =
      artifact.trees.reduce((sum, tree) => sum + predictTreeFailProb(tree, scaled), 0) /
      artifact.trees.length;
  }

  failProbability = Math.max(0.01, Math.min(0.99, failProbability));
  const passProbability = 1 - failProbability;
  const prediction: PredictionOutcome = failProbability >= 0.5 ? 'FAIL' : 'PASS';
  const risk = classifyRisk(failProbability, rules);

  // Compute human-readable feature contributions relative to cohort means
  const explanations: FeatureImpact[] = FEATURE_KEYS.map((key, idx) => {
    const val = raw[idx];
    const z = scaled[idx];
    const importance = artifact.featureImportances[idx] ?? 0.1;
    const isBacklog = key === 'previousBacklogs';
    const isRisk = isBacklog ? val >= 1 : z < -0.35;
    const isSupportive = isBacklog ? val === 0 : z > 0.35;
    const impactDirection: FeatureImpact['impactDirection'] = isRisk
      ? 'risk'
      : isSupportive
        ? 'supportive'
        : 'neutral';

    const valueDisplay =
      key === 'previousBacklogs'
        ? `${Math.round(val)}`
        : key === 'studyHours'
          ? `${val.toFixed(1)} hrs/day`
          : `${val.toFixed(1)}%`;
    const meanUnit = key === 'studyHours' ? ' hrs/day' : '%';

    let summary = `Near cohort average (model weight ${(importance * 100).toFixed(0)}%)`;
    if (impactDirection === 'risk') {
      summary = isBacklog
        ? `${Math.round(val)} prior backlog(s) elevates academic risk`
        : `Below cohort mean (${artifact.scaler.means[idx].toFixed(1)}${meanUnit}), increasing risk`;
    } else if (impactDirection === 'supportive') {
      summary = isBacklog
        ? 'Zero prior backlogs supports progression'
        : `Above cohort mean (${artifact.scaler.means[idx].toFixed(1)}${meanUnit}), supporting pass outcome`;
    }

    return {
      feature: key,
      label: FEATURE_LABELS[key],
      valueDisplay,
      impactDirection,
      summary,
    };
  }).sort((a, b) => {
    const rank = { risk: 0, supportive: 1, neutral: 2 };
    return rank[a.impactDirection] - rank[b.impactDirection];
  });

  return {
    prediction,
    failProbability,
    passProbability,
    risk,
    calibrated: artifact.metrics.calibrated,
    explanations,
  };
}
