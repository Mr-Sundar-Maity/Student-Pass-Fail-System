import math
import pickle
import random
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from backend.config import MODELS_DIR
from backend.semester_rules import classify_risk

FEATURE_KEYS = [
    "attendance",
    "internalPct",
    "assignmentPct",
    "practicalPct",
    "classTestPct",
    "previousSemesterPercentage",
    "previousBacklogs",
    "studyHours",
]

FEATURE_LABELS = {
    "attendance": "Attendance Percentage",
    "internalPct": "Internal Marks (%)",
    "assignmentPct": "Assignment Score (%)",
    "practicalPct": "Practical / Lab Score (%)",
    "classTestPct": "Class Test Score (%)",
    "previousSemesterPercentage": "Previous Semester %",
    "previousBacklogs": "Previous Backlogs",
    "studyHours": "Daily Study Hours",
}

FEATURE_IMPORTANCE_WEIGHTS = {
    "attendance": 0.25,
    "internalPct": 0.22,
    "classTestPct": 0.14,
    "practicalPct": 0.12,
    "assignmentPct": 0.10,
    "previousSemesterPercentage": 0.08,
    "previousBacklogs": 0.06,
    "studyHours": 0.03,
}


def extract_feature_vector(entry: dict[str, Any], limits: dict[str, float] | None = None) -> dict[str, float]:
    limits = limits or {}
    max_int = float(limits.get("maxInternalMarks", 30)) or 30.0
    max_assign = float(limits.get("maxAssignmentMarks", 20)) or 20.0
    max_prac = float(limits.get("maxPracticalMarks", 25)) or 25.0
    max_ct = float(limits.get("maxClassTestMarks", 25)) or 25.0

    def clamp(v: float, lo: float, hi: float) -> float:
        return max(lo, min(hi, v))

    return {
        "attendance": clamp(float(entry.get("attendance", 0)), 0.0, 100.0),
        "internalPct": clamp((float(entry.get("internalMarks", entry.get("internal_marks", 0))) / max_int) * 100.0, 0.0, 100.0),
        "assignmentPct": clamp((float(entry.get("assignmentMarks", entry.get("assignment_marks", 0))) / max_assign) * 100.0, 0.0, 100.0),
        "practicalPct": clamp((float(entry.get("practicalMarks", entry.get("practical_marks", 0))) / max_prac) * 100.0, 0.0, 100.0),
        "classTestPct": clamp((float(entry.get("classTestMarks", entry.get("class_test_marks", 0))) / max_ct) * 100.0, 0.0, 100.0),
        "previousSemesterPercentage": clamp(
            float(entry.get("previousSemesterPercentage", entry.get("previous_semester_percentage", 60))),
            0.0,
            100.0,
        ),
        "previousBacklogs": clamp(
            float(entry.get("previousBacklogs", entry.get("previous_backlogs", 0))),
            0.0,
            20.0,
        ),
        "studyHours": clamp(float(entry.get("studyHours", entry.get("study_hours", 2.5))), 0.0, 18.0),
    }


def _to_array(fv: dict[str, float]) -> list[float]:
    return [float(fv[k]) for k in FEATURE_KEYS]


def _sigmoid(z: float) -> float:
    if z >= 35:
        return 1.0 - 1e-12
    if z <= -35:
        return 1e-12
    return 1.0 / (1.0 + math.exp(-z))


def _fit_scaler(vectors: list[list[float]]) -> dict[str, list[float]]:
    dims = len(FEATURE_KEYS)
    means = [0.0] * dims
    stds = [1.0] * dims
    n = max(1, len(vectors))
    for vec in vectors:
        for j in range(dims):
            means[j] += vec[j]
    for j in range(dims):
        means[j] /= n

    for j in range(dims):
        var = sum((vec[j] - means[j]) ** 2 for vec in vectors) / n
        stds[j] = math.sqrt(var) if var > 1e-9 else 1.0
    return {"means": means, "stds": stds}


def _transform_vec(vec: list[float], scaler: dict[str, list[float]]) -> list[float]:
    means = scaler["means"]
    stds = scaler["stds"]
    return [(vec[j] - means[j]) / stds[j] for j in range(len(vec))]


