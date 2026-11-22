import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, BookOpen, CheckCircle2, FileSpreadsheet, TrendingUp } from 'lucide-react';
import { apiFetch } from '../../utils/api';
import { ChartCanvas } from '../ChartCanvas';
import { AnimatedNumber, FadePanel } from '../MotionPrimitives';
import { OutcomeStatus, RiskStatus, SemesterStatusLabel } from '../StatusIndicators';
import type { AuthUser, EvaluationMetrics, SemesterAssessmentResult } from '../../lib/types';
import type { NavSectionId } from '../SidebarLayout';

interface DashboardViewProps {
  user: AuthUser;
  onNavigate: (section: NavSectionId, context?: { studentId?: number; subjectId?: number }) => void;
}

interface AdminFacultyDashboardData {
  role: 'admin' | 'faculty';
  counts: {
    students: number;
    faculty: number;
    datasets: number;
    evaluatedSubjects: number;
    passCount: number;
    failCount: number;
    lowRisk: number;
    mediumRisk: number;
    highRisk: number;
  };
  departmentAnalytics: Array<{ label: string; pass: number; fail: number; highRisk: number }>;
  subjectAnalytics: Array<{ label: string; pass: number; fail: number; avgFailProb: number }>;
  atRiskList: Array<{
    id: number;
    studentId: number;
    studentNumber: string;
    studentName: string;
    department: string;
    subjectCode: string;
    subjectName: string;
    prediction: 'PASS' | 'FAIL';
    failProbability: number;
    risk: 'Low' | 'Medium' | 'High';
    createdAt: string;
  }>;
  activeModel: {
    modelName: string;
    version: string;
    metrics: EvaluationMetrics;
    datasetName: string;
  };
}

interface StudentDashboardData {
  role: 'student';
  student: {
    id: number;
    student_number: string;
    name: string;
    department_name: string;
    semester_number: number;
    academic_year: string;
    previous_semester_percentage: number;
    previous_backlogs: number;
  };
  avgAttendance: number;
  records: Array<{
    enrollmentId: number;
    subjectId: number;
    subjectCode: string;
    subjectName: string;
    credits: number;
    attendance: number;
    internalMarks: number;
    maxInternalMarks: number;
    assignmentMarks: number;
    maxAssignmentMarks: number;
    practicalMarks: number;
    maxPracticalMarks: number;
    classTestMarks: number;
    maxClassTestMarks: number;
  }>;
  latestSubjectPredictions: Array<{
    id: number;
    subjectId: number;
    subject_code: string;
    subject_name: string;
    prediction: 'PASS' | 'FAIL';
    fail_probability: number;
    risk: 'Low' | 'Medium' | 'High';
    model_version: string;
    recommendations: string[];
  }>;
  semesterAssessment: SemesterAssessmentResult;
  activeModel: {
    modelName: string;
    version: string;
    calibrated: boolean;
  };
}

