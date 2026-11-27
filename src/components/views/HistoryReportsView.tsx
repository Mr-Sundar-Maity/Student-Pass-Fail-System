import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Download, FileSpreadsheet, FileText, Search } from 'lucide-react';
import { apiFetch, downloadAuthenticatedFile, exportPredictionsPdf } from '../../utils/api';
import { EASE_SETTLE, FadePanel } from '../MotionPrimitives';
import { OutcomeStatus, RiskStatus } from '../StatusIndicators';
import type { AuthUser, PredictionBatchSummary, PredictionRecord } from '../../lib/types';

interface HistoryReportsViewProps {
  user: AuthUser;
  initialRiskFilter?: 'ALL' | 'High' | 'Medium' | 'Low';
}

export function HistoryReportsView({ user, initialRiskFilter = 'ALL' }: HistoryReportsViewProps) {
  const [history, setHistory] = useState<PredictionRecord[]>([]);
  const [batches, setBatches] = useState<PredictionBatchSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [riskFilter, setRiskFilter] = useState<'ALL' | 'High' | 'Medium' | 'Low'>(initialRiskFilter);
  const [search, setSearch] = useState('');

  useEffect(() => {
    setRiskFilter(initialRiskFilter);
  }, [initialRiskFilter]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const promises: Promise<unknown>[] = [
      apiFetch<{ history: PredictionRecord[] }>('/api/predictions/history'),
    ];
    if (user.role !== 'student') {
      promises.push(apiFetch<{ batches: PredictionBatchSummary[] }>('/api/predictions/batches'));
    }

    Promise.all(promises)
      .then((results) => {
        if (!active) return;
        setHistory((results[0] as { history: PredictionRecord[] }).history);
        if (results[1]) {
          setBatches((results[1] as { batches: PredictionBatchSummary[] }).batches);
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
  }, [user.id, user.role]);

  const filtered = useMemo(() => {
    return history.filter((item) => {
      if (riskFilter !== 'ALL' && item.risk !== riskFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          item.studentNumber.toLowerCase().includes(q) ||
          item.studentName.toLowerCase().includes(q) ||
          item.subjectCode.toLowerCase().includes(q) ||
          item.subjectName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [history, riskFilter, search]);

  return (
    <div className="space-y-6">
      <div className="liquid-glass liquid-sheen rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            {initialRiskFilter === 'High'
              ? 'At-Risk Students & Intervention Queue'
              : 'Prediction Audit History & Reports'}
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Immutable prediction log recording model version, timestamp, risk tier, and guidance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() =>
              downloadAuthenticatedFile('/api/reports/export?format=csv', 'academic_predictions_report.csv')
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 liquid-btn-secondary rounded-xl text-xs font-medium text-slate-700"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
            <span>CSV Export</span>
          </button>
          <button
            type="button"
            onClick={() =>
              downloadAuthenticatedFile('/api/reports/export?format=xlsx', 'academic_predictions_report.xlsx')
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 liquid-btn-secondary rounded-xl text-xs font-medium text-slate-700"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Excel (.xlsx)</span>
          </button>
          <button
            type="button"
            onClick={() =>
              exportPredictionsPdf(
                'Academic Performance Prediction Report',
                `Exported by ${user.name} · ${filtered.length} records`,
                filtered
              )
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 liquid-btn-primary text-white rounded-xl text-xs font-medium"
          >
            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Download PDF</span>
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700">
          {error}
        </div>
      )}

      <FadePanel className="liquid-glass rounded-2xl overflow-hidden">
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
                      layoutId="history-risk-tab"
                      transition={{ duration: 0.18, ease: EASE_SETTLE }}
                      className="absolute inset-0 bg-white/90 border border-white rounded-lg shadow-sm"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">
                    {tier === 'ALL' ? 'All Records' : `${tier} Risk`}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter student or subject..."
              aria-label="Filter prediction history"
              className="w-full pl-9 pr-3 py-1.5 text-xs liquid-input rounded-xl"
            />
          </div>
        </div>

        {loading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-10 bg-white/50 rounded-xl animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No prediction records match your selected filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200/60 bg-white/45 text-xs font-medium text-slate-600">
                  <th className="py-3 px-6">Student</th>
                  <th className="py-3 px-4">Subject</th>
                  <th className="py-3 px-4">Outcome</th>
                  <th className="py-3 px-4 text-right">Fail Risk %</th>
                  <th className="py-3 px-4">Risk Tier</th>
                  {/* <th className="py-3 px-4">Model Version</th> */}
                  <th className="py-3 px-6">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/50">
                {filtered.map((item) => (
                  <tr key={item.id} className="hover:bg-white/45 transition-colors">
                    <td className="py-3 px-6">
                      <span className="font-mono text-xs text-slate-500">{item.studentNumber}</span>
                      <p className="font-medium text-slate-900">{item.studentName}</p>
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-mono text-xs text-slate-500">{item.subjectCode}</span>
                      <p className="text-xs text-slate-700">{item.subjectName}</p>
                    </td>
                    <td className="py-3 px-4">
                      <OutcomeStatus outcome={item.prediction} />
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                      {(item.failProbability * 100).toFixed(1)}%
                    </td>
                    <td className="py-3 px-4">
                      <RiskStatus risk={item.risk} />
                    </td>
                    {/* <td className="py-3 px-4 text-xs font-mono text-slate-600">
                      {item.modelVersion}
                    </td> */}
                    <td className="py-3 px-6 text-xs text-slate-500">
                      {new Date(item.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </FadePanel>

      {user.role !== 'student' && batches.length > 0 && (
        <FadePanel delay={0.08} className="liquid-glass rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200/60">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Bulk Upload History
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200/60 bg-white/45 text-xs font-medium text-slate-600">
                  <th className="py-2.5 px-6">File Name</th>
                  <th className="py-2.5 px-4">Uploaded By</th>
                  <th className="py-2.5 px-4 text-right">Valid / Total</th>
                  <th className="py-2.5 px-4 text-right">PASS / FAIL</th>
                  <th className="py-2.5 px-4">Model</th>
                  <th className="py-2.5 px-6 text-right">Download</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/50">
                {batches.map((b) => (
                  <tr key={b.id}>
                    <td className="py-2.5 px-6 font-medium text-slate-900">{b.filename}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-600">{b.uploadedByName}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs">
                      {b.validRows} / {b.totalRows}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs">
                      <span className="text-emerald-700">{b.passCount}</span> /{' '}
                      <span className="text-red-700">{b.failCount}</span>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-500">{b.modelVersion}</td>
                    <td className="py-2.5 px-6 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          downloadAuthenticatedFile(
                            `/api/reports/export?scope=batch&batchId=${b.id}&format=xlsx`,
                            `${b.filename}_results.xlsx`
                          )
                        }
                        className="text-xs font-medium text-blue-700 hover:text-blue-800"
                      >
                        Excel (.xlsx)
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </FadePanel>
      )}
    </div>
  );
}
