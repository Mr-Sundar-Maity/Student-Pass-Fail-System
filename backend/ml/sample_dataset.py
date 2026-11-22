import random
from typing import Any


def generate_synthetic_college_dataset(seed: int = 2026) -> list[dict[str, Any]]:
    rng = random.Random(seed)
    departments = [
        {"code": "CSE", "subjects": ["CS301", "CS302", "CS303", "CS304"]},
        {"code": "IT", "subjects": ["IT301", "IT302", "IT303"]},
        {"code": "ECE", "subjects": ["EC301", "EC302"]},
    ]

    rows: list[dict[str, Any]] = []
    row_idx = 1

    # 55 synthetic students across 2–3 subjects each (~160 labeled rows)
    for s in range(1, 56):
        dept = departments[s % len(departments)]
        student_id = f"SYN{(100 + s):03d}"
        base_ability = 0.18 + rng.random() * 0.78
        prev_pct = max(35.0, min(95.0, round(base_ability * 92 + (rng.random() - 0.5) * 14, 1)))
        prev_backlogs = (
            3
            if base_ability < 0.34
            else (2 if base_ability < 0.48 else (1 if base_ability < 0.62 and rng.random() < 0.5 else 0))
        )
        study_hours = max(0.5, min(7.0, round(0.7 + base_ability * 3.8 + (rng.random() - 0.5) * 1.1, 1)))

        subject_count = min(len(dept["subjects"]), 3)
        for sub_i in range(subject_count):
            sub_code = dept["subjects"][sub_i]
            sub_noise = (rng.random() - 0.5) * 0.22
            perf = max(0.05, min(0.98, base_ability + sub_noise))

            attendance = round(max(36.0, min(99.0, 42.0 + perf * 55.0 + (rng.random() - 0.5) * 12.0)))
            internal_marks = round(max(3.0, min(30.0, perf * 27.0 + (rng.random() - 0.5) * 5.0)))
            assignment_marks = round(max(2.0, min(20.0, perf * 18.0 + (rng.random() - 0.5) * 4.0)))
            practical_marks = round(max(4.0, min(25.0, perf * 23.0 + (rng.random() - 0.5) * 4.0)))
            class_test_marks = round(max(2.0, min(25.0, perf * 22.0 + (rng.random() - 0.5) * 5.0)))

            latent = (
                0.28 * attendance
                + 0.25 * ((internal_marks / 30.0) * 100.0)
                + 0.14 * ((assignment_marks / 20.0) * 100.0)
                + 0.14 * ((practical_marks / 25.0) * 100.0)
                + 0.14 * ((class_test_marks / 25.0) * 100.0)
                + 0.08 * prev_pct
                - 3.8 * prev_backlogs
                + 2.0 * study_hours
                + (rng.random() - 0.5) * 9.0
            )
            final_score = round(max(12.0, min(98.0, latent)))
            passed = attendance >= 68 and final_score >= 53

            rows.append(
                {
                    "rowIndex": row_idx,
                    "student_id": student_id,
                    "department": dept["code"],
                    "semester": 3,
                    "academic_year": "2024-25",
                    "subject_code": sub_code,
                    "attendance": attendance,
                    "internal_marks": internal_marks,
                    "assignment_marks": assignment_marks,
                    "practical_marks": practical_marks,
                    "class_test_marks": class_test_marks,
                    "previous_semester_percentage": prev_pct,
                    "previous_backlogs": prev_backlogs,
                    "study_hours": study_hours,
                    "final_subject_marks": final_score,
                    "final_subject_result": "PASS" if passed else "FAIL",
                }
            )
            row_idx += 1

    return rows