export function DashboardView({ user, onNavigate }: DashboardViewProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<AdminFacultyDashboardData | StudentDashboardData | null>(null);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    apiFetch<AdminFacultyDashboardData | StudentDashboardData>('/api/dashboard')
      .then((res) => {
        if (mounted) setData(res);
      })
      .catch((err: Error) => {
        if (mounted) setError(err.message);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [user.id]);

  const deptChartConfig = useMemo(() => {
    if (!data || data.role === 'student') return null;
    const source =
      user.role === 'admin' ? data.departmentAnalytics : data.subjectAnalytics;
    return {
      type: 'bar' as const,
      data: {
        labels: source.map((d) => d.label),
        datasets: [
          {
            label: 'Predicted PASS',
            data: source.map((d) => d.pass),
            backgroundColor: '#15803D',
            borderRadius: 4,
          },
          {
            label: 'Predicted FAIL',
            data: source.map((d) => d.fail),
            backgroundColor: '#B91C1C',
            borderRadius: 4,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'bottom' as const },
        },
        scales: {
          y: { beginAtZero: true, ticks: { precision: 0 } },
        },
      },
    };
  }, [data, user.role]);

  const riskChartConfig = useMemo(() => {
    if (!data || data.role === 'student') return null;
    return {
      type: 'doughnut' as const,
      data: {
        labels: ['Low Risk (<25%)', 'Medium Risk (25–60%)', 'High Risk (>60%)'],
        datasets: [
          {
            data: [data.counts.lowRisk, data.counts.mediumRisk, data.counts.highRisk],
            backgroundColor: ['#15803D', '#D97706', '#DC2626'],
            borderWidth: 0,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '66%',
        plugins: {
          legend: { position: 'bottom' as const },
        },
      },
    };
  }, [data]);

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-white/60 backdrop-blur-md border border-white/75 rounded-2xl animate-pulse" />
          ))}
        </div>
        <div className="h-72 bg-white/60 backdrop-blur-md border border-white/75 rounded-2xl animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div role="alert" className="p-6 bg-white border border-red-200 rounded-xl text-sm text-red-700">
        {error ?? 'Unable to load dashboard data.'}
      </div>
    );
  }

  if (data.role === 'student') {
    const sem = data.semesterAssessment;
    return (
      <div className="space-y-6">
        <div className="liquid-glass liquid-sheen rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-slate-500">
              {data.student.student_number} · {data.student.department_name} · Semester{' '}
              {data.student.semester_number} ({data.student.academic_year})
            </p>
            <h2 className="mt-1 font-display text-xl font-semibold text-slate-900">
              Welcome, {data.student.name}
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Advisory forecasts help identify subjects needing early revision before official exams.
            </p>
          </div>
        </div>

        {/* KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <FadePanel delay={0.02} className="liquid-glass liquid-sheen rounded-2xl p-5">
            <p className="text-xs font-medium text-slate-500">Average Attendance</p>
            <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              <AnimatedNumber value={data.avgAttendance} decimals={1} suffix="%" />
            </p>
            <p className="mt-1 text-xs text-slate-500">Across {data.records.length} enrolled subjects</p>
          </FadePanel>

          <FadePanel delay={0.06} className="liquid-glass liquid-sheen rounded-2xl p-5">
            <p className="text-xs font-medium text-slate-500">Prior Semester Score</p>
            <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              <AnimatedNumber value={data.student.previous_semester_percentage} decimals={1} suffix="%" />
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Prior backlogs: {data.student.previous_backlogs}
            </p>
          </FadePanel>

          <FadePanel delay={0.10} className="liquid-glass liquid-sheen rounded-2xl p-5">
            <p className="text-xs font-medium text-slate-500">Subject Pass Projection</p>
            <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {sem.predictedPassSubjects} / {sem.totalSubjects}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {sem.predictedFailSubjects} flagged for academic support
            </p>
          </FadePanel>

          <FadePanel delay={0.14} className="liquid-glass liquid-sheen rounded-2xl p-5">
            <p className="text-xs font-medium text-slate-500">Semester Progression Status</p>
            <div className="mt-2">
              <SemesterStatusLabel status={sem.status} />
            </div>
            <p className="mt-1.5 text-xs text-slate-500">
              Credit pass ratio: {(sem.creditPassRatio * 100).toFixed(0)}%
            </p>
          </FadePanel>
        </div>

        {/* Subject Predictions & Recommendations */}
        <div className="liquid-glass rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200/60 flex items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Subject Performance Forecasts
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Model: {data.activeModel.modelName} ({data.activeModel.version})
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('academic_records')}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
            >
              View Attendance & Marks
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200/60 bg-white/45 text-xs font-medium text-slate-600">
                  <th className="py-3 px-6">Subject</th>
                  <th className="py-3 px-4">Outcome</th>
                  <th className="py-3 px-4 text-right">Fail Risk %</th>
                  <th className="py-3 px-4">Risk Tier</th>
                  <th className="py-3 px-6">Recommended Next Step</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/50 text-sm">
                {data.latestSubjectPredictions.map((pred) => (
                  <tr key={pred.id} className="hover:bg-white/45 transition-colors">
                    <td className="py-3.5 px-6">
                      <span className="font-mono text-xs text-slate-500">{pred.subject_code}</span>
                      <p className="font-medium text-slate-900">{pred.subject_name}</p>
                    </td>
                    <td className="py-3.5 px-4">
                      <OutcomeStatus outcome={pred.prediction} />
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-800">
                      {(pred.fail_probability * 100).toFixed(1)}%
                    </td>
                    <td className="py-3.5 px-4">
                      <RiskStatus risk={pred.risk} />
                    </td>
                    <td className="py-3.5 px-6 text-xs text-slate-600 max-w-md">
                      {pred.recommendations[0] ?? 'Keep up consistent coursework and attendance.'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  const totalEvaluated = Math.max(1, data.counts.evaluatedSubjects);
  const passRatePct = ((data.counts.passCount / totalEvaluated) * 100).toFixed(1);

  return (
    <div className="space-y-6">
      {/* Advisory Principle Banner */}
      <div className="liquid-glass liquid-sheen rounded-2xl px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start sm:items-center gap-2.5 text-xs text-slate-600">
          <CheckCircle2 className="w-4 h-4 text-blue-700 shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
          <span>
            <strong className="font-semibold text-slate-900">Advisory Early-Warning Principle:</strong>{' '}
            ML predictions identify students needing academic mentoring prior to finals and do not replace official evaluation.
          </span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('bulk_prediction')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Bulk Upload</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('individual_prediction')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
          >
            <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Predict Subject</span>
          </button>
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <FadePanel delay={0.02} className="liquid-glass liquid-sheen rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">
            {user.role === 'admin' ? 'Active Students' : 'Evaluated Subject Enrollments'}
          </p>
          <p className="mt-2 font-mono text-3xl font-semibold text-slate-900 tabular-nums">
            <AnimatedNumber value={user.role === 'admin' ? data.counts.students : data.counts.evaluatedSubjects} />
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            {user.role === 'admin'
              ? `${data.counts.faculty} Faculty · ${data.counts.datasets} ${data.counts.datasets === 1 ? 'Dataset' : 'Datasets'}`
              : `${data.counts.passCount} Pass · ${data.counts.failCount} Flagged Fail`}
          </p>
        </FadePanel>

        <FadePanel delay={0.06} className="liquid-glass liquid-sheen rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Projected Pass Rate</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-emerald-700 tabular-nums">
            <AnimatedNumber value={Number(passRatePct)} decimals={1} suffix="%" />
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            {data.counts.passCount} of {data.counts.evaluatedSubjects} subject records
          </p>
        </FadePanel>

        <FadePanel delay={0.10} className="liquid-glass liquid-sheen rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">High-Risk Flagged Records</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-red-700 tabular-nums">
            <AnimatedNumber value={data.counts.highRisk} />
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            {data.counts.mediumRisk} Medium risk · {data.counts.lowRisk} Low risk
          </p>
        </FadePanel>

        <FadePanel delay={0.14} className="liquid-glass liquid-sheen rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Active Approved Model</p>
          <p className="mt-2 font-display text-base font-semibold text-slate-900 leading-snug">
            {data.activeModel.modelName}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {data.activeModel.version} · Fail Recall {(data.activeModel.metrics.recallFail * 100).toFixed(0)}%
          </p>
        </FadePanel>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 liquid-glass rounded-2xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                {user.role === 'admin'
                  ? 'Departmental Pass vs. Fail Projections'
                  : 'Assigned Subject Pass vs. Fail Projections'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Current latest prediction snapshot across enrolled records
              </p>
            </div>
          </div>
          {deptChartConfig && (
            <ChartCanvas
              config={deptChartConfig}
              ariaLabel="Bar chart comparing predicted pass and fail counts"
              heightClass="h-64"
            />
          )}
        </div>

        <div className="liquid-glass rounded-2xl p-6">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Risk Tier Distribution
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            Provisional fail probability thresholds
          </p>
          {riskChartConfig && (
            <ChartCanvas
              config={riskChartConfig}
              ariaLabel="Doughnut chart showing Low, Medium, and High risk counts"
              heightClass="h-64"
            />
          )}
        </div>
      </div>

      {/* High-Risk Intervention Queue */}
      <div className="liquid-glass rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200/60 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Early-Intervention Priority List
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Students predicted at High Risk or FAIL requiring faculty review before final exams
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('history_reports')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
          >
            <span>All History & Reports</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        {data.atRiskList.length === 0 ? (
          <div className="p-10 text-center">
            <BookOpen className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-slate-700">No high-risk predictions currently flagged</p>
            <p className="mt-1 text-xs text-slate-500">
              Run individual or bulk predictions to monitor student risk levels.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200/60 bg-white/45 text-xs font-medium text-slate-600">
                  <th className="py-3 px-6">Student</th>
                  <th className="py-3 px-4">Dept</th>
                  <th className="py-3 px-4">Subject</th>
                  <th className="py-3 px-4">Prediction</th>
                  <th className="py-3 px-4 text-right">Fail Prob.</th>
                  <th className="py-3 px-4">Risk Tier</th>
                  <th className="py-3 px-6 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/50 text-sm">
                {data.atRiskList.map((row) => (
                  <tr key={row.id} className="hover:bg-white/45 transition-colors">
                    <td className="py-3 px-6">
                      <span className="font-mono text-xs text-slate-500">{row.studentNumber}</span>
                      <p className="font-medium text-slate-900">{row.studentName}</p>
                    </td>
                    <td className="py-3 px-4 text-xs font-medium text-slate-700">{row.department}</td>
                    <td className="py-3 px-4">
                      <span className="font-mono text-xs text-slate-500">{row.subjectCode}</span>
                      <p className="text-xs text-slate-700">{row.subjectName}</p>
                    </td>
                    <td className="py-3 px-4">
                      <OutcomeStatus outcome={row.prediction} />
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                      {(row.failProbability * 100).toFixed(1)}%
                    </td>
                    <td className="py-3 px-4">
                      <RiskStatus risk={row.risk} />
                    </td>
                    <td className="py-3 px-6 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate('individual_prediction', { studentId: row.studentId })
                        }
                        className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
                      >
                        Review Student
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
