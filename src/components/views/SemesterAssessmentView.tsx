import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, RefreshCw } from 'lucide-react';
import { apiFetch, exportSemesterPdf } from '../../utils/api';
import { AnimatedBarFill, AnimatedNumber, FadePanel } from '../MotionPrimitives';
import { OutcomeStatus, RiskStatus, SemesterStatusLabel } from '../StatusIndicators';
import type { AuthUser, SemesterAssessmentResult, StudentProfile } from '../../lib/types';

interface SemesterAssessmentViewProps {
  user: AuthUser;
}

export function SemesterAssessmentView({ user }: SemesterAssessmentViewProps) {
  const [students, setStudents] = useState<StudentProfile[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<number>(user.studentId ?? 0);
  const [assessment, setAssessment] = useState<SemesterAssessmentResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [evaluating, setEvaluating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function runAssessment(studentId: number) {
    setEvaluating(true);
    setError(null);
    try {
      const res = await apiFetch<{ assessment: SemesterAssessmentResult }>('/api/semester-assessment', {
        method: 'POST',
        body: JSON.stringify({ studentId }),
      });
      setAssessment(res.assessment);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setEvaluating(false);
    }
  }

  useEffect(() => {
    let active = true;
    if (user.role === 'student') {
      setLoading(false);
      if (user.studentId) {
        runAssessment(user.studentId);
      }
      return;
    }

    apiFetch<{ students: StudentProfile[] }>('/api/students')
      .then((res) => {
        if (!active) return;
        setStudents(res.students);
        const firstId = res.students[0]?.id ?? 0;
        setSelectedStudentId(firstId);
        if (firstId) runAssessment(firstId);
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
  }, [user.role, user.studentId]);

  if (loading) {
    return <div className="h-80 bg-white/60 backdrop-blur-md border border-white/75 rounded-2xl animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      {/* Selector & Actions Bar */}
      <FadePanel className="liquid-glass liquid-sheen rounded-2xl p-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="flex-1 max-w-md">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Semester-Level Progression Assessment
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Aggregates subject-level forecasts using configured credit ratios, mandatory-pass subjects, and backlog limits.
          </p>

          {user.role !== 'student' && (
            <div className="mt-4">
              <label htmlFor="sem-student-select" className="block text-xs font-medium text-slate-700 mb-1.5">
                Select Student
              </label>
              <select
                id="sem-student-select"
                value={selectedStudentId}
                onChange={(e) => {
                  const id = Number(e.target.value);
                  setSelectedStudentId(id);
                  runAssessment(id);
                }}
                className="w-full px-3 py-2 text-sm liquid-input rounded-xl"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.studentNumber} · {s.name} ({s.departmentCode ?? s.departmentName})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => runAssessment(selectedStudentId)}
            disabled={evaluating || !selectedStudentId}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 liquid-btn-secondary rounded-xl text-xs font-medium text-slate-700 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${evaluating ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Re-evaluate Rules</span>
          </button>
          {assessment && (
            <button
              type="button"
              onClick={() => exportSemesterPdf(assessment)}
              className="inline-flex items-center gap-1.5 px-4 py-2 liquid-btn-primary text-white rounded-xl text-xs font-medium whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Export PDF</span>
            </button>
          )}
        </div>
      </FadePanel>

      {error && (
        <div role="alert" className="p-4 bg-red-50 border border-red-200 rounded-xl text-xs font-medium text-red-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {assessment && (
        <>
          {/* Summary KPI Strip */}
          <FadePanel delay={0.05} className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="liquid-glass liquid-sheen rounded-2xl p-5">
              <p className="text-xs font-medium text-slate-500">Projected Semester Status</p>
              <div className="mt-2">
                <SemesterStatusLabel status={assessment.status} />
              </div>
              <p className="mt-1.5 text-xs text-slate-500">
                Semester {assessment.semesterNumber} · {assessment.academicYear}
              </p>
            </div>

            <div className="liquid-glass liquid-sheen rounded-2xl p-5">
              <p className="text-xs font-medium text-slate-500">Summary Risk Level</p>
              <div className="mt-2.5">
                <RiskStatus risk={assessment.summaryRisk} />
              </div>
              <p className="mt-2 text-xs text-slate-500">
                <AnimatedNumber value={assessment.predictedFailSubjects} /> predicted subject backlog(s)
              </p>
            </div>

            <div className="liquid-glass liquid-sheen rounded-2xl p-5">
              <p className="text-xs font-medium text-slate-500">Estimated Credits Cleared</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                <AnimatedNumber value={assessment.earnedCreditsEstimate} /> / {assessment.totalCredits}
              </p>
              <div className="mt-2">
                <AnimatedBarFill
                  ratio={assessment.creditPassRatio}
                  colorClass={
                    assessment.creditPassRatio >= 0.75
                      ? 'bg-emerald-600'
                      : assessment.creditPassRatio >= 0.5
                      ? 'bg-amber-500'
                      : 'bg-red-600'
                  }
                  heightClass="h-1.5"
                />
              </div>
              <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
                Credit pass ratio: {(assessment.creditPassRatio * 100).toFixed(1)}%
              </p>
            </div>

            <div className="liquid-glass liquid-sheen rounded-2xl p-5">
              <p className="text-xs font-medium text-slate-500">Mandatory Pass Check</p>
              <div className="mt-2 flex items-center gap-1.5 text-sm font-semibold">
                {assessment.mandatoryFailures.length === 0 ? (
                  <span className="text-emerald-700 inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    <span>All Mandatory Cleared</span>
                  </span>
                ) : (
                  <span className="text-red-700 inline-flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4" aria-hidden="true" />
                    <span>{assessment.mandatoryFailures.join(', ')} At Risk</span>
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-slate-500">Stored separately from official results</p>
            </div>
          </FadePanel>

          {/* Subject Breakdown Table */}
          <FadePanel delay={0.1} className="liquid-glass rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200/60">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Contributing Subject Forecasts · {assessment.studentNumber} ({assessment.studentName})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200/60 bg-white/45 text-xs font-medium text-slate-600">
                    <th className="py-3 px-6">Subject</th>
                    <th className="py-3 px-4 text-right">Credits</th>
                    <th className="py-3 px-4">Mandatory Pass</th>
                    <th className="py-3 px-4">Prediction</th>
                    <th className="py-3 px-4 text-right">Fail Risk %</th>
                    <th className="py-3 px-4">Risk Tier</th>
                    {/* <th className="py-3 px-6">Model</th> */}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/50">
                  {assessment.subjectBreakdown.map((sub) => (
                    <tr key={sub.subjectId} className="hover:bg-white/45 transition-colors">
                      <td className="py-3 px-6">
                        <span className="font-mono text-xs text-slate-500">{sub.subjectCode}</span>
                        <p className="font-medium text-slate-900">{sub.subjectName}</p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">{sub.credits}</td>
                      <td className="py-3 px-4 text-xs text-slate-700">
                        {sub.isMandatoryPass ? 'Required' : 'Standard'}
                      </td>
                      <td className="py-3 px-4">
                        <OutcomeStatus outcome={sub.prediction} />
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {sub.failProbability !== null ? `${(sub.failProbability * 100).toFixed(1)}%` : '—'}
                      </td>
                      <td className="py-3 px-4">
                        <RiskStatus risk={sub.risk} />
                      </td>
                      {/* <td className="py-3 px-6 font-mono text-xs text-slate-500">
                        {sub.modelVersion ?? '—'}
                      </td> */}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </FadePanel>

          {/* Rule Notes & Recommendations */}
          <FadePanel delay={0.14} className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="liquid-glass rounded-2xl p-6">
              <h3 className="font-display text-sm font-semibold text-slate-900 mb-3">
                Institutional Rule Evaluation Notes
              </h3>
              <ul className="space-y-2 text-xs text-slate-600 list-disc pl-4">
                {assessment.ruleNotes.map((note, idx) => (
                  <li key={idx} className="leading-relaxed">{note}</li>
                ))}
              </ul>
            </div>

            <div className="liquid-glass rounded-2xl p-6">
              <h3 className="font-display text-sm font-semibold text-slate-900 mb-3">
                Semester Support Recommendations
              </h3>
              <ul className="space-y-2 text-xs text-slate-700 list-disc pl-4">
                {assessment.recommendations.map((rec, idx) => (
                  <li key={idx} className="leading-relaxed">{rec}</li>
                ))}
              </ul>
            </div>
          </FadePanel>
        </>
      )}
    </div>
  );
}
