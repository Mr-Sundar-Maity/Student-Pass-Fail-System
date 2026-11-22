import express, { type Router } from 'express';
import multer from 'multer';
import * as XLSX from 'xlsx';
import {
  createAuthMiddleware,
  hashPassword,
  requireRole,
  signAuthToken,
  verifyEnvAdminPasscode,
  verifyPassword,
  type AuthenticatedRequest,
} from './auth';
import {
  getActiveModelArtifact,
  getAuthUserById,
  getDb,
  getInstitutionalRules,
} from './db';
import {
  extractFeatureVector,
  predictSubjectOutcome,
  trainCandidateModel,
} from '../lib/mlEngine';
import { evaluateSemesterOutcome, generateRecommendations } from '../lib/semesterRules';
import {
  stripLeakageFields,
  validateAcademicEntry,
  validateDatasetRows,
} from '../lib/validation';
import type {
  AlgorithmId,
  BulkPredictionRowResult,
  DatasetRowInput,
  InstitutionalRules,
  PredictionOutcome,
  RiskLevel,
} from '../lib/types';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = file.originalname.toLowerCase();
    if (ext.endsWith('.csv') || ext.endsWith('.xlsx') || ext.endsWith('.xls')) {
      cb(null, true);
    } else {
      cb(new Error('Only .csv, .xlsx, or .xls spreadsheet files are allowed.'));
    }
  },
});

function parseSpreadsheetBuffer(buffer: Buffer): Record<string, unknown>[] {
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) return [];
  const sheet = workbook.Sheets[firstSheetName];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
}

function getFacultySubjectIds(facultyId: number): number[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT subject_id FROM faculty_subjects WHERE faculty_id = ?')
    .all(facultyId) as Array<{ subject_id: number }>;
  return rows.map((r) => r.subject_id);
}

