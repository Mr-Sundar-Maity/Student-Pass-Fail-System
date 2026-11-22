import test from 'node:test';
import assert from 'node:assert/strict';
import { validateAcademicEntry, validateDatasetRows, stripLeakageFields } from './validation';
import {
  extractFeatureVector,
  groupAwareStratifiedSplit,
  predictSubjectOutcome,
  trainCandidateModel,
} from './mlEngine';
import {
  DEFAULT_INSTITUTIONAL_RULES,
  classifyRisk,
  evaluateSemesterOutcome,
  generateRecommendations,
} from './semesterRules';
import { generateSyntheticCollegeDataset } from './sampleDataset';

test('validateAcademicEntry enforces range limits for attendance and marks', () => {
  const valid = validateAcademicEntry({
    attendance: 84,
    internalMarks: 22,
    assignmentMarks: 16,
    practicalMarks: 20,
    classTestMarks: 18,
    previousSemesterPercentage: 72,
    previousBacklogs: 0,
    studyHours: 3.5,
  });
  assert.equal(valid.length, 0);

  const invalid = validateAcademicEntry({
    attendance: 112,
    internalMarks: 40,
    assignmentMarks: -2,
    practicalMarks: 20,
    classTestMarks: 18,
    previousSemesterPercentage: 105,
    previousBacklogs: 1,
  });
  assert.ok(invalid.length >= 4);
});

test('validateDatasetRows catches duplicates, missingness, range errors, and leakage columns', () => {
  const report = validateDatasetRows(
    [
      {
        student_id: 'STU001',
        department: 'CSE',
        semester: 3,
        academic_year: '2025-26',
        subject_code: 'CS301',
        attendance: 88,
        internal_marks: 24,
        assignment_marks: 17,
        practical_marks: 22,
        class_test_marks: 21,
        previous_semester_percentage: 76,
        previous_backlogs: 0,
        final_subject_marks: 82,
        final_subject_result: 'PASS',
      },
      {
        student_id: 'STU001',
        department: 'CSE',
        semester: 3,
        academic_year: '2025-26',
        subject_code: 'CS301',
        attendance: 88,
        internal_marks: 24,
        assignment_marks: 17,
        practical_marks: 22,
        class_test_marks: 21,
        previous_semester_percentage: 76,
        previous_backlogs: 0,
      },
      {
        student_id: 'STU002',
        department: 'CSE',
        semester: 3,
        academic_year: '2025-26',
        subject_code: 'CS301',
        attendance: 150,
        internal_marks: 20,
        assignment_marks: 15,
        practical_marks: 18,
        class_test_marks: 15,
        previous_semester_percentage: 62,
        previous_backlogs: 1,
      },
    ],
    { requireTargetLabel: false }
  );

  assert.equal(report.totalRows, 3);
  assert.equal(report.validRowsCount, 1);
  assert.equal(report.invalidRowsCount, 2);
  assert.equal(report.duplicateKeysCount, 1);
  assert.ok(report.leakageColumnsDetected.includes('final_subject_marks'));
  assert.ok(report.leakageColumnsDetected.includes('final_subject_result'));

  const cleaned = stripLeakageFields({
    student_id: 'STU001',
    attendance: 88,
    final_subject_marks: 82,
    final_subject_result: 'PASS',
  });
  assert.equal('final_subject_marks' in cleaned, false);
  assert.equal('final_subject_result' in cleaned, false);
});

test('groupAwareStratifiedSplit never leaks same student_id across train and test sets', () => {
  const rows = generateSyntheticCollegeDataset(101).map((r) => ({
    student_id: r.student_id,
    label: r.final_subject_result === 'FAIL' ? 1 : 0,
  }));
  const { train, test: testSet } = groupAwareStratifiedSplit(rows, 0.25, 42);
  const trainStudents = new Set(train.map((r) => r.student_id));
  const testStudents = new Set(testSet.map((r) => r.student_id));
  for (const sid of testStudents) {
    assert.equal(trainStudents.has(sid), false, `Student ${sid} leaked across train/test split`);
  }
  assert.ok(train.length > 0 && testSet.length > 0);
});