def group_stratified_split(
    rows: list[dict[str, Any]],
    test_ratio: float = 0.25,
    seed: int = 2026,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    rng = random.Random(seed)
    groups: dict[str, list[dict[str, Any]]] = {}
    for r in rows:
        sid = str(r["student_id"]).upper()
        groups.setdefault(sid, []).append(r)

    group_entries = []
    for sid, group_rows in groups.items():
        fail_rate = sum(1 for r in group_rows if r.get("final_subject_result") == "FAIL") / len(group_rows)
        group_entries.append((sid, group_rows, fail_rate, rng.random()))

    group_entries.sort(key=lambda item: (item[2], item[3]))
    target_test_count = max(1, round(len(group_entries) * test_ratio))
    step = max(2, round(len(group_entries) / target_test_count))

    train: list[dict[str, Any]] = []
    test: list[dict[str, Any]] = []
    for idx, (_sid, group_rows, _fr, _r) in enumerate(group_entries):
        if idx % step == 1 and len(test) < len(rows) * 0.4:
            test.extend(group_rows)
        else:
            train.extend(group_rows)

    if not test and len(group_entries) > 1:
        test.extend(group_entries[-1][1])
        train = [r for r in rows if r not in test]

    return train, test


def _train_logistic_regression(
    x_scaled: list[list[float]],
    y: list[int],
) -> tuple[list[float], float]:
    dims = len(FEATURE_KEYS)
    w = [0.0] * dims
    b = 0.0
    pos_count = max(1, sum(y))
    neg_count = max(1, len(y) - pos_count)
    w_pos = len(y) / (2.0 * pos_count)
    w_neg = len(y) / (2.0 * neg_count)
    lr = 0.08
    l2 = 0.01

    for _epoch in range(420):
        grad_w = [0.0] * dims
        grad_b = 0.0
        for i, row in enumerate(x_scaled):
            z = b + sum(w[j] * row[j] for j in range(dims))
            p = _sigmoid(z)
            wt = w_pos if y[i] == 1 else w_neg
            err = (p - y[i]) * wt
            grad_b += err
            for j in range(dims):
                grad_w[j] += err * row[j]
        n = max(1, len(x_scaled))
        b -= lr * (grad_b / n)
        for j in range(dims):
            w[j] -= lr * (grad_w[j] / n + l2 * w[j])

    return w, b


def _train_linear_svm_platt(
    x_scaled: list[list[float]],
    y: list[int],
) -> tuple[list[float], float, float, float]:
    dims = len(FEATURE_KEYS)
    w = [0.0] * dims
    b = 0.0
    pos_count = max(1, sum(y))
    neg_count = max(1, len(y) - pos_count)
    w_pos = len(y) / (2.0 * pos_count)
    w_neg = len(y) / (2.0 * neg_count)
    c_reg = 0.015

    for epoch in range(320):
        eta = 0.05 / (1.0 + epoch * 0.02)
        for i, row in enumerate(x_scaled):
            yi = 1.0 if y[i] == 1 else -1.0
            wt = w_pos if y[i] == 1 else w_neg
            margin = yi * (b + sum(w[j] * row[j] for j in range(dims)))
            if margin < 1.0:
                for j in range(dims):
                    w[j] -= eta * (c_reg * w[j] - wt * yi * row[j])
                b += eta * wt * yi
            else:
                for j in range(dims):
                    w[j] -= eta * (c_reg * w[j])

    scores = [b + sum(w[j] * row[j] for j in range(dims)) for row in x_scaled]
    platt_a = 1.5
    platt_c = 0.0
    for _step in range(180):
        g_a = 0.0
        g_c = 0.0
        for i, s in enumerate(scores):
            p = _sigmoid(platt_a * s + platt_c)
            err = p - y[i]
            g_a += err * s
            g_c += err
        n = max(1, len(scores))
        platt_a -= 0.1 * (g_a / n)
        platt_c -= 0.1 * (g_c / n)

    return w, b, platt_a, platt_c


def _gini(labels: list[int]) -> float:
    if not labels:
        return 0.0
    p1 = sum(labels) / len(labels)
    p0 = 1.0 - p1
    return 1.0 - p1 * p1 - p0 * p0


def _build_tree(
    x: list[list[float]],
    y: list[int],
    indices: list[int],
    depth: int,
    max_depth: int,
    min_leaf: int,
    feature_subset: list[int] | None,
) -> dict[str, Any]:
    labels = [y[i] for i in indices]
    fail_count = sum(labels)
    prob_fail = (fail_count + 0.5) / (len(indices) + 1.0)

    if depth >= max_depth or len(indices) < min_leaf * 2 or fail_count == 0 or fail_count == len(indices):
        return {"leaf": True, "probFail": prob_fail, "samples": len(indices)}

    parent_gini = _gini(labels)
    best_gain = 0.0
    best_feat = -1
    best_thresh = 0.0
    best_left: list[int] = []
    best_right: list[int] = []

    candidate_features = feature_subset if feature_subset is not None else list(range(len(FEATURE_KEYS)))

    for f in candidate_features:
        vals = sorted({x[i][f] for i in indices})
        if len(vals) < 2:
            continue
        max_candidates = min(14, len(vals) - 1)
        step = max(1, (len(vals) - 1) // max_candidates)
        for v_idx in range(0, len(vals) - 1, step):
            thresh = (vals[v_idx] + vals[v_idx + 1]) / 2.0
            left = [i for i in indices if x[i][f] <= thresh]
            right = [i for i in indices if x[i][f] > thresh]
            if len(left) < min_leaf or len(right) < min_leaf:
                continue
            g_left = _gini([y[i] for i in left])
            g_right = _gini([y[i] for i in right])
            weighted_g = (len(left) / len(indices)) * g_left + (len(right) / len(indices)) * g_right
            gain = parent_gini - weighted_g
            if gain > best_gain:
                best_gain = gain
                best_feat = f
                best_thresh = thresh
                best_left = left
                best_right = right

    if best_feat == -1 or best_gain < 1e-4:
        return {"leaf": True, "probFail": prob_fail, "samples": len(indices)}

    return {
        "leaf": False,
        "featureIdx": best_feat,
        "threshold": best_thresh,
        "left": _build_tree(x, y, best_left, depth + 1, max_depth, min_leaf, feature_subset),
        "right": _build_tree(x, y, best_right, depth + 1, max_depth, min_leaf, feature_subset),
    }


def _eval_tree(node: dict[str, Any], vec: list[float]) -> float:
    if node["leaf"]:
        return float(node["probFail"])
    if vec[node["featureIdx"]] <= node["threshold"]:
        return _eval_tree(node["left"], vec)
    return _eval_tree(node["right"], vec)


def _train_random_forest(
    x: list[list[float]],
    y: list[int],
    seed: int,
    num_trees: int = 21,
) -> list[dict[str, Any]]:
    rng = random.Random(seed + 77)
    forest: list[dict[str, Any]] = []
    n = len(x)
    all_dims = list(range(len(FEATURE_KEYS)))

    for _t in range(num_trees):
        boot = [rng.randrange(n) for _ in range(n)]
        shuffled = all_dims[:]
        rng.shuffle(shuffled)
        subset = shuffled[:5]
        forest.append(_build_tree(x, y, boot, 0, 5, 3, subset))

    return forest


def _compute_roc_auc(y_true: list[int], y_probs: list[float]) -> float:
    pairs = sorted(zip(y_probs, y_true), key=lambda p: p[0], reverse=True)
    total_pos = sum(y_true)
    total_neg = len(y_true) - total_pos
    if total_pos == 0 or total_neg == 0:
        return 0.5

    tp = 0
    fp = 0
    prev_fpr = 0.0
    prev_tpr = 0.0
    auc = 0.0

    for _prob, label in pairs:
        if label == 1:
            tp += 1
        else:
            fp += 1
        tpr = tp / total_pos
        fpr = fp / total_neg
        auc += ((fpr - prev_fpr) * (tpr + prev_tpr)) / 2.0
        prev_fpr = fpr
        prev_tpr = tpr

    return max(0.0, min(1.0, round(auc, 4)))


def _evaluate_predictions(
    y_true: list[int],
    y_probs: list[float],
    train_size: int,
    calibrated: bool,
    algorithm_id: str,
) -> dict[str, Any]:
    tp_fail = 0
    fp_fail = 0
    fn_fail = 0
    tn_pass = 0

    for idx, actual in enumerate(y_true):
        pred = 1 if y_probs[idx] >= 0.5 else 0
        if pred == 1 and actual == 1:
            tp_fail += 1
        elif pred == 1 and actual == 0:
            fp_fail += 1
        elif pred == 0 and actual == 1:
            fn_fail += 1
        else:
            tn_pass += 1

    total = max(1, len(y_true))
    accuracy = (tp_fail + tn_pass) / total
    precision_fail = tp_fail / (tp_fail + fp_fail) if (tp_fail + fp_fail) > 0 else 0.0
    recall_fail = tp_fail / (tp_fail + fn_fail) if (tp_fail + fn_fail) > 0 else 0.0
    f1_fail = (
        (2 * precision_fail * recall_fail) / (precision_fail + recall_fail)
        if (precision_fail + recall_fail) > 0
        else 0.0
    )
    roc_auc = _compute_roc_auc(y_true, y_probs)

    limitations = [
        "Trained on institutional/synthetic records; verify performance before cross-campus transfer.",
        "Predictions are advisory early-warning probabilities and do not substitute official university grading.",
    ]
    if not calibrated:
        limitations.append(
            "Tree-based leaf proportions are empirical frequencies and may require Platt scaling for strict probability calibration."
        )
    if len(y_true) < 50:
        limitations.append(
            f"Held-out evaluation split contains {len(y_true)} rows; collect additional labeled semesters to narrow confidence intervals."
        )

    return {
        "accuracy": round(accuracy, 4),
        "precisionFail": round(precision_fail, 4),
        "recallFail": round(recall_fail, 4),
        "f1Fail": round(f1_fail, 4),
        "rocAuc": roc_auc,
        "confusionMatrix": {
            "tpFail": tp_fail,
            "fpFail": fp_fail,
            "fnFail": fn_fail,
            "tnPass": tn_pass,
        },
        "trainSize": train_size,
        "testSize": len(y_true),
        "failRateTest": round(sum(y_true) / total, 4),
        "calibrated": calibrated,
        "limitations": limitations,
        "algorithmId": algorithm_id,
    }


def _score_raw_artifact(artifact: dict[str, Any], raw_vec: list[float]) -> float:
    alg = artifact["algorithmId"]
    if alg == "logistic_regression":
        scaled = _transform_vec(raw_vec, artifact["scaler"])
        w = artifact["weights"]
        z = artifact["bias"] + sum(w[j] * scaled[j] for j in range(len(scaled)))
        return _sigmoid(z)
    if alg == "svm":
        scaled = _transform_vec(raw_vec, artifact["scaler"])
        w = artifact["weights"]
        margin = artifact["bias"] + sum(w[j] * scaled[j] for j in range(len(scaled)))
        return _sigmoid(artifact["plattA"] * margin + artifact["plattC"])
    if alg == "decision_tree":
        return _eval_tree(artifact["tree"], raw_vec)
    # random_forest
    forest = artifact["forest"]
    return sum(_eval_tree(t, raw_vec) for t in forest) / max(1, len(forest))


def train_candidate_model(
    algorithm_id: str,
    dataset_rows: list[dict[str, Any]],
    dataset_name: str,
    version: str,
    seed: int = 2026,
) -> dict[str, Any]:
    labeled = [r for r in dataset_rows if r.get("final_subject_result") in ("PASS", "FAIL")]
    train_rows, test_rows = group_stratified_split(labeled, 0.25, seed)

    x_train = [_to_array(extract_feature_vector(r)) for r in train_rows]
    y_train = [1 if r["final_subject_result"] == "FAIL" else 0 for r in train_rows]
    x_test = [_to_array(extract_feature_vector(r)) for r in test_rows]
    y_test = [1 if r["final_subject_result"] == "FAIL" else 0 for r in test_rows]

    scaler = _fit_scaler(x_train)
    x_train_scaled = [_transform_vec(v, scaler) for v in x_train]

    names = {
        "logistic_regression": "Logistic Regression (Python)",
        "decision_tree": "Decision Tree CART (Python)",
        "random_forest": "Random Forest Ensemble (Python)",
        "svm": "Linear SVM + Platt (Python)",
    }

    artifact: dict[str, Any] = {
        "algorithmId": algorithm_id,
        "algorithmName": names[algorithm_id],
        "version": version,
        "datasetName": dataset_name,
        "scaler": scaler,
        "createdAt": datetime.now(timezone.utc).isoformat(),
    }

    if algorithm_id == "logistic_regression":
        w, b = _train_logistic_regression(x_train_scaled, y_train)
        artifact["weights"] = w
        artifact["bias"] = b
        calibrated = True
    elif algorithm_id == "svm":
        w, b, pa, pc = _train_linear_svm_platt(x_train_scaled, y_train)
        artifact["weights"] = w
        artifact["bias"] = b
        artifact["plattA"] = pa
        artifact["plattC"] = pc
        calibrated = True
    elif algorithm_id == "decision_tree":
        artifact["tree"] = _build_tree(x_train, y_train, list(range(len(x_train))), 0, 4, 4, None)
        calibrated = False
    else:
        artifact["forest"] = _train_random_forest(x_train, y_train, seed, 21)
        calibrated = False

    test_probs = [_score_raw_artifact(artifact, v) for v in x_test]
    metrics = _evaluate_predictions(y_test, test_probs, len(train_rows), calibrated, algorithm_id)
    artifact["metrics"] = metrics

    # Persist real Python pickle model artifact to saved_models/
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    safe_ver = "".join(ch if ch.isalnum() or ch in ("-", "_", ".") else "_" for ch in version)
    pkl_path = MODELS_DIR / f"{safe_ver}_{algorithm_id}.pkl"
    with open(pkl_path, "wb") as fh:
        pickle.dump(artifact, fh)
    artifact["artifactPath"] = str(pkl_path.name)

    return artifact


def explain_feature_impacts(
    fv: dict[str, float],
    scaler: dict[str, list[float]],
) -> list[dict[str, Any]]:
    raw = _to_array(fv)
    impacts: list[dict[str, Any]] = []

    for j, key in enumerate(FEATURE_KEYS):
        val = raw[j]
        mean = scaler["means"][j]
        std = scaler["stds"][j] or 1.0
        z = (val - mean) / std
        is_backlog = key == "previousBacklogs"
        risk_z = z if is_backlog else -z

        if risk_z > 0.35:
            direction = "risk"
        elif risk_z < -0.35:
            direction = "supportive"
        else:
            direction = "neutral"

        if key == "previousBacklogs":
            value_display = f"{int(val)} backlog(s)"
        elif key == "studyHours":
            value_display = f"{val:.1f} hrs/day"
        else:
            value_display = f"{val:.1f}%"

        if key == "previousBacklogs":
            summary = (
                f"Prior backlogs ({int(val)}) increase subject risk compared to cohort average ({mean:.1f})."
                if val > 0
                else "Zero previous backlogs supports strong subject readiness."
            )
        else:
            unit = " hrs/day" if key == "studyHours" else "%"
            comp = "below" if val < mean else "above"
            summary = f"Value ({value_display}) is {comp} training cohort mean ({mean:.1f}{unit})."

        impacts.append(
            {
                "feature": key,
                "label": FEATURE_LABELS[key],
                "valueDisplay": value_display,
                "impactDirection": direction,
                "summary": summary,
                "magnitude": round(min(1.0, abs(risk_z) / 2.2), 3),
                "weight": FEATURE_IMPORTANCE_WEIGHTS[key],
            }
        )

    def sort_key(item: dict[str, Any]) -> tuple[int, float]:
        order = {"risk": 0, "neutral": 1, "supportive": 2}[item["impactDirection"]]
        return (order, -float(item["magnitude"]))

    impacts.sort(key=sort_key)
    return impacts


def predict_subject_outcome(
    artifact: dict[str, Any],
    fv: dict[str, float],
    rules: dict[str, Any],
) -> dict[str, Any]:
    raw_vec = _to_array(fv)
    prob_fail = max(0.01, min(0.99, _score_raw_artifact(artifact, raw_vec)))
    prediction = "FAIL" if prob_fail >= 0.5 else "PASS"
    risk = classify_risk(prob_fail, rules)
    explanations = explain_feature_impacts(fv, artifact["scaler"])

    return {
        "prediction": prediction,
        "failProbability": round(prob_fail, 4),
        "passProbability": round(1.0 - prob_fail, 4),
        "risk": risk,
        "calibrated": bool(artifact["metrics"]["calibrated"]),
        "explanations": explanations,
    }