export function createApiRouter(): Router {
  const router = express.Router();
  const db = getDb();
  const requireAuth = createAuthMiddleware((id) => getAuthUserById(db, id));

  // ---------------- AUTHENTICATION & FIRST-RUN SETUP ----------------

  router.get('/auth/status', (_req, res) => {
    const adminRow = db
      .prepare("SELECT password_hash FROM users WHERE role = 'admin' LIMIT 1")
      .get() as { password_hash: string } | undefined;
    const initialized = Boolean(adminRow && adminRow.password_hash.length > 0);
    const hasEnvAdminPasscode = Boolean(process.env.ADMIN_PASSCODE?.trim());
    res.json({ initialized, hasEnvAdminPasscode });
  });

  router.post('/auth/setup', (req, res) => {
    const adminRow = db
      .prepare("SELECT id, password_hash FROM users WHERE role = 'admin' LIMIT 1")
      .get() as { id: number; password_hash: string } | undefined;

    if (adminRow && adminRow.password_hash.length > 0) {
      res.status(409).json({ error: 'Workspace administrator password has already been initialized.' });
      return;
    }

    const adminPassword = String(req.body?.adminPassword ?? '');
    const demoPassword = String(req.body?.demoPassword ?? '');
    if (adminPassword.length < 8) {
      res.status(400).json({ error: 'Administrator password must be at least 8 characters.' });
      return;
    }
    if (demoPassword && demoPassword.length < 6) {
      res.status(400).json({ error: 'Demo Faculty/Student password must be at least 6 characters.' });
      return;
    }

    const adminHash = hashPassword(adminPassword);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(adminHash, adminRow!.id);

    if (demoPassword) {
      const demoHash = hashPassword(demoPassword);
      db.prepare("UPDATE users SET password_hash = ? WHERE role IN ('faculty', 'student') AND password_hash = ''").run(
        demoHash
      );
    }

    const user = getAuthUserById(db, adminRow!.id)!;
    const token = signAuthToken({ id: user.id, role: user.role });
    res.json({ token, user });
  });

  router.post('/auth/login', (req, res) => {
    const identifier = String(req.body?.identifier ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    if (!identifier || !password) {
      res.status(400).json({ error: 'Email or username and password are required.' });
      return;
    }

    const row = db
      .prepare('SELECT id, password_hash, role, active FROM users WHERE lower(email) = ? OR lower(username) = ?')
      .get(identifier, identifier) as
      | { id: number; password_hash: string; role: 'admin' | 'faculty' | 'student'; active: number }
      | undefined;

    if (!row || row.active !== 1) {
      res.status(401).json({ error: 'Invalid credentials or inactive account.' });
      return;
    }

    const envPasscodeValid = row.role === 'admin' && verifyEnvAdminPasscode(password);
    const storedHashValid = row.password_hash ? verifyPassword(password, row.password_hash) : false;

    if (!envPasscodeValid && !storedHashValid) {
      res.status(401).json({ error: 'Invalid email/username or password.' });
      return;
    }

    const user = getAuthUserById(db, row.id)!;
    const token = signAuthToken({ id: user.id, role: user.role });
    res.json({ token, user });
  });

  router.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.authUser });
  });

  // ---------------- DASHBOARD ----------------

  router.get('/dashboard', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const rules = getInstitutionalRules(db);
    const activeModel = getActiveModelArtifact(db);

    if (user.role === 'student') {
      if (!user.studentId) {
        res.status(404).json({ error: 'Student profile is not linked to this account.' });
        return;
      }
      const student = db
        .prepare(`
          SELECT s.*, d.department_name, sem.semester_number, sem.academic_year
          FROM students s
          JOIN departments d ON d.id = s.department_id
          JOIN semesters sem ON sem.id = s.semester_id
          WHERE s.id = ?
        `)
        .get(user.studentId) as Record<string, unknown>;

      const records = db
        .prepare(`
          SELECT e.id as enrollmentId, sub.id as subjectId, sub.subject_code as subjectCode,
                 sub.subject_name as subjectName, sub.credits, sub.is_mandatory_pass as isMandatoryPass,
                 sub.max_internal_marks as maxInternalMarks, sub.max_assignment_marks as maxAssignmentMarks,
                 sub.max_practical_marks as maxPracticalMarks, sub.max_class_test_marks as maxClassTestMarks,
                 ar.attendance, ar.internal as internalMarks, ar.assignment as assignmentMarks,
                 ar.practical as practicalMarks, ar.class_test as classTestMarks, ar.study_hours as studyHours,
                 ar.updated_at as updatedAt
          FROM enrollments e
          JOIN subjects sub ON sub.id = e.subject_id
          JOIN academic_records ar ON ar.enrollment_id = e.id
          WHERE e.student_id = ?
          ORDER BY sub.subject_code
        `)
        .all(user.studentId) as Array<Record<string, unknown>>;

      const latestPreds = db
        .prepare(`
          SELECT p.*, sub.subject_code, sub.subject_name
          FROM predictions p
          JOIN subjects sub ON sub.id = p.subject_id
          WHERE p.student_id = ?
          ORDER BY p.id DESC
        `)
        .all(user.studentId) as Array<Record<string, unknown>>;

      // Latest per subject
      const latestBySubject = new Map<number, Record<string, unknown>>();
      for (const p of latestPreds) {
        const sid = Number(p.subject_id);
        if (!latestBySubject.has(sid)) latestBySubject.set(sid, p);
      }

      const subjectBreakdown = records.map((r) => {
        const sid = Number(r.subjectId);
        const lp = latestBySubject.get(sid);
        return {
          subjectId: sid,
          subjectCode: String(r.subjectCode),
          subjectName: String(r.subjectName),
          credits: Number(r.credits),
          isMandatoryPass: Number(r.isMandatoryPass) === 1,
          prediction: (lp ? String(lp.prediction) : 'UNPREDICTED') as PredictionOutcome | 'UNPREDICTED',
          failProbability: lp ? Number(lp.fail_probability) : null,
          risk: (lp ? String(lp.risk) : null) as RiskLevel | null,
          modelVersion: lp ? String(lp.model_version) : null,
        };
      });

      const semesterAssessment = evaluateSemesterOutcome(
        {
          studentId: user.studentId,
          studentNumber: String(student.student_number),
          studentName: String(student.name),
          departmentName: String(student.department_name),
          semesterId: Number(student.semester_id),
          semesterNumber: Number(student.semester_number),
          academicYear: String(student.academic_year),
          subjects: subjectBreakdown,
        },
        rules
      );

      const avgAttendance =
        records.length > 0
          ? records.reduce((s, r) => s + Number(r.attendance), 0) / records.length
          : 0;

      res.json({
        role: 'student',
        student,
        avgAttendance,
        records,
        latestSubjectPredictions: Array.from(latestBySubject.values()).map((p) => ({
          ...p,
          recommendations: JSON.parse(String(p.recommendations_json || '[]')),
          explanations: JSON.parse(String(p.explanations_json || '[]')),
        })),
        semesterAssessment,
        activeModel: {
          modelName: activeModel.algorithmName,
          version: activeModel.version,
          calibrated: activeModel.metrics.calibrated,
        },
      });
      return;
    }

    // Admin or Faculty Dashboard
    const assignedSubjectIds =
      user.role === 'faculty' && user.facultyId ? getFacultySubjectIds(user.facultyId) : null;

    const studentCount = (
      db.prepare('SELECT COUNT(*) as c FROM students WHERE archived = 0').get() as { c: number }
    ).c;
    const facultyCount = (db.prepare('SELECT COUNT(*) as c FROM faculty').get() as { c: number }).c;
    const datasetCount = (db.prepare('SELECT COUNT(*) as c FROM datasets').get() as { c: number }).c;

    // Latest prediction per (student_id, subject_id)
    const allLatestPreds = db
      .prepare(`
        SELECT p.*, s.student_number, s.name as student_name, d.code as dept_code,
               sub.subject_code, sub.subject_name
        FROM predictions p
        JOIN students s ON s.id = p.student_id
        JOIN departments d ON d.id = s.department_id
        JOIN subjects sub ON sub.id = p.subject_id
        WHERE s.archived = 0
        ORDER BY p.id DESC
      `)
      .all() as Array<Record<string, unknown>>;

    const seenPair = new Set<string>();
    const currentSnapshots: Array<Record<string, unknown>> = [];
    for (const p of allLatestPreds) {
      if (assignedSubjectIds && !assignedSubjectIds.includes(Number(p.subject_id))) continue;
      const key = `${p.student_id}-${p.subject_id}`;
      if (!seenPair.has(key)) {
        seenPair.add(key);
        currentSnapshots.push(p);
      }
    }

    const passCount = currentSnapshots.filter((p) => p.prediction === 'PASS').length;
    const failCount = currentSnapshots.filter((p) => p.prediction === 'FAIL').length;
    const lowRisk = currentSnapshots.filter((p) => p.risk === 'Low').length;
    const mediumRisk = currentSnapshots.filter((p) => p.risk === 'Medium').length;
    const highRisk = currentSnapshots.filter((p) => p.risk === 'High').length;

    // Department / Subject analytics
    const deptMap = new Map<string, { label: string; pass: number; fail: number; highRisk: number }>();
    const subjMap = new Map<string, { label: string; pass: number; fail: number; avgFailProb: number; count: number }>();

    for (const p of currentSnapshots) {
      const dCode = String(p.dept_code);
      const dEntry = deptMap.get(dCode) ?? { label: dCode, pass: 0, fail: 0, highRisk: 0 };
      if (p.prediction === 'PASS') dEntry.pass++;
      else dEntry.fail++;
      if (p.risk === 'High') dEntry.highRisk++;
      deptMap.set(dCode, dEntry);

      const sCode = String(p.subject_code);
      const sEntry = subjMap.get(sCode) ?? { label: sCode, pass: 0, fail: 0, avgFailProb: 0, count: 0 };
      if (p.prediction === 'PASS') sEntry.pass++;
      else sEntry.fail++;
      sEntry.avgFailProb += Number(p.fail_probability);
      sEntry.count++;
      subjMap.set(sCode, sEntry);
    }

    const subjectAnalytics = Array.from(subjMap.values()).map((s) => ({
      ...s,
      avgFailProb: s.count > 0 ? s.avgFailProb / s.count : 0,
    }));

    const atRiskList = currentSnapshots
      .filter((p) => p.risk === 'High' || p.prediction === 'FAIL')
      .slice(0, 8)
      .map((p) => ({
        id: p.id,
        studentId: p.student_id,
        studentNumber: p.student_number,
        studentName: p.student_name,
        department: p.dept_code,
        subjectCode: p.subject_code,
        subjectName: p.subject_name,
        prediction: p.prediction,
        failProbability: p.fail_probability,
        risk: p.risk,
        createdAt: p.created_at,
      }));

    res.json({
      role: user.role,
      counts: {
        students: studentCount,
        faculty: facultyCount,
        datasets: datasetCount,
        evaluatedSubjects: currentSnapshots.length,
        passCount,
        failCount,
        lowRisk,
        mediumRisk,
        highRisk,
      },
      departmentAnalytics: Array.from(deptMap.values()),
      subjectAnalytics,
      atRiskList,
      recentPredictions: currentSnapshots.slice(0, 8),
      activeModel: {
        modelName: activeModel.algorithmName,
        version: activeModel.version,
        metrics: activeModel.metrics,
        datasetName: activeModel.datasetName,
      },
    });
  });

  // ---------------- ACADEMIC ENTITIES (ADMIN + READ ACCESS) ----------------

  router.get('/departments', requireAuth, (_req, res) => {
    const rows = db.prepare('SELECT id, department_name as name, code FROM departments ORDER BY code').all();
    res.json({ departments: rows });
  });

  router.post('/departments', requireAuth, requireRole('admin'), (req, res) => {
    const name = String(req.body?.name ?? '').trim();
    const code = String(req.body?.code ?? '').trim().toUpperCase();
    if (!name || !code) {
      res.status(400).json({ error: 'Department name and code are required.' });
      return;
    }
    try {
      const info = db.prepare('INSERT INTO departments (department_name, code) VALUES (?, ?)').run(name, code);
      res.status(201).json({ id: Number(info.lastInsertRowid), name, code });
    } catch {
      res.status(409).json({ error: 'Department name or code already exists.' });
    }
  });

  router.get('/semesters', requireAuth, (_req, res) => {
    const rows = db
      .prepare('SELECT id, semester_number as semesterNumber, academic_year as academicYear, is_current as isCurrent FROM semesters ORDER BY semester_number')
      .all()
      .map((r: Record<string, unknown>) => ({ ...r, isCurrent: Number(r.isCurrent) === 1 }));
    res.json({ semesters: rows });
  });

  router.post('/semesters', requireAuth, requireRole('admin'), (req, res) => {
    const semesterNumber = Number(req.body?.semesterNumber);
    const academicYear = String(req.body?.academicYear ?? '').trim();
    const isCurrent = Boolean(req.body?.isCurrent);
    if (!Number.isInteger(semesterNumber) || semesterNumber < 1 || semesterNumber > 10 || !academicYear) {
      res.status(400).json({ error: 'Valid semester number (1-10) and academic year are required.' });
      return;
    }
    if (isCurrent) db.prepare('UPDATE semesters SET is_current = 0').run();
    try {
      const info = db
        .prepare('INSERT INTO semesters (semester_number, academic_year, is_current) VALUES (?, ?, ?)')
        .run(semesterNumber, academicYear, isCurrent ? 1 : 0);
      res.status(201).json({ id: Number(info.lastInsertRowid), semesterNumber, academicYear, isCurrent });
    } catch {
      res.status(409).json({ error: 'Semester already exists for that academic year.' });
    }
  });

  router.get('/subjects', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    let rows = (db
      .prepare(`
        SELECT sub.id, sub.subject_code as subjectCode, sub.subject_name as subjectName,
               sub.department_id as departmentId, d.code as departmentCode, d.department_name as departmentName,
               sub.semester_id as semesterId, sem.semester_number as semesterNumber,
               sub.credits, sub.max_internal_marks as maxInternalMarks,
               sub.max_assignment_marks as maxAssignmentMarks, sub.max_practical_marks as maxPracticalMarks,
               sub.max_class_test_marks as maxClassTestMarks, sub.pass_rule_pct as passRulePct,
               sub.is_mandatory_pass as isMandatoryPass
        FROM subjects sub
        JOIN departments d ON d.id = sub.department_id
        JOIN semesters sem ON sem.id = sub.semester_id
        ORDER BY sub.subject_code
      `)
      .all() as Array<Record<string, unknown>>)
      .map((r): Record<string, unknown> => ({ ...r, isMandatoryPass: Number(r.isMandatoryPass) === 1 }));

    if (user.role === 'faculty' && user.facultyId) {
      const allowed = new Set(getFacultySubjectIds(user.facultyId));
      rows = rows.filter((r) => allowed.has(Number(r.id)));
    }
    res.json({ subjects: rows });
  });

  router.post('/subjects', requireAuth, requireRole('admin'), (req, res) => {
    const subjectCode = String(req.body?.subjectCode ?? '').trim().toUpperCase();
    const subjectName = String(req.body?.subjectName ?? '').trim();
    const departmentId = Number(req.body?.departmentId);
    const semesterId = Number(req.body?.semesterId);
    const credits = Number(req.body?.credits ?? 4);
    const isMandatoryPass = Boolean(req.body?.isMandatoryPass);
    if (!subjectCode || !subjectName || !departmentId || !semesterId) {
      res.status(400).json({ error: 'Subject code, name, department, and semester are required.' });
      return;
    }
    try {
      const info = db
        .prepare(`
          INSERT INTO subjects (subject_code, subject_name, department_id, semester_id, credits, is_mandatory_pass)
          VALUES (?, ?, ?, ?, ?, ?)
        `)
        .run(subjectCode, subjectName, departmentId, semesterId, credits, isMandatoryPass ? 1 : 0);
      res.status(201).json({ id: Number(info.lastInsertRowid), subjectCode, subjectName });
    } catch {
      res.status(409).json({ error: 'Subject code already exists.' });
    }
  });

  router.get('/students', requireAuth, requireRole('admin', 'faculty'), (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const includeArchived = req.query.archived === '1';

    let rows = (db
      .prepare(`
        SELECT s.id, s.user_id as userId, s.student_number as studentNumber, s.name, s.email,
               s.department_id as departmentId, d.code as departmentCode, d.department_name as departmentName,
               s.semester_id as semesterId, sem.semester_number as semesterNumber, sem.academic_year as academicYear,
               s.previous_semester_percentage as previousSemesterPercentage,
               s.previous_backlogs as previousBacklogs, s.archived
        FROM students s
        JOIN departments d ON d.id = s.department_id
        JOIN semesters sem ON sem.id = s.semester_id
        WHERE (? = 1 OR s.archived = 0)
        ORDER BY s.student_number
      `)
      .all(includeArchived ? 1 : 0) as Array<Record<string, unknown>>)
      .map((r): Record<string, unknown> => ({ ...r, archived: Number(r.archived) === 1 }));

    if (user.role === 'faculty' && user.facultyId) {
      const allowedSubIds = getFacultySubjectIds(user.facultyId);
      if (allowedSubIds.length === 0) {
        rows = [];
      } else {
        const placeholders = allowedSubIds.map(() => '?').join(',');
        const enrolledStuIds = new Set(
          (
            db
              .prepare(`SELECT DISTINCT student_id FROM enrollments WHERE subject_id IN (${placeholders})`)
              .all(...allowedSubIds) as Array<{ student_id: number }>
          ).map((e) => e.student_id)
        );
        rows = rows.filter((r) => enrolledStuIds.has(Number(r.id)));
      }
    }

    res.json({ students: rows });
  });

  router.post('/students', requireAuth, requireRole('admin'), (req, res) => {
    const studentNumber = String(req.body?.studentNumber ?? '').trim().toUpperCase();
    const name = String(req.body?.name ?? '').trim();
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const departmentId = Number(req.body?.departmentId);
    const semesterId = Number(req.body?.semesterId);
    const previousSemesterPercentage = Number(req.body?.previousSemesterPercentage ?? 65);
    const previousBacklogs = Number(req.body?.previousBacklogs ?? 0);
    const password = String(req.body?.password ?? '');

    if (!studentNumber || !name || !email || !departmentId || !semesterId) {
      res.status(400).json({ error: 'Student number, name, email, department, and semester are required.' });
      return;
    }

    try {
      let userId: number | null = null;
      if (password && password.length >= 6) {
        const uInfo = db
          .prepare("INSERT INTO users (username, email, name, password_hash, role, active) VALUES (?, ?, ?, ?, 'student', 1)")
          .run(studentNumber.toLowerCase(), email, name, hashPassword(password));
        userId = Number(uInfo.lastInsertRowid);
      }

      const sInfo = db
        .prepare(`
          INSERT INTO students (user_id, student_number, name, email, department_id, semester_id, previous_semester_percentage, previous_backlogs)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(userId, studentNumber, name, email, departmentId, semesterId, previousSemesterPercentage, previousBacklogs);
      const newStudentId = Number(sInfo.lastInsertRowid);

      // Auto-enroll in department's subjects for that semester
      const semRow = db.prepare('SELECT academic_year FROM semesters WHERE id = ?').get(semesterId) as {
        academic_year: string;
      };
      const deptSubs = db
        .prepare('SELECT id FROM subjects WHERE department_id = ? AND semester_id = ?')
        .all(departmentId, semesterId) as Array<{ id: number }>;

      const insEnr = db.prepare(
        'INSERT OR IGNORE INTO enrollments (student_id, subject_id, semester_id, academic_year) VALUES (?, ?, ?, ?)'
      );
      const insRec = db.prepare(
        'INSERT OR IGNORE INTO academic_records (enrollment_id, attendance, internal, assignment, practical, class_test, study_hours) VALUES (?, 80, 18, 14, 18, 16, 2.5)'
      );
      for (const sub of deptSubs) {
        const eInfo = insEnr.run(newStudentId, sub.id, semesterId, semRow.academic_year);
        if (eInfo.lastInsertRowid) insRec.run(Number(eInfo.lastInsertRowid));
      }

      res.status(201).json({ id: newStudentId, studentNumber, name });
    } catch {
      res.status(409).json({ error: 'Student number or email already exists.' });
    }
  });

  router.patch('/students/:id/archive', requireAuth, requireRole('admin'), (req, res) => {
    const id = Number(req.params.id);
    const archived = req.body?.archived ? 1 : 0;
    db.prepare('UPDATE students SET archived = ? WHERE id = ?').run(archived, id);
    res.json({ ok: true });
  });

  router.get('/faculty', requireAuth, requireRole('admin'), (_req, res) => {
    const rows = db
      .prepare(`
        SELECT f.id, f.user_id as userId, f.faculty_number as facultyNumber, f.name, f.email,
               f.department_id as departmentId, d.department_name as departmentName, d.code as departmentCode
        FROM faculty f
        JOIN departments d ON d.id = f.department_id
        ORDER BY f.faculty_number
      `)
      .all() as Array<Record<string, unknown>>;

    const withSubjects = rows.map((f) => ({
      ...f,
      assignedSubjectIds: getFacultySubjectIds(Number(f.id)),
    }));
    res.json({ faculty: withSubjects });
  });

  router.post('/faculty', requireAuth, requireRole('admin'), (req, res) => {
    const facultyNumber = String(req.body?.facultyNumber ?? '').trim().toUpperCase();
    const name = String(req.body?.name ?? '').trim();
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const departmentId = Number(req.body?.departmentId);
    const password = String(req.body?.password ?? '');
    const subjectIds: number[] = Array.isArray(req.body?.assignedSubjectIds)
      ? req.body.assignedSubjectIds.map(Number).filter(Boolean)
      : [];

    if (!facultyNumber || !name || !email || !departmentId || password.length < 6) {
      res.status(400).json({ error: 'All faculty fields and a password (min 6 chars) are required.' });
      return;
    }

    try {
      const uInfo = db
        .prepare("INSERT INTO users (username, email, name, password_hash, role, active) VALUES (?, ?, ?, ?, 'faculty', 1)")
        .run(facultyNumber.toLowerCase(), email, name, hashPassword(password));
      const userId = Number(uInfo.lastInsertRowid);

      const fInfo = db
        .prepare('INSERT INTO faculty (user_id, faculty_number, name, email, department_id) VALUES (?, ?, ?, ?, ?)')
        .run(userId, facultyNumber, name, email, departmentId);
      const facId = Number(fInfo.lastInsertRowid);

      const assignStmt = db.prepare('INSERT OR IGNORE INTO faculty_subjects (faculty_id, subject_id) VALUES (?, ?)');
      for (const sid of subjectIds) assignStmt.run(facId, sid);

      res.status(201).json({ id: facId, facultyNumber, name });
    } catch {
      res.status(409).json({ error: 'Faculty number or email already exists.' });
    }
  });

  // ---------------- ACADEMIC RECORDS (ATTENDANCE & MARKS) ----------------

  router.get('/academic-records', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const studentIdFilter = req.query.studentId ? Number(req.query.studentId) : null;

    if (user.role === 'student') {
      if (studentIdFilter && studentIdFilter !== user.studentId) {
        res.status(403).json({ error: 'Students may only access their own academic records.' });
        return;
      }
    }

    let query = `
      SELECT e.id as enrollmentId, s.id as studentId, s.student_number as studentNumber,
             s.name as studentName, d.code as departmentName,
             sub.id as subjectId, sub.subject_code as subjectCode, sub.subject_name as subjectName,
             sub.credits, sem.id as semesterId, sem.semester_number as semesterNumber, e.academic_year as academicYear,
             ar.attendance, ar.internal as internalMarks, sub.max_internal_marks as maxInternalMarks,
             ar.assignment as assignmentMarks, sub.max_assignment_marks as maxAssignmentMarks,
             ar.practical as practicalMarks, sub.max_practical_marks as maxPracticalMarks,
             ar.class_test as classTestMarks, sub.max_class_test_marks as maxClassTestMarks,
             s.previous_semester_percentage as previousSemesterPercentage,
             s.previous_backlogs as previousBacklogs, ar.study_hours as studyHours, ar.updated_at as updatedAt
      FROM enrollments e
      JOIN students s ON s.id = e.student_id
      JOIN departments d ON d.id = s.department_id
      JOIN subjects sub ON sub.id = e.subject_id
      JOIN semesters sem ON sem.id = e.semester_id
      JOIN academic_records ar ON ar.enrollment_id = e.id
      WHERE s.archived = 0
    `;
    const params: (string | number)[] = [];

    if (user.role === 'student') {
      query += ' AND s.id = ?';
      params.push(user.studentId ?? -1);
    } else if (studentIdFilter) {
      query += ' AND s.id = ?';
      params.push(studentIdFilter);
    }

    query += ' ORDER BY s.student_number, sub.subject_code';
    let rows = db.prepare(query).all(...params) as Array<Record<string, unknown>>;

    if (user.role === 'faculty' && user.facultyId) {
      const allowed = new Set(getFacultySubjectIds(user.facultyId));
      rows = rows.filter((r) => allowed.has(Number(r.subjectId)));
    }

    res.json({ records: rows });
  });

  router.put('/academic-records/:enrollmentId', requireAuth, requireRole('admin', 'faculty'), (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const enrollmentId = Number(req.params.enrollmentId);
    const enrollment = db
      .prepare(`
        SELECT e.id, e.subject_id, sub.max_internal_marks, sub.max_assignment_marks,
               sub.max_practical_marks, sub.max_class_test_marks
        FROM enrollments e
        JOIN subjects sub ON sub.id = e.subject_id
        WHERE e.id = ?
      `)
      .get(enrollmentId) as
      | {
          id: number;
          subject_id: number;
          max_internal_marks: number;
          max_assignment_marks: number;
          max_practical_marks: number;
          max_class_test_marks: number;
        }
      | undefined;

    if (!enrollment) {
      res.status(404).json({ error: 'Enrollment record not found.' });
      return;
    }

    if (user.role === 'faculty' && user.facultyId) {
      const allowed = getFacultySubjectIds(user.facultyId);
      if (!allowed.includes(enrollment.subject_id)) {
        res.status(403).json({ error: 'You are not assigned to this subject.' });
        return;
      }
    }

    const attendance = Number(req.body?.attendance);
    const internalMarks = Number(req.body?.internalMarks);
    const assignmentMarks = Number(req.body?.assignmentMarks);
    const practicalMarks = Number(req.body?.practicalMarks);
    const classTestMarks = Number(req.body?.classTestMarks);
    const studyHours = Number(req.body?.studyHours ?? 2.5);
    const previousSemesterPercentage = Number(req.body?.previousSemesterPercentage ?? 65);
    const previousBacklogs = Number(req.body?.previousBacklogs ?? 0);

    const validationErrors = validateAcademicEntry(
      {
        attendance,
        internalMarks,
        assignmentMarks,
        practicalMarks,
        classTestMarks,
        previousSemesterPercentage,
        previousBacklogs,
        studyHours,
      },
      {
        maxInternalMarks: enrollment.max_internal_marks,
        maxAssignmentMarks: enrollment.max_assignment_marks,
        maxPracticalMarks: enrollment.max_practical_marks,
        maxClassTestMarks: enrollment.max_class_test_marks,
      }
    );

    if (validationErrors.length > 0) {
      res.status(400).json({ error: validationErrors[0], errors: validationErrors });
      return;
    }

    db.prepare(`
      UPDATE academic_records
      SET attendance = ?, internal = ?, assignment = ?, practical = ?, class_test = ?, study_hours = ?, updated_at = datetime('now')
      WHERE enrollment_id = ?
    `).run(attendance, internalMarks, assignmentMarks, practicalMarks, classTestMarks, studyHours, enrollmentId);

    res.json({ ok: true });
  });

  // ---------------- INDIVIDUAL PREDICTION ----------------

  router.post('/predictions/individual', requireAuth, requireRole('admin', 'faculty'), (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const studentId = Number(req.body?.studentId);
    const subjectId = Number(req.body?.subjectId);
    const attendance = Number(req.body?.attendance);
    const internalMarks = Number(req.body?.internalMarks);
    const assignmentMarks = Number(req.body?.assignmentMarks);
    const practicalMarks = Number(req.body?.practicalMarks);
    const classTestMarks = Number(req.body?.classTestMarks);
    const studyHours = Number(req.body?.studyHours ?? 2.5);

    const student = db
      .prepare('SELECT id, student_number, name, previous_semester_percentage, previous_backlogs FROM students WHERE id = ?')
      .get(studentId) as
      | {
          id: number;
          student_number: string;
          name: string;
          previous_semester_percentage: number;
          previous_backlogs: number;
        }
      | undefined;

    const subject = db
      .prepare(`
        SELECT id, subject_code, subject_name, max_internal_marks, max_assignment_marks,
               max_practical_marks, max_class_test_marks
        FROM subjects WHERE id = ?
      `)
      .get(subjectId) as
      | {
          id: number;
          subject_code: string;
          subject_name: string;
          max_internal_marks: number;
          max_assignment_marks: number;
          max_practical_marks: number;
          max_class_test_marks: number;
        }
      | undefined;

    if (!student || !subject) {
      res.status(404).json({ error: 'Selected student or subject was not found.' });
      return;
    }

    if (user.role === 'faculty' && user.facultyId) {
      const allowed = getFacultySubjectIds(user.facultyId);
      if (!allowed.includes(subjectId)) {
        res.status(403).json({ error: 'You can only generate predictions for your assigned subjects.' });
        return;
      }
    }

    const prevPct =
      req.body?.previousSemesterPercentage !== undefined
        ? Number(req.body.previousSemesterPercentage)
        : student.previous_semester_percentage;
    const prevBacklogs =
      req.body?.previousBacklogs !== undefined
        ? Number(req.body.previousBacklogs)
        : student.previous_backlogs;

    const validationErrors = validateAcademicEntry(
      {
        attendance,
        internalMarks,
        assignmentMarks,
        practicalMarks,
        classTestMarks,
        previousSemesterPercentage: prevPct,
        previousBacklogs: prevBacklogs,
        studyHours,
      },
      {
        maxInternalMarks: subject.max_internal_marks,
        maxAssignmentMarks: subject.max_assignment_marks,
        maxPracticalMarks: subject.max_practical_marks,
        maxClassTestMarks: subject.max_class_test_marks,
      }
    );

    if (validationErrors.length > 0) {
      res.status(400).json({ error: validationErrors[0], errors: validationErrors });
      return;
    }

    const enrollment = db
      .prepare('SELECT id FROM enrollments WHERE student_id = ? AND subject_id = ? LIMIT 1')
      .get(studentId, subjectId) as { id: number } | undefined;

    if (enrollment && req.body?.saveRecord !== false) {
      db.prepare(`
        UPDATE academic_records
        SET attendance = ?, internal = ?, assignment = ?, practical = ?, class_test = ?, study_hours = ?, updated_at = datetime('now')
        WHERE enrollment_id = ?
      `).run(attendance, internalMarks, assignmentMarks, practicalMarks, classTestMarks, studyHours, enrollment.id);
    }

    const rules = getInstitutionalRules(db);
    const activeModel = getActiveModelArtifact(db);
    const fv = extractFeatureVector(
      {
        attendance,
        internalMarks,
        assignmentMarks,
        practicalMarks,
        classTestMarks,
        previousSemesterPercentage: prevPct,
        previousBacklogs: prevBacklogs,
        studyHours,
      },
      {
        maxInternalMarks: subject.max_internal_marks,
        maxAssignmentMarks: subject.max_assignment_marks,
        maxPracticalMarks: subject.max_practical_marks,
        maxClassTestMarks: subject.max_class_test_marks,
      }
    );

    const out = predictSubjectOutcome(activeModel, fv, rules);

    const otherAtRisk = (
      db
        .prepare("SELECT COUNT(DISTINCT subject_id) as c FROM predictions WHERE student_id = ? AND risk = 'High'")
        .get(studentId) as { c: number }
    ).c;

    const recommendations = generateRecommendations(
      fv,
      out.prediction,
      out.risk,
      rules,
      otherAtRisk + (out.risk === 'High' ? 1 : 0)
    );

    const info = db
      .prepare(`
        INSERT INTO predictions (
          student_id, subject_id, enrollment_id, prediction, fail_probability, calibrated,
          risk, model_version, algorithm_name, recommendations_json, explanations_json, predicted_by_user_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        studentId,
        subjectId,
        enrollment?.id ?? null,
        out.prediction,
        out.failProbability,
        out.calibrated ? 1 : 0,
        out.risk,
        activeModel.version,
        activeModel.algorithmName,
        JSON.stringify(recommendations),
        JSON.stringify(out.explanations),
        user.id
      );

    res.status(201).json({
      prediction: {
        id: Number(info.lastInsertRowid),
        studentId,
        studentNumber: student.student_number,
        studentName: student.name,
        subjectId,
        subjectCode: subject.subject_code,
        subjectName: subject.subject_name,
        prediction: out.prediction,
        failProbability: out.failProbability,
        passProbability: out.passProbability,
        calibrated: out.calibrated,
        risk: out.risk,
        modelVersion: activeModel.version,
        algorithmName: activeModel.algorithmName,
        recommendations,
        explanations: out.explanations,
        predictedByName: user.name,
        createdAt: new Date().toISOString(),
      },
    });
  });

  // ---------------- BULK CSV / EXCEL PREDICTION ----------------

  router.post(
    '/predictions/bulk/preview',
    requireAuth,
    requireRole('admin', 'faculty'),
    upload.single('file'),
    (req, res) => {
      if (!req.file) {
        res.status(400).json({ error: 'Please select a .csv or .xlsx file to upload.' });
        return;
      }
      try {
        const rawRows = parseSpreadsheetBuffer(req.file.buffer);
        if (rawRows.length === 0) {
          res.status(400).json({ error: 'The uploaded spreadsheet contains no rows.' });
          return;
        }
        if (rawRows.length > 2000) {
          res.status(400).json({ error: 'Batch upload is capped at 2,000 rows per file.' });
          return;
        }
        const report = validateDatasetRows(rawRows, { requireTargetLabel: false });
        res.json({
          filename: req.file.originalname,
          report,
          previewRows: report.validRows.slice(0, 25).map((r) => stripLeakageFields(r as unknown as Record<string, unknown>)),
        });
      } catch (err) {
        res.status(400).json({ error: (err as Error).message || 'Could not parse spreadsheet file.' });
      }
    }
  );

  router.post(
    '/predictions/bulk/run',
    requireAuth,
    requireRole('admin', 'faculty'),
    (req: AuthenticatedRequest, res) => {
      const user = req.authUser!;
      const filename = String(req.body?.filename ?? 'bulk_upload.csv').trim();
      const totalRows = Number(req.body?.totalRows ?? 0);
      const invalidRows = Number(req.body?.invalidRows ?? 0);
      const validRows = (req.body?.validRows ?? []) as DatasetRowInput[];

      if (!Array.isArray(validRows) || validRows.length === 0) {
        res.status(400).json({ error: 'No valid rows provided for batch prediction.' });
        return;
      }

      const rules = getInstitutionalRules(db);
      const activeModel = getActiveModelArtifact(db);

      const results: BulkPredictionRowResult[] = validRows.map((row) => {
        const cleaned = stripLeakageFields(row as unknown as Record<string, unknown>) as unknown as DatasetRowInput;
        const fv = extractFeatureVector({
          attendance: cleaned.attendance,
          internalMarks: cleaned.internal_marks,
          assignmentMarks: cleaned.assignment_marks,
          practicalMarks: cleaned.practical_marks,
          classTestMarks: cleaned.class_test_marks,
          previousSemesterPercentage: cleaned.previous_semester_percentage,
          previousBacklogs: cleaned.previous_backlogs,
          studyHours: cleaned.study_hours,
        });
        const out = predictSubjectOutcome(activeModel, fv, rules);
        const recs = generateRecommendations(fv, out.prediction, out.risk, rules, 1);

        return {
          rowIndex: cleaned.rowIndex,
          studentId: cleaned.student_id,
          department: cleaned.department,
          semester: cleaned.semester,
          subjectCode: cleaned.subject_code,
          attendance: cleaned.attendance,
          internalMarks: cleaned.internal_marks,
          assignmentMarks: cleaned.assignment_marks,
          prediction: out.prediction,
          failProbability: out.failProbability,
          risk: out.risk,
          recommendations: recs,
        };
      });

      const passCount = results.filter((r) => r.prediction === 'PASS').length;
      const failCount = results.length - passCount;
      const highRiskCount = results.filter((r) => r.risk === 'High').length;

      const info = db
        .prepare(`
          INSERT INTO prediction_batches (
            uploaded_by_user_id, filename, total_rows, valid_rows, invalid_rows,
            pass_count, fail_count, high_risk_count, model_version, results_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          user.id,
          filename,
          totalRows || results.length + invalidRows,
          results.length,
          invalidRows,
          passCount,
          failCount,
          highRiskCount,
          activeModel.version,
          JSON.stringify(results)
        );

      res.status(201).json({
        batch: {
          id: Number(info.lastInsertRowid),
          filename,
          uploadedByName: user.name,
          totalRows: totalRows || results.length + invalidRows,
          validRows: results.length,
          invalidRows,
          passCount,
          failCount,
          highRiskCount,
          modelVersion: activeModel.version,
          createdAt: new Date().toISOString(),
        },
        results,
      });
    }
  );

  router.get('/predictions/batches', requireAuth, requireRole('admin', 'faculty'), (_req, res) => {
    const rows = db
      .prepare(`
        SELECT pb.id, pb.filename, u.name as uploadedByName, pb.total_rows as totalRows,
               pb.valid_rows as validRows, pb.invalid_rows as invalidRows,
               pb.pass_count as passCount, pb.fail_count as failCount, pb.high_risk_count as highRiskCount,
               pb.model_version as modelVersion, pb.results_json as resultsJson, pb.created_at as createdAt
        FROM prediction_batches pb
        LEFT JOIN users u ON u.id = pb.uploaded_by_user_id
        ORDER BY pb.id DESC
      `)
      .all() as Array<Record<string, unknown>>;

    res.json({
      batches: rows.map((r) => ({
        ...r,
        results: JSON.parse(String(r.resultsJson || '[]')),
      })),
    });
  });

  // ---------------- PREDICTION HISTORY ----------------

  router.get('/predictions/history', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const studentIdQuery = req.query.studentId ? Number(req.query.studentId) : null;

    if (user.role === 'student' && studentIdQuery && studentIdQuery !== user.studentId) {
      res.status(403).json({ error: 'Students can only view their own prediction history.' });
      return;
    }

    let query = `
      SELECT p.id, p.student_id as studentId, s.student_number as studentNumber, s.name as studentName,
             p.subject_id as subjectId, sub.subject_code as subjectCode, sub.subject_name as subjectName,
             sem.semester_number as semesterNumber, sem.academic_year as academicYear,
             p.prediction, p.fail_probability as failProbability, p.calibrated, p.risk,
             p.model_version as modelVersion, p.algorithm_name as algorithmName,
             p.recommendations_json as recommendationsJson, p.explanations_json as explanationsJson,
             COALESCE(u.name, 'System') as predictedByName, p.created_at as createdAt
      FROM predictions p
      JOIN students s ON s.id = p.student_id
      JOIN subjects sub ON sub.id = p.subject_id
      JOIN semesters sem ON sem.id = sub.semester_id
      LEFT JOIN users u ON u.id = p.predicted_by_user_id
      WHERE 1 = 1
    `;
    const params: number[] = [];

    if (user.role === 'student') {
      query += ' AND p.student_id = ?';
      params.push(user.studentId ?? -1);
    } else if (studentIdQuery) {
      query += ' AND p.student_id = ?';
      params.push(studentIdQuery);
    }

    query += ' ORDER BY p.id DESC LIMIT 250';
    let rows = db.prepare(query).all(...params) as Array<Record<string, unknown>>;

    if (user.role === 'faculty' && user.facultyId) {
      const allowed = new Set(getFacultySubjectIds(user.facultyId));
      rows = rows.filter((r) => allowed.has(Number(r.subjectId)));
    }

    res.json({
      history: rows.map((r) => ({
        id: r.id,
        studentId: r.studentId,
        studentNumber: r.studentNumber,
        studentName: r.studentName,
        subjectId: r.subjectId,
        subjectCode: r.subjectCode,
        subjectName: r.subjectName,
        semesterNumber: r.semesterNumber,
        academicYear: r.academicYear,
        prediction: r.prediction,
        failProbability: Number(r.failProbability),
        passProbability: 1 - Number(r.failProbability),
        calibrated: Number(r.calibrated) === 1,
        risk: r.risk,
        modelVersion: r.modelVersion,
        algorithmName: r.algorithmName,
        recommendations: JSON.parse(String(r.recommendationsJson || '[]')),
        explanations: JSON.parse(String(r.explanationsJson || '[]')),
        predictedByName: r.predictedByName,
        createdAt: r.createdAt,
      })),
    });
  });

  // ---------------- SEMESTER ASSESSMENT ----------------

  router.post('/semester-assessment', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const requestedStudentId = Number(req.body?.studentId);
    const targetStudentId = user.role === 'student' ? user.studentId! : requestedStudentId;

    if (user.role === 'student' && requestedStudentId && requestedStudentId !== user.studentId) {
      res.status(403).json({ error: 'Students may only assess their own semester outcome.' });
      return;
    }

    const student = db
      .prepare(`
        SELECT s.*, d.department_name, sem.semester_number, sem.academic_year
        FROM students s
        JOIN departments d ON d.id = s.department_id
        JOIN semesters sem ON sem.id = s.semester_id
        WHERE s.id = ?
      `)
      .get(targetStudentId) as Record<string, unknown> | undefined;

    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    const rules = getInstitutionalRules(db);
    const activeModel = getActiveModelArtifact(db);

    const enrolled = db
      .prepare(`
        SELECT e.id as enrollmentId, sub.id as subjectId, sub.subject_code as subjectCode,
               sub.subject_name as subjectName, sub.credits, sub.is_mandatory_pass as isMandatoryPass,
               sub.max_internal_marks, sub.max_assignment_marks, sub.max_practical_marks, sub.max_class_test_marks,
               ar.attendance, ar.internal, ar.assignment, ar.practical, ar.class_test, ar.study_hours
        FROM enrollments e
        JOIN subjects sub ON sub.id = e.subject_id
        JOIN academic_records ar ON ar.enrollment_id = e.id
        WHERE e.student_id = ? AND e.semester_id = ?
        ORDER BY sub.subject_code
      `)
      .all(targetStudentId, Number(student.semester_id)) as Array<Record<string, unknown>>;

    const subjectBreakdown = enrolled.map((row) => {
      const latest = db
        .prepare('SELECT prediction, fail_probability, risk, model_version FROM predictions WHERE student_id = ? AND subject_id = ? ORDER BY id DESC LIMIT 1')
        .get(targetStudentId, Number(row.subjectId)) as
        | { prediction: PredictionOutcome; fail_probability: number; risk: RiskLevel; model_version: string }
        | undefined;

      if (latest) {
        return {
          subjectId: Number(row.subjectId),
          subjectCode: String(row.subjectCode),
          subjectName: String(row.subjectName),
          credits: Number(row.credits),
          isMandatoryPass: Number(row.isMandatoryPass) === 1,
          prediction: latest.prediction,
          failProbability: latest.fail_probability,
          risk: latest.risk,
          modelVersion: latest.model_version,
        };
      }

      // Compute prediction on the fly from saved academic record
      const fv = extractFeatureVector(
        {
          attendance: Number(row.attendance),
          internalMarks: Number(row.internal),
          assignmentMarks: Number(row.assignment),
          practicalMarks: Number(row.practical),
          classTestMarks: Number(row.class_test),
          previousSemesterPercentage: Number(student.previous_semester_percentage),
          previousBacklogs: Number(student.previous_backlogs),
          studyHours: Number(row.study_hours),
        },
        {
          maxInternalMarks: Number(row.max_internal_marks),
          maxAssignmentMarks: Number(row.max_assignment_marks),
          maxPracticalMarks: Number(row.max_practical_marks),
          maxClassTestMarks: Number(row.max_class_test_marks),
        }
      );
      const out = predictSubjectOutcome(activeModel, fv, rules);
      return {
        subjectId: Number(row.subjectId),
        subjectCode: String(row.subjectCode),
        subjectName: String(row.subjectName),
        credits: Number(row.credits),
        isMandatoryPass: Number(row.isMandatoryPass) === 1,
        prediction: out.prediction,
        failProbability: out.failProbability,
        risk: out.risk,
        modelVersion: activeModel.version,
      };
    });

    const assessment = evaluateSemesterOutcome(
      {
        studentId: targetStudentId,
        studentNumber: String(student.student_number),
        studentName: String(student.name),
        departmentName: String(student.department_name),
        semesterId: Number(student.semester_id),
        semesterNumber: Number(student.semester_number),
        academicYear: String(student.academic_year),
        subjects: subjectBreakdown,
      },
      rules
    );

    db.prepare(`
      INSERT INTO semester_assessments (student_id, semester_id, status, summary_risk, assessment_json, created_by_user_id)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      targetStudentId,
      Number(student.semester_id),
      assessment.status,
      assessment.summaryRisk,
      JSON.stringify(assessment),
      user.id
    );

    res.json({ assessment });
  });

  // ---------------- DATASET MANAGEMENT (ADMIN) ----------------

  router.get('/datasets', requireAuth, requireRole('admin', 'faculty'), (_req, res) => {
    const rows = db
      .prepare(`
        SELECT d.id, d.name, d.source_type as sourceType, d.row_count as rowCount,
               d.pass_count as passCount, d.fail_count as failCount,
               d.validation_json as validationJson, d.created_at as createdAt
        FROM datasets d
        ORDER BY d.id DESC
      `)
      .all() as Array<Record<string, unknown>>;

    res.json({
      datasets: rows.map((r) => {
        const validation = JSON.parse(String(r.validationJson || '{}'));
        return {
          id: r.id,
          name: r.name,
          sourceType: r.sourceType,
          rowCount: r.rowCount,
          passCount: r.passCount,
          failCount: r.failCount,
          leakageColumnsDetected: validation.leakageColumnsDetected ?? [],
          duplicateKeysCount: validation.duplicateKeysCount ?? 0,
          invalidRowsCount: validation.invalidRowsCount ?? 0,
          createdAt: r.createdAt,
        };
      }),
    });
  });

  router.post(
    '/datasets/upload',
    requireAuth,
    requireRole('admin'),
    upload.single('file'),
    (req: AuthenticatedRequest, res) => {
      if (!req.file) {
        res.status(400).json({ error: 'Please upload a .csv or .xlsx training dataset.' });
        return;
      }
      try {
        const rawRows = parseSpreadsheetBuffer(req.file.buffer);
        const datasetName = String(req.body?.name ?? req.file.originalname).trim();
        const report = validateDatasetRows(rawRows, { requireTargetLabel: true });
        if (report.validRowsCount < 12) {
          res.status(400).json({
            error: `Dataset must contain at least 12 valid labeled PASS/FAIL rows (found ${report.validRowsCount}).`,
            report,
          });
          return;
        }
        const passCount = report.validRows.filter((r) => r.final_subject_result === 'PASS').length;
        const failCount = report.validRows.length - passCount;

        const info = db
          .prepare(`
            INSERT INTO datasets (name, source_type, row_count, pass_count, fail_count, validation_json, rows_json, uploaded_by_user_id)
            VALUES (?, 'uploaded', ?, ?, ?, ?, ?, ?)
          `)
          .run(
            datasetName,
            report.validRows.length,
            passCount,
            failCount,
            JSON.stringify({ ...report, validRows: [] }),
            JSON.stringify(report.validRows),
            req.authUser!.id
          );

        res.status(201).json({
          dataset: {
            id: Number(info.lastInsertRowid),
            name: datasetName,
            rowCount: report.validRows.length,
            passCount,
            failCount,
          },
          report,
        });
      } catch (err) {
        res.status(400).json({ error: (err as Error).message || 'Dataset validation failed.' });
      }
    }
  );

  // ---------------- ML MODEL TRAINING & COMPARISON (ADMIN / READ FOR FACULTY) ----------------

  router.get('/models', requireAuth, requireRole('admin', 'faculty'), (_req, res) => {
    const rows = db
      .prepare(`
        SELECT id, algorithm_id as algorithmId, model_name as modelName, version,
               dataset_name as datasetName, metrics_json as metricsJson,
               is_active as isActive, created_at as createdAt
        FROM model_versions
        ORDER BY id DESC
      `)
      .all() as Array<Record<string, unknown>>;

    res.json({
      models: rows.map((r) => ({
        id: r.id,
        algorithmId: r.algorithmId,
        modelName: r.modelName,
        version: r.version,
        datasetName: r.datasetName,
        metrics: JSON.parse(String(r.metricsJson)),
        isActive: Number(r.isActive) === 1,
        createdAt: r.createdAt,
      })),
    });
  });

  router.post('/models/train', requireAuth, requireRole('admin'), (req, res) => {
    const datasetId = Number(req.body?.datasetId);
    const algorithms = (
      Array.isArray(req.body?.algorithms) && req.body.algorithms.length > 0
        ? req.body.algorithms
        : ['logistic_regression', 'decision_tree', 'random_forest', 'svm']
    ) as AlgorithmId[];

    const dsRow = datasetId
      ? (db.prepare('SELECT id, name, rows_json FROM datasets WHERE id = ?').get(datasetId) as
          | { id: number; name: string; rows_json: string }
          | undefined)
      : (db.prepare('SELECT id, name, rows_json FROM datasets ORDER BY id DESC LIMIT 1').get() as
          | { id: number; name: string; rows_json: string }
          | undefined);

    if (!dsRow) {
      res.status(404).json({ error: 'Selected training dataset not found.' });
      return;
    }

    const rows = JSON.parse(dsRow.rows_json) as DatasetRowInput[];
    const existingCount = (db.prepare('SELECT COUNT(*) as c FROM model_versions').get() as { c: number }).c;
    const stamp = Math.floor(Date.now() / 1000) % 10000;

    const trained = algorithms.map((alg, idx) =>
      trainCandidateModel(alg, rows, {
        datasetName: dsRow.name,
        version: `v1.${existingCount + idx + 1}.${stamp % 100}`,
        seed: 2026 + existingCount,
      })
    );

    const insertModel = db.prepare(`
      INSERT INTO model_versions (algorithm_id, model_name, version, dataset_name, metrics_json, artifact_json, is_active)
      VALUES (?, ?, ?, ?, ?, ?, 0)
    `);

    const saved = trained.map((art) => {
      const info = insertModel.run(
        art.algorithmId,
        art.algorithmName,
        art.version,
        art.datasetName,
        JSON.stringify(art.metrics),
        JSON.stringify(art)
      );
      return {
        id: Number(info.lastInsertRowid),
        algorithmId: art.algorithmId,
        modelName: art.algorithmName,
        version: art.version,
        datasetName: art.datasetName,
        metrics: art.metrics,
        isActive: false,
        createdAt: art.createdAt,
      };
    });

    res.status(201).json({ trained: saved });
  });

  router.post('/models/:id/activate', requireAuth, requireRole('admin'), (req, res) => {
    const id = Number(req.params.id);
    const exists = db.prepare('SELECT id FROM model_versions WHERE id = ?').get(id);
    if (!exists) {
      res.status(404).json({ error: 'Model version not found.' });
      return;
    }
    db.prepare('UPDATE model_versions SET is_active = 0').run();
    db.prepare('UPDATE model_versions SET is_active = 1 WHERE id = ?').run(id);
    res.json({ ok: true, activeModelId: id });
  });

  // ---------------- SETTINGS & PASS RULES ----------------

  router.get('/rules', requireAuth, (_req, res) => {
    res.json({ rules: getInstitutionalRules(db) });
  });

  router.put('/rules', requireAuth, requireRole('admin'), (req, res) => {
    const body = req.body as Partial<InstitutionalRules>;
    const current = getInstitutionalRules(db);
    const updated: InstitutionalRules = {
      minAttendancePct: Math.max(0, Math.min(100, Number(body.minAttendancePct ?? current.minAttendancePct))),
      minInternalPct: Math.max(0, Math.min(100, Number(body.minInternalPct ?? current.minInternalPct))),
      lowRiskThreshold: Math.max(0.05, Math.min(0.49, Number(body.lowRiskThreshold ?? current.lowRiskThreshold))),
      highRiskThreshold: Math.max(0.50, Math.min(0.95, Number(body.highRiskThreshold ?? current.highRiskThreshold))),
      maxAllowedBacklogs: Math.max(0, Math.min(10, Math.trunc(Number(body.maxAllowedBacklogs ?? current.maxAllowedBacklogs)))),
      minCreditPassRatio: Math.max(0.1, Math.min(1, Number(body.minCreditPassRatio ?? current.minCreditPassRatio))),
      mandatorySubjectCodes: Array.isArray(body.mandatorySubjectCodes)
        ? body.mandatorySubjectCodes.map((c) => String(c).trim().toUpperCase()).filter(Boolean)
        : current.mandatorySubjectCodes,
    };

    db.prepare("UPDATE institutional_rules SET rules_json = ?, updated_at = datetime('now') WHERE id = 1").run(
      JSON.stringify(updated)
    );
    res.json({ rules: updated });
  });

  // ---------------- EXPORTS (CSV & EXCEL) ----------------

  router.get('/reports/export', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const format = String(req.query.format ?? 'csv').toLowerCase();
    const scope = String(req.query.scope ?? 'predictions');

    let rows: Record<string, unknown>[] = [];
    if (scope === 'batch' && req.query.batchId && user.role !== 'student') {
      const batch = db
        .prepare('SELECT results_json FROM prediction_batches WHERE id = ?')
        .get(Number(req.query.batchId)) as { results_json: string } | undefined;
      if (!batch) {
        res.status(404).json({ error: 'Batch not found.' });
        return;
      }
      rows = (JSON.parse(batch.results_json) as BulkPredictionRowResult[]).map((r) => ({
        Row: r.rowIndex,
        Student_ID: r.studentId,
        Department: r.department,
        Semester: r.semester,
        Subject: r.subjectCode,
        Attendance_Pct: r.attendance,
        Internal_Marks: r.internalMarks,
        Assignment_Marks: r.assignmentMarks,
        Predicted_Outcome: r.prediction,
        Fail_Probability_Pct: Number((r.failProbability * 100).toFixed(1)),
        Risk_Level: r.risk,
        Recommendations: r.recommendations.join(' | '),
      }));
    } else {
      let query = `
        SELECT s.student_number as Student_ID, s.name as Student_Name, d.code as Department,
               sem.semester_number as Semester, sub.subject_code as Subject_Code, sub.subject_name as Subject_Name,
               p.prediction as Predicted_Outcome, ROUND(p.fail_probability * 100, 1) as Fail_Probability_Pct,
               p.risk as Risk_Level, p.model_version as Model_Version, p.algorithm_name as Algorithm,
               p.created_at as Predicted_At
        FROM predictions p
        JOIN students s ON s.id = p.student_id
        JOIN departments d ON d.id = s.department_id
        JOIN subjects sub ON sub.id = p.subject_id
        JOIN semesters sem ON sem.id = sub.semester_id
      `;
      const params: number[] = [];
      if (user.role === 'student') {
        query += ' WHERE p.student_id = ?';
        params.push(user.studentId ?? -1);
      }
      query += ' ORDER BY p.id DESC LIMIT 500';
      rows = db.prepare(query).all(...params) as Record<string, unknown>[];
    }

    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Predictions');

    if (format === 'xlsx') {
      const buf = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', 'attachment; filename="academic_predictions_report.xlsx"');
      res.send(buf);
      return;
    }

    const csv = XLSX.utils.sheet_to_csv(worksheet);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="academic_predictions_report.csv"');
    res.send(csv);
  });

  // Sample CSV template download for Bulk Prediction
  router.get('/templates/bulk-sample', requireAuth, (_req, res) => {
    const sample = [
      {
        student_id: 'STU101',
        department: 'CSE',
        semester: 3,
        academic_year: '2025-26',
        subject_code: 'CS301',
        attendance: 89,
        internal_marks: 25,
        assignment_marks: 17,
        practical_marks: 22,
        class_test_marks: 21,
        previous_semester_percentage: 77.5,
        previous_backlogs: 0,
        study_hours: 3.5,
      },
      {
        student_id: 'STU102',
        department: 'CSE',
        semester: 3,
        academic_year: '2025-26',
        subject_code: 'CS302',
        attendance: 54,
        internal_marks: 9,
        assignment_marks: 7,
        practical_marks: 11,
        class_test_marks: 8,
        previous_semester_percentage: 46.0,
        previous_backlogs: 2,
        study_hours: 1.0,
      },
      {
        student_id: 'STU103',
        department: 'IT',
        semester: 3,
        academic_year: '2025-26',
        subject_code: 'IT301',
        attendance: 72,
        internal_marks: 16,
        assignment_marks: 12,
        practical_marks: 16,
        class_test_marks: 14,
        previous_semester_percentage: 62.0,
        previous_backlogs: 1,
        study_hours: 2.2,
      },
      {
        student_id: 'STU104',
        department: 'CSE',
        semester: 3,
        academic_year: '2025-26',
        subject_code: 'CS301',
        attendance: 115, // Intentional validation error demo row
        internal_marks: 20,
        assignment_marks: 15,
        practical_marks: 18,
        class_test_marks: 15,
        previous_semester_percentage: 70.0,
        previous_backlogs: 0,
        study_hours: 2.5,
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sample);
    const csv = XLSX.utils.sheet_to_csv(ws);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="bulk_prediction_sample.csv"');
    res.send(csv);
  });

  // Safe error handler for Multer/API errors
  router.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(400).json({ error: err.message || 'Request failed.' });
  });

  return router;
}