test('ML models train, evaluate metrics, and distinguish strong vs at-risk students', () => {
  const dataset = generateSyntheticCollegeDataset(2026);
  const rf = trainCandidateModel('random_forest', dataset, {
    datasetName: 'Synthetic College Dataset',
    version: 'v1.0.0',
  });
  const lr = trainCandidateModel('logistic_regression', dataset, {
    datasetName: 'Synthetic College Dataset',
    version: 'v1.0.1',
  });

  assert.ok(rf.metrics.accuracy >= 0.75, `Expected RF accuracy >= 0.75, got ${rf.metrics.accuracy}`);
  assert.ok(lr.metrics.accuracy >= 0.75, `Expected LR accuracy >= 0.75, got ${lr.metrics.accuracy}`);
  assert.ok(rf.metrics.recallFail >= 0.5, `Expected RF fail recall >= 0.5, got ${rf.metrics.recallFail}`);

  const strongFeatures = extractFeatureVector({
    attendance: 94,
    internalMarks: 27,
    assignmentMarks: 19,
    practicalMarks: 23,
    classTestMarks: 22,
    previousSemesterPercentage: 84,
    previousBacklogs: 0,
    studyHours: 4.0,
  });
  const strongPred = predictSubjectOutcome(rf, strongFeatures, DEFAULT_INSTITUTIONAL_RULES);
  assert.equal(strongPred.prediction, 'PASS');
  assert.equal(strongPred.risk, 'Low');

  const atRiskFeatures = extractFeatureVector({
    attendance: 48,
    internalMarks: 7,
    assignmentMarks: 5,
    practicalMarks: 8,
    classTestMarks: 6,
    previousSemesterPercentage: 41,
    previousBacklogs: 3,
    studyHours: 0.8,
  });
  const atRiskPred = predictSubjectOutcome(rf, atRiskFeatures, DEFAULT_INSTITUTIONAL_RULES);
  assert.equal(atRiskPred.prediction, 'FAIL');
  assert.equal(atRiskPred.risk, 'High');
});

test('Semester rules and recommendations follow institutional thresholds', () => {
  assert.equal(classifyRisk(0.15, DEFAULT_INSTITUTIONAL_RULES), 'Low');
  assert.equal(classifyRisk(0.42, DEFAULT_INSTITUTIONAL_RULES), 'Medium');
  assert.equal(classifyRisk(0.78, DEFAULT_INSTITUTIONAL_RULES), 'High');

  const recs = generateRecommendations(
    extractFeatureVector({
      attendance: 60,
      internalMarks: 8,
      assignmentMarks: 6,
      practicalMarks: 12,
      classTestMarks: 7,
      previousSemesterPercentage: 48,
      previousBacklogs: 2,
    }),
    'FAIL',
    'High',
    DEFAULT_INSTITUTIONAL_RULES,
    2
  );
  assert.ok(recs.length >= 3);

  const semResult = evaluateSemesterOutcome(
    {
      studentId: 1,
      studentNumber: 'STU001',
      studentName: 'Aarav Sharma',
      departmentName: 'CSE',
      semesterId: 3,
      semesterNumber: 3,
      academicYear: '2025-26',
      subjects: [
        {
          subjectId: 1,
          subjectCode: 'CS301',
          subjectName: 'Data Structures',
          credits: 4,
          isMandatoryPass: true,
          prediction: 'FAIL',
          failProbability: 0.72,
          risk: 'High',
          modelVersion: 'v1.0.0',
        },
        {
          subjectId: 2,
          subjectCode: 'CS302',
          subjectName: 'Operating Systems',
          credits: 4,
          isMandatoryPass: true,
          prediction: 'PASS',
          failProbability: 0.14,
          risk: 'Low',
          modelVersion: 'v1.0.0',
        },
      ],
    },
    DEFAULT_INSTITUTIONAL_RULES
  );
  assert.equal(semResult.status, 'AT RISK OF DETENTION');
  assert.deepEqual(semResult.mandatoryFailures, ['CS301']);
});
