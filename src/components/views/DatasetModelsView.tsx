import { useEffect, useState, type ChangeEvent } from 'react';
import { CheckCircle2, Cpu, Database, Play, Upload } from 'lucide-react';
import { apiFetch } from '../../utils/api';
import { AnimatedBarFill, AnimatedNumber, FadePanel } from '../MotionPrimitives';
import type { AuthUser, ModelVersionRecord } from '../../lib/types';

interface DatasetSummary {
  id: number;
  name: string;
  sourceType: string;
  rowCount: number;
  passCount: number;
  failCount: number;
  leakageColumnsDetected: string[];
  duplicateKeysCount: number;
  invalidRowsCount: number;
  createdAt: string;
}

interface DatasetModelsViewProps {
  user: AuthUser;
  mode: 'datasets' | 'models';
}

export function DatasetModelsView({ user, mode }: DatasetModelsViewProps) {
  const [datasets, setDatasets] = useState<DatasetSummary[]>([]);
  const [models, setModels] = useState<ModelVersionRecord[]>([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState<number>(0);
  const [inspectedModel, setInspectedModel] = useState<ModelVersionRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [training, setTraining] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function loadData() {
    setLoading(true);
    try {
      const [dsRes, modRes] = await Promise.all([
        apiFetch<{ datasets: DatasetSummary[] }>('/api/datasets'),
        apiFetch<{ models: ModelVersionRecord[] }>('/api/models'),
      ]);
      setDatasets(dsRes.datasets);
      setModels(modRes.models);
      if (dsRes.datasets[0]) setSelectedDatasetId(dsRes.datasets[0].id);
      const active = modRes.models.find((m) => m.isActive) ?? modRes.models[0] ?? null;
      setInspectedModel(active);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, [mode]);

  async function handleDatasetUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setNotice(null);
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('name', file.name.replace(/\.[^.]+$/, ''));
      const res = await apiFetch<{ dataset: { name: string; rowCount: number } }>('/api/datasets/upload', {
        method: 'POST',
        body: fd,
      });
      setNotice(`Dataset "${res.dataset.name}" validated and saved (${res.dataset.rowCount} valid records).`);
      await loadData();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploading(false);
    }
  }

  async function handleTrainModels() {
    setError(null);
    setNotice(null);
    setTraining(true);
    try {
      const res = await apiFetch<{ trained: ModelVersionRecord[] }>('/api/models/train', {
        method: 'POST',
        body: JSON.stringify({
          datasetId: selectedDatasetId,
          algorithms: ['logistic_regression', 'decision_tree', 'random_forest', 'svm'],
        }),
      });
      setNotice(`Trained and evaluated ${res.trained.length} candidate model versions using group-aware split.`);
      await loadData();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setTraining(false);
    }
  }

  async function handleActivateModel(modelId: number) {
    setError(null);
    try {
      await apiFetch(`/api/models/${modelId}/activate`, { method: 'POST' });
      setNotice('Updated active approved model version for individual and bulk predictions.');
      await loadData();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  if (loading) {
    return <div className="h-80 bg-white/60 backdrop-blur-md border border-white/75 rounded-2xl animate-pulse" />;
  }

  if (mode === 'datasets') {
    return (
      <div className="space-y-6">
        <div className="liquid-glass liquid-sheen rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Dataset Governance & Validation
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Manage labeled training datasets with automatic range checks, duplicate detection, and data-leakage verification.
            </p>
          </div>
          {user.role === 'admin' && (
            <label className="px-4 py-2 liquid-btn-primary text-white text-xs font-medium rounded-xl cursor-pointer inline-flex items-center gap-2 whitespace-nowrap shrink-0">
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{uploading ? 'Validating...' : 'Upload Training CSV / XLSX'}</span>
              <input type="file" accept=".csv,.xlsx" onChange={handleDatasetUpload} className="sr-only" />
            </label>
          )}
        </div>

        {notice && (
          <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-medium text-emerald-800">
            {notice}
          </div>
        )}
        {error && (
          <div role="alert" className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700">
            {error}
          </div>
        )}

        <FadePanel className="liquid-glass rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200/60 bg-white/45 text-xs font-medium text-slate-600">
                  <th className="py-3 px-6">Dataset Name</th>
                  <th className="py-3 px-4">Provenance</th>
                  <th className="py-3 px-4 text-right">Valid Rows</th>
                  <th className="py-3 px-4 text-right">PASS / FAIL Split</th>
                  <th className="py-3 px-4">Quality Checks</th>
                  <th className="py-3 px-6">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/50">
                {datasets.map((ds) => (
                  <tr key={ds.id} className="hover:bg-white/45 transition-colors">
                    <td className="py-3.5 px-6">
                      <div className="flex items-center gap-2">
                        <Database className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                        <span className="font-medium text-slate-900">{ds.name}</span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 capitalize">{ds.sourceType}</td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs">{ds.rowCount}</td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs">
                      <span className="text-emerald-700">{ds.passCount} PASS</span> ·{' '}
                      <span className="text-red-700">{ds.failCount} FAIL</span>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600">
                      {ds.duplicateKeysCount} duplicates · {ds.invalidRowsCount} invalid · leakage columns isolated
                    </td>
                    <td className="py-3.5 px-6 text-xs text-slate-500">
                      {new Date(ds.createdAt).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </FadePanel>
      </div>
    );
  }

  // Model Management & Comparison View
  return (
    <div className="space-y-6">
      <div className="liquid-glass liquid-sheen rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            ML Model Training, Evaluation & Selection
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Compare Logistic Regression, Decision Tree, Random Forest, and SVM with group-aware splits. Fail-class Recall is prioritized for early intervention.
          </p>
        </div>

        {user.role === 'admin' && (
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <select
              aria-label="Select training dataset"
              value={selectedDatasetId}
              onChange={(e) => setSelectedDatasetId(Number(e.target.value))}
              className="px-3 py-2 text-xs liquid-input rounded-xl"
            >
              {datasets.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.rowCount} rows)
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleTrainModels}
              disabled={training}
              className="px-4 py-2 liquid-btn-primary active:scale-[0.98] disabled:opacity-60 text-white text-xs font-medium rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{training ? 'Training Suite...' : 'Train & Compare 4 Models'}</span>
            </button>
          </div>
        )}
      </div>

      {notice && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-medium text-emerald-800">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Comparison Table */}
      <FadePanel className="liquid-glass rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200/60 bg-white/45 text-xs font-medium text-slate-600">
                <th className="py-3 px-6">Algorithm & Version</th>
                <th className="py-3 px-4 text-right">Accuracy</th>
                <th className="py-3 px-4 text-right">Precision (Fail)</th>
                <th className="py-3 px-4 text-right">Recall (Fail)</th>
                <th className="py-3 px-4 text-right">F1 (Fail)</th>
                <th className="py-3 px-4 text-right">ROC-AUC</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/50">
              {models.map((m) => (
                <tr
                  key={m.id}
                  className={inspectedModel?.id === m.id ? 'bg-blue-500/10' : 'hover:bg-white/45 transition-colors'}
                >
                  <td className="py-3 px-6">
                    <div className="flex items-center gap-2">
                      <Cpu className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                      <div>
                        <p className="font-medium text-slate-900">{m.modelName}</p>
                        <p className="text-xs font-mono text-slate-500">
                          {m.version} · {m.datasetName}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                    {(m.metrics.accuracy * 100).toFixed(1)}%
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                    {(m.metrics.precisionFail * 100).toFixed(1)}%
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold text-blue-800">
                    {(m.metrics.recallFail * 100).toFixed(1)}%
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                    {(m.metrics.f1Fail * 100).toFixed(1)}%
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                    {m.metrics.rocAuc.toFixed(3)}
                  </td>
                  <td className="py-3 px-4 text-xs">
                    {m.isActive ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Active</span>
                      </span>
                    ) : (
                      <span className="text-slate-500">Candidate</span>
                    )}
                  </td>
                  <td className="py-3 px-6 text-right space-x-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setInspectedModel(m)}
                      className="text-xs font-medium text-slate-700 hover:text-slate-900"
                    >
                      Inspect
                    </button>
                    {user.role === 'admin' && !m.isActive && (
                      <button
                        type="button"
                        onClick={() => handleActivateModel(m.id)}
                        className="text-xs font-medium text-blue-700 hover:text-blue-800"
                      >
                        Set Active
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </FadePanel>

      {/* Confusion Matrix & Model Limitations */}
      {inspectedModel && (
        <FadePanel key={inspectedModel.id} delay={0.05} className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="liquid-glass rounded-2xl p-6">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Held-Out Confusion Matrix · {inspectedModel.modelName} ({inspectedModel.version})
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Train samples: {inspectedModel.metrics.trainSize} · Test samples: {inspectedModel.metrics.testSize} · Test Fail prevalence: {(inspectedModel.metrics.failRateTest * 100).toFixed(1)}%
            </p>

            <div className="mt-5 grid grid-cols-3 gap-2 text-center text-xs">
              <div />
              <div className="py-2 font-semibold text-slate-600">Predicted PASS</div>
              <div className="py-2 font-semibold text-slate-600">Predicted FAIL</div>

              <div className="py-4 font-semibold text-slate-600 flex items-center justify-end pr-2">
                Actual PASS
              </div>
              <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200">
                <p className="font-mono text-xl font-semibold text-emerald-800 tabular-nums">
                  {inspectedModel.metrics.confusionMatrix.tnPass}
                </p>
                <p className="text-emerald-700 mt-0.5">True Pass</p>
              </div>
              <div className="p-4 rounded-lg bg-amber-50 border border-amber-200">
                <p className="font-mono text-xl font-semibold text-amber-800 tabular-nums">
                  {inspectedModel.metrics.confusionMatrix.fpFail}
                </p>
                <p className="text-amber-700 mt-0.5">False Alarm</p>
              </div>

              <div className="py-4 font-semibold text-slate-600 flex items-center justify-end pr-2">
                Actual FAIL
              </div>
              <div className="p-4 rounded-lg bg-red-50 border border-red-200">
                <p className="font-mono text-xl font-semibold text-red-800 tabular-nums">
                  {inspectedModel.metrics.confusionMatrix.fnFail}
                </p>
                <p className="text-red-700 mt-0.5">Missed Fail</p>
              </div>
              <div className="p-4 rounded-lg bg-blue-50 border border-blue-200">
                <p className="font-mono text-xl font-semibold text-blue-900 tabular-nums">
                  {inspectedModel.metrics.confusionMatrix.tpFail}
                </p>
                <p className="text-blue-800 mt-0.5">Detected Fail</p>
              </div>
            </div>
          </div>

          <div className="liquid-glass rounded-2xl p-6 space-y-5">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Python ML Evaluation & Limitations
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Calibration status:{' '}
                <span className="font-medium text-slate-800">
                  {inspectedModel.metrics.calibrated
                    ? 'Calibrated sigmoid/Platt score'
                    : 'Uncalibrated leaf proportion (treat score as relative risk rank)'}
                </span>
              </p>
              {inspectedModel.artifactPath && (
                <p className="text-xs text-slate-500 mt-1">
                  Persisted model artifact:{' '}
                  <span className="font-mono text-slate-800">{inspectedModel.artifactPath}</span>
                </p>
              )}
            </div>

            <div className="space-y-2.5 pt-2 border-t border-slate-100">
              {[
                { label: 'Accuracy', value: inspectedModel.metrics.accuracy, color: 'bg-blue-700', pct: true },
                { label: 'Recall (Fail)', value: inspectedModel.metrics.recallFail, color: 'bg-emerald-600', pct: true },
                { label: 'F1 (Fail)', value: inspectedModel.metrics.f1Fail, color: 'bg-indigo-600', pct: true },
                { label: 'ROC-AUC', value: inspectedModel.metrics.rocAuc, color: 'bg-slate-700', pct: false },
              ].map((m, idx) => (
                <div key={m.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600 font-medium">{m.label}</span>
                    <span className="font-mono text-slate-900 tabular-nums font-medium">
                      {m.pct ? (
                        <AnimatedNumber value={m.value * 100} decimals={1} suffix="%" />
                      ) : (
                        <AnimatedNumber value={m.value} decimals={3} />
                      )}
                    </span>
                  </div>
                  <AnimatedBarFill ratio={m.value} colorClass={m.color} heightClass="h-1.5" delay={idx * 0.05} />
                </div>
              ))}
            </div>

            <ul className="space-y-2 text-xs text-slate-700 list-disc pl-4 pt-2 border-t border-slate-100">
              {inspectedModel.metrics.limitations.map((lim, idx) => (
                <li key={idx} className="leading-relaxed">{lim}</li>
              ))}
            </ul>
          </div>
        </FadePanel>
      )}
    </div>
  );
}
