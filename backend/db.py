import json
import sqlite3
from typing import Any, Optional

from backend.config import DATA_DIR, DB_PATH
from backend.ml.engine import extract_feature_vector, predict_subject_outcome, train_candidate_model
from backend.ml.sample_dataset import generate_synthetic_college_dataset
from backend.semester_rules import DEFAULT_INSTITUTIONAL_RULES, generate_recommendations
from backend.validation import validate_dataset_rows


def get_connection() -> sqlite3.Connection:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db() -> None:
    conn = get_connection()
    try:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              username TEXT NOT NULL UNIQUE,
              email TEXT NOT NULL UNIQUE,
              name TEXT NOT NULL,
              password_hash TEXT NOT NULL DEFAULT '',
              role TEXT NOT NULL CHECK(role IN ('admin', 'faculty', 'student')),
              active INTEGER NOT NULL DEFAULT 1,
              created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS departments (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              department_name TEXT NOT NULL UNIQUE,
              code TEXT NOT NULL UNIQUE
            );

            CREATE TABLE IF NOT EXISTS semesters (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              semester_number INTEGER NOT NULL,
              academic_year TEXT NOT NULL,
              is_current INTEGER NOT NULL DEFAULT 0,
              UNIQUE(semester_number, academic_year)
            );

            CREATE TABLE IF NOT EXISTS subjects (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              subject_code TEXT NOT NULL UNIQUE,
              subject_name TEXT NOT NULL,
              department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
              semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
              credits INTEGER NOT NULL DEFAULT 4,
              max_internal_marks INTEGER NOT NULL DEFAULT 30,
              max_assignment_marks INTEGER NOT NULL DEFAULT 20,
              max_practical_marks INTEGER NOT NULL DEFAULT 25,
              max_class_test_marks INTEGER NOT NULL DEFAULT 25,
              pass_rule_pct REAL NOT NULL DEFAULT 40,
              is_mandatory_pass INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS students (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
              student_number TEXT NOT NULL UNIQUE,
              name TEXT NOT NULL,
              email TEXT NOT NULL UNIQUE,
              department_id INTEGER NOT NULL REFERENCES departments(id),
              semester_id INTEGER NOT NULL REFERENCES semesters(id),
              previous_semester_percentage REAL NOT NULL DEFAULT 65,
              previous_backlogs INTEGER NOT NULL DEFAULT 0,
              archived INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS faculty (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
              faculty_number TEXT NOT NULL UNIQUE,
              name TEXT NOT NULL,
              email TEXT NOT NULL UNIQUE,
              department_id INTEGER NOT NULL REFERENCES departments(id)
            );

            CREATE TABLE IF NOT EXISTS faculty_subjects (
              faculty_id INTEGER NOT NULL REFERENCES faculty(id) ON DELETE CASCADE,
              subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
              PRIMARY KEY (faculty_id, subject_id)
            );

            CREATE TABLE IF NOT EXISTS enrollments (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
              subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
              semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
              academic_year TEXT NOT NULL,
              UNIQUE(student_id, subject_id, semester_id, academic_year)
            );

            CREATE TABLE IF NOT EXISTS academic_records (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              enrollment_id INTEGER NOT NULL UNIQUE REFERENCES enrollments(id) ON DELETE CASCADE,
              attendance REAL NOT NULL DEFAULT 75,
              internal REAL NOT NULL DEFAULT 18,
              assignment REAL NOT NULL DEFAULT 14,
              practical REAL NOT NULL DEFAULT 18,
              class_test REAL NOT NULL DEFAULT 15,
              study_hours REAL NOT NULL DEFAULT 2.5,
              updated_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS results (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              enrollment_id INTEGER NOT NULL UNIQUE REFERENCES enrollments(id) ON DELETE CASCADE,
              final_marks REAL NOT NULL,
              actual_result TEXT NOT NULL CHECK(actual_result IN ('PASS', 'FAIL')),
              result_date TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS predictions (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
              subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
              enrollment_id INTEGER REFERENCES enrollments(id) ON DELETE SET NULL,
              prediction TEXT NOT NULL CHECK(prediction IN ('PASS', 'FAIL')),
              fail_probability REAL NOT NULL,
              calibrated INTEGER NOT NULL DEFAULT 0,
              risk TEXT NOT NULL CHECK(risk IN ('Low', 'Medium', 'High')),
              model_version TEXT NOT NULL,
              algorithm_name TEXT NOT NULL,
              recommendations_json TEXT NOT NULL,
              explanations_json TEXT NOT NULL,
              predicted_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
              created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS semester_assessments (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
              semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
              status TEXT NOT NULL,
              summary_risk TEXT NOT NULL,
              assessment_json TEXT NOT NULL,
              created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
              created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS prediction_batches (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              uploaded_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
              filename TEXT NOT NULL,
              total_rows INTEGER NOT NULL,
              valid_rows INTEGER NOT NULL,
              invalid_rows INTEGER NOT NULL,
              pass_count INTEGER NOT NULL,
              fail_count INTEGER NOT NULL,
              high_risk_count INTEGER NOT NULL,
              model_version TEXT NOT NULL,
              results_json TEXT NOT NULL,
              created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS datasets (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              name TEXT NOT NULL,
              source_type TEXT NOT NULL,
              row_count INTEGER NOT NULL,
              pass_count INTEGER NOT NULL,
              fail_count INTEGER NOT NULL,
              validation_json TEXT NOT NULL,
              rows_json TEXT NOT NULL,
              uploaded_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
              created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS model_versions (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              algorithm_id TEXT NOT NULL,
              model_name TEXT NOT NULL,
              version TEXT NOT NULL UNIQUE,
              dataset_name TEXT NOT NULL,
              metrics_json TEXT NOT NULL,
              artifact_json TEXT NOT NULL,
              is_active INTEGER NOT NULL DEFAULT 0,
              created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS institutional_rules (
              id INTEGER PRIMARY KEY CHECK (id = 1),
              rules_json TEXT NOT NULL,
              updated_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
            """
        )

        dept_count = conn.execute("SELECT COUNT(*) AS c FROM departments").fetchone()["c"]
        if dept_count == 0:
            _seed_initial_data(conn)
            conn.commit()
    finally:
        conn.close()


def _seed_initial_data(conn: sqlite3.Connection) -> None:
    conn.execute(
        "INSERT INTO institutional_rules (id, rules_json) VALUES (1, ?)",
        (json.dumps(DEFAULT_INSTITUTIONAL_RULES),),
    )

    cse_id = conn.execute(
        "INSERT INTO departments (department_name, code) VALUES (?, ?)",
        ("Computer Science & Engineering", "CSE"),
    ).lastrowid
    it_id = conn.execute(
        "INSERT INTO departments (department_name, code) VALUES (?, ?)",
        ("Information Technology", "IT"),
    ).lastrowid
    ece_id = conn.execute(
        "INSERT INTO departments (department_name, code) VALUES (?, ?)",
        ("Electronics & Communication", "ECE"),
    ).lastrowid

    sem3_id = conn.execute(
        "INSERT INTO semesters (semester_number, academic_year, is_current) VALUES (?, ?, ?)",
        (3, "2025-26", 1),
    ).lastrowid
    sem4_id = conn.execute(
        "INSERT INTO semesters (semester_number, academic_year, is_current) VALUES (?, ?, ?)",
        (4, "2025-26", 0),
    ).lastrowid

    def add_sub(code: str, name: str, dept: int, sem: int, credits: int, mand: int) -> int:
        return int(
            conn.execute(
                """
                INSERT INTO subjects (
                  subject_code, subject_name, department_id, semester_id, credits,
                  max_internal_marks, max_assignment_marks, max_practical_marks, max_class_test_marks,
                  pass_rule_pct, is_mandatory_pass
                ) VALUES (?, ?, ?, ?, ?, 30, 20, 25, 25, 40, ?)
                """,
                (code, name, dept, sem, credits, mand),
            ).lastrowid
        )

    cs301 = add_sub("CS301", "Data Structures & Algorithms", cse_id, sem3_id, 4, 1)
    cs302 = add_sub("CS302", "Operating Systems", cse_id, sem3_id, 4, 1)
    cs303 = add_sub("CS303", "Database Management Systems", cse_id, sem3_id, 4, 0)
    cs304 = add_sub("CS304", "Discrete Mathematics", cse_id, sem3_id, 3, 0)

    it301 = add_sub("IT301", "Computer Networks", it_id, sem3_id, 4, 1)
    it302 = add_sub("IT302", "Web Engineering", it_id, sem3_id, 3, 0)
    it303 = add_sub("IT303", "Software Design", it_id, sem3_id, 4, 0)

    ec301 = add_sub("EC301", "Digital Signal Processing", ece_id, sem3_id, 4, 1)
    ec302 = add_sub("EC302", "Microprocessors", ece_id, sem3_id, 4, 0)
    add_sub("CS401", "Machine Learning Foundations", cse_id, sem4_id, 4, 1)

    conn.execute(
        "INSERT INTO users (username, email, name, password_hash, role, active) VALUES (?, ?, ?, '', ?, 1)",
        ("admin", "admin@college.edu", "Dr. Kavita Nair (Admin)", "admin"),
    )
    fac1_uid = conn.execute(
        "INSERT INTO users (username, email, name, password_hash, role, active) VALUES (?, ?, ?, '', ?, 1)",
        ("faculty", "faculty@college.edu", "Prof. Rajesh Kulkarni", "faculty"),
    ).lastrowid
    fac2_uid = conn.execute(
        "INSERT INTO users (username, email, name, password_hash, role, active) VALUES (?, ?, ?, '', ?, 1)",
        ("faculty_it", "ananya.sen@college.edu", "Prof. Ananya Sen", "faculty"),
    ).lastrowid

    fac1_id = conn.execute(
        "INSERT INTO faculty (user_id, faculty_number, name, email, department_id) VALUES (?, ?, ?, ?, ?)",
        (fac1_uid, "FAC101", "Prof. Rajesh Kulkarni", "faculty@college.edu", cse_id),
    ).lastrowid
    fac2_id = conn.execute(
        "INSERT INTO faculty (user_id, faculty_number, name, email, department_id) VALUES (?, ?, ?, ?, ?)",
        (fac2_uid, "FAC102", "Prof. Ananya Sen", "ananya.sen@college.edu", it_id),
    ).lastrowid

    for sid in (cs301, cs302, cs303, cs304):
        conn.execute("INSERT INTO faculty_subjects (faculty_id, subject_id) VALUES (?, ?)", (fac1_id, sid))
    for sid in (it301, it302, it303, ec301, ec302):
        conn.execute("INSERT INTO faculty_subjects (faculty_id, subject_id) VALUES (?, ?)", (fac2_id, sid))

    student_seeds = [
        ("STU001", "stu001", "Aarav Sharma", "stu001@college.edu", cse_id, 78.5, 0, "strong"),
        ("STU002", "stu002", "Diya Patel", "stu002@college.edu", cse_id, 47.0, 2, "high_risk"),
        ("STU003", "stu003", "Rohan Verma", "stu003@college.edu", cse_id, 61.5, 1, "medium"),
        ("STU004", "stu004", "Meera Iyer", "stu004@college.edu", cse_id, 86.0, 0, "strong"),
        ("STU005", "stu005", "Kabir Mehta", "stu005@college.edu", cse_id, 52.0, 1, "high_risk"),
        ("STU006", "stu006", "Sneha Reddy", "stu006@college.edu", cse_id, 69.0, 0, "medium"),
        ("STU007", "stu007", "Vikram Joshi", "stu007@college.edu", it_id, 81.0, 0, "strong"),
        ("STU008", "stu008", "Anjali Deshmukh", "stu008@college.edu", it_id, 49.5, 2, "high_risk"),
        ("STU009", "stu009", "Arjun Nair", "stu009@college.edu", it_id, 66.0, 0, "medium"),
        ("STU010", "stu010", "Neha Gupta", "stu010@college.edu", ece_id, 74.5, 0, "strong"),
        ("STU011", "stu011", "Siddharth Rao", "stu011@college.edu", ece_id, 44.0, 3, "high_risk"),
        ("STU012", "stu012", "Pooja Krishnan", "stu012@college.edu", ece_id, 64.0, 1, "medium"),
    ]

    dept_subjects = {
        cse_id: [cs301, cs302, cs303, cs304],
        it_id: [it301, it302, it303],
        ece_id: [ec301, ec302],
    }
    created_enrollments: list[dict[str, Any]] = []

    for s_idx, (num, uname, name, email, dept, prev_pct, backlogs, profile) in enumerate(student_seeds):
        u_id = conn.execute(
            "INSERT INTO users (username, email, name, password_hash, role, active) VALUES (?, ?, ?, '', 'student', 1)",
            (uname, email, name),
        ).lastrowid
        stu_id = conn.execute(
            """
            INSERT INTO students (
              user_id, student_number, name, email, department_id, semester_id,
              previous_semester_percentage, previous_backlogs, archived
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
            """,
            (u_id, num, name, email, dept, sem3_id, prev_pct, backlogs),
        ).lastrowid

        for sub_offset, sub_id in enumerate(dept_subjects[dept]):
            enr_id = conn.execute(
                "INSERT INTO enrollments (student_id, subject_id, semester_id, academic_year) VALUES (?, ?, ?, '2025-26')",
                (stu_id, sub_id, sem3_id),
            ).lastrowid
            if profile == "high_risk":
                att = 52 + ((s_idx + sub_offset) % 4) * 4
                intr = 9 + ((s_idx + sub_offset) % 3) * 2
                assign = 7 + ((s_idx + sub_offset) % 3)
                prac = 10 + ((s_idx + sub_offset) % 3) * 2
                ct = 8 + ((s_idx + sub_offset) % 3) * 2
                hours = 1.1
            elif profile == "medium":
                att = 70 + ((s_idx + sub_offset) % 4) * 3
                intr = 15 + ((s_idx + sub_offset) % 4)
                assign = 11 + ((s_idx + sub_offset) % 3)
                prac = 15 + ((s_idx + sub_offset) % 3)
                ct = 13 + ((s_idx + sub_offset) % 4)
                hours = 2.1
            else:
                att = 86 + ((s_idx + sub_offset) % 4) * 3
                intr = 24 + ((s_idx + sub_offset) % 4)
                assign = 17 + ((s_idx + sub_offset) % 3)
                prac = 21 + ((s_idx + sub_offset) % 3)
                ct = 20 + ((s_idx + sub_offset) % 4)
                hours = 3.8

            conn.execute(
                """
                INSERT INTO academic_records (enrollment_id, attendance, internal, assignment, practical, class_test, study_hours)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (enr_id, att, intr, assign, prac, ct, hours),
            )
            created_enrollments.append(
                {
                    "enrollmentId": enr_id,
                    "studentId": stu_id,
                    "subjectId": sub_id,
                    "attendance": att,
                    "internal": intr,
                    "assignment": assign,
                    "practical": prac,
                    "classTest": ct,
                    "prevPct": prev_pct,
                    "backlogs": backlogs,
                    "studyHours": hours,
                }
            )

    # Seed dataset & train 4 Python ML candidates
    dataset_rows = generate_synthetic_college_dataset(2026)
    validation = validate_dataset_rows(dataset_rows, require_target_label=True)
    pass_count = sum(1 for r in dataset_rows if r["final_subject_result"] == "PASS")
    fail_count = len(dataset_rows) - pass_count

    conn.execute(
        """
        INSERT INTO datasets (name, source_type, row_count, pass_count, fail_count, validation_json, rows_json)
        VALUES (?, 'synthetic', ?, ?, ?, ?, ?)
        """,
        (
            "Synthetic College Benchmark (Sem 3)",
            len(dataset_rows),
            pass_count,
            fail_count,
            json.dumps(validation),
            json.dumps(dataset_rows),
        ),
    )

    candidates = ["logistic_regression", "decision_tree", "random_forest", "svm"]
    artifacts = [
        train_candidate_model(
            alg,
            dataset_rows,
            dataset_name="Synthetic College Benchmark (Sem 3)",
            version=f"py-v1.0.{idx}-{alg[:2]}",
            seed=2026,
        )
        for idx, alg in enumerate(candidates)
    ]

    best_idx = 0
    best_score = -1.0
    for idx, art in enumerate(artifacts):
        m = art["metrics"]
        cal_bonus = 0.06 if m["calibrated"] else (0.04 if art["algorithmId"] == "random_forest" else 0.0)
        composite = m["recallFail"] * 0.45 + m["f1Fail"] * 0.35 + m["rocAuc"] * 0.20 + cal_bonus
        if composite > best_score:
            best_score = composite
            best_idx = idx

    for idx, art in enumerate(artifacts):
        conn.execute(
            """
            INSERT INTO model_versions (algorithm_id, model_name, version, dataset_name, metrics_json, artifact_json, is_active)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                art["algorithmId"],
                art["algorithmName"],
                art["version"],
                art["datasetName"],
                json.dumps(art["metrics"]),
                json.dumps(art),
                1 if idx == best_idx else 0,
            ),
        )

    active_art = artifacts[best_idx]
    for enr in created_enrollments:
        fv = extract_feature_vector(
            {
                "attendance": enr["attendance"],
                "internalMarks": enr["internal"],
                "assignmentMarks": enr["assignment"],
                "practicalMarks": enr["practical"],
                "classTestMarks": enr["classTest"],
                "previousSemesterPercentage": enr["prevPct"],
                "previousBacklogs": enr["backlogs"],
                "studyHours": enr["studyHours"],
            }
        )
        out = predict_subject_outcome(active_art, fv, DEFAULT_INSTITUTIONAL_RULES)
        recs = generate_recommendations(fv, out["prediction"], out["risk"], DEFAULT_INSTITUTIONAL_RULES, 1)
        conn.execute(
            """
            INSERT INTO predictions (
              student_id, subject_id, enrollment_id, prediction, fail_probability, calibrated,
              risk, model_version, algorithm_name, recommendations_json, explanations_json, predicted_by_user_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                enr["studentId"],
                enr["subjectId"],
                enr["enrollmentId"],
                out["prediction"],
                out["failProbability"],
                1 if out["calibrated"] else 0,
                out["risk"],
                active_art["version"],
                active_art["algorithmName"],
                json.dumps(recs),
                json.dumps(out["explanations"]),
                fac1_uid,
            ),
        )


def get_auth_user_by_id(conn: sqlite3.Connection, user_id: int) -> Optional[dict[str, Any]]:
    row = conn.execute(
        "SELECT id, username, email, name, role, active FROM users WHERE id = ?",
        (user_id,),
    ).fetchone()
    if not row:
        return None

    student_id = None
    student_number = None
    faculty_id = None
    faculty_number = None
    department_id = None
    department_name = None

    if row["role"] == "student":
        st = conn.execute(
            """
            SELECT s.id, s.student_number, s.department_id, d.department_name
            FROM students s JOIN departments d ON d.id = s.department_id
            WHERE s.user_id = ?
            """,
            (row["id"],),
        ).fetchone()
        if st:
            student_id = st["id"]
            student_number = st["student_number"]
            department_id = st["department_id"]
            department_name = st["department_name"]
    elif row["role"] == "faculty":
        fac = conn.execute(
            """
            SELECT f.id, f.faculty_number, f.department_id, d.department_name
            FROM faculty f JOIN departments d ON d.id = f.department_id
            WHERE f.user_id = ?
            """,
            (row["id"],),
        ).fetchone()
        if fac:
            faculty_id = fac["id"]
            faculty_number = fac["faculty_number"]
            department_id = fac["department_id"]
            department_name = fac["department_name"]

    return {
        "id": row["id"],
        "username": row["username"],
        "email": row["email"],
        "name": row["name"],
        "role": row["role"],
        "active": row["active"] == 1,
        "studentId": student_id,
        "studentNumber": student_number,
        "facultyId": faculty_id,
        "facultyNumber": faculty_number,
        "departmentId": department_id,
        "departmentName": department_name,
    }


def get_institutional_rules(conn: sqlite3.Connection) -> dict[str, Any]:
    row = conn.execute("SELECT rules_json FROM institutional_rules WHERE id = 1").fetchone()
    if not row:
        return dict(DEFAULT_INSTITUTIONAL_RULES)
    try:
        merged = dict(DEFAULT_INSTITUTIONAL_RULES)
        merged.update(json.loads(row["rules_json"]))
        return merged
    except Exception:
        return dict(DEFAULT_INSTITUTIONAL_RULES)


def get_active_model_artifact(conn: sqlite3.Connection) -> dict[str, Any]:
    row = conn.execute(
        "SELECT artifact_json FROM model_versions WHERE is_active = 1 ORDER BY id DESC LIMIT 1"
    ).fetchone()
    if not row:
        raise RuntimeError("No active ML model version is registered.")
    return json.loads(row["artifact_json"])
