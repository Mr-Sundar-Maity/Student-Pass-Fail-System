import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, CheckCircle2, Download, Play, RotateCcw } from 'lucide-react';
import { apiFetch, exportPredictionsPdf } from '../../utils/api';
import {
  AnimatedBarFill,
  EASE_SETTLE,
  RiskGaugeSvg,
} from '../MotionPrimitives';
import { OutcomeStatus, RiskStatus } from '../StatusIndicators';
import type {
  AcademicRecordRow,
  PredictionRecord,
  StudentProfile,
  Subject,
} from '../../lib/types';

interface IndividualPredictionViewProps {
  initialStudentId?: number;
}

export function IndividualPredictionView({ initialStudentId }: IndividualPredictionViewProps) {
  const [students, setStudents] = useState<StudentProfile[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [records, setRecords] = useState<AcademicRecordRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [studentId, setStudentId] = useState<number>(initialStudentId ?? 0);
  const [subjectId, setSubjectId] = useState<number>(0);

  const [attendance, setAttendance] = useState(78);
  const [internalMarks, setInternalMarks] = useState(18);
  const [assignmentMarks, setAssignmentMarks] = useState(14);
  const [practicalMarks, setPracticalMarks] = useState(18);
  const [classTestMarks, setClassTestMarks] = useState(16);
  const [prevPct, setPrevPct] = useState(65);
  const [prevBacklogs, setPrevBacklogs] = useState(0);
  const [studyHours, setStudyHours] = useState(2.5);
  const [saveRecord, setSaveRecord] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PredictionRecord | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch<{ students: StudentProfile[] }>('/api/students'),
      apiFetch<{ subjects: Subject[] }>('/api/subjects'),
      apiFetch<{ records: AcademicRecordRow[] }>('/api/academic-records'),
    ])
      .then(([sRes, subRes, recRes]) => {
        if (!active) return;
        setStudents(sRes.students);
        setSubjects(subRes.subjects);
        setRecords(recRes.records);

        const defaultStudentId = initialStudentId || sRes.students[0]?.id || 0;
        setStudentId(defaultStudentId);

        const matchingRec = recRes.records.find((r) => r.studentId === defaultStudentId);
        if (matchingRec) {
          setSubjectId(matchingRec.subjectId);
          populateFromRecord(matchingRec);
        } else if (subRes.subjects[0]) {
          setSubjectId(subRes.subjects[0].id);
        }
      })
      .catch((err: Error) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [initialStudentId]);

  function populateFromRecord(rec: AcademicRecordRow) {
    setAttendance(rec.attendance);
    setInternalMarks(rec.internalMarks);
    setAssignmentMarks(rec.assignmentMarks);
    setPracticalMarks(rec.practicalMarks);
    setClassTestMarks(rec.classTestMarks);
    setPrevPct(rec.previousSemesterPercentage);
    setPrevBacklogs(rec.previousBacklogs);
    setStudyHours(rec.studyHours);
  }

  function handleStudentChange(nextId: number) {
    setStudentId(nextId);
    setResult(null);
    const studentRecs = records.filter((r) => r.studentId === nextId);
    if (studentRecs.length > 0) {
      const sameSub = studentRecs.find((r) => r.subjectId === subjectId) ?? studentRecs[0];
      setSubjectId(sameSub.subjectId);
      populateFromRecord(sameSub);
    } else {
      const stu = students.find((s) => s.id === nextId);
      if (stu) {
        setPrevPct(stu.previousSemesterPercentage);
        setPrevBacklogs(stu.previousBacklogs);
      }
    }
  }

  function handleSubjectChange(nextSubId: number) {
    setSubjectId(nextSubId);
    setResult(null);
    const match = records.find((r) => r.studentId === studentId && r.subjectId === nextSubId);
    if (match) populateFromRecord(match);
  }

  function handleResetToSaved() {
    const match = records.find((r) => r.studentId === studentId && r.subjectId === subjectId);
    if (match) populateFromRecord(match);
    setError(null);
  }

  const selectedSubject = subjects.find((s) => s.id === subjectId);

  async function handlePredict(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ prediction: PredictionRecord }>('/api/predictions/individual', {
        method: 'POST',
        body: JSON.stringify({
          studentId,
          subjectId,
          attendance,
          internalMarks,
          assignmentMarks,
          practicalMarks,
          classTestMarks,
          previousSemesterPercentage: prevPct,
          previousBacklogs: prevBacklogs,
          studyHours,
          saveRecord,
        }),
      });
      setResult(res.prediction);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return <div className="h-96 bg-white/60 backdrop-blur-md border border-white/75 rounded-2xl animate-pulse" />;
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Left Input Form */}
      <form
        onSubmit={handlePredict}
        className="xl:col-span-7 liquid-glass liquid-sheen rounded-2xl p-6 space-y-6"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200/60 pb-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Subject Performance Parameters
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Select an enrolled student and subject, or adjust assessment scores to simulate early intervention.
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetToSaved}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 liquid-btn-secondary rounded-xl whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Load Saved</span>
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700 flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="pred-student" className="block text-xs font-medium text-slate-700 mb-1.5">
              Student
            </label>
            <select
              id="pred-student"
              value={studentId}
              onChange={(e) => handleStudentChange(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm liquid-input rounded-xl"
            >
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.studentNumber} · {s.name} ({s.departmentCode ?? s.departmentName})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="pred-subject" className="block text-xs font-medium text-slate-700 mb-1.5">
              Subject
            </label>
            <select
              id="pred-subject"
              value={subjectId}
              onChange={(e) => handleSubjectChange(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm liquid-input rounded-xl"
            >
              {subjects.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.subjectCode} · {sub.subjectName}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-2">
          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <label htmlFor="pred-attendance" className="font-medium text-slate-700">
                Attendance Percentage
              </label>
              <span className="font-mono tabular-nums text-slate-900 font-medium">{attendance}%</span>
            </div>
            <input
              id="pred-attendance"
              type="range"
              min={0}
              max={100}
              step={1}
              value={attendance}
              onChange={(e) => setAttendance(Number(e.target.value))}
              className="w-full accent-blue-700"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <label htmlFor="pred-internal" className="font-medium text-slate-700">
                Internal Marks (Max {selectedSubject?.maxInternalMarks ?? 30})
              </label>
              <span className="font-mono tabular-nums text-slate-900 font-medium">
                {internalMarks} / {selectedSubject?.maxInternalMarks ?? 30}
              </span>
            </div>
            <input
              id="pred-internal"
              type="number"
              min={0}
              max={selectedSubject?.maxInternalMarks ?? 30}
              step={0.1}
              value={internalMarks}
              onChange={(e) => setInternalMarks(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums liquid-input rounded-xl"
            />
          </div>

          <div>
            <label htmlFor="pred-assignment" className="block text-xs font-medium text-slate-700 mb-1.5">
              Assignment Marks (Max {selectedSubject?.maxAssignmentMarks ?? 20})
            </label>
            <input
              id="pred-assignment"
              type="number"
              min={0}
              max={selectedSubject?.maxAssignmentMarks ?? 20}
              step={0.1}
              value={assignmentMarks}
              onChange={(e) => setAssignmentMarks(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums liquid-input rounded-xl"
            />
          </div>

          <div>
            <label htmlFor="pred-practical" className="block text-xs font-medium text-slate-700 mb-1.5">
              Practical / Lab Marks (Max {selectedSubject?.maxPracticalMarks ?? 25})
            </label>
            <input
              id="pred-practical"
              type="number"
              min={0}
              max={selectedSubject?.maxPracticalMarks ?? 25}
              step={0.1}
              value={practicalMarks}
              onChange={(e) => setPracticalMarks(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums liquid-input rounded-xl"
            />
          </div>

          <div>
            <label htmlFor="pred-classtest" className="block text-xs font-medium text-slate-700 mb-1.5">
              Class Test Marks (Max {selectedSubject?.maxClassTestMarks ?? 25})
            </label>
            <input
              id="pred-classtest"
              type="number"
              min={0}
              max={selectedSubject?.maxClassTestMarks ?? 25}
              step={0.1}
              value={classTestMarks}
              onChange={(e) => setClassTestMarks(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums liquid-input rounded-xl"
            />
          </div>

          <div>
            <label htmlFor="pred-prevpct" className="block text-xs font-medium text-slate-700 mb-1.5">
              Previous Semester Percentage (0–100)
            </label>
            <input
              id="pred-prevpct"
              type="number"
              min={0}
              max={100}
              step={0.1}
              value={prevPct}
              onChange={(e) => setPrevPct(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums liquid-input rounded-xl"
            />
          </div>

          <div>
            <label htmlFor="pred-backlogs" className="block text-xs font-medium text-slate-700 mb-1.5">
              Previous Backlogs
            </label>
            <input
              id="pred-backlogs"
              type="number"
              min={0}
              max={20}
              step={1}
              value={prevBacklogs}
              onChange={(e) => setPrevBacklogs(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums liquid-input rounded-xl"
            />
          </div>

          <div>
            <label htmlFor="pred-studyhours" className="block text-xs font-medium text-slate-700 mb-1.5">
              Daily Study Hours (Optional)
            </label>
            <input
              id="pred-studyhours"
              type="number"
              min={0}
              max={18}
              step={0.1}
              value={studyHours}
              onChange={(e) => setStudyHours(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums liquid-input rounded-xl"
            />
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200/60 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={saveRecord}
              onChange={(e) => setSaveRecord(e.target.checked)}
              className="rounded border-slate-300 text-blue-700 focus:ring-blue-700"
            />
            <span>Update student’s saved academic record with these values</span>
          </label>

          <button
            type="submit"
            disabled={submitting || !studentId || !subjectId}
            className="px-5 py-2.5 liquid-btn-primary active:scale-[0.98] disabled:opacity-60 text-white text-sm font-medium rounded-xl inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <Play className="w-4 h-4" aria-hidden="true" />
            <span>{submitting ? 'Evaluating...' : 'Run Subject Prediction'}</span>
          </button>
        </div>
      </form>

      {/* Right Result & Explainability Panel */}
      <div className="xl:col-span-5 liquid-glass liquid-sheen rounded-2xl p-6 space-y-6">
        <AnimatePresence mode="wait">
          {!result ? (
            <motion.div
              key="empty"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="py-12 text-center"
            >
              <CheckCircle2 className="w-10 h-10 text-slate-300 mx-auto" aria-hidden="true" />
              <h3 className="mt-3 font-display text-base font-semibold text-slate-800">
                Ready to evaluate subject outcome
              </h3>
              <p className="mt-1.5 text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
                Submit the student’s attendance and internal assessment metrics to generate a Python ML risk assessment and save an audit record.
              </p>
            </motion.div>
          ) : (
            <motion.div
              key={result.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.25, ease: EASE_SETTLE }}
              className="space-y-6"
            >
              <div className="flex items-start justify-between gap-4 border-b border-slate-200/60 pb-4">
                <div>
                  <p className="text-xs text-slate-500">
                    {result.studentNumber} · {result.studentName} · {result.subjectCode}
                  </p>
                  <div className="mt-2 flex items-center gap-4">
                    <OutcomeStatus outcome={result.prediction} />
                    <span className="text-slate-300" aria-hidden="true">|</span>
                    <RiskStatus risk={result.risk} />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    exportPredictionsPdf(
                      'Individual Student Subject Prediction',
                      `${result.studentNumber} · ${result.studentName}`,
                      [result]
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 liquid-btn-secondary rounded-xl text-xs font-medium text-slate-700 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>PDF Report</span>
                </button>
              </div>

              <div className="space-y-3">
                <RiskGaugeSvg
                  failProbability={result.failProbability}
                  risk={result.risk}
                  prediction={result.prediction}
                />
                <p className="text-xs text-slate-500">
                  {result.calibrated
                    ? `Model: ${result.algorithmName} (${result.modelVersion}) · Calibrated probability estimate.`
                    : `Model: ${result.algorithmName} (${result.modelVersion}) · Empirical leaf proportion score.`}
                </p>
              </div>

              <div className="border-t border-slate-200 pt-4">
                <h3 className="text-xs font-semibold text-slate-900 mb-3">
                  Key Feature Drivers
                </h3>
                <ul className="space-y-3">
                  {result.explanations.slice(0, 5).map((exp, idx) => (
                    <li
                      key={exp.feature}
                      className="space-y-1.5 text-xs border-b border-slate-100 pb-2.5 last:border-0 last:pb-0"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-medium text-slate-800">{exp.label}</p>
                          <p className="text-slate-500 mt-0.5">{exp.summary}</p>
                        </div>
                        <span
                          className={`font-mono font-medium tabular-nums whitespace-nowrap ${
                            exp.impactDirection === 'risk'
                              ? 'text-red-700'
                              : exp.impactDirection === 'supportive'
                                ? 'text-emerald-700'
                                : 'text-slate-600'
                          }`}
                        >
                          {exp.valueDisplay}
                        </span>
                      </div>
                      <AnimatedBarFill
                        ratio={exp.magnitude ?? 0.35}
                        heightClass="h-1.5"
                        delay={0.06 * idx}
                        colorClass={
                          exp.impactDirection === 'risk'
                            ? 'bg-red-500'
                            : exp.impactDirection === 'supportive'
                              ? 'bg-emerald-600'
                              : 'bg-slate-400'
                        }
                      />
                    </li>
                  ))}
                </ul>
              </div>

              <div className="border-t border-slate-200 pt-4">
                <h3 className="text-xs font-semibold text-slate-900 mb-2">
                  Rule-Based Academic Support Recommendations
                </h3>
                <ul className="space-y-2 text-xs text-slate-700 list-disc pl-4">
                  {result.recommendations.map((rec, i) => (
                    <li key={i} className="leading-relaxed">
                      {rec}
                    </li>
                  ))}
                </ul>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
