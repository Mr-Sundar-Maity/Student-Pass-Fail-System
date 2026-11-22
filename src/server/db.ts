import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { generateSyntheticCollegeDataset } from '../lib/sampleDataset';
import {
  extractFeatureVector,
  predictSubjectOutcome,
  trainCandidateModel,
  type TrainedModelArtifact,
} from '../lib/mlEngine';
import { DEFAULT_INSTITUTIONAL_RULES, generateRecommendations } from '../lib/semesterRules';
import { validateDatasetRows } from '../lib/validation';
import type { AlgorithmId, AuthUser, InstitutionalRules } from '../lib/types';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'student_system.db');

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA foreign_keys = ON;');
  initializeSchema(db);
  seedInitialData(db);
  dbInstance = db;
  return db;
}

function initializeSchema(db: DatabaseSync): void {
  db.exec(`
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
  `);
}

function seedInitialData(db: DatabaseSync): void {
  const deptCount = (db.prepare('SELECT COUNT(*) as c FROM departments').get() as { c: number }).c;
  if (deptCount > 0) return;

  // Institutional Rules
  db.prepare('INSERT INTO institutional_rules (id, rules_json) VALUES (1, ?)').run(
    JSON.stringify(DEFAULT_INSTITUTIONAL_RULES)
  );

  // Departments
  const insertDept = db.prepare('INSERT INTO departments (department_name, code) VALUES (?, ?)');
  const cseId = Number(insertDept.run('Computer Science & Engineering', 'CSE').lastInsertRowid);
  const itId = Number(insertDept.run('Information Technology', 'IT').lastInsertRowid);
  const eceId = Number(insertDept.run('Electronics & Communication', 'ECE').lastInsertRowid);

  // Semesters
  const insertSem = db.prepare(
    'INSERT INTO semesters (semester_number, academic_year, is_current) VALUES (?, ?, ?)'
  );
  const sem3Id = Number(insertSem.run(3, '2025-26', 1).lastInsertRowid);
  const sem4Id = Number(insertSem.run(4, '2025-26', 0).lastInsertRowid);

  // Subjects
  const insertSub = db.prepare(`
    INSERT INTO subjects (
      subject_code, subject_name, department_id, semester_id, credits,
      max_internal_marks, max_assignment_marks, max_practical_marks, max_class_test_marks,
      pass_rule_pct, is_mandatory_pass
    ) VALUES (?, ?, ?, ?, ?, 30, 20, 25, 25, 40, ?)
  `);
  const cs301 = Number(insertSub.run('CS301', 'Data Structures & Algorithms', cseId, sem3Id, 4, 1).lastInsertRowid);
  const cs302 = Number(insertSub.run('CS302', 'Operating Systems', cseId, sem3Id, 4, 1).lastInsertRowid);
  const cs303 = Number(insertSub.run('CS303', 'Database Management Systems', cseId, sem3Id, 4, 0).lastInsertRowid);
  const cs304 = Number(insertSub.run('CS304', 'Discrete Mathematics', cseId, sem3Id, 3, 0).lastInsertRowid);

  const it301 = Number(insertSub.run('IT301', 'Computer Networks', itId, sem3Id, 4, 1).lastInsertRowid);
  const it302 = Number(insertSub.run('IT302', 'Web Engineering', itId, sem3Id, 3, 0).lastInsertRowid);
  const it303 = Number(insertSub.run('IT303', 'Software Design', itId, sem3Id, 4, 0).lastInsertRowid);

  const ec301 = Number(insertSub.run('EC301', 'Digital Signal Processing', eceId, sem3Id, 4, 1).lastInsertRowid);
  const ec302 = Number(insertSub.run('EC302', 'Microprocessors', eceId, sem3Id, 4, 0).lastInsertRowid);

  // Also add Sem 4 sample subject
  insertSub.run('CS401', 'Machine Learning Foundations', cseId, sem4Id, 4, 1);

  // Users (password_hash left empty until First-Run Admin Setup claims & sets workspace credentials!)
  const insertUser = db.prepare(
    'INSERT INTO users (username, email, name, password_hash, role, active) VALUES (?, ?, ?, ?, ?, 1)'
  );
  insertUser.run('admin', 'admin@college.edu', 'Dr. Kavita Nair (Admin)', '', 'admin');
  const fac1UserId = Number(
    insertUser.run('faculty', 'faculty@college.edu', 'Prof. Rajesh Kulkarni', '', 'faculty').lastInsertRowid
  );
  const fac2UserId = Number(
    insertUser.run('faculty_it', 'ananya.sen@college.edu', 'Prof. Ananya Sen', '', 'faculty').lastInsertRowid
  );

  // Faculty records
  const insertFac = db.prepare(
    'INSERT INTO faculty (user_id, faculty_number, name, email, department_id) VALUES (?, ?, ?, ?, ?)'
  );
  const fac1Id = Number(
    insertFac.run(fac1UserId, 'FAC101', 'Prof. Rajesh Kulkarni', 'faculty@college.edu', cseId).lastInsertRowid
  );
  const fac2Id = Number(
    insertFac.run(fac2UserId, 'FAC102', 'Prof. Ananya Sen', 'ananya.sen@college.edu', itId).lastInsertRowid
  );

  // Assign subjects to faculty
  const assignFacSub = db.prepare('INSERT INTO faculty_subjects (faculty_id, subject_id) VALUES (?, ?)');
  [cs301, cs302, cs303, cs304].forEach((sid) => assignFacSub.run(fac1Id, sid));
  [it301, it302, it303, ec301, ec302].forEach((sid) => assignFacSub.run(fac2Id, sid));

  // Students + Enrollments + Academic Records
  const studentSeeds = [
    { num: 'STU001', username: 'stu001', name: 'Aarav Sharma', email: 'stu001@college.edu', dept: cseId, prevPct: 78.5, backlogs: 0, profile: 'strong' },
    { num: 'STU002', username: 'stu002', name: 'Diya Patel', email: 'stu002@college.edu', dept: cseId, prevPct: 47.0, backlogs: 2, profile: 'high_risk' },
    { num: 'STU003', username: 'stu003', name: 'Rohan Verma', email: 'stu003@college.edu', dept: cseId, prevPct: 61.5, backlogs: 1, profile: 'medium' },
    { num: 'STU004', username: 'stu004', name: 'Meera Iyer', email: 'stu004@college.edu', dept: cseId, prevPct: 86.0, backlogs: 0, profile: 'strong' },
    { num: 'STU005', username: 'stu005', name: 'Kabir Mehta', email: 'stu005@college.edu', dept: cseId, prevPct: 52.0, backlogs: 1, profile: 'high_risk' },
    { num: 'STU006', username: 'stu006', name: 'Sneha Reddy', email: 'stu006@college.edu', dept: cseId, prevPct: 69.0, backlogs: 0, profile: 'medium' },
    { num: 'STU007', username: 'stu007', name: 'Vikram Joshi', email: 'stu007@college.edu', dept: itId, prevPct: 81.0, backlogs: 0, profile: 'strong' },
    { num: 'STU008', username: 'stu008', name: 'Anjali Deshmukh', email: 'stu008@college.edu', dept: itId, prevPct: 49.5, backlogs: 2, profile: 'high_risk' },
    { num: 'STU009', username: 'stu009', name: 'Arjun Nair', email: 'stu009@college.edu', dept: itId, prevPct: 66.0, backlogs: 0, profile: 'medium' },
    { num: 'STU010', username: 'stu010', name: 'Neha Gupta', email: 'stu010@college.edu', dept: eceId, prevPct: 74.5, backlogs: 0, profile: 'strong' },
    { num: 'STU011', username: 'stu011', name: 'Siddharth Rao', email: 'stu011@college.edu', dept: eceId, prevPct: 44.0, backlogs: 3, profile: 'high_risk' },
    { num: 'STU012', username: 'stu012', name: 'Pooja Krishnan', email: 'stu012@college.edu', dept: eceId, prevPct: 64.0, backlogs: 1, profile: 'medium' },
  ];

  const insertStu = db.prepare(`
    INSERT INTO students (
      user_id, student_number, name, email, department_id, semester_id,
      previous_semester_percentage, previous_backlogs, archived
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
  `);
  const insertEnroll = db.prepare(
    'INSERT INTO enrollments (student_id, subject_id, semester_id, academic_year) VALUES (?, ?, ?, ?)'
  );
  const insertRec = db.prepare(`
    INSERT INTO academic_records (enrollment_id, attendance, internal, assignment, practical, class_test, study_hours)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const deptSubjects: Record<number, number[]> = {
    [cseId]: [cs301, cs302, cs303, cs304],
    [itId]: [it301, it302, it303],
    [eceId]: [ec301, ec302],
  };

  const createdEnrollments: Array<{
    enrollmentId: number;
    studentId: number;
    subjectId: number;
    attendance: number;
    internal: number;
    assignment: number;
    practical: number;
    classTest: number;
    prevPct: number;
    backlogs: number;
    studyHours: number;
  }> = [];

  studentSeeds.forEach((st, sIdx) => {
    const uId = Number(insertUser.run(st.username, st.email, st.name, '', 'student').lastInsertRowid);
    const stuId = Number(
      insertStu.run(uId, st.num, st.name, st.email, st.dept, sem3Id, st.prevPct, st.backlogs).lastInsertRowid
    );

    const subs = deptSubjects[st.dept];
    subs.forEach((subId, subOffset) => {
      const enrId = Number(insertEnroll.run(stuId, subId, sem3Id, '2025-26').lastInsertRowid);
      let att = 85;
      let intr = 23;
      let assign = 16;
      let prac = 20;
      let ct = 19;
      let hours = 3.2;

      if (st.profile === 'high_risk') {
        att = 52 + ((sIdx + subOffset) % 4) * 4;
        intr = 9 + ((sIdx + subOffset) % 3) * 2;
        assign = 7 + ((sIdx + subOffset) % 3);
        prac = 10 + ((sIdx + subOffset) % 3) * 2;
        ct = 8 + ((sIdx + subOffset) % 3) * 2;
        hours = 1.1;
      } else if (st.profile === 'medium') {
        att = 70 + ((sIdx + subOffset) % 4) * 3;
        intr = 15 + ((sIdx + subOffset) % 4);
        assign = 11 + ((sIdx + subOffset) % 3);
        prac = 15 + ((sIdx + subOffset) % 3);
        ct = 13 + ((sIdx + subOffset) % 4);
        hours = 2.1;
      } else {
        att = 86 + ((sIdx + subOffset) % 4) * 3;
        intr = 24 + ((sIdx + subOffset) % 4);
        assign = 17 + ((sIdx + subOffset) % 3);
        prac = 21 + ((sIdx + subOffset) % 3);
        ct = 20 + ((sIdx + subOffset) % 4);
        hours = 3.8;
      }

      insertRec.run(enrId, att, intr, assign, prac, ct, hours);
      createdEnrollments.push({
        enrollmentId: enrId,
        studentId: stuId,
        subjectId: subId,
        attendance: att,
        internal: intr,
        assignment: assign,
        practical: prac,
        classTest: ct,
        prevPct: st.prevPct,
        backlogs: st.backlogs,
        studyHours: hours,
      });
    });
  });

  // Seed initial labeled synthetic college dataset + train & compare 4 models
  const datasetRows = generateSyntheticCollegeDataset(2026);
  const validation = validateDatasetRows(datasetRows as unknown as Record<string, unknown>[], {
    requireTargetLabel: true,
  });
  const passCount = datasetRows.filter((r) => r.final_subject_result === 'PASS').length;
  const failCount = datasetRows.length - passCount;

  db.prepare(`
    INSERT INTO datasets (name, source_type, row_count, pass_count, fail_count, validation_json, rows_json)
    VALUES (?, 'synthetic', ?, ?, ?, ?, ?)
  `).run(
    'Synthetic College Benchmark (Sem 3)',
    datasetRows.length,
    passCount,
    failCount,
    JSON.stringify(validation),
    JSON.stringify(datasetRows)
  );

  const candidates: AlgorithmId[] = [
    'logistic_regression',
    'decision_tree',
    'random_forest',
    'svm',
  ];
  const artifacts: TrainedModelArtifact[] = candidates.map((alg, idx) =>
    trainCandidateModel(alg, datasetRows, {
      datasetName: 'Synthetic College Benchmark (Sem 3)',
      version: `v1.0.${idx}-${alg.slice(0, 2)}`,
      seed: 2026,
    })
  );

  // Select best candidate balancing Fail-class Recall, F1-score, and probability calibration (PRD §2.4, §6.5)
  let bestIdx = 0;
  let bestScore = -1;
  artifacts.forEach((art, idx) => {
    const calBonus = art.metrics.calibrated ? 0.06 : art.algorithmId === 'random_forest' ? 0.04 : 0;
    const composite =
      art.metrics.recallFail * 0.45 +
      art.metrics.f1Fail * 0.35 +
      art.metrics.rocAuc * 0.2 +
      calBonus;
    if (composite > bestScore) {
      bestScore = composite;
      bestIdx = idx;
    }
  });

  const insertModel = db.prepare(`
    INSERT INTO model_versions (algorithm_id, model_name, version, dataset_name, metrics_json, artifact_json, is_active)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  artifacts.forEach((art, idx) => {
    insertModel.run(
      art.algorithmId,
      art.algorithmName,
      art.version,
      art.datasetName,
      JSON.stringify(art.metrics),
      JSON.stringify(art),
      idx === bestIdx ? 1 : 0
    );
  });

  // Seed initial subject predictions for enrolled students using the selected active model
  const activeArtifact = artifacts[bestIdx];
  const insertPred = db.prepare(`
    INSERT INTO predictions (
      student_id, subject_id, enrollment_id, prediction, fail_probability, calibrated,
      risk, model_version, algorithm_name, recommendations_json, explanations_json, predicted_by_user_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const enr of createdEnrollments) {
    const fv = extractFeatureVector({
      attendance: enr.attendance,
      internalMarks: enr.internal,
      assignmentMarks: enr.assignment,
      practicalMarks: enr.practical,
      classTestMarks: enr.classTest,
      previousSemesterPercentage: enr.prevPct,
      previousBacklogs: enr.backlogs,
      studyHours: enr.studyHours,
    });
    const out = predictSubjectOutcome(activeArtifact, fv, DEFAULT_INSTITUTIONAL_RULES);
    const recs = generateRecommendations(fv, out.prediction, out.risk, DEFAULT_INSTITUTIONAL_RULES, 1);
    insertPred.run(
      enr.studentId,
      enr.subjectId,
      enr.enrollmentId,
      out.prediction,
      out.failProbability,
      out.calibrated ? 1 : 0,
      out.risk,
      activeArtifact.version,
      activeArtifact.algorithmName,
      JSON.stringify(recs),
      JSON.stringify(out.explanations),
      fac1UserId
    );
  }
}

export function getAuthUserById(db: DatabaseSync, id: number): AuthUser | null {
  const row = db
    .prepare('SELECT id, username, email, name, role, active FROM users WHERE id = ?')
    .get(id) as
    | { id: number; username: string; email: string; name: string; role: AuthUser['role']; active: number }
    | undefined;
  if (!row) return null;

  let studentId: number | null = null;
  let studentNumber: string | null = null;
  let facultyId: number | null = null;
  let facultyNumber: string | null = null;
  let departmentId: number | null = null;
  let departmentName: string | null = null;

  if (row.role === 'student') {
    const st = db
      .prepare(`
        SELECT s.id, s.student_number, s.department_id, d.department_name
        FROM students s JOIN departments d ON d.id = s.department_id
        WHERE s.user_id = ?
      `)
      .get(row.id) as
      | { id: number; student_number: string; department_id: number; department_name: string }
      | undefined;
    if (st) {
      studentId = st.id;
      studentNumber = st.student_number;
      departmentId = st.department_id;
      departmentName = st.department_name;
    }
  } else if (row.role === 'faculty') {
    const fac = db
      .prepare(`
        SELECT f.id, f.faculty_number, f.department_id, d.department_name
        FROM faculty f JOIN departments d ON d.id = f.department_id
        WHERE f.user_id = ?
      `)
      .get(row.id) as
      | { id: number; faculty_number: string; department_id: number; department_name: string }
      | undefined;
    if (fac) {
      facultyId = fac.id;
      facultyNumber = fac.faculty_number;
      departmentId = fac.department_id;
      departmentName = fac.department_name;
    }
  }

  return {
    id: row.id,
    username: row.username,
    email: row.email,
    name: row.name,
    role: row.role,
    active: row.active === 1,
    studentId,
    studentNumber,
    facultyId,
    facultyNumber,
    departmentId,
    departmentName,
  };
}

export function getInstitutionalRules(db: DatabaseSync): InstitutionalRules {
  const row = db.prepare('SELECT rules_json FROM institutional_rules WHERE id = 1').get() as
    | { rules_json: string }
    | undefined;
  if (!row) return DEFAULT_INSTITUTIONAL_RULES;
  try {
    return { ...DEFAULT_INSTITUTIONAL_RULES, ...JSON.parse(row.rules_json) };
  } catch {
    return DEFAULT_INSTITUTIONAL_RULES;
  }
}

export function getActiveModelArtifact(db: DatabaseSync): TrainedModelArtifact {
  const row = db
    .prepare('SELECT artifact_json FROM model_versions WHERE is_active = 1 ORDER BY id DESC LIMIT 1')
    .get() as { artifact_json: string } | undefined;
  if (!row) {
    throw new Error('No active ML model version is registered.');
  }
  return JSON.parse(row.artifact_json) as TrainedModelArtifact;
}
