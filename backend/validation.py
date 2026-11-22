import csv
import io
import math
import xml.etree.ElementTree as ET
import zipfile
from typing import Any

LEAKAGE_COLUMN_NAMES = {
    "final_subject_marks",
    "final_marks",
    "final_subject_result",
    "actual_result",
    "exam_result",
    "final_grade",
    "semester_result",
}

SENSITIVE_EXCLUDED_COLUMNS = {
    "gender",
    "caste",
    "religion",
    "race",
    "ethnicity",
    "disability",
}

REQUIRED_FEATURE_COLUMNS = [
    "student_id",
    "department",
    "semester",
    "subject_code",
    "attendance",
    "internal_marks",
    "assignment_marks",
    "practical_marks",
    "class_test_marks",
    "previous_semester_percentage",
    "previous_backlogs",
]


def _normalize_key(key: str) -> str:
    return "_".join(str(key).strip().lower().replace("-", " ").split())


def _is_finite_number(val: Any) -> bool:
    if val is None or val == "" or isinstance(val, bool):
        return False
    try:
        f = float(val)
        return math.isfinite(f)
    except (ValueError, TypeError):
        return False


def strip_leakage_fields(row: dict[str, Any]) -> dict[str, Any]:
    return {
        k: v
        for k, v in row.items()
        if _normalize_key(k) not in LEAKAGE_COLUMN_NAMES
        and _normalize_key(k) not in SENSITIVE_EXCLUDED_COLUMNS
    }


def validate_academic_entry(
    entry: dict[str, float],
    limits: dict[str, float] | None = None,
) -> list[str]:
    limits = limits or {}
    max_int = float(limits.get("maxInternalMarks", 30))
    max_assign = float(limits.get("maxAssignmentMarks", 20))
    max_prac = float(limits.get("maxPracticalMarks", 25))
    max_ct = float(limits.get("maxClassTestMarks", 25))

    errors: list[str] = []

    def check_range(name: str, key: str, lo: float, hi: float, is_int: bool = False) -> None:
        v = entry.get(key)
        if not _is_finite_number(v):
            errors.append(f"{name} must be a valid number.")
            return
        fv = float(v)  # type: ignore[arg-type]
        if fv < lo or fv > hi:
            errors.append(f"{name} must be between {lo:g} and {hi:g}.")
        elif is_int and not fv.is_integer():
            errors.append(f"{name} must be a whole number.")

    check_range("Attendance", "attendance", 0, 100)
    check_range("Internal marks", "internalMarks", 0, max_int)
    check_range("Assignment marks", "assignmentMarks", 0, max_assign)
    check_range("Practical marks", "practicalMarks", 0, max_prac)
    check_range("Class test marks", "classTestMarks", 0, max_ct)
    check_range("Previous semester percentage", "previousSemesterPercentage", 0, 100)
    check_range("Previous backlogs", "previousBacklogs", 0, 20, is_int=True)
    if entry.get("studyHours") is not None:
        check_range("Study hours", "studyHours", 0, 18)

    return errors


