import type { DatasetRowInput, DatasetValidationReport, RowValidationError } from './types';

export const LEAKAGE_COLUMNS = [
  'final_subject_marks',
  'final_exam_marks',
  'final_total_marks',
  'final_subject_result',
  'actual_result',
  'official_grade',
] as const;

export const REQUIRED_PREDICTION_COLUMNS = [
  'student_id',
  'department',
  'semester',
  'subject_code',
  'attendance',
  'internal_marks',
  'assignment_marks',
  'practical_marks',
  'class_test_marks',
  'previous_semester_percentage',
  'previous_backlogs',
] as const;

export interface AssessmentCaps {
  maxInternalMarks: number;
  maxAssignmentMarks: number;
  maxPracticalMarks: number;
  maxClassTestMarks: number;
}

export const DEFAULT_ASSESSMENT_CAPS: AssessmentCaps = {
  maxInternalMarks: 30,
  maxAssignmentMarks: 20,
  maxPracticalMarks: 25,
  maxClassTestMarks: 25,
};

function toFiniteNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

export function validateAcademicEntry(
  input: {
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
): string[] {
  const errors: string[] = [];
  if (!Number.isFinite(input.attendance) || input.attendance < 0 || input.attendance > 100) {
    errors.push('Attendance must be between 0 and 100%.');
  }
  if (!Number.isFinite(input.internalMarks) || input.internalMarks < 0 || input.internalMarks > caps.maxInternalMarks) {
    errors.push(`Internal marks must be between 0 and ${caps.maxInternalMarks}.`);
  }
  if (!Number.isFinite(input.assignmentMarks) || input.assignmentMarks < 0 || input.assignmentMarks > caps.maxAssignmentMarks) {
    errors.push(`Assignment marks must be between 0 and ${caps.maxAssignmentMarks}.`);
  }
  if (!Number.isFinite(input.practicalMarks) || input.practicalMarks < 0 || input.practicalMarks > caps.maxPracticalMarks) {
    errors.push(`Practical marks must be between 0 and ${caps.maxPracticalMarks}.`);
  }
  if (!Number.isFinite(input.classTestMarks) || input.classTestMarks < 0 || input.classTestMarks > caps.maxClassTestMarks) {
    errors.push(`Class test marks must be between 0 and ${caps.maxClassTestMarks}.`);
  }
  if (
    !Number.isFinite(input.previousSemesterPercentage) ||
    input.previousSemesterPercentage < 0 ||
    input.previousSemesterPercentage > 100
  ) {
    errors.push('Previous semester percentage must be between 0 and 100.');
  }
  if (!Number.isInteger(input.previousBacklogs) || input.previousBacklogs < 0 || input.previousBacklogs > 20) {
    errors.push('Previous backlogs must be an integer between 0 and 20.');
  }
  if (input.studyHours !== undefined && (!Number.isFinite(input.studyHours) || input.studyHours < 0 || input.studyHours > 18)) {
    errors.push('Study hours must be between 0 and 18 hours/day.');
  }
  return errors;
}

export function validateDatasetRows(
  rawRows: Record<string, unknown>[],
  options: { requireTargetLabel?: boolean; caps?: AssessmentCaps } = {}
): DatasetValidationReport {
  const caps = options.caps ?? DEFAULT_ASSESSMENT_CAPS;
  const missingFieldCounts: Record<string, number> = {};
  const leakageColumnsDetected: string[] = [];
  const seenKeys = new Set<string>();
  let duplicateKeysCount = 0;
  const errors: RowValidationError[] = [];
  const validRows: DatasetRowInput[] = [];

  if (rawRows.length > 0) {
    const sampleKeys = Object.keys(rawRows[0]).map((k) => k.trim().toLowerCase());
    for (const col of LEAKAGE_COLUMNS) {
      if (sampleKeys.includes(col)) {
        leakageColumnsDetected.push(col);
      }
    }
  }

  rawRows.forEach((raw, idx) => {
    const normalized: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(raw)) {
      normalized[key.trim().toLowerCase()] = val;
    }

    const rowIndex = idx + 1;
    const rowErrors: string[] = [];

    const studentId = String(normalized['student_id'] ?? '').trim();
    const department = String(normalized['department'] ?? '').trim();
    const subjectCode = String(normalized['subject_code'] ?? '').trim().toUpperCase();
    const academicYear = String(normalized['academic_year'] ?? '2025-26').trim();
    const semester = toFiniteNumber(normalized['semester']);

    const trackMissing = (field: string, present: boolean) => {
      if (!present) {
        missingFieldCounts[field] = (missingFieldCounts[field] ?? 0) + 1;
      }
    };

    trackMissing('student_id', Boolean(studentId));
    trackMissing('department', Boolean(department));
    trackMissing('subject_code', Boolean(subjectCode));
    trackMissing('semester', semester !== null);

    if (!studentId) rowErrors.push('Missing student_id');
    if (!department) rowErrors.push('Missing department');
    if (!subjectCode) rowErrors.push('Missing subject_code');
    if (semester === null || !Number.isInteger(semester) || semester < 1 || semester > 10) {
      rowErrors.push('semester must be an integer between 1 and 10');
    }

    const attendance = toFiniteNumber(normalized['attendance']);
    const internalMarks = toFiniteNumber(normalized['internal_marks']);
    const assignmentMarks = toFiniteNumber(normalized['assignment_marks']);
    const practicalMarks = toFiniteNumber(normalized['practical_marks']);
    const classTestMarks = toFiniteNumber(normalized['class_test_marks']);
    const prevPct = toFiniteNumber(normalized['previous_semester_percentage']);
    const prevBacklogs = toFiniteNumber(normalized['previous_backlogs']);
    const studyHours = toFiniteNumber(normalized['study_hours']);

    trackMissing('attendance', attendance !== null);
    trackMissing('internal_marks', internalMarks !== null);
    trackMissing('assignment_marks', assignmentMarks !== null);
    trackMissing('practical_marks', practicalMarks !== null);
    trackMissing('class_test_marks', classTestMarks !== null);
    trackMissing('previous_semester_percentage', prevPct !== null);
    trackMissing('previous_backlogs', prevBacklogs !== null);

    if (attendance === null) rowErrors.push('Missing attendance');
    if (internalMarks === null) rowErrors.push('Missing internal_marks');
    if (assignmentMarks === null) rowErrors.push('Missing assignment_marks');
    if (practicalMarks === null) rowErrors.push('Missing practical_marks');
    if (classTestMarks === null) rowErrors.push('Missing class_test_marks');
    if (prevPct === null) rowErrors.push('Missing previous_semester_percentage');
    if (prevBacklogs === null) rowErrors.push('Missing previous_backlogs');

    if (
      attendance !== null &&
      internalMarks !== null &&
      assignmentMarks !== null &&
      practicalMarks !== null &&
      classTestMarks !== null &&
      prevPct !== null &&
      prevBacklogs !== null
    ) {
      rowErrors.push(
        ...validateAcademicEntry(
          {
            attendance,
            internalMarks,
            assignmentMarks,
            practicalMarks,
            classTestMarks,
            previousSemesterPercentage: prevPct,
            previousBacklogs: Math.trunc(prevBacklogs),
            studyHours: studyHours ?? undefined,
          },
          caps
        )
      );
      if (!Number.isInteger(prevBacklogs)) {
        rowErrors.push('previous_backlogs must be an integer');
      }
    }

    const rawResult = normalized['final_subject_result'] !== undefined
      ? String(normalized['final_subject_result']).trim().toUpperCase()
      : undefined;

    if (options.requireTargetLabel) {
      if (rawResult !== 'PASS' && rawResult !== 'FAIL') {
        rowErrors.push('Training dataset requires final_subject_result to be PASS or FAIL');
      }
    }

    const dedupeKey = `${studentId}|${subjectCode}|${semester ?? ''}|${academicYear}`;
    if (studentId && subjectCode && semester !== null) {
      if (seenKeys.has(dedupeKey)) {
        duplicateKeysCount += 1;
        rowErrors.push(`Duplicate record detected for (${studentId}, ${subjectCode}, Sem ${semester}, ${academicYear})`);
      } else {
        seenKeys.add(dedupeKey);
      }
    }

    if (rowErrors.length > 0) {
      errors.push({
        rowIndex,
        studentId: studentId || '(blank)',
        subjectCode: subjectCode || '(blank)',
        errors: rowErrors,
      });
    } else {
      validRows.push({
        rowIndex,
        student_id: studentId,
        department,
        semester: semester!,
        academic_year: academicYear,
        subject_code: subjectCode,
        attendance: attendance!,
        internal_marks: internalMarks!,
        assignment_marks: assignmentMarks!,
        practical_marks: practicalMarks!,
        class_test_marks: classTestMarks!,
        previous_semester_percentage: prevPct!,
        previous_backlogs: prevBacklogs!,
        study_hours: studyHours ?? 2.5,
        final_subject_marks: toFiniteNumber(normalized['final_subject_marks']) ?? undefined,
        final_subject_result: rawResult,
      });
    }
  });

  return {
    totalRows: rawRows.length,
    validRowsCount: validRows.length,
    invalidRowsCount: errors.length,
    duplicateKeysCount,
    missingFieldCounts,
    leakageColumnsDetected,
    errors,
    validRows,
  };
}

export function stripLeakageFields<T extends Record<string, unknown>>(row: T): Omit<T, (typeof LEAKAGE_COLUMNS)[number]> {
  const copy = { ...row };
  for (const col of LEAKAGE_COLUMNS) {
    delete copy[col];
  }
  return copy;
}
