import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from backend.auth import hash_password, sign_auth_token, verify_auth_token, verify_password
import backend.ml.engine as ml_engine
from backend.ml.engine import (
    extract_feature_vector,
    group_stratified_split,
    predict_subject_outcome,
    train_candidate_model,
)
from backend.ml.sample_dataset import generate_synthetic_college_dataset
from backend.semester_rules import DEFAULT_INSTITUTIONAL_RULES, evaluate_semester_outcome
from backend.validation import (
    parse_spreadsheet_bytes,
    rows_to_xlsx_bytes,
    strip_leakage_fields,
    validate_dataset_rows,
)


class TestPythonBackend(unittest.TestCase):
    def test_dataset_validation_and_leakage_stripping(self) -> None:
        raw = [
            {
                "student_id": "STU1",
                "department": "CSE",
                "semester": 3,
                "subject_code": "CS301",
                "attendance": 88,
                "internal_marks": 24,
                "assignment_marks": 17,
                "practical_marks": 22,
                "class_test_marks": 20,
                "previous_semester_percentage": 76,
                "previous_backlogs": 0,
                "final_subject_marks": 84,
                "final_subject_result": "PASS",
            },
            {
                "student_id": "STU2",
                "department": "CSE",
                "semester": 3,
                "subject_code": "CS301",
                "attendance": 125,  # invalid > 100
                "internal_marks": 15,
                "assignment_marks": 10,
                "practical_marks": 15,
                "class_test_marks": 12,
                "previous_semester_percentage": 55,
                "previous_backlogs": 1,
            },
        ]
        report = validate_dataset_rows(raw, require_target_label=False)
        self.assertEqual(report["validRowsCount"], 1)
        self.assertEqual(report["invalidRowsCount"], 1)
        self.assertIn("final_subject_marks", report["leakageColumnsDetected"])
        self.assertIn("final_subject_result", report["leakageColumnsDetected"])

        stripped = strip_leakage_fields(report["validRows"][0])
        self.assertNotIn("final_subject_marks", stripped)
        self.assertNotIn("final_subject_result", stripped)

    def test_group_split_has_zero_student_leakage(self) -> None:
        rows = generate_synthetic_college_dataset(2026)
        train, test = group_stratified_split(rows, 0.25, 2026)
        train_ids = {r["student_id"] for r in train}
        test_ids = {r["student_id"] for r in test}
        overlap = train_ids.intersection(test_ids)
        self.assertEqual(len(overlap), 0)
        self.assertGreater(len(train), 80)
        self.assertGreater(len(test), 20)

    def test_all_python_ml_classifiers_train_and_predict(self) -> None:
        rows = generate_synthetic_college_dataset(2026)
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(ml_engine, "MODELS_DIR", Path(tmpdir)):
                for alg in ("logistic_regression", "decision_tree", "random_forest", "svm"):
                    art = train_candidate_model(alg, rows, "Test Dataset", f"test-{alg[:2]}", 2026)
                    self.assertGreaterEqual(art["metrics"]["accuracy"], 0.7)
                    self.assertGreaterEqual(art["metrics"]["recallFail"], 0.5)
                    self.assertGreaterEqual(art["metrics"]["rocAuc"], 0.7)

            high_risk_fv = extract_feature_vector(
                {
                    "attendance": 48,
                    "internalMarks": 8,
                    "assignmentMarks": 6,
                    "practicalMarks": 9,
                    "classTestMarks": 7,
                    "previousSemesterPercentage": 45,
                    "previousBacklogs": 2,
                    "studyHours": 1.0,
                }
            )
            out = predict_subject_outcome(art, high_risk_fv, DEFAULT_INSTITUTIONAL_RULES)
            self.assertEqual(out["prediction"], "FAIL")
            self.assertEqual(out["risk"], "High")

            strong_fv = extract_feature_vector(
                {
                    "attendance": 92,
                    "internalMarks": 27,
                    "assignmentMarks": 18,
                    "practicalMarks": 23,
                    "classTestMarks": 22,
                    "previousSemesterPercentage": 84,
                    "previousBacklogs": 0,
                    "studyHours": 4.0,
                }
            )
            out_strong = predict_subject_outcome(art, strong_fv, DEFAULT_INSTITUTIONAL_RULES)
            self.assertEqual(out_strong["prediction"], "PASS")
            self.assertEqual(out_strong["risk"], "Low")

    def test_semester_credit_and_mandatory_pass_rules(self) -> None:
        assessment = evaluate_semester_outcome(
            1,
            "STU001",
            "Test Student",
            "CSE",
            1,
            3,
            "2025-26",
            [
                {
                    "subjectId": 1,
                    "subjectCode": "CS301",
                    "subjectName": "DSA",
                    "credits": 4,
                    "isMandatoryPass": True,
                    "prediction": "FAIL",
                    "failProbability": 0.72,
                    "risk": "High",
                    "modelVersion": "v1",
                },
                {
                    "subjectId": 2,
                    "subjectCode": "CS302",
                    "subjectName": "OS",
                    "credits": 4,
                    "isMandatoryPass": True,
                    "prediction": "PASS",
                    "failProbability": 0.14,
                    "risk": "Low",
                    "modelVersion": "v1",
                },
                {
                    "subjectId": 3,
                    "subjectCode": "CS303",
                    "subjectName": "DBMS",
                    "credits": 4,
                    "isMandatoryPass": False,
                    "prediction": "PASS",
                    "failProbability": 0.18,
                    "risk": "Low",
                    "modelVersion": "v1",
                },
            ],
            DEFAULT_INSTITUTIONAL_RULES,
        )
        self.assertEqual(assessment["status"], "PROGRESSION WITH BACKLOGS")
        self.assertEqual(assessment["mandatoryFailures"], ["CS301"])
        self.assertEqual(assessment["earnedCreditsEstimate"], 8)

    def test_auth_scrypt_token_and_xlsx_roundtrip(self) -> None:
        h = hash_password("Secret123!")
        self.assertTrue(verify_password("Secret123!", h))
        self.assertFalse(verify_password("WrongPass!", h))

        token = sign_auth_token(42, "admin")
        decoded = verify_auth_token(token)
        self.assertIsNotNone(decoded)
        self.assertEqual(decoded["uid"], 42)
        self.assertEqual(decoded["role"], "admin")

        sample = [
            {"student_id": "STU01", "department": "CSE", "attendance": 91},
            {"student_id": "STU02", "department": "IT", "attendance": 64},
        ]
        xlsx_bytes = rows_to_xlsx_bytes(sample, "Report")
        parsed = parse_spreadsheet_bytes("report.xlsx", xlsx_bytes)
        self.assertEqual(len(parsed), 2)
        self.assertEqual(parsed[0]["student_id"], "STU01")
        self.assertEqual(parsed[1]["attendance"], "64")


if __name__ == "__main__":
    unittest.main()
