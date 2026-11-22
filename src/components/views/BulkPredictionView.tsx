import { useMemo, useState, type ChangeEvent, type DragEvent } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Play,
  Upload,
} from 'lucide-react';
import { apiFetch, downloadAuthenticatedFile } from '../../utils/api';
import { ChartCanvas } from '../ChartCanvas';
import { AnimatedNumber, EASE_SETTLE, FadePanel } from '../MotionPrimitives';
import { OutcomeStatus, RiskStatus } from '../StatusIndicators';
import type {
  BulkPredictionRowResult,
  DatasetValidationReport,
  PredictionBatchSummary,
} from '../../lib/types';

export function BulkPredictionView() {
  const [filename, setFilename] = useState<string>('');
  const [report, setReport] = useState<DatasetValidationReport | null>(null);
  const [previewRows, setPreviewRows] = useState<Record<string, unknown>[]>([]);
  const [uploading, setUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [batchSummary, setBatchSummary] = useState<PredictionBatchSummary | null>(null);
  const [results, setResults] = useState<BulkPredictionRowResult[]>([]);
  const [riskFilter, setRiskFilter] = useState<'ALL' | 'High' | 'Medium' | 'Low'>('ALL');
  const [search, setSearch] = useState('');

  async function processUploadedFile(file: File) {
    setError(null);
    setBatchSummary(null);
    setResults([]);
    setUploading(true);

    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiFetch<{
        filename: string;
        report: DatasetValidationReport;
        previewRows: Record<string, unknown>[];
      }>('/api/predictions/bulk/preview', {
        method: 'POST',
        body: formData,
      });
      setFilename(res.filename);
      setReport(res.report);
      setPreviewRows(res.previewRows);
    } catch (err) {
      setError((err as Error).message);
      setReport(null);
    } finally {
      setUploading(false);
    }
  }

  function handleFileSelect(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) void processUploadedFile(file);
  }

  function handleDragOver(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setIsDragging(true);
  }

  function handleDragLeave(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setIsDragging(false);
  }

  function handleDrop(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processUploadedFile(file);
  }

  async function handleRunBatch() {
    if (!report || report.validRows.length === 0) return;
    setError(null);
    setRunning(true);
    try {
      const res = await apiFetch<{
        batch: PredictionBatchSummary;
        results: BulkPredictionRowResult[];
      }>('/api/predictions/bulk/run', {
        method: 'POST',
        body: JSON.stringify({
          filename,
          totalRows: report.totalRows,
          invalidRows: report.invalidRowsCount,
          validRows: report.validRows,
        }),
      });
      setBatchSummary(res.batch);
      setResults(res.results);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRunning(false);
    }
  }

  const filteredResults = useMemo(() => {
    return results.filter((r) => {
      if (riskFilter !== 'ALL' && r.risk !== riskFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          r.studentId.toLowerCase().includes(q) ||
          r.subjectCode.toLowerCase().includes(q) ||
          r.department.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [results, riskFilter, search]);

  const summaryChartConfig = useMemo(() => {
    if (!batchSummary) return null;
    const med = results.filter((r) => r.risk === 'Medium').length;
    const low = results.filter((r) => r.risk === 'Low').length;
    return {
      type: 'bar' as const,
      data: {
        labels: ['Predicted PASS', 'Predicted FAIL', 'Low Risk', 'Medium Risk', 'High Risk'],
        datasets: [
          {
            label: 'Student Records',
            data: [
              batchSummary.passCount,
              batchSummary.failCount,
              low,
              med,
              batchSummary.highRiskCount,
            ],
            backgroundColor: ['#15803D', '#B91C1C', '#16A34A', '#D97706', '#DC2626'],
            borderRadius: 4,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { y: { beginAtZero: true, ticks: { precision: 0 } } },
      },
    };
  }, [batchSummary, results]);

  return (
    <div className="space-y-6">
      {/* Upload Card */}
      <div className="liquid-glass liquid-sheen rounded-2xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200/60 pb-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Bulk CSV / Excel Subject Prediction
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Upload `.csv` or `.xlsx` records (max 5 MB, up to 2,000 rows). Invalid rows are isolated and reported separately.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              downloadAuthenticatedFile('/api/templates/bulk-sample', 'bulk_prediction_sample.csv')
            }
            className="inline-flex items-center gap-2 px-3.5 py-2 liquid-btn-secondary rounded-xl text-xs font-medium text-slate-700 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Download Sample CSV</span>
          </button>
        </div>

        <div className="mt-5">
          <label
            htmlFor="bulk-file-input"
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`flex flex-col items-center justify-center border border-dashed rounded-2xl py-8 px-4 cursor-pointer transition-all ${
              isDragging
                ? 'border-blue-600 bg-blue-100/50 scale-[1.01] shadow-[inset_0_1px_1px_rgba(255,255,255,0.9)]'
                : 'border-slate-300/80 bg-white/35 hover:border-blue-600 hover:bg-white/55'
            }`}
          >
            <Upload className="w-7 h-7 text-blue-700" aria-hidden="true" />
            <span className="mt-2.5 text-sm font-medium text-slate-800">
              {uploading
                ? 'Validating spreadsheet...'
                : filename || 'Click or drag & drop a CSV or Excel (.xlsx) file'}
            </span>
            <span className="mt-1 text-xs text-slate-500 text-center">
              Required columns: student_id, department, semester, subject_code, attendance, internal_marks, assignment_marks, practical_marks, class_test_marks, previous_semester_percentage, previous_backlogs
            </span>
            <input
              id="bulk-file-input"
              type="file"
              accept=".csv,.xlsx"
              onChange={handleFileSelect}
              className="sr-only"
            />
          </label>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700 flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Validation Preview */}
      {report && !batchSummary && (
        <FadePanel className="liquid-glass rounded-2xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Validation Preview · {filename}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {report.totalRows} total rows · {report.validRowsCount} valid · {report.invalidRowsCount} invalid · {report.duplicateKeysCount} duplicates
              </p>
            </div>
            <button
              type="button"
              onClick={handleRunBatch}
              disabled={running || report.validRowsCount === 0}
              className="px-5 py-2.5 liquid-btn-primary active:scale-[0.98] disabled:opacity-60 text-white text-sm font-medium rounded-xl inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Play className="w-4 h-4" aria-hidden="true" />
              <span>
                {running ? 'Running Batch ML...' : `Predict ${report.validRowsCount} Valid Rows`}
              </span>
            </button>
          </div>

          {report.leakageColumnsDetected.length > 0 && (
            <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Data Leakage Guard: Final outcome columns ({report.leakageColumnsDetected.join(', ')}) were detected and stripped automatically prior to prediction.
              </span>
            </div>
          )}

          {report.errors.length > 0 && (
            <div className="border border-red-200 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-red-50 border-b border-red-200 text-xs font-semibold text-red-800">
                Invalid Rows Excluded from Prediction ({report.errors.length})
              </div>
              <div className="overflow-x-auto max-h-56">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-red-100 bg-white text-slate-600">
                      <th className="py-2 px-4">Row #</th>
                      <th className="py-2 px-4">Student ID</th>
                      <th className="py-2 px-4">Subject</th>
                      <th className="py-2 px-4">Validation Errors</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-red-100">
                    {report.errors.map((errRow) => (
                      <tr key={errRow.rowIndex}>
                        <td className="py-2 px-4 font-mono">{errRow.rowIndex}</td>
                        <td className="py-2 px-4 font-mono">{errRow.studentId}</td>
                        <td className="py-2 px-4 font-mono">{errRow.subjectCode}</td>
                        <td className="py-2 px-4 text-red-700">{errRow.errors.join('; ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {previewRows.length > 0 && (
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
                Valid Records Preview (first {previewRows.length} rows)
              </div>
              <div className="overflow-x-auto max-h-64">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-600">
                      <th className="py-2 px-4">Student</th>
                      <th className="py-2 px-3">Dept</th>
                      <th className="py-2 px-3">Subject</th>
                      <th className="py-2 px-3 text-right">Attendance</th>
                      <th className="py-2 px-3 text-right">Internal</th>
                      <th className="py-2 px-3 text-right">Assign.</th>
                      <th className="py-2 px-3 text-right">Prior %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {previewRows.map((row, idx) => (
                      <tr key={idx}>
                        <td className="py-2 px-4 font-mono">{String(row.student_id)}</td>
                        <td className="py-2 px-3">{String(row.department)}</td>
                        <td className="py-2 px-3 font-mono">{String(row.subject_code)}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">{String(row.attendance)}%</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">{String(row.internal_marks)}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">{String(row.assignment_marks)}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">{String(row.previous_semester_percentage)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </FadePanel>
      )}

      {/* Batch Prediction Results */}
      {batchSummary && (
        <FadePanel className="space-y-6">
          <div className="liquid-glass liquid-sheen rounded-2xl p-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200/60 pb-4">
              <div>
                <div className="flex items-center gap-2 text-emerald-700 text-xs font-semibold">
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>Batch Prediction Completed · Model {batchSummary.modelVersion}</span>
                </div>
                <h3 className="mt-1 font-display text-lg font-semibold text-slate-900">
                  {batchSummary.filename}
                </h3>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    downloadAuthenticatedFile(
                      `/api/reports/export?scope=batch&batchId=${batchSummary.id}&format=csv`,
                      'batch_predictions.csv'
                    )
                  }
                  className="px-3.5 py-2 liquid-btn-secondary rounded-xl text-xs font-medium text-slate-700 inline-flex items-center gap-1.5"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Export CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadAuthenticatedFile(
                      `/api/reports/export?scope=batch&batchId=${batchSummary.id}&format=xlsx`,
                      'batch_predictions.xlsx'
                    )
                  }
                  className="px-3.5 py-2 liquid-btn-primary text-white rounded-xl text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Export Excel (.xlsx)</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-5">
              <div>
                <p className="text-xs text-slate-500">Valid Processed</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                  <AnimatedNumber value={batchSummary.validRows} />
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Predicted PASS</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
                  <AnimatedNumber value={batchSummary.passCount} />
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Predicted FAIL</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-red-700 tabular-nums">
                  <AnimatedNumber value={batchSummary.failCount} />
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">High Risk Count</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-amber-700 tabular-nums">
                  <AnimatedNumber value={batchSummary.highRiskCount} />
                </p>
              </div>
            </div>

            {summaryChartConfig && (
              <div className="mt-6 pt-5 border-t border-slate-200">
                <ChartCanvas
                  config={summaryChartConfig}
                  ariaLabel="Batch prediction outcome and risk breakdown chart"
                  heightClass="h-52"
                />
              </div>
            )}
          </div>

          <div className="liquid-glass rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200/60 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-1 p-1 liquid-glass-subtle rounded-xl self-start">
                {(['ALL', 'High', 'Medium', 'Low'] as const).map((tier) => {
                  const active = riskFilter === tier;
                  return (
                    <button
                      key={tier}
                      type="button"
                      onClick={() => setRiskFilter(tier)}
                      className={`relative px-3 py-1 text-xs font-medium rounded-lg transition-colors ${
                        active ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="bulk-risk-tab"
                          transition={{ duration: 0.18, ease: EASE_SETTLE }}
                          className="absolute inset-0 bg-white/90 border border-white rounded-lg shadow-sm"
                          aria-hidden="true"
                        />
                      )}
                      <span className="relative z-10">
                        {tier === 'ALL' ? 'All Risks' : `${tier} Risk`}
                      </span>
                    </button>
                  );
                })}
              </div>

              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter by Student ID or Subject..."
                aria-label="Filter batch predictions"
                className="px-3 py-1.5 text-xs liquid-input rounded-xl w-full sm:w-64"
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200/60 bg-white/45 text-xs font-medium text-slate-600">
                    <th className="py-3 px-6">Student ID</th>
                    <th className="py-3 px-4">Dept / Sem</th>
                    <th className="py-3 px-4">Subject</th>
                    <th className="py-3 px-4 text-right">Attendance</th>
                    <th className="py-3 px-4">Prediction</th>
                    <th className="py-3 px-4 text-right">Fail Prob.</th>
                    <th className="py-3 px-4">Risk</th>
                    <th className="py-3 px-6">Guidance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/50">
                  {filteredResults.map((r) => (
                    <tr key={`${r.rowIndex}-${r.studentId}`} className="hover:bg-white/45 transition-colors">
                      <td className="py-3 px-6 font-mono text-xs text-slate-900">{r.studentId}</td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        {r.department} · Sem {r.semester}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-800">{r.subjectCode}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                        {r.attendance}%
                      </td>
                      <td className="py-3 px-4">
                        <OutcomeStatus outcome={r.prediction} />
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                        {(r.failProbability * 100).toFixed(1)}%
                      </td>
                      <td className="py-3 px-4">
                        <RiskStatus risk={r.risk} />
                      </td>
                      <td className="py-3 px-6 text-xs text-slate-600 max-w-sm">
                        {r.recommendations[0]}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </FadePanel>
      )}
    </div>
  );
}