def validate_dataset_rows(
    raw_rows: list[dict[str, Any]],
    require_target_label: bool = False,
) -> dict[str, Any]:
    missing_counts: dict[str, int] = {col: 0 for col in REQUIRED_FEATURE_COLUMNS}
    leakage_detected: set[str] = set()
    seen_keys: set[str] = set()
    duplicate_keys = 0
    errors: list[dict[str, Any]] = []
    valid_rows: list[dict[str, Any]] = []

    for idx, raw in enumerate(raw_rows):
        row_num = idx + 1
        norm: dict[str, Any] = {}
        for k, v in raw.items():
            nk = _normalize_key(k)
            if nk in LEAKAGE_COLUMN_NAMES:
                leakage_detected.add(nk)
            norm[nk] = v

        row_errors: list[str] = []
        for col in REQUIRED_FEATURE_COLUMNS:
            val = norm.get(col)
            if val is None or str(val).strip() == "":
                missing_counts[col] += 1
                row_errors.append(f"Missing {col}")

        student_id = str(norm.get("student_id", "")).strip()
        department = str(norm.get("department", "")).strip()
        subject_code = str(norm.get("subject_code", "")).strip()

        semester = float(norm["semester"]) if _is_finite_number(norm.get("semester")) else float("nan")
        attendance = float(norm["attendance"]) if _is_finite_number(norm.get("attendance")) else float("nan")
        internal_marks = float(norm["internal_marks"]) if _is_finite_number(norm.get("internal_marks")) else float("nan")
        assignment_marks = float(norm["assignment_marks"]) if _is_finite_number(norm.get("assignment_marks")) else float("nan")
        practical_marks = float(norm["practical_marks"]) if _is_finite_number(norm.get("practical_marks")) else float("nan")
        class_test_marks = float(norm["class_test_marks"]) if _is_finite_number(norm.get("class_test_marks")) else float("nan")
        prev_pct = (
            float(norm["previous_semester_percentage"])
            if _is_finite_number(norm.get("previous_semester_percentage"))
            else float("nan")
        )
        prev_backlogs = (
            float(norm["previous_backlogs"])
            if _is_finite_number(norm.get("previous_backlogs"))
            else float("nan")
        )
        study_hours = (
            float(norm["study_hours"])
            if _is_finite_number(norm.get("study_hours"))
            else 2.5
        )

        if not math.isfinite(semester) or semester < 1 or semester > 10 or not semester.is_integer():
            row_errors.append("semester must be an integer between 1 and 10")
        if not math.isfinite(attendance) or attendance < 0 or attendance > 100:
            row_errors.append("attendance must be 0–100")
        if not math.isfinite(internal_marks) or internal_marks < 0 or internal_marks > 30:
            row_errors.append("internal_marks must be 0–30")
        if not math.isfinite(assignment_marks) or assignment_marks < 0 or assignment_marks > 20:
            row_errors.append("assignment_marks must be 0–20")
        if not math.isfinite(practical_marks) or practical_marks < 0 or practical_marks > 25:
            row_errors.append("practical_marks must be 0–25")
        if not math.isfinite(class_test_marks) or class_test_marks < 0 or class_test_marks > 25:
            row_errors.append("class_test_marks must be 0–25")
        if not math.isfinite(prev_pct) or prev_pct < 0 or prev_pct > 100:
            row_errors.append("previous_semester_percentage must be 0–100")
        if not math.isfinite(prev_backlogs) or prev_backlogs < 0 or prev_backlogs > 20:
            row_errors.append("previous_backlogs must be 0–20")

        dedup_key = f"{student_id.upper()}::{department.upper()}::{int(semester) if math.isfinite(semester) else 0}::{subject_code.upper()}"
        if student_id and subject_code:
            if dedup_key in seen_keys:
                duplicate_keys += 1
                row_errors.append("Duplicate student/department/semester/subject row")
            else:
                seen_keys.add(dedup_key)

        target_result = str(norm.get("final_subject_result") or norm.get("actual_result") or "").strip().upper()
        if require_target_label and target_result not in ("PASS", "FAIL"):
            row_errors.append("final_subject_result must be PASS or FAIL")

        if row_errors:
            errors.append(
                {
                    "rowIndex": row_num,
                    "studentId": student_id or "(missing)",
                    "subjectCode": subject_code or "(missing)",
                    "errors": row_errors,
                }
            )
        else:
            row_obj: dict[str, Any] = {
                "rowIndex": row_num,
                "student_id": student_id,
                "department": department,
                "semester": int(semester),
                "academic_year": str(norm.get("academic_year") or "2025-26"),
                "subject_code": subject_code,
                "attendance": attendance,
                "internal_marks": internal_marks,
                "assignment_marks": assignment_marks,
                "practical_marks": practical_marks,
                "class_test_marks": class_test_marks,
                "previous_semester_percentage": prev_pct,
                "previous_backlogs": int(prev_backlogs),
                "study_hours": study_hours,
            }
            if target_result in ("PASS", "FAIL"):
                row_obj["final_subject_result"] = target_result
            if _is_finite_number(norm.get("final_subject_marks")):
                row_obj["final_subject_marks"] = float(norm["final_subject_marks"])
            valid_rows.append(row_obj)

    return {
        "totalRows": len(raw_rows),
        "validRowsCount": len(valid_rows),
        "invalidRowsCount": len(errors),
        "duplicateKeysCount": duplicate_keys,
        "missingFieldCounts": missing_counts,
        "leakageColumnsDetected": sorted(leakage_detected),
        "errors": errors,
        "validRows": valid_rows,
    }


def _col_letters_to_index(ref: str) -> int:
    letters = "".join(ch for ch in ref if ch.isalpha()).upper()
    idx = 0
    for ch in letters:
        idx = idx * 26 + (ord(ch) - ord("A") + 1)
    return max(0, idx - 1)


