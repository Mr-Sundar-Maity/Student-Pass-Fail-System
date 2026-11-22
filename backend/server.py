import email.parser
import email.policy
import json
import sqlite3
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Optional
from urllib.parse import parse_qs, urlparse

from backend.auth import (
    hash_password,
    sign_auth_token,
    verify_auth_token,
    verify_env_admin_passcode,
    verify_password,
)
from backend.config import get_env_admin_passcode
from backend.db import (
    get_active_model_artifact,
    get_auth_user_by_id,
    get_connection,
    get_institutional_rules,
    init_db,
)
from backend.ml.engine import extract_feature_vector, predict_subject_outcome, train_candidate_model
from backend.semester_rules import evaluate_semester_outcome, generate_recommendations
from backend.validation import (
    parse_spreadsheet_bytes,
    rows_to_csv_bytes,
    rows_to_xlsx_bytes,
    strip_leakage_fields,
    validate_academic_entry,
    validate_dataset_rows,
)

MAX_UPLOAD_BYTES = 5 * 1024 * 1024
MAX_JSON_BYTES = 6 * 1024 * 1024


def _rows_to_dicts(rows: list[sqlite3.Row]) -> list[dict[str, Any]]:
    return [{k: row[k] for k in row.keys()} for row in rows]


def _get_faculty_subject_ids(conn: sqlite3.Connection, faculty_id: int) -> list[int]:
    rows = conn.execute(
        "SELECT subject_id FROM faculty_subjects WHERE faculty_id = ?",
        (faculty_id,),
    ).fetchall()
    return [int(r["subject_id"]) for r in rows]


class ApiHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format: str, *args: Any) -> None:
        # Quiet clean request logging without leaking tokens/secrets
        pass

    def _send_cors_headers(self) -> None:
        # Allow Firebase hosting and localhost for CORS
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Access-Control-Max-Age", "86400")

    def _send_json(self, status: int, payload: Any) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self._send_cors_headers()
        self.end_headers()
        self.wfile.write(body)

    def _send_binary(
        self,
        status: int,
        content_type: str,
        body: bytes,
        filename: Optional[str] = None,
    ) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        if filename:
            self.send_header("Content-Disposition", f'attachment; filename="{filename}"')
        self.send_header("Content-Length", str(len(body)))
        self._send_cors_headers()
        self.end_headers()
        self.wfile.write(body)

    def _read_body(self, limit: int = MAX_JSON_BYTES) -> bytes:
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length > limit:
            raise ValueError(f"Request payload exceeds {limit // (1024 * 1024)} MB limit.")
        if length <= 0:
            return b""
        return self.rfile.read(length)

    def _read_json(self) -> dict[str, Any]:
        raw = self._read_body(MAX_JSON_BYTES)
        if not raw:
            return {}
        return json.loads(raw.decode("utf-8"))

    def _parse_multipart(self) -> tuple[dict[str, str], Optional[tuple[str, bytes]]]:
        ctype = self.headers.get("Content-Type", "")
        if "multipart/form-data" not in ctype:
            raise ValueError("Expected multipart/form-data upload.")
        body = self._read_body(MAX_UPLOAD_BYTES + 128 * 1024)
        raw_msg = (
            f"Content-Type: {ctype}\r\nMIME-Version: 1.0\r\n\r\n".encode("latin-1")
            + body
        )
        msg = email.parser.BytesParser(policy=email.policy.default).parsebytes(raw_msg)
        fields: dict[str, str] = {}
        uploaded_file: Optional[tuple[str, bytes]] = None
        for part in msg.iter_parts():
            name = part.get_param("name", header="content-disposition")
            if not name:
                continue
            filename = part.get_filename()
            payload = part.get_payload(decode=True) or b""
            if filename is not None:
                if len(payload) > MAX_UPLOAD_BYTES:
                    raise ValueError("Uploaded file exceeds the 5 MB limit.")
                uploaded_file = (filename, payload)
            else:
                fields[str(name)] = payload.decode("utf-8", errors="replace")
        return fields, uploaded_file

    def _require_auth(self, conn: sqlite3.Connection) -> Optional[dict[str, Any]]:
        auth_header = self.headers.get("Authorization", "")
        if not auth_header.startswith("Bearer "):
            self._send_json(401, {"error": "Authentication required."})
            return None
        token = auth_header[7:].strip()
        payload = verify_auth_token(token)
        if not payload:
            self._send_json(401, {"error": "Invalid or expired session token."})
            return None
        user = get_auth_user_by_id(conn, int(payload["uid"]))
        if not user or not user["active"]:
            self._send_json(401, {"error": "Account is inactive or unavailable."})
            return None
        return user

    def _require_role(self, user: dict[str, Any], *roles: str) -> bool:
        if user["role"] not in roles:
            self._send_json(403, {"error": "You do not have permission to perform this action."})
            return False
        return True

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        qs = parse_qs(parsed.query)

        if path == "/api/health":
            self._send_json(200, {"ok": True, "runtime": "python-3.11"})
            return

        conn = get_connection()
        try:
            if path == "/api/auth/status":
                row = conn.execute(
                    "SELECT password_hash FROM users WHERE role = 'admin' LIMIT 1"
                ).fetchone()
                initialized = bool(row and len(row["password_hash"]) > 0)
                has_env = bool(get_env_admin_passcode())
                self._send_json(200, {"initialized": initialized, "hasEnvAdminPasscode": has_env})
                return

            user = self._require_auth(conn)
            if not user:
                return

            if path == "/api/auth/me":
                self._send_json(200, {"user": user})
                return

            if path == "/api/dashboard":
                self._handle_dashboard(conn, user)
                return

            if path == "/api/departments":
                rows = _rows_to_dicts(
                    conn.execute(
                        "SELECT id, department_name AS name, code FROM departments ORDER BY code"
                    ).fetchall()
                )
                self._send_json(200, {"departments": rows})
                return

            if path == "/api/semesters":
                rows = _rows_to_dicts(
                    conn.execute(
                        "SELECT id, semester_number AS semesterNumber, academic_year AS academicYear, is_current AS isCurrent FROM semesters ORDER BY semester_number"
                    ).fetchall()
                )
                for r in rows:
                    r["isCurrent"] = r["isCurrent"] == 1
                self._send_json(200, {"semesters": rows})
                return

            if path == "/api/subjects":
                rows = _rows_to_dicts(
                    conn.execute(
                        """
                        SELECT sub.id, sub.subject_code AS subjectCode, sub.subject_name AS subjectName,
                               sub.department_id AS departmentId, d.code AS departmentCode, d.department_name AS departmentName,
                               sub.semester_id AS semesterId, sem.semester_number AS semesterNumber,
                               sub.credits, sub.max_internal_marks AS maxInternalMarks,
                               sub.max_assignment_marks AS maxAssignmentMarks, sub.max_practical_marks AS maxPracticalMarks,
                               sub.max_class_test_marks AS maxClassTestMarks, sub.pass_rule_pct AS passRulePct,
                               sub.is_mandatory_pass AS isMandatoryPass
                        FROM subjects sub
                        JOIN departments d ON d.id = sub.department_id
                        JOIN semesters sem ON sem.id = sub.semester_id
                        ORDER BY sub.subject_code
                        """
                    ).fetchall()
                )
                for r in rows:
                    r["isMandatoryPass"] = r["isMandatoryPass"] == 1
                if user["role"] == "faculty" and user["facultyId"]:
                    allowed = set(_get_faculty_subject_ids(conn, user["facultyId"]))
                    rows = [r for r in rows if int(r["id"]) in allowed]
                self._send_json(200, {"subjects": rows})
                return

            if path == "/api/students":
                if not self._require_role(user, "admin", "faculty"):
                    return
                include_archived = qs.get("archived", ["0"])[0] == "1"
                rows = _rows_to_dicts(
                    conn.execute(
                        """
                        SELECT s.id, s.user_id AS userId, s.student_number AS studentNumber, s.name, s.email,
                               s.department_id AS departmentId, d.code AS departmentCode, d.department_name AS departmentName,
                               s.semester_id AS semesterId, sem.semester_number AS semesterNumber, sem.academic_year AS academicYear,
                               s.previous_semester_percentage AS previousSemesterPercentage,
                               s.previous_backlogs AS previousBacklogs, s.archived
                        FROM students s
                        JOIN departments d ON d.id = s.department_id
                        JOIN semesters sem ON sem.id = s.semester_id
                        WHERE (? = 1 OR s.archived = 0)
                        ORDER BY s.student_number
                        """,
                        (1 if include_archived else 0,),
                    ).fetchall()
                )
                for r in rows:
                    r["archived"] = r["archived"] == 1
                if user["role"] == "faculty" and user["facultyId"]:
                    allowed_subs = _get_faculty_subject_ids(conn, user["facultyId"])
                    if not allowed_subs:
                        rows = []
                    else:
                        ph = ",".join("?" for _ in allowed_subs)
                        enrolled_ids = {
                            int(e["student_id"])
                            for e in conn.execute(
                                f"SELECT DISTINCT student_id FROM enrollments WHERE subject_id IN ({ph})",
                                allowed_subs,
                            ).fetchall()
                        }
                        rows = [r for r in rows if int(r["id"]) in enrolled_ids]
                self._send_json(200, {"students": rows})
                return

            if path == "/api/faculty":
                if not self._require_role(user, "admin"):
                    return
                rows = _rows_to_dicts(
                    conn.execute(
                        """
                        SELECT f.id, f.user_id AS userId, f.faculty_number AS facultyNumber, f.name, f.email,
                               f.department_id AS departmentId, d.department_name AS departmentName, d.code AS departmentCode
                        FROM faculty f
                        JOIN departments d ON d.id = f.department_id
                        ORDER BY f.faculty_number
                        """
                    ).fetchall()
                )
                for r in rows:
                    r["assignedSubjectIds"] = _get_faculty_subject_ids(conn, int(r["id"]))
                self._send_json(200, {"faculty": rows})
                return

            if path == "/api/academic-records":
                self._handle_get_academic_records(conn, user, qs)
                return

            if path == "/api/predictions/batches":
                if not self._require_role(user, "admin", "faculty"):
                    return
                rows = _rows_to_dicts(
                    conn.execute(
                        """
                        SELECT pb.id, pb.filename, u.name AS uploadedByName, pb.total_rows AS totalRows,
                               pb.valid_rows AS validRows, pb.invalid_rows AS invalidRows,
                               pb.pass_count AS passCount, pb.fail_count AS failCount, pb.high_risk_count AS highRiskCount,
                               pb.model_version AS modelVersion, pb.results_json AS resultsJson, pb.created_at AS createdAt
                        FROM prediction_batches pb
                        LEFT JOIN users u ON u.id = pb.uploaded_by_user_id
                        ORDER BY pb.id DESC
                        """
                    ).fetchall()
                )
                for r in rows:
                    r["results"] = json.loads(r.get("resultsJson") or "[]")
                self._send_json(200, {"batches": rows})
                return

            if path == "/api/predictions/history":
                self._handle_get_history(conn, user, qs)
                return

            if path == "/api/datasets":
                if not self._require_role(user, "admin", "faculty"):
                    return
                rows = _rows_to_dicts(
                    conn.execute(
                        """
                        SELECT d.id, d.name, d.source_type AS sourceType, d.row_count AS rowCount,
                               d.pass_count AS passCount, d.fail_count AS failCount,
                               d.validation_json AS validationJson, d.created_at AS createdAt
                        FROM datasets d
                        ORDER BY d.id DESC
                        """
                    ).fetchall()
                )
                datasets = []
                for r in rows:
                    val = json.loads(r.get("validationJson") or "{}")
                    datasets.append(
                        {
                            "id": r["id"],
                            "name": r["name"],
                            "sourceType": r["sourceType"],
                            "rowCount": r["rowCount"],
                            "passCount": r["passCount"],
                            "failCount": r["failCount"],
                            "leakageColumnsDetected": val.get("leakageColumnsDetected", []),
                            "duplicateKeysCount": val.get("duplicateKeysCount", 0),
                            "invalidRowsCount": val.get("invalidRowsCount", 0),
                            "createdAt": r["createdAt"],
                        }
                    )
                self._send_json(200, {"datasets": datasets})
                return

            if path == "/api/models":
                if not self._require_role(user, "admin", "faculty"):
                    return
                rows = _rows_to_dicts(
                    conn.execute(
                        """
                        SELECT id, algorithm_id AS algorithmId, model_name AS modelName, version,
                               dataset_name AS datasetName, metrics_json AS metricsJson,
                               artifact_json AS artifactJson, is_active AS isActive, created_at AS createdAt
                        FROM model_versions
                        ORDER BY id DESC
                        """
                    ).fetchall()
                )
                models = []
                for r in rows:
                    art = json.loads(r.get("artifactJson") or "{}")
                    models.append(
                        {
                            "id": r["id"],
                            "algorithmId": r["algorithmId"],
                            "modelName": r["modelName"],
                            "version": r["version"],
                            "datasetName": r["datasetName"],
                            "metrics": json.loads(r["metricsJson"]),
                            "artifactPath": art.get("artifactPath"),
                            "isActive": r["isActive"] == 1,
                            "createdAt": r["createdAt"],
                        }
                    )
                self._send_json(200, {"models": models})
                return

            if path == "/api/rules":
                self._send_json(200, {"rules": get_institutional_rules(conn)})
                return

            if path == "/api/reports/export":
                self._handle_export_report(conn, user, qs)
                return

            if path == "/api/templates/bulk-sample":
                sample_rows = [
                    {
                        "student_id": "STU101",
                        "department": "CSE",
                        "semester": 3,
                        "academic_year": "2025-26",
                        "subject_code": "CS301",
                        "attendance": 89,
                        "internal_marks": 25,
                        "assignment_marks": 17,
                        "practical_marks": 22,
                        "class_test_marks": 21,
                        "previous_semester_percentage": 77.5,
                        "previous_backlogs": 0,
                        "study_hours": 3.5,
                    },
                    {
                        "student_id": "STU102",
                        "department": "CSE",
                        "semester": 3,
                        "academic_year": "2025-26",
                        "subject_code": "CS302",
                        "attendance": 54,
                        "internal_marks": 9,
                        "assignment_marks": 7,
                        "practical_marks": 11,
                        "class_test_marks": 8,
                        "previous_semester_percentage": 46.0,
                        "previous_backlogs": 2,
                        "study_hours": 1.0,
                    },
                    {
                        "student_id": "STU103",
                        "department": "IT",
                        "semester": 3,
                        "academic_year": "2025-26",
                        "subject_code": "IT301",
                        "attendance": 72,
                        "internal_marks": 16,
                        "assignment_marks": 12,
                        "practical_marks": 16,
                        "class_test_marks": 14,
                        "previous_semester_percentage": 62.0,
                        "previous_backlogs": 1,
                        "study_hours": 2.2,
                    },
                    {
                        "student_id": "STU104",
                        "department": "CSE",
                        "semester": 3,
                        "academic_year": "2025-26",
                        "subject_code": "CS301",
                        "attendance": 115,
                        "internal_marks": 20,
                        "assignment_marks": 15,
                        "practical_marks": 18,
                        "class_test_marks": 15,
                        "previous_semester_percentage": 70.0,
                        "previous_backlogs": 0,
                        "study_hours": 2.5,
                    },
                ]
                self._send_binary(
                    200,
                    "text/csv; charset=utf-8",
                    rows_to_csv_bytes(sample_rows),
                    "bulk_prediction_sample.csv",
                )
                return

            self._send_json(404, {"error": "API endpoint not found."})
        except ValueError as err:
            self._send_json(400, {"error": str(err)})
        except Exception as err:
            self._send_json(500, {"error": str(err) or "Internal server error."})
        finally:
            conn.close()

    def do_OPTIONS(self) -> None:
        # Handle CORS preflight requests
        self.send_response(200)
        self._send_cors_headers()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        conn = get_connection()
        try:
            if path == "/api/auth/setup":
                admin_row = conn.execute(
                    "SELECT id, password_hash FROM users WHERE role = 'admin' LIMIT 1"
                ).fetchone()
                if admin_row and len(admin_row["password_hash"]) > 0:
                    self._send_json(409, {"error": "Workspace administrator password has already been initialized."})
                    return

                body = self._read_json()
                admin_pw = str(body.get("adminPassword", ""))
                demo_pw = str(body.get("demoPassword", ""))
                if len(admin_pw) < 8:
                    self._send_json(400, {"error": "Administrator password must be at least 8 characters."})
                    return
                if demo_pw and len(demo_pw) < 6:
                    self._send_json(400, {"error": "Demo Faculty/Student password must be at least 6 characters."})
                    return

                admin_hash = hash_password(admin_pw)
                conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (admin_hash, admin_row["id"]))
                if demo_pw:
                    demo_hash = hash_password(demo_pw)
                    conn.execute(
                        "UPDATE users SET password_hash = ? WHERE role IN ('faculty', 'student') AND password_hash = ''",
                        (demo_hash,),
                    )
                conn.commit()
                user = get_auth_user_by_id(conn, int(admin_row["id"]))
                token = sign_auth_token(user["id"], user["role"])
                self._send_json(200, {"token": token, "user": user})
                return

            if path == "/api/auth/login":
                body = self._read_json()
                identifier = str(body.get("identifier", "")).strip().lower()
                password = str(body.get("password", ""))
                if not identifier or not password:
                    self._send_json(400, {"error": "Email or username and password are required."})
                    return

                row = conn.execute(
                    "SELECT id, password_hash, role, active FROM users WHERE lower(email) = ? OR lower(username) = ?",
                    (identifier, identifier),
                ).fetchone()
                if not row or row["active"] != 1:
                    self._send_json(401, {"error": "Invalid credentials or inactive account."})
                    return

                env_valid = row["role"] == "admin" and verify_env_admin_passcode(password)
                stored_valid = bool(row["password_hash"]) and verify_password(password, row["password_hash"])
                if not env_valid and not stored_valid:
                    self._send_json(401, {"error": "Invalid email/username or password."})
                    return

                user = get_auth_user_by_id(conn, int(row["id"]))
                token = sign_auth_token(user["id"], user["role"])
                self._send_json(200, {"token": token, "user": user})
                return

            user = self._require_auth(conn)
            if not user:
                return

            if path == "/api/departments":
                if not self._require_role(user, "admin"):
                    return
                body = self._read_json()
                name = str(body.get("name", "")).strip()
                code = str(body.get("code", "")).strip().upper()
                if not name or not code:
                    self._send_json(400, {"error": "Department name and code are required."})
                    return
                try:
                    cur = conn.execute(
                        "INSERT INTO departments (department_name, code) VALUES (?, ?)",
                        (name, code),
                    )
                    conn.commit()
                    self._send_json(201, {"id": cur.lastrowid, "name": name, "code": code})
                except sqlite3.IntegrityError:
                    self._send_json(409, {"error": "Department name or code already exists."})
                return

            if path == "/api/semesters":
                if not self._require_role(user, "admin"):
                    return
                body = self._read_json()
                sem_num = int(body.get("semesterNumber", 0))
                ay = str(body.get("academicYear", "")).strip()
                is_cur = bool(body.get("isCurrent", False))
                if sem_num < 1 or sem_num > 10 or not ay:
                    self._send_json(400, {"error": "Valid semester number (1-10) and academic year are required."})
                    return
                if is_cur:
                    conn.execute("UPDATE semesters SET is_current = 0")
                try:
                    cur = conn.execute(
                        "INSERT INTO semesters (semester_number, academic_year, is_current) VALUES (?, ?, ?)",
                        (sem_num, ay, 1 if is_cur else 0),
                    )
                    conn.commit()
                    self._send_json(201, {"id": cur.lastrowid, "semesterNumber": sem_num, "academicYear": ay, "isCurrent": is_cur})
                except sqlite3.IntegrityError:
                    self._send_json(409, {"error": "Semester already exists for that academic year."})
                return

            if path == "/api/subjects":
                if not self._require_role(user, "admin"):
                    return
                body = self._read_json()
                code = str(body.get("subjectCode", "")).strip().upper()
                name = str(body.get("subjectName", "")).strip()
                dept_id = int(body.get("departmentId", 0))
                sem_id = int(body.get("semesterId", 0))
                credits = int(body.get("credits", 4))
                mand = bool(body.get("isMandatoryPass", False))
                if not code or not name or not dept_id or not sem_id:
                    self._send_json(400, {"error": "Subject code, name, department, and semester are required."})
                    return
                try:
                    cur = conn.execute(
                        """
                        INSERT INTO subjects (subject_code, subject_name, department_id, semester_id, credits, is_mandatory_pass)
                        VALUES (?, ?, ?, ?, ?, ?)
                        """,
                        (code, name, dept_id, sem_id, credits, 1 if mand else 0),
                    )
                    conn.commit()
                    self._send_json(201, {"id": cur.lastrowid, "subjectCode": code, "subjectName": name})
                except sqlite3.IntegrityError:
                    self._send_json(409, {"error": "Subject code already exists."})
                return

            if path == "/api/students":
                if not self._require_role(user, "admin"):
                    return
                body = self._read_json()
                stu_num = str(body.get("studentNumber", "")).strip().upper()
                name = str(body.get("name", "")).strip()
                email = str(body.get("email", "")).strip().lower()
                dept_id = int(body.get("departmentId", 0))
                sem_id = int(body.get("semesterId", 0))
                prev_pct = float(body.get("previousSemesterPercentage", 65))
                prev_bl = int(body.get("previousBacklogs", 0))
                pw = str(body.get("password", ""))
                if not stu_num or not name or not email or not dept_id or not sem_id:
                    self._send_json(400, {"error": "Student number, name, email, department, and semester are required."})
                    return
                try:
                    uid = None
                    if pw and len(pw) >= 6:
                        uid = conn.execute(
                            "INSERT INTO users (username, email, name, password_hash, role, active) VALUES (?, ?, ?, ?, 'student', 1)",
                            (stu_num.lower(), email, name, hash_password(pw)),
                        ).lastrowid
                    new_sid = conn.execute(
                        """
                        INSERT INTO students (user_id, student_number, name, email, department_id, semester_id, previous_semester_percentage, previous_backlogs)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (uid, stu_num, name, email, dept_id, sem_id, prev_pct, prev_bl),
                    ).lastrowid
                    sem_row = conn.execute("SELECT academic_year FROM semesters WHERE id = ?", (sem_id,)).fetchone()
                    dept_subs = conn.execute(
                        "SELECT id FROM subjects WHERE department_id = ? AND semester_id = ?",
                        (dept_id, sem_id),
                    ).fetchall()
                    for sub in dept_subs:
                        cur_enr = conn.execute(
                            "INSERT OR IGNORE INTO enrollments (student_id, subject_id, semester_id, academic_year) VALUES (?, ?, ?, ?)",
                            (new_sid, sub["id"], sem_id, sem_row["academic_year"]),
                        )
                        if cur_enr.lastrowid:
                            conn.execute(
                                "INSERT OR IGNORE INTO academic_records (enrollment_id, attendance, internal, assignment, practical, class_test, study_hours) VALUES (?, 80, 18, 14, 18, 16, 2.5)",
                                (cur_enr.lastrowid,),
                            )
                    conn.commit()
                    self._send_json(201, {"id": new_sid, "studentNumber": stu_num, "name": name})
                except sqlite3.IntegrityError:
                    conn.rollback()
                    self._send_json(409, {"error": "Student number or email already exists."})
                return

            if path == "/api/faculty":
                if not self._require_role(user, "admin"):
                    return
                body = self._read_json()
                fac_num = str(body.get("facultyNumber", "")).strip().upper()
                name = str(body.get("name", "")).strip()
                email = str(body.get("email", "")).strip().lower()
                dept_id = int(body.get("departmentId", 0))
                pw = str(body.get("password", ""))
                sub_ids = [int(x) for x in body.get("assignedSubjectIds", []) if x]
                if not fac_num or not name or not email or not dept_id or len(pw) < 6:
                    self._send_json(400, {"error": "All faculty fields and a password (min 6 chars) are required."})
                    return
                try:
                    uid = conn.execute(
                        "INSERT INTO users (username, email, name, password_hash, role, active) VALUES (?, ?, ?, ?, 'faculty', 1)",
                        (fac_num.lower(), email, name, hash_password(pw)),
                    ).lastrowid
                    fac_id = conn.execute(
                        "INSERT INTO faculty (user_id, faculty_number, name, email, department_id) VALUES (?, ?, ?, ?, ?)",
                        (uid, fac_num, name, email, dept_id),
                    ).lastrowid
                    for sid in sub_ids:
                        conn.execute(
                            "INSERT OR IGNORE INTO faculty_subjects (faculty_id, subject_id) VALUES (?, ?)",
                            (fac_id, sid),
                        )
                    conn.commit()
                    self._send_json(201, {"id": fac_id, "facultyNumber": fac_num, "name": name})
                except sqlite3.IntegrityError:
                    conn.rollback()
                    self._send_json(409, {"error": "Faculty number or email already exists."})
                return

            if path == "/api/predictions/individual":
                if not self._require_role(user, "admin", "faculty"):
                    return
                self._handle_individual_prediction(conn, user)
                return

            if path == "/api/predictions/bulk/preview":
                if not self._require_role(user, "admin", "faculty"):
                    return
                _fields, uploaded = self._parse_multipart()
                if not uploaded:
                    self._send_json(400, {"error": "Please select a .csv or .xlsx file to upload."})
                    return
                fname, fbytes = uploaded
                raw_rows = parse_spreadsheet_bytes(fname, fbytes)
                if not raw_rows:
                    self._send_json(400, {"error": "The uploaded spreadsheet contains no rows."})
                    return
                if len(raw_rows) > 2000:
                    self._send_json(400, {"error": "Batch upload is capped at 2,000 rows per file."})
                    return
                report = validate_dataset_rows(raw_rows, require_target_label=False)
                self._send_json(
                    200,
                    {
                        "filename": fname,
                        "report": report,
                        "previewRows": [strip_leakage_fields(r) for r in report["validRows"][:25]],
                    },
                )
                return

            if path == "/api/predictions/bulk/run":
                if not self._require_role(user, "admin", "faculty"):
                    return
                self._handle_bulk_run(conn, user)
                return

            if path == "/api/semester-assessment":
                self._handle_semester_assessment(conn, user)
                return

            if path == "/api/datasets/upload":
                if not self._require_role(user, "admin"):
                    return
                fields, uploaded = self._parse_multipart()
                if not uploaded:
                    self._send_json(400, {"error": "Please upload a .csv or .xlsx training dataset."})
                    return
                fname, fbytes = uploaded
                raw_rows = parse_spreadsheet_bytes(fname, fbytes)
                ds_name = fields.get("name", "").strip() or fname
                report = validate_dataset_rows(raw_rows, require_target_label=True)
                if report["validRowsCount"] < 12:
                    self._send_json(
                        400,
                        {
                            "error": f"Dataset must contain at least 12 valid labeled PASS/FAIL rows (found {report['validRowsCount']}).",
                            "report": report,
                        },
                    )
                    return
                pass_cnt = sum(1 for r in report["validRows"] if r["final_subject_result"] == "PASS")
                fail_cnt = len(report["validRows"]) - pass_cnt
                val_meta = dict(report)
                val_meta["validRows"] = []
                cur = conn.execute(
                    """
                    INSERT INTO datasets (name, source_type, row_count, pass_count, fail_count, validation_json, rows_json, uploaded_by_user_id)
                    VALUES (?, 'uploaded', ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        ds_name,
                        len(report["validRows"]),
                        pass_cnt,
                        fail_cnt,
                        json.dumps(val_meta),
                        json.dumps(report["validRows"]),
                        user["id"],
                    ),
                )
                conn.commit()
                self._send_json(
                    201,
                    {
                        "dataset": {
                            "id": cur.lastrowid,
                            "name": ds_name,
                            "rowCount": len(report["validRows"]),
                            "passCount": pass_cnt,
                            "failCount": fail_cnt,
                        },
                        "report": report,
                    },
                )
                return

            if path == "/api/models/train":
                if not self._require_role(user, "admin"):
                    return
                self._handle_train_models(conn)
                return

            if path.startswith("/api/models/") and path.endswith("/activate"):
                if not self._require_role(user, "admin"):
                    return
                parts = path.strip("/").split("/")
                if len(parts) == 4 and parts[2].isdigit():
                    mid = int(parts[2])
                    exists = conn.execute("SELECT id FROM model_versions WHERE id = ?", (mid,)).fetchone()
                    if not exists:
                        self._send_json(404, {"error": "Model version not found."})
                        return
                    conn.execute("UPDATE model_versions SET is_active = 0")
                    conn.execute("UPDATE model_versions SET is_active = 1 WHERE id = ?", (mid,))
                    conn.commit()
                    self._send_json(200, {"ok": True, "activeModelId": mid})
                    return

            self._send_json(404, {"error": "API endpoint not found."})
        except ValueError as err:
            self._send_json(400, {"error": str(err)})
        except Exception as err:
            self._send_json(500, {"error": str(err) or "Internal server error."})
        finally:
            conn.close()

    def do_PUT(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        conn = get_connection()
        try:
            user = self._require_auth(conn)
            if not user:
                return

            if path.startswith("/api/academic-records/"):
                if not self._require_role(user, "admin", "faculty"):
                    return
                enr_str = path.rsplit("/", 1)[-1]
                if not enr_str.isdigit():
                    self._send_json(400, {"error": "Invalid enrollment ID."})
                    return
                enr_id = int(enr_str)
                enr = conn.execute(
                    """
                    SELECT e.id, e.subject_id, sub.max_internal_marks, sub.max_assignment_marks,
                           sub.max_practical_marks, sub.max_class_test_marks
                    FROM enrollments e
                    JOIN subjects sub ON sub.id = e.subject_id
                    WHERE e.id = ?
                    """,
                    (enr_id,),
                ).fetchone()
                if not enr:
                    self._send_json(404, {"error": "Enrollment record not found."})
                    return
                if user["role"] == "faculty" and user["facultyId"]:
                    if int(enr["subject_id"]) not in _get_faculty_subject_ids(conn, user["facultyId"]):
                        self._send_json(403, {"error": "You are not assigned to this subject."})
                        return
                body = self._read_json()
                entry = {
                    "attendance": float(body.get("attendance", 0)),
                    "internalMarks": float(body.get("internalMarks", 0)),
                    "assignmentMarks": float(body.get("assignmentMarks", 0)),
                    "practicalMarks": float(body.get("practicalMarks", 0)),
                    "classTestMarks": float(body.get("classTestMarks", 0)),
                    "studyHours": float(body.get("studyHours", 2.5)),
                    "previousSemesterPercentage": float(body.get("previousSemesterPercentage", 65)),
                    "previousBacklogs": float(body.get("previousBacklogs", 0)),
                }
                errs = validate_academic_entry(
                    entry,
                    {
                        "maxInternalMarks": enr["max_internal_marks"],
                        "maxAssignmentMarks": enr["max_assignment_marks"],
                        "maxPracticalMarks": enr["max_practical_marks"],
                        "maxClassTestMarks": enr["max_class_test_marks"],
                    },
                )
                if errs:
                    self._send_json(400, {"error": errs[0], "errors": errs})
                    return
                conn.execute(
                    """
                    UPDATE academic_records
                    SET attendance = ?, internal = ?, assignment = ?, practical = ?, class_test = ?, study_hours = ?, updated_at = datetime('now')
                    WHERE enrollment_id = ?
                    """,
                    (
                        entry["attendance"],
                        entry["internalMarks"],
                        entry["assignmentMarks"],
                        entry["practicalMarks"],
                        entry["classTestMarks"],
                        entry["studyHours"],
                        enr_id,
                    ),
                )
                conn.commit()
                self._send_json(200, {"ok": True})
                return

            if path == "/api/rules":
                if not self._require_role(user, "admin"):
                    return
                body = self._read_json()
                cur = get_institutional_rules(conn)
                updated = {
                    "minAttendancePct": max(0.0, min(100.0, float(body.get("minAttendancePct", cur["minAttendancePct"])))),
                    "minInternalPct": max(0.0, min(100.0, float(body.get("minInternalPct", cur["minInternalPct"])))),
                    "lowRiskThreshold": max(0.05, min(0.49, float(body.get("lowRiskThreshold", cur["lowRiskThreshold"])))),
                    "highRiskThreshold": max(0.50, min(0.95, float(body.get("highRiskThreshold", cur["highRiskThreshold"])))),
                    "maxAllowedBacklogs": max(0, min(10, int(body.get("maxAllowedBacklogs", cur["maxAllowedBacklogs"])))),
                    "minCreditPassRatio": max(0.10, min(1.0, float(body.get("minCreditPassRatio", cur["minCreditPassRatio"])))),
                    "mandatorySubjectCodes": [
                        str(c).strip().upper()
                        for c in body.get("mandatorySubjectCodes", cur["mandatorySubjectCodes"])
                        if str(c).strip()
                    ],
                }
                conn.execute(
                    "UPDATE institutional_rules SET rules_json = ?, updated_at = datetime('now') WHERE id = 1",
                    (json.dumps(updated),),
                )
                conn.commit()
                self._send_json(200, {"rules": updated})
                return

            self._send_json(404, {"error": "API endpoint not found."})
        except ValueError as err:
            self._send_json(400, {"error": str(err)})
        except Exception as err:
            self._send_json(500, {"error": str(err) or "Internal server error."})
        finally:
            conn.close()

    def do_PATCH(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        conn = get_connection()
        try:
            user = self._require_auth(conn)
            if not user:
                return
            if path.startswith("/api/students/") and path.endswith("/archive"):
                if not self._require_role(user, "admin"):
                    return
                parts = path.strip("/").split("/")
                if len(parts) == 4 and parts[2].isdigit():
                    sid = int(parts[2])
                    body = self._read_json()
                    archived = 1 if body.get("archived") else 0
                    conn.execute("UPDATE students SET archived = ? WHERE id = ?", (archived, sid))
                    conn.commit()
                    self._send_json(200, {"ok": True})
                    return
            self._send_json(404, {"error": "API endpoint not found."})
        finally:
            conn.close()

    # ---------------- ROUTE HANDLER HELPERS ----------------

    def _handle_dashboard(self, conn: sqlite3.Connection, user: dict[str, Any]) -> None:
        rules = get_institutional_rules(conn)
        active_model = get_active_model_artifact(conn)

        if user["role"] == "student":
            if not user.get("studentId"):
                self._send_json(404, {"error": "Student profile is not linked to this account."})
                return
            sid = int(user["studentId"])
            student = dict(
                conn.execute(
                    """
                    SELECT s.*, d.department_name, sem.semester_number, sem.academic_year
                    FROM students s
                    JOIN departments d ON d.id = s.department_id
                    JOIN semesters sem ON sem.id = s.semester_id
                    WHERE s.id = ?
                    """,
                    (sid,),
                ).fetchone()
            )
            records = _rows_to_dicts(
                conn.execute(
                    """
                    SELECT e.id AS enrollmentId, sub.id AS subjectId, sub.subject_code AS subjectCode,
                           sub.subject_name AS subjectName, sub.credits, sub.is_mandatory_pass AS isMandatoryPass,
                           sub.max_internal_marks AS maxInternalMarks, sub.max_assignment_marks AS maxAssignmentMarks,
                           sub.max_practical_marks AS maxPracticalMarks, sub.max_class_test_marks AS maxClassTestMarks,
                           ar.attendance, ar.internal AS internalMarks, ar.assignment AS assignmentMarks,
                           ar.practical AS practicalMarks, ar.class_test AS classTestMarks, ar.study_hours AS studyHours,
                           ar.updated_at AS updatedAt
                    FROM enrollments e
                    JOIN subjects sub ON sub.id = e.subject_id
                    JOIN academic_records ar ON ar.enrollment_id = e.id
                    WHERE e.student_id = ?
                    ORDER BY sub.subject_code
                    """,
                    (sid,),
                ).fetchall()
            )
            latest_preds = _rows_to_dicts(
                conn.execute(
                    """
                    SELECT p.*, sub.subject_code, sub.subject_name
                    FROM predictions p
                    JOIN subjects sub ON sub.id = p.subject_id
                    WHERE p.student_id = ?
                    ORDER BY p.id DESC
                    """,
                    (sid,),
                ).fetchall()
            )
            latest_by_sub: dict[int, dict[str, Any]] = {}
            for p in latest_preds:
                sub_id = int(p["subject_id"])
                if sub_id not in latest_by_sub:
                    latest_by_sub[sub_id] = p

            breakdown = []
            for r in records:
                sub_id = int(r["subjectId"])
                lp = latest_by_sub.get(sub_id)
                breakdown.append(
                    {
                        "subjectId": sub_id,
                        "subjectCode": r["subjectCode"],
                        "subjectName": r["subjectName"],
                        "credits": int(r["credits"]),
                        "isMandatoryPass": r["isMandatoryPass"] == 1,
                        "prediction": lp["prediction"] if lp else "UNPREDICTED",
                        "failProbability": float(lp["fail_probability"]) if lp else None,
                        "risk": lp["risk"] if lp else None,
                        "modelVersion": lp["model_version"] if lp else None,
                    }
                )
            sem_assess = evaluate_semester_outcome(
                sid,
                student["student_number"],
                student["name"],
                student["department_name"],
                int(student["semester_id"]),
                int(student["semester_number"]),
                student["academic_year"],
                breakdown,
                rules,
            )
            avg_att = sum(float(r["attendance"]) for r in records) / len(records) if records else 0.0
            formatted_latest = []
            for p in latest_by_sub.values():
                item = dict(p)
                item["recommendations"] = json.loads(item.get("recommendations_json") or "[]")
                item["explanations"] = json.loads(item.get("explanations_json") or "[]")
                formatted_latest.append(item)
            self._send_json(
                200,
                {
                    "role": "student",
                    "student": student,
                    "avgAttendance": avg_att,
                    "records": records,
                    "latestSubjectPredictions": formatted_latest,
                    "semesterAssessment": sem_assess,
                    "activeModel": {
                        "modelName": active_model["algorithmName"],
                        "version": active_model["version"],
                        "calibrated": active_model["metrics"]["calibrated"],
                    },
                },
            )
            return

        assigned_subs = (
            set(_get_faculty_subject_ids(conn, user["facultyId"]))
            if user["role"] == "faculty" and user.get("facultyId")
            else None
        )
        student_count = conn.execute("SELECT COUNT(*) AS c FROM students WHERE archived = 0").fetchone()["c"]
        faculty_count = conn.execute("SELECT COUNT(*) AS c FROM faculty").fetchone()["c"]
        dataset_count = conn.execute("SELECT COUNT(*) AS c FROM datasets").fetchone()["c"]

        all_preds = _rows_to_dicts(
            conn.execute(
                """
                SELECT p.*, s.student_number, s.name AS student_name, d.code AS dept_code,
                       sub.subject_code, sub.subject_name
                FROM predictions p
                JOIN students s ON s.id = p.student_id
                JOIN departments d ON d.id = s.department_id
                JOIN subjects sub ON sub.id = p.subject_id
                WHERE s.archived = 0
                ORDER BY p.id DESC
                """
            ).fetchall()
        )
        seen_pairs: set[str] = set()
        snapshots: list[dict[str, Any]] = []
        for p in all_preds:
            if assigned_subs is not None and int(p["subject_id"]) not in assigned_subs:
                continue
            key = f"{p['student_id']}-{p['subject_id']}"
            if key not in seen_pairs:
                seen_pairs.add(key)
                snapshots.append(p)

        pass_cnt = sum(1 for p in snapshots if p["prediction"] == "PASS")
        fail_cnt = sum(1 for p in snapshots if p["prediction"] == "FAIL")
        low_r = sum(1 for p in snapshots if p["risk"] == "Low")
        med_r = sum(1 for p in snapshots if p["risk"] == "Medium")
        high_r = sum(1 for p in snapshots if p["risk"] == "High")

        dept_map: dict[str, dict[str, Any]] = {}
        subj_map: dict[str, dict[str, Any]] = {}
        for p in snapshots:
            dcode = str(p["dept_code"])
            d_ent = dept_map.setdefault(dcode, {"label": dcode, "pass": 0, "fail": 0, "highRisk": 0})
            if p["prediction"] == "PASS":
                d_ent["pass"] += 1
            else:
                d_ent["fail"] += 1
            if p["risk"] == "High":
                d_ent["highRisk"] += 1

            scode = str(p["subject_code"])
            s_ent = subj_map.setdefault(
                scode, {"label": scode, "pass": 0, "fail": 0, "avgFailProb": 0.0, "count": 0}
            )
            if p["prediction"] == "PASS":
                s_ent["pass"] += 1
            else:
                s_ent["fail"] += 1
            s_ent["avgFailProb"] += float(p["fail_probability"])
            s_ent["count"] += 1

        subj_analytics = [
            {
                "label": s["label"],
                "pass": s["pass"],
                "fail": s["fail"],
                "avgFailProb": s["avgFailProb"] / s["count"] if s["count"] > 0 else 0.0,
            }
            for s in subj_map.values()
        ]
        at_risk = [
            {
                "id": p["id"],
                "studentId": p["student_id"],
                "studentNumber": p["student_number"],
                "studentName": p["student_name"],
                "department": p["dept_code"],
                "subjectCode": p["subject_code"],
                "subjectName": p["subject_name"],
                "prediction": p["prediction"],
                "failProbability": p["fail_probability"],
                "risk": p["risk"],
                "createdAt": p["created_at"],
            }
            for p in snapshots
            if p["risk"] == "High" or p["prediction"] == "FAIL"
        ][:8]

        self._send_json(
            200,
            {
                "role": user["role"],
                "counts": {
                    "students": student_count,
                    "faculty": faculty_count,
                    "datasets": dataset_count,
                    "evaluatedSubjects": len(snapshots),
                    "passCount": pass_cnt,
                    "failCount": fail_cnt,
                    "lowRisk": low_r,
                    "mediumRisk": med_r,
                    "highRisk": high_r,
                },
                "departmentAnalytics": list(dept_map.values()),
                "subjectAnalytics": subj_analytics,
                "atRiskList": at_risk,
                "recentPredictions": snapshots[:8],
                "activeModel": {
                    "modelName": active_model["algorithmName"],
                    "version": active_model["version"],
                    "metrics": active_model["metrics"],
                    "datasetName": active_model["datasetName"],
                },
            },
        )

    def _handle_get_academic_records(
        self, conn: sqlite3.Connection, user: dict[str, Any], qs: dict[str, list[str]]
    ) -> None:
        sid_filter = int(qs["studentId"][0]) if qs.get("studentId") and qs["studentId"][0].isdigit() else None
        if user["role"] == "student" and sid_filter and sid_filter != user.get("studentId"):
            self._send_json(403, {"error": "Students may only access their own academic records."})
            return

        query = """
            SELECT e.id AS enrollmentId, s.id AS studentId, s.student_number AS studentNumber,
                   s.name AS studentName, d.code AS departmentName,
                   sub.id AS subjectId, sub.subject_code AS subjectCode, sub.subject_name AS subjectName,
                   sub.credits, sem.id AS semesterId, sem.semester_number AS semesterNumber, e.academic_year AS academicYear,
                   ar.attendance, ar.internal AS internalMarks, sub.max_internal_marks AS maxInternalMarks,
                   ar.assignment AS assignmentMarks, sub.max_assignment_marks AS maxAssignmentMarks,
                   ar.practical AS practicalMarks, sub.max_practical_marks AS maxPracticalMarks,
                   ar.class_test AS classTestMarks, sub.max_class_test_marks AS maxClassTestMarks,
                   s.previous_semester_percentage AS previousSemesterPercentage,
                   s.previous_backlogs AS previousBacklogs, ar.study_hours AS studyHours, ar.updated_at AS updatedAt
            FROM enrollments e
            JOIN students s ON s.id = e.student_id
            JOIN departments d ON d.id = s.department_id
            JOIN subjects sub ON sub.id = e.subject_id
            JOIN semesters sem ON sem.id = e.semester_id
            JOIN academic_records ar ON ar.enrollment_id = e.id
            WHERE s.archived = 0
        """
        params: list[Any] = []
        if user["role"] == "student":
            query += " AND s.id = ?"
            params.append(user.get("studentId") or -1)
        elif sid_filter is not None:
            query += " AND s.id = ?"
            params.append(sid_filter)
        query += " ORDER BY s.student_number, sub.subject_code"

        rows = _rows_to_dicts(conn.execute(query, params).fetchall())
        if user["role"] == "faculty" and user.get("facultyId"):
            allowed = set(_get_faculty_subject_ids(conn, user["facultyId"]))
            rows = [r for r in rows if int(r["subjectId"]) in allowed]
        self._send_json(200, {"records": rows})

    def _handle_individual_prediction(self, conn: sqlite3.Connection, user: dict[str, Any]) -> None:
        body = self._read_json()
        student_id = int(body.get("studentId", 0))
        subject_id = int(body.get("subjectId", 0))

        student = conn.execute(
            "SELECT id, student_number, name, previous_semester_percentage, previous_backlogs FROM students WHERE id = ?",
            (student_id,),
        ).fetchone()
        subject = conn.execute(
            """
            SELECT id, subject_code, subject_name, max_internal_marks, max_assignment_marks,
                   max_practical_marks, max_class_test_marks
            FROM subjects WHERE id = ?
            """,
            (subject_id,),
        ).fetchone()
        if not student or not subject:
            self._send_json(404, {"error": "Selected student or subject was not found."})
            return

        if user["role"] == "faculty" and user.get("facultyId"):
            if subject_id not in _get_faculty_subject_ids(conn, user["facultyId"]):
                self._send_json(403, {"error": "You can only generate predictions for your assigned subjects."})
                return

        prev_pct = float(body.get("previousSemesterPercentage", student["previous_semester_percentage"]))
        prev_bl = float(body.get("previousBacklogs", student["previous_backlogs"]))
        entry = {
            "attendance": float(body.get("attendance", 0)),
            "internalMarks": float(body.get("internalMarks", 0)),
            "assignmentMarks": float(body.get("assignmentMarks", 0)),
            "practicalMarks": float(body.get("practicalMarks", 0)),
            "classTestMarks": float(body.get("classTestMarks", 0)),
            "previousSemesterPercentage": prev_pct,
            "previousBacklogs": prev_bl,
            "studyHours": float(body.get("studyHours", 2.5)),
        }
        limits = {
            "maxInternalMarks": subject["max_internal_marks"],
            "maxAssignmentMarks": subject["max_assignment_marks"],
            "maxPracticalMarks": subject["max_practical_marks"],
            "maxClassTestMarks": subject["max_class_test_marks"],
        }
        errs = validate_academic_entry(entry, limits)
        if errs:
            self._send_json(400, {"error": errs[0], "errors": errs})
            return

        enr = conn.execute(
            "SELECT id FROM enrollments WHERE student_id = ? AND subject_id = ? LIMIT 1",
            (student_id, subject_id),
        ).fetchone()
        if enr and body.get("saveRecord", True) is not False:
            conn.execute(
                """
                UPDATE academic_records
                SET attendance = ?, internal = ?, assignment = ?, practical = ?, class_test = ?, study_hours = ?, updated_at = datetime('now')
                WHERE enrollment_id = ?
                """,
                (
                    entry["attendance"],
                    entry["internalMarks"],
                    entry["assignmentMarks"],
                    entry["practicalMarks"],
                    entry["classTestMarks"],
                    entry["studyHours"],
                    enr["id"],
                ),
            )

        rules = get_institutional_rules(conn)
        active_model = get_active_model_artifact(conn)
        fv = extract_feature_vector(entry, limits)
        out = predict_subject_outcome(active_model, fv, rules)

        other_at_risk = conn.execute(
            "SELECT COUNT(DISTINCT subject_id) AS c FROM predictions WHERE student_id = ? AND risk = 'High'",
            (student_id,),
        ).fetchone()["c"]
        recs = generate_recommendations(
            fv,
            out["prediction"],
            out["risk"],
            rules,
            int(other_at_risk) + (1 if out["risk"] == "High" else 0),
        )

        cur = conn.execute(
            """
            INSERT INTO predictions (
              student_id, subject_id, enrollment_id, prediction, fail_probability, calibrated,
              risk, model_version, algorithm_name, recommendations_json, explanations_json, predicted_by_user_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                student_id,
                subject_id,
                enr["id"] if enr else None,
                out["prediction"],
                out["failProbability"],
                1 if out["calibrated"] else 0,
                out["risk"],
                active_model["version"],
                active_model["algorithmName"],
                json.dumps(recs),
                json.dumps(out["explanations"]),
                user["id"],
            ),
        )
        conn.commit()

        self._send_json(
            201,
            {
                "prediction": {
                    "id": cur.lastrowid,
                    "studentId": student_id,
                    "studentNumber": student["student_number"],
                    "studentName": student["name"],
                    "subjectId": subject_id,
                    "subjectCode": subject["subject_code"],
                    "subjectName": subject["subject_name"],
                    "prediction": out["prediction"],
                    "failProbability": out["failProbability"],
                    "passProbability": out["passProbability"],
                    "calibrated": out["calibrated"],
                    "risk": out["risk"],
                    "modelVersion": active_model["version"],
                    "algorithmName": active_model["algorithmName"],
                    "recommendations": recs,
                    "explanations": out["explanations"],
                    "predictedByName": user["name"],
                    "createdAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                }
            },
        )

    def _handle_bulk_run(self, conn: sqlite3.Connection, user: dict[str, Any]) -> None:
        body = self._read_json()
        filename = str(body.get("filename", "bulk_upload.csv")).strip()
        total_rows = int(body.get("totalRows", 0))
        invalid_rows = int(body.get("invalidRows", 0))
        valid_rows = body.get("validRows", [])
        if not isinstance(valid_rows, list) or len(valid_rows) == 0:
            self._send_json(400, {"error": "No valid rows provided for batch prediction."})
            return

        rules = get_institutional_rules(conn)
        active_model = get_active_model_artifact(conn)
        results = []
        for row in valid_rows:
            cleaned = strip_leakage_fields(row)
            fv = extract_feature_vector(cleaned)
            out = predict_subject_outcome(active_model, fv, rules)
            recs = generate_recommendations(fv, out["prediction"], out["risk"], rules, 1)
            results.append(
                {
                    "rowIndex": cleaned["rowIndex"],
                    "studentId": cleaned["student_id"],
                    "department": cleaned["department"],
                    "semester": cleaned["semester"],
                    "subjectCode": cleaned["subject_code"],
                    "attendance": cleaned["attendance"],
                    "internalMarks": cleaned["internal_marks"],
                    "assignmentMarks": cleaned["assignment_marks"],
                    "prediction": out["prediction"],
                    "failProbability": out["failProbability"],
                    "risk": out["risk"],
                    "recommendations": recs,
                }
            )

        pass_cnt = sum(1 for r in results if r["prediction"] == "PASS")
        fail_cnt = len(results) - pass_cnt
        high_cnt = sum(1 for r in results if r["risk"] == "High")
        tot = total_rows or (len(results) + invalid_rows)

        cur = conn.execute(
            """
            INSERT INTO prediction_batches (
              uploaded_by_user_id, filename, total_rows, valid_rows, invalid_rows,
              pass_count, fail_count, high_risk_count, model_version, results_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                user["id"],
                filename,
                tot,
                len(results),
                invalid_rows,
                pass_cnt,
                fail_cnt,
                high_cnt,
                active_model["version"],
                json.dumps(results),
            ),
        )
        conn.commit()

        self._send_json(
            201,
            {
                "batch": {
                    "id": cur.lastrowid,
                    "filename": filename,
                    "uploadedByName": user["name"],
                    "totalRows": tot,
                    "validRows": len(results),
                    "invalidRows": invalid_rows,
                    "passCount": pass_cnt,
                    "failCount": fail_cnt,
                    "highRiskCount": high_cnt,
                    "modelVersion": active_model["version"],
                    "createdAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                },
                "results": results,
            },
        )

    def _handle_get_history(
        self, conn: sqlite3.Connection, user: dict[str, Any], qs: dict[str, list[str]]
    ) -> None:
        sid_query = int(qs["studentId"][0]) if qs.get("studentId") and qs["studentId"][0].isdigit() else None
        if user["role"] == "student" and sid_query and sid_query != user.get("studentId"):
            self._send_json(403, {"error": "Students can only view their own prediction history."})
            return

        query = """
            SELECT p.id, p.student_id AS studentId, s.student_number AS studentNumber, s.name AS studentName,
                   p.subject_id AS subjectId, sub.subject_code AS subjectCode, sub.subject_name AS subjectName,
                   sem.semester_number AS semesterNumber, sem.academic_year AS academicYear,
                   p.prediction, p.fail_probability AS failProbability, p.calibrated, p.risk,
                   p.model_version AS modelVersion, p.algorithm_name AS algorithmName,
                   p.recommendations_json AS recommendationsJson, p.explanations_json AS explanationsJson,
                   COALESCE(u.name, 'System') AS predictedByName, p.created_at AS createdAt
            FROM predictions p
            JOIN students s ON s.id = p.student_id
            JOIN subjects sub ON sub.id = p.subject_id
            JOIN semesters sem ON sem.id = sub.semester_id
            LEFT JOIN users u ON u.id = p.predicted_by_user_id
            WHERE 1 = 1
        """
        params: list[Any] = []
        if user["role"] == "student":
            query += " AND p.student_id = ?"
            params.append(user.get("studentId") or -1)
        elif sid_query is not None:
            query += " AND p.student_id = ?"
            params.append(sid_query)
        query += " ORDER BY p.id DESC LIMIT 250"

        rows = _rows_to_dicts(conn.execute(query, params).fetchall())
        if user["role"] == "faculty" and user.get("facultyId"):
            allowed = set(_get_faculty_subject_ids(conn, user["facultyId"]))
            rows = [r for r in rows if int(r["subjectId"]) in allowed]

        history = []
        for r in rows:
            fp = float(r["failProbability"])
            history.append(
                {
                    "id": r["id"],
                    "studentId": r["studentId"],
                    "studentNumber": r["studentNumber"],
                    "studentName": r["studentName"],
                    "subjectId": r["subjectId"],
                    "subjectCode": r["subjectCode"],
                    "subjectName": r["subjectName"],
                    "semesterNumber": r["semesterNumber"],
                    "academicYear": r["academicYear"],
                    "prediction": r["prediction"],
                    "failProbability": fp,
                    "passProbability": round(1.0 - fp, 4),
                    "calibrated": r["calibrated"] == 1,
                    "risk": r["risk"],
                    "modelVersion": r["modelVersion"],
                    "algorithmName": r["algorithmName"],
                    "recommendations": json.loads(r.get("recommendationsJson") or "[]"),
                    "explanations": json.loads(r.get("explanationsJson") or "[]"),
                    "predictedByName": r["predictedByName"],
                    "createdAt": r["createdAt"],
                }
            )
        self._send_json(200, {"history": history})

    def _handle_semester_assessment(self, conn: sqlite3.Connection, user: dict[str, Any]) -> None:
        body = self._read_json()
        req_sid = int(body.get("studentId", 0))
        if user["role"] == "student":
            if req_sid and req_sid != user.get("studentId"):
                self._send_json(403, {"error": "Students may only assess their own semester outcome."})
                return
            target_sid = int(user.get("studentId") or 0)
        else:
            target_sid = req_sid

        student = conn.execute(
            """
            SELECT s.*, d.department_name, sem.semester_number, sem.academic_year
            FROM students s
            JOIN departments d ON d.id = s.department_id
            JOIN semesters sem ON sem.id = s.semester_id
            WHERE s.id = ?
            """,
            (target_sid,),
        ).fetchone()
        if not student:
            self._send_json(404, {"error": "Student not found."})
            return

        rules = get_institutional_rules(conn)
        active_model = get_active_model_artifact(conn)
        enrolled = _rows_to_dicts(
            conn.execute(
                """
                SELECT e.id AS enrollmentId, sub.id AS subjectId, sub.subject_code AS subjectCode,
                       sub.subject_name AS subjectName, sub.credits, sub.is_mandatory_pass AS isMandatoryPass,
                       sub.max_internal_marks, sub.max_assignment_marks, sub.max_practical_marks, sub.max_class_test_marks,
                       ar.attendance, ar.internal, ar.assignment, ar.practical, ar.class_test, ar.study_hours
                FROM enrollments e
                JOIN subjects sub ON sub.id = e.subject_id
                JOIN academic_records ar ON ar.enrollment_id = e.id
                WHERE e.student_id = ? AND e.semester_id = ?
                ORDER BY sub.subject_code
                """,
                (target_sid, student["semester_id"]),
            ).fetchall()
        )

        breakdown = []
        for row in enrolled:
            latest = conn.execute(
                "SELECT prediction, fail_probability, risk, model_version FROM predictions WHERE student_id = ? AND subject_id = ? ORDER BY id DESC LIMIT 1",
                (target_sid, row["subjectId"]),
            ).fetchone()
            if latest:
                breakdown.append(
                    {
                        "subjectId": int(row["subjectId"]),
                        "subjectCode": row["subjectCode"],
                        "subjectName": row["subjectName"],
                        "credits": int(row["credits"]),
                        "isMandatoryPass": row["isMandatoryPass"] == 1,
                        "prediction": latest["prediction"],
                        "failProbability": float(latest["fail_probability"]),
                        "risk": latest["risk"],
                        "modelVersion": latest["model_version"],
                    }
                )
            else:
                fv = extract_feature_vector(
                    {
                        "attendance": row["attendance"],
                        "internalMarks": row["internal"],
                        "assignmentMarks": row["assignment"],
                        "practicalMarks": row["practical"],
                        "classTestMarks": row["class_test"],
                        "previousSemesterPercentage": student["previous_semester_percentage"],
                        "previousBacklogs": student["previous_backlogs"],
                        "studyHours": row["study_hours"],
                    },
                    {
                        "maxInternalMarks": row["max_internal_marks"],
                        "maxAssignmentMarks": row["max_assignment_marks"],
                        "maxPracticalMarks": row["max_practical_marks"],
                        "maxClassTestMarks": row["max_class_test_marks"],
                    },
                )
                out = predict_subject_outcome(active_model, fv, rules)
                breakdown.append(
                    {
                        "subjectId": int(row["subjectId"]),
                        "subjectCode": row["subjectCode"],
                        "subjectName": row["subjectName"],
                        "credits": int(row["credits"]),
                        "isMandatoryPass": row["isMandatoryPass"] == 1,
                        "prediction": out["prediction"],
                        "failProbability": out["failProbability"],
                        "risk": out["risk"],
                        "modelVersion": active_model["version"],
                    }
                )

        assessment = evaluate_semester_outcome(
            target_sid,
            student["student_number"],
            student["name"],
            student["department_name"],
            int(student["semester_id"]),
            int(student["semester_number"]),
            student["academic_year"],
            breakdown,
            rules,
        )
        conn.execute(
            """
            INSERT INTO semester_assessments (student_id, semester_id, status, summary_risk, assessment_json, created_by_user_id)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                target_sid,
                student["semester_id"],
                assessment["status"],
                assessment["summaryRisk"],
                json.dumps(assessment),
                user["id"],
            ),
        )
        conn.commit()
        self._send_json(200, {"assessment": assessment})

    def _handle_train_models(self, conn: sqlite3.Connection) -> None:
        body = self._read_json()
        ds_id = int(body.get("datasetId", 0))
        algorithms = body.get("algorithms") or [
            "logistic_regression",
            "decision_tree",
            "random_forest",
            "svm",
        ]

        if ds_id:
            ds_row = conn.execute(
                "SELECT id, name, rows_json FROM datasets WHERE id = ?",
                (ds_id,),
            ).fetchone()
        else:
            ds_row = conn.execute(
                "SELECT id, name, rows_json FROM datasets ORDER BY id DESC LIMIT 1"
            ).fetchone()

        if not ds_row:
            self._send_json(404, {"error": "Selected training dataset not found."})
            return

        rows = json.loads(ds_row["rows_json"])
        existing_cnt = conn.execute("SELECT COUNT(*) AS c FROM model_versions").fetchone()["c"]
        stamp = int(time.time()) % 10000

        saved = []
        for idx, alg in enumerate(algorithms):
            if alg not in ("logistic_regression", "decision_tree", "random_forest", "svm"):
                continue
            ver = f"py-v1.{existing_cnt + idx + 1}.{stamp % 100}"
            art = train_candidate_model(
                alg,
                rows,
                dataset_name=ds_row["name"],
                version=ver,
                seed=2026 + existing_cnt,
            )
            cur = conn.execute(
                """
                INSERT INTO model_versions (algorithm_id, model_name, version, dataset_name, metrics_json, artifact_json, is_active)
                VALUES (?, ?, ?, ?, ?, ?, 0)
                """,
                (
                    art["algorithmId"],
                    art["algorithmName"],
                    art["version"],
                    art["datasetName"],
                    json.dumps(art["metrics"]),
                    json.dumps(art),
                ),
            )
            saved.append(
                {
                    "id": cur.lastrowid,
                    "algorithmId": art["algorithmId"],
                    "modelName": art["algorithmName"],
                    "version": art["version"],
                    "datasetName": art["datasetName"],
                    "metrics": art["metrics"],
                    "artifactPath": art.get("artifactPath"),
                    "isActive": False,
                    "createdAt": art["createdAt"],
                }
            )
        conn.commit()
        self._send_json(201, {"trained": saved})

    def _handle_export_report(
        self, conn: sqlite3.Connection, user: dict[str, Any], qs: dict[str, list[str]]
    ) -> None:
        fmt = qs.get("format", ["csv"])[0].lower()
        scope = qs.get("scope", ["predictions"])[0]
        rows: list[dict[str, Any]] = []

        if scope == "batch" and qs.get("batchId") and user["role"] != "student":
            bid = int(qs["batchId"][0])
            batch = conn.execute(
                "SELECT results_json FROM prediction_batches WHERE id = ?",
                (bid,),
            ).fetchone()
            if not batch:
                self._send_json(404, {"error": "Batch not found."})
                return
            for r in json.loads(batch["results_json"]):
                rows.append(
                    {
                        "Row": r["rowIndex"],
                        "Student_ID": r["studentId"],
                        "Department": r["department"],
                        "Semester": r["semester"],
                        "Subject": r["subjectCode"],
                        "Attendance_Pct": r["attendance"],
                        "Internal_Marks": r["internalMarks"],
                        "Assignment_Marks": r["assignmentMarks"],
                        "Predicted_Outcome": r["prediction"],
                        "Fail_Probability_Pct": round(float(r["failProbability"]) * 100.0, 1),
                        "Risk_Level": r["risk"],
                        "Recommendations": " | ".join(r.get("recommendations", [])),
                    }
                )
        else:
            query = """
                SELECT s.student_number AS Student_ID, s.name AS Student_Name, d.code AS Department,
                       sem.semester_number AS Semester, sub.subject_code AS Subject_Code, sub.subject_name AS Subject_Name,
                       p.prediction AS Predicted_Outcome, ROUND(p.fail_probability * 100, 1) AS Fail_Probability_Pct,
                       p.risk AS Risk_Level, p.model_version AS Model_Version, p.algorithm_name AS Algorithm,
                       p.created_at AS Predicted_At
                FROM predictions p
                JOIN students s ON s.id = p.student_id
                JOIN departments d ON d.id = s.department_id
                JOIN subjects sub ON sub.id = p.subject_id
                JOIN semesters sem ON sem.id = sub.semester_id
            """
            params: list[Any] = []
            if user["role"] == "student":
                query += " WHERE p.student_id = ?"
                params.append(user.get("studentId") or -1)
            query += " ORDER BY p.id DESC LIMIT 500"
            rows = _rows_to_dicts(conn.execute(query, params).fetchall())

        if fmt == "xlsx":
            self._send_binary(
                200,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                rows_to_xlsx_bytes(rows, "Predictions"),
                "academic_predictions_report.xlsx",
            )
            return

        self._send_binary(
            200,
            "text/csv; charset=utf-8",
            rows_to_csv_bytes(rows),
            "academic_predictions_report.csv",
        )


def start_python_server(host: str, port: int) -> None:
    init_db()
    server = ThreadingHTTPServer((host, port), ApiHandler)
    print(f"Python 3.11 AI/ML Backend running on http://{host}:{port}", flush=True)
    server.serve_forever()
