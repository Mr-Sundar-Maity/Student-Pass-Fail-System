import type {
  FeatureVector,
  InstitutionalRules,
  PredictionOutcome,
  RiskLevel,
  SemesterAssessmentResult,
  SemesterStatus,
} from './types';

export const DEFAULT_INSTITUTIONAL_RULES: InstitutionalRules = {
  minAttendancePct: 75,
  minInternalPct: 40,
  lowRiskThreshold: 0.25,
  highRiskThreshold: 0.60,
  maxAllowedBacklogs: 2,
  minCreditPassRatio: 0.65,
  mandatorySubjectCodes: ['CS301', 'CS302'],
};

export function classifyRisk(failProbability: number, rules: InstitutionalRules): RiskLevel {
  if (failProbability < rules.lowRiskThreshold) return 'Low';
  if (failProbability <= rules.highRiskThreshold) return 'Medium';
  return 'High';
}

export function generateRecommendations(
  features: FeatureVector,
  prediction: PredictionOutcome,
  risk: RiskLevel,
  rules: InstitutionalRules,
  multipleAtRiskSubjectsCount = 1
): string[] {
  const recs: string[] = [];

  if (features.attendance < rules.minAttendancePct) {
    recs.push(
      `Attendance (${features.attendance.toFixed(1)}%) is below the ${rules.minAttendancePct}% threshold. Improve class attendance immediately and consult faculty regarding condonation or attendance recovery.`
    );
  }

  const combinedFormativePct = (features.internalPct + features.assignmentPct) / 2;
  if (combinedFormativePct < rules.minInternalPct || features.classTestPct < rules.minInternalPct) {
    recs.push(
      'Internal assessment and assignment performance is below target. Review core course topics, complete pending assignments, and request targeted faculty feedback before final exams.'
    );
  }

  if (features.previousSemesterPercentage < 55 || features.previousBacklogs >= 1) {
    recs.push(
      'Prior academic performance indicates foundational gaps. Adopt a structured weekly revision schedule and join faculty mentoring or peer tutoring sessions.'
    );
  }

  if (multipleAtRiskSubjectsCount >= 2 || risk === 'High' || prediction === 'FAIL') {
    recs.push(
      'Multiple risk indicators detected. Arrange an academic-support meeting with the faculty advisor and prioritize high-risk or mandatory-pass subjects first.'
    );
  }

  if (recs.length === 0) {
    recs.push(
      'Current attendance and internal assessments are on track. Maintain consistent revision and complete remaining coursework on schedule.'
    );
  }

  return recs;
}

export function evaluateSemesterOutcome(
  params: {
    studentId: number;
    studentNumber: string;
    studentName: string;
    departmentName: string;
    semesterId: number;
    semesterNumber: number;
    academicYear: string;
    subjects: Array<{
      subjectId: number;
      subjectCode: string;
      subjectName: string;
      credits: number;
      isMandatoryPass: boolean;
      prediction: PredictionOutcome | 'UNPREDICTED';
      failProbability: number | null;
      risk: RiskLevel | null;
      modelVersion: string | null;
    }>;
  },
  rules: InstitutionalRules
): SemesterAssessmentResult {
  const totalSubjects = params.subjects.length;
  let predictedPassSubjects = 0;
  let predictedFailSubjects = 0;
  let totalCredits = 0;
  let earnedCreditsEstimate = 0;
  const mandatoryFailures: string[] = [];
  const ruleNotes: string[] = [];

  for (const sub of params.subjects) {
    totalCredits += sub.credits;
    const isMandatory =
      sub.isMandatoryPass || rules.mandatorySubjectCodes.includes(sub.subjectCode.toUpperCase());

    if (sub.prediction === 'PASS') {
      predictedPassSubjects += 1;
      earnedCreditsEstimate += sub.credits;
    } else if (sub.prediction === 'FAIL') {
      predictedFailSubjects += 1;
      if (isMandatory) {
        mandatoryFailures.push(sub.subjectCode);
      }
    }
  }

  const creditPassRatio = totalCredits > 0 ? earnedCreditsEstimate / totalCredits : 0;

  let status: SemesterStatus = 'LIKELY PASS';
  let summaryRisk: RiskLevel = 'Low';

  const unpredictedCount = params.subjects.filter((s) => s.prediction === 'UNPREDICTED').length;
  if (unpredictedCount > 0) {
    ruleNotes.push(`${unpredictedCount} enrolled subject(s) do not have a saved prediction yet.`);
  }

  if (
    predictedFailSubjects > rules.maxAllowedBacklogs ||
    creditPassRatio < rules.minCreditPassRatio ||
    mandatoryFailures.length > 0
  ) {
    status = 'AT RISK OF DETENTION';
    summaryRisk = 'High';
  } else if (predictedFailSubjects > 0) {
    status = 'PROGRESSION WITH BACKLOGS';
    summaryRisk = 'Medium';
  } else {
    const hasMediumSubject = params.subjects.some((s) => s.risk === 'Medium' || s.risk === 'High');
    status = 'LIKELY PASS';
    summaryRisk = hasMediumSubject ? 'Medium' : 'Low';
  }

  if (mandatoryFailures.length > 0) {
    ruleNotes.push(`Mandatory-pass subject(s) predicted at risk: ${mandatoryFailures.join(', ')}.`);
  }
  ruleNotes.push(
    `Estimated credit pass ratio: ${(creditPassRatio * 100).toFixed(1)}% (minimum rule: ${(rules.minCreditPassRatio * 100).toFixed(0)}%).`
  );
  ruleNotes.push(
    `Predicted subject backlogs: ${predictedFailSubjects} (maximum allowed for progression: ${rules.maxAllowedBacklogs}).`
  );
  ruleNotes.push(
    'Advisory note: Semester status aggregates subject-level predictions using institutional credit & mandatory-pass rules rather than averaging probabilities.'
  );

  const recommendations: string[] = [];
  if (mandatoryFailures.length > 0) {
    recommendations.push(
      `Prioritize mandatory-pass subjects (${mandatoryFailures.join(', ')}) immediately through remedial classes and weekly faculty check-ins.`
    );
  }
  if (predictedFailSubjects >= 2) {
    recommendations.push(
      'Arrange an academic-support meeting with the department advisor to create a structured exam recovery plan across flagged subjects.'
    );
  }
  if (creditPassRatio < rules.minCreditPassRatio) {
    recommendations.push(
      'Focus effort on higher-credit subjects to meet the minimum semester credit progression requirement.'
    );
  }
  if (recommendations.length === 0) {
    recommendations.push(
      'Projected to satisfy semester credit and mandatory-pass requirements. Continue monitoring attendance and class tests.'
    );
  }

  return {
    studentId: params.studentId,
    studentNumber: params.studentNumber,
    studentName: params.studentName,
    departmentName: params.departmentName,
    semesterId: params.semesterId,
    semesterNumber: params.semesterNumber,
    academicYear: params.academicYear,
    status,
    summaryRisk,
    totalSubjects,
    predictedPassSubjects,
    predictedFailSubjects,
    totalCredits,
    earnedCreditsEstimate,
    creditPassRatio,
    mandatoryFailures,
    subjectBreakdown: params.subjects,
    recommendations,
    ruleNotes,
  };
}