def parse_spreadsheet_bytes(filename: str, data: bytes) -> list[dict[str, Any]]:
    lower = filename.lower()
    if lower.endswith(".csv"):
        text = data.decode("utf-8-sig", errors="replace")
        reader = csv.DictReader(io.StringIO(text))
        return [dict(row) for row in reader if any(str(v or "").strip() for v in row.values())]

    if lower.endswith(".xlsx"):
        with zipfile.ZipFile(io.BytesIO(data), "r") as zf:
            shared_strings: list[str] = []
            if "xl/sharedStrings.xml" in zf.namelist():
                ss_root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
                for si in ss_root.iter():
                    if si.tag.endswith("}si") or si.tag == "si":
                        parts = [t.text or "" for t in si.iter() if t.tag.endswith("}t") or t.tag == "t"]
                        shared_strings.append("".join(parts))

            sheet_names = sorted(
                n for n in zf.namelist() if n.startswith("xl/worksheets/sheet") and n.endswith(".xml")
            )
            if not sheet_names:
                return []
            ws_root = ET.fromstring(zf.read(sheet_names[0]))
            parsed_rows: list[list[str]] = []
            for row_el in ws_root.iter():
                if not (row_el.tag.endswith("}row") or row_el.tag == "row"):
                    continue
                row_vals: dict[int, str] = {}
                max_col = -1
                for cell in row_el:
                    if not (cell.tag.endswith("}c") or cell.tag == "c"):
                        continue
                    ref = cell.attrib.get("r", "")
                    col_idx = _col_letters_to_index(ref) if ref else (max_col + 1)
                    max_col = max(max_col, col_idx)
                    ctype = cell.attrib.get("t", "")
                    val_text = ""
                    if ctype == "inlineStr":
                        val_text = "".join(t.text or "" for t in cell.iter() if t.tag.endswith("}t") or t.tag == "t")
                    else:
                        v_el = next((c for c in cell if c.tag.endswith("}v") or c.tag == "v"), None)
                        if v_el is not None and v_el.text is not None:
                            if ctype == "s":
                                try:
                                    val_text = shared_strings[int(v_el.text)]
                                except (ValueError, IndexError):
                                    val_text = v_el.text
                            else:
                                val_text = v_el.text
                    row_vals[col_idx] = val_text
                if max_col >= 0:
                    parsed_rows.append([row_vals.get(i, "") for i in range(max_col + 1)])

            if len(parsed_rows) < 2:
                return []
            headers = [h.strip() for h in parsed_rows[0]]
            out: list[dict[str, Any]] = []
            for vals in parsed_rows[1:]:
                if not any(str(v).strip() for v in vals):
                    continue
                row_dict = {
                    headers[i]: vals[i] if i < len(vals) else ""
                    for i in range(len(headers))
                    if headers[i]
                }
                out.append(row_dict)
            return out

    raise ValueError("Unsupported spreadsheet format. Please upload a .csv or .xlsx file.")


def rows_to_csv_bytes(rows: list[dict[str, Any]]) -> bytes:
    if not rows:
        return b""
    buf = io.StringIO()
    fieldnames = list(rows[0].keys())
    writer = csv.DictWriter(buf, fieldnames=fieldnames)
    writer.writeheader()
    for r in rows:
        writer.writerow(r)
    return buf.getvalue().encode("utf-8")


def _xml_escape(text: str) -> str:
    return (
        text.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
        .replace("'", "&apos;")
    )


def _col_index_to_letters(idx: int) -> str:
    letters = ""
    n = idx + 1
    while n > 0:
        n, rem = divmod(n - 1, 26)
        letters = chr(65 + rem) + letters
    return letters


def rows_to_xlsx_bytes(rows: list[dict[str, Any]], sheet_name: str = "Predictions") -> bytes:
    headers = list(rows[0].keys()) if rows else ["Status"]
    table_rows: list[list[Any]] = [headers]
    for r in rows:
        table_rows.append([r.get(h, "") for h in headers])

    sheet_xml_rows: list[str] = []
    for r_idx, vals in enumerate(table_rows, start=1):
        cells_xml: list[str] = []
        for c_idx, val in enumerate(vals):
            ref = f"{_col_index_to_letters(c_idx)}{r_idx}"
            if isinstance(val, (int, float)) and not isinstance(val, bool) and math.isfinite(float(val)):
                cells_xml.append(f'<c r="{ref}" t="n"><v>{val}</v></c>')
            else:
                txt = _xml_escape(str(val if val is not None else ""))
                cells_xml.append(f'<c r="{ref}" t="inlineStr"><is><t>{txt}</t></is></c>')
        sheet_xml_rows.append(f'<row r="{r_idx}">{"".join(cells_xml)}</row>')

    worksheet_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        f'<sheetData>{"".join(sheet_xml_rows)}</sheetData>'
        "</worksheet>"
    )
    workbook_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        f'<sheets><sheet name="{_xml_escape(sheet_name[:31])}" sheetId="1" r:id="rId1"/></sheets>'
        "</workbook>"
    )
    content_types_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        "</Types>"
    )
    root_rels_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        "</Relationships>"
    )
    wb_rels_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
        "</Relationships>"
    )

    out_buf = io.BytesIO()
    with zipfile.ZipFile(out_buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", content_types_xml)
        zf.writestr("_rels/.rels", root_rels_xml)
        zf.writestr("xl/workbook.xml", workbook_xml)
        zf.writestr("xl/_rels/workbook.xml.rels", wb_rels_xml)
        zf.writestr("xl/worksheets/sheet1.xml", worksheet_xml)
    return out_buf.getvalue()
