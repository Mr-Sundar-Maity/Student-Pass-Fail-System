export type UserRole = 'admin' | 'faculty' | 'student';

export type PredictionOutcome = 'PASS' | 'FAIL';
export type RiskLevel = 'Low' | 'Medium' | 'High';
export type SemesterStatus = 'LIKELY PASS' | 'PROGRESSION WITH BACKLOGS' | 'AT RISK OF DETENTION';

export type AlgorithmId =
  | 'logistic_regression'
  | 'decision_tree'
  | 'random_forest'
  | 'svm';

export interface AuthUser {
  id: number;
  username: string;
  email: string;
  name: string;
  role: UserRole;
  active: boolean;
  studentId?: number | null;
  studentNumber?: string | null;
  facultyId?: number | null;
  facultyNumber?: string | null;
  departmentId?: number | null;
  departmentName?: string | null;
}

export interface Department {
  id: number;
  name: string;
  code: string;
}

export interface Semester {
  id: number;
  semesterNumber: number;
  academicYear: string;
  isCurrent: boolean;
}

export interface Subject {
  id: number;
  subjectCode: string;
  subjectName: string;
  departmentId: number;
  departmentCode?: string;
  departmentName?: string;
  semesterId: number;
  semesterNumber?: number;
  credits: number;
  maxInternalMarks: number;
  maxAssignmentMarks: number;
  maxPracticalMarks: number;
  maxClassTestMarks: number;
  passRulePct: number;
  isMandatoryPass: boolean;
}

export interface StudentProfile {
  id: number;
  userId: number | null;
  studentNumber: string;
  name: string;
  email: string;
  departmentId: number;
  departmentCode?: string;
  departmentName: string;
  semesterId: number;
  semesterNumber: number;
  academicYear: string;
  previousSemesterPercentage: number;
  previousBacklogs: number;
  archived: boolean;
}

export interface FacultyProfile {
  id: number;
  userId: number | null;
  facultyNumber: string;
  name: string;
  email: string;
  departmentId: number;
  departmentName: string;
  assignedSubjectIds: number[];
}

export interface AcademicRecordRow {
  enrollmentId: number;
  studentId: number;
  studentNumber: string;
  studentName: string;
  departmentName: string;
  subjectId: number;
  subjectCode: string;
  subjectName: string;
  credits: number;
  semesterId: number;
  semesterNumber: number;
  academicYear: string;
  attendance: number;
  internalMarks: number;
  maxInternalMarks: number;
  assignmentMarks: number;
  maxAssignmentMarks: number;
  practicalMarks: number;
  maxPracticalMarks: number;
  classTestMarks: number;
  maxClassTestMarks: number;
  previousSemesterPercentage: number;
  previousBacklogs: number;
  studyHours: number;
  updatedAt: string;
}

export interface FeatureVector {
  attendance: number;
  internalPct: number;
  assignmentPct: number;
  practicalPct: number;
  classTestPct: number;
  previousSemesterPercentage: number;
  previousBacklogs: number;
  studyHours: number;
}

export interface InstitutionalRules {
  minAttendancePct: number;
  minInternalPct: number;
  lowRiskThreshold: number; // e.g. 0.25 (below 25% fail probability)
  highRiskThreshold: number; // e.g. 0.60 (above 60% fail probability)
  maxAllowedBacklogs: number;
  minCreditPassRatio: number; // e.g. 0.60
  mandatorySubjectCodes: string[];
}

export interface ConfusionMatrix {
  tpFail: number; // Predicted FAIL, Actual FAIL
  fpFail: number; // Predicted FAIL, Actual PASS
  fnFail: number; // Predicted PASS, Actual FAIL
  tnPass: number; // Predicted PASS, Actual PASS
}

export interface EvaluationMetrics {
  accuracy: number;
  precisionFail: number;
  recallFail: number;
  f1Fail: number;
  rocAuc: number;
  confusionMatrix: ConfusionMatrix;
  trainSize: number;
  testSize: number;
  failRateTest: number;
  calibrated: boolean;
  limitations: string[];
}

export interface ModelVersionRecord {
  id: number;
  algorithmId: AlgorithmId;
  modelName: string;
  version: string;
  datasetName: string;
  metrics: EvaluationMetrics;
  artifactPath?: string;
  isActive: boolean;
  createdAt: string;
}

export interface FeatureImpact {
  feature: string;
  label: string;
  valueDisplay: string;
  impactDirection: 'risk' | 'supportive' | 'neutral';
  summary: string;
  magnitude?: number;
  weight?: number;
}

export interface PredictionRecord {
  id: number;
  studentId: number;
  studentNumber: string;
  studentName: string;
  subjectId: number;
  subjectCode: string;
  subjectName: string;
  semesterNumber: number;
  academicYear: string;
  prediction: PredictionOutcome;
  failProbability: number;
  passProbability: number;
  calibrated: boolean;
  risk: RiskLevel;
  modelVersion: string;
  algorithmName: string;
  recommendations: string[];
  explanations: FeatureImpact[];
  predictedByName: string;
  createdAt: string;
}

export interface DatasetRowInput {
  rowIndex: number;
  student_id: string;
  department: string;
  semester: number;
  academic_year?: string;
  subject_code: string;
  attendance: number;
  internal_marks: number;
  assignment_marks: number;
  practical_marks: number;
  class_test_marks: number;
  previous_semester_percentage: number;
  previous_backlogs: number;
  study_hours?: number;
  final_subject_marks?: number;
  final_subject_result?: string;
}

export interface RowValidationError {
  rowIndex: number;
  studentId: string;
  subjectCode: string;
  errors: string[];
}

export interface DatasetValidationReport {
  totalRows: number;
  validRowsCount: number;
  invalidRowsCount: number;
  duplicateKeysCount: number;
  missingFieldCounts: Record<string, number>;
  leakageColumnsDetected: string[];
  errors: RowValidationError[];
  validRows: DatasetRowInput[];
}

export interface BulkPredictionRowResult {
  rowIndex: number;
  studentId: string;
  department: string;
  semester: number;
  subjectCode: string;
  attendance: number;
  internalMarks: number;
  assignmentMarks: number;
  prediction: PredictionOutcome;
  failProbability: number;
  risk: RiskLevel;
  recommendations: string[];
}

export interface PredictionBatchSummary {
  id: number;
  filename: string;
  uploadedByName: string;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  passCount: number;
  failCount: number;
  highRiskCount: number;
  modelVersion: string;
  createdAt: string;
}

export interface SemesterAssessmentResult {
  studentId: number;
  studentNumber: string;
  studentName: string;
  departmentName: string;
  semesterId: number;
  semesterNumber: number;
  academicYear: string;
  status: SemesterStatus;
  summaryRisk: RiskLevel;
  totalSubjects: number;
  predictedPassSubjects: number;
  predictedFailSubjects: number;
  totalCredits: number;
  earnedCreditsEstimate: number;
  creditPassRatio: number;
  mandatoryFailures: string[];
  subjectBreakdown: Array<{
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
  recommendations: string[];
  ruleNotes: string[];
}
