from typing import Any

DEFAULT_INSTITUTIONAL_RULES: dict[str, Any] = {
    "minAttendancePct": 75,
    "minInternalPct": 40,
    "lowRiskThreshold": 0.25,
    "highRiskThreshold": 0.60,
    "maxAllowedBacklogs": 2,
    "minCreditPassRatio": 0.60,
    "mandatorySubjectCodes": ["CS301", "CS302", "IT301", "EC301"],
}


def classify_risk(fail_probability: float, rules: dict[str, Any]) -> str:
    if fail_probability > float(rules["highRiskThreshold"]):
        return "High"
    if fail_probability >= float(rules["lowRiskThreshold"]):
        return "Medium"
    return "Low"


def generate_recommendations(
    fv: dict[str, float],
    prediction: str,
    risk: str,
    rules: dict[str, Any],
    at_risk_subject_count: int = 1,
) -> list[str]:
    recs: list[str] = []
    min_att = float(rules["minAttendancePct"])
    min_int = float(rules["minInternalPct"])

    if fv["attendance"] < min_att:
        recs.append(
            f"Attendance is {fv['attendance']:.0f}%, below the {min_att:.0f}% threshold; prioritize immediate attendance recovery."
        )
    if fv["internalPct"] < min_int:
        recs.append(
            f"Internal score ({fv['internalPct']:.0f}%) is below {min_int:.0f}%; schedule remedial faculty tutorial sessions."
        )
    if fv["assignmentPct"] < 55:
        recs.append(
            "Complete pending coursework and graded assignments to lift continuous assessment weightage."
        )
    if fv["classTestPct"] < 50:
        recs.append(
            "Low class test trend detected; complete weekly practice problem sets and formative mock quizzes."
        )
    if fv["previousBacklogs"] > 0:
        recs.append(
            f"Student carries {int(fv['previousBacklogs'])} prior backlog(s); balance current-term load with structured backlog revision."
        )
    if fv["studyHours"] < 2.0:
        recs.append(
            "Increase structured self-study schedule to at least 2.5–3 hours daily before final examinations."
        )
    if at_risk_subject_count > 1:
        recs.append(
            f"Student is flagged across {at_risk_subject_count} subjects this term; coordinate an advisor academic support plan."
        )
    if not recs:
        if prediction == "PASS" and risk == "Low":
            recs.append(
                "Academic indicators are healthy across attendance and coursework; maintain consistent revision pace."
            )
        else:
            recs.append(
                "Borderline performance profile; schedule one mid-term faculty check-in before final exam preparation."
            )
    return recs


def evaluate_semester_outcome(
    student_id: int,
    student_number: str,
    student_name: str,
    department_name: str,
    semester_id: int,
    semester_number: int,
    academic_year: str,
    subjects: list[dict[str, Any]],
    rules: dict[str, Any],
) -> dict[str, Any]:
    total_credits = sum(float(s["credits"]) for s in subjects)
    earned_credits_estimate = sum(
        float(s["credits"]) for s in subjects if s["prediction"] == "PASS"
    )
    predicted_pass = sum(1 for s in subjects if s["prediction"] == "PASS")
    predicted_fail = sum(1 for s in subjects if s["prediction"] == "FAIL")

    credit_pass_ratio = (earned_credits_estimate / total_credits) if total_credits > 0 else 0.0

    mandatory_codes = {str(c).upper() for c in rules.get("mandatorySubjectCodes", [])}
    mandatory_failures = [
        str(s["subjectCode"])
        for s in subjects
        if s["prediction"] == "FAIL"
        and (bool(s.get("isMandatoryPass")) or str(s["subjectCode"]).upper() in mandatory_codes)
    ]

    rule_notes: list[str] = []
    if len(subjects) == 0:
        rule_notes.append("No subjects are currently enrolled for this semester.")
    else:
        rule_notes.append(
            f"Estimated credit completion: {earned_credits_estimate:g} / {total_credits:g} credits "
            f"({credit_pass_ratio * 100:.1f}%, institutional minimum {float(rules['minCreditPassRatio']) * 100:.0f}%)."
        )
        rule_notes.append(
            f"Predicted subject backlogs: {predicted_fail} (maximum permitted for progression: {int(rules['maxAllowedBacklogs'])})."
        )

    if mandatory_failures:
        rule_notes.append(
            f"Mandatory-pass subject(s) flagged at risk: {', '.join(mandatory_failures)}."
        )

    if len(subjects) == 0:
        status = "PROGRESSION WITH BACKLOGS"
        summary_risk = "Medium"
    elif (
        predicted_fail > int(rules["maxAllowedBacklogs"])
        or credit_pass_ratio < float(rules["minCreditPassRatio"])
        or (len(mandatory_failures) > 0 and predicted_fail >= 2)
    ):
        status = "AT RISK OF DETENTION"
        summary_risk = "High"
    elif predicted_fail > 0 or len(mandatory_failures) > 0:
        status = "PROGRESSION WITH BACKLOGS"
        summary_risk = "High" if mandatory_failures else "Medium"
    else:
        has_high_or_med = any(s.get("risk") in ("High", "Medium") for s in subjects)
        status = "LIKELY PASS"
        summary_risk = "Medium" if has_high_or_med else "Low"

    recommendations: list[str] = []
    if status == "AT RISK OF DETENTION":
        recommendations.append(
            "High semester risk detected: arrange an immediate faculty-advisor intervention meeting and prioritized remedial plan."
        )
    elif status == "PROGRESSION WITH BACKLOGS":
        recommendations.append(
            "Student may progress under backlog rules, but failing subjects require targeted exam preparation and attendance monitoring."
        )
    else:
        recommendations.append(
            "Projected to clear all enrolled semester subjects under current institutional progression rules."
        )

    if mandatory_failures:
        recommendations.append(
            f"Prioritize {', '.join(mandatory_failures)} first, as mandatory-pass requirements apply to progression."
        )

    high_risk_subs = [s["subjectCode"] for s in subjects if s.get("risk") == "High"]
    if high_risk_subs:
        recommendations.append(
            f"Focus weekly tutoring hours on high-risk subjects: {', '.join(high_risk_subs)}."
        )

    return {
        "studentId": student_id,
        "studentNumber": student_number,
        "studentName": student_name,
        "departmentName": department_name,
        "semesterId": semester_id,
        "semesterNumber": semester_number,
        "academicYear": academic_year,
        "status": status,
        "summaryRisk": summary_risk,
        "totalSubjects": len(subjects),
        "predictedPassSubjects": predicted_pass,
        "predictedFailSubjects": predicted_fail,
        "totalCredits": total_credits,
        "earnedCreditsEstimate": earned_credits_estimate,
        "creditPassRatio": credit_pass_ratio,
        "mandatoryFailures": mandatory_failures,
        "subjectBreakdown": subjects,
        "recommendations": recommendations,
        "ruleNotes": rule_notes,
    }
