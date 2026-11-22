import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Save, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../../utils/api';
import type { AuthUser, InstitutionalRules } from '../../lib/types';

interface SettingsRulesViewProps {
  user: AuthUser;
}

export function SettingsRulesView({ user }: SettingsRulesViewProps) {
  const [rules, setRules] = useState<InstitutionalRules | null>(null);
  const [mandatoryText, setMandatoryText] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ rules: InstitutionalRules }>('/api/rules')
      .then((res) => {
        setRules(res.rules);
        setMandatoryText(res.rules.mandatorySubjectCodes.join(', '));
      })
      .catch((err: Error) => setError(err.message));
  }, []);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!rules || user.role !== 'admin') return;
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      const res = await apiFetch<{ rules: InstitutionalRules }>('/api/rules', {
        method: 'PUT',
        body: JSON.stringify({
          ...rules,
          mandatorySubjectCodes: mandatoryText
            .split(',')
            .map((s) => s.trim().toUpperCase())
            .filter(Boolean),
        }),
      });
      setRules(res.rules);
      setNotice('Institutional passing, progression, and risk threshold rules updated.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  if (!rules) {
    return <div className="h-64 bg-white/60 backdrop-blur-md border border-white/75 rounded-2xl animate-pulse" />;
  }

  const isAdmin = user.role === 'admin';

  return (
    <div className="space-y-6 max-w-4xl">
      <form onSubmit={handleSave} className="liquid-glass liquid-sheen rounded-2xl p-6 space-y-5">
        <div className="border-b border-slate-200/60 pb-4">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Institutional Pass Rules & Risk Thresholds
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            {isAdmin
              ? 'Configure college-specific attendance thresholds, semester credit progression rules, and risk boundaries.'
              : 'Current institutional rules applied to subject recommendations and semester-level assessments.'}
          </p>
        </div>

        {notice && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs font-medium text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Minimum Attendance Requirement (%)
            </label>
            <input
              type="number"
              disabled={!isAdmin}
              min={0}
              max={100}
              value={rules.minAttendancePct}
              onChange={(e) => setRules({ ...rules, minAttendancePct: Number(e.target.value) })}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums liquid-input rounded-xl disabled:opacity-60"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Minimum Formative Internal Score (%)
            </label>
            <input
              type="number"
              disabled={!isAdmin}
              min={0}
              max={100}
              value={rules.minInternalPct}
              onChange={(e) => setRules({ ...rules, minInternalPct: Number(e.target.value) })}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums liquid-input rounded-xl disabled:opacity-60"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Low Risk Ceiling (Fail Prob &lt; %)
            </label>
            <input
              type="number"
              disabled={!isAdmin}
              min={5}
              max={49}
              value={Math.round(rules.lowRiskThreshold * 100)}
              onChange={(e) => setRules({ ...rules, lowRiskThreshold: Number(e.target.value) / 100 })}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums liquid-input rounded-xl disabled:opacity-60"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              High Risk Floor (Fail Prob &gt; %)
            </label>
            <input
              type="number"
              disabled={!isAdmin}
              min={50}
              max={95}
              value={Math.round(rules.highRiskThreshold * 100)}
              onChange={(e) => setRules({ ...rules, highRiskThreshold: Number(e.target.value) / 100 })}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums liquid-input rounded-xl disabled:opacity-60"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Max Allowed Subject Backlogs for Progression
            </label>
            <input
              type="number"
              disabled={!isAdmin}
              min={0}
              max={10}
              value={rules.maxAllowedBacklogs}
              onChange={(e) => setRules({ ...rules, maxAllowedBacklogs: Number(e.target.value) })}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums liquid-input rounded-xl disabled:opacity-60"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Minimum Semester Credit Pass Ratio (%)
            </label>
            <input
              type="number"
              disabled={!isAdmin}
              min={10}
              max={100}
              value={Math.round(rules.minCreditPassRatio * 100)}
              onChange={(e) => setRules({ ...rules, minCreditPassRatio: Number(e.target.value) / 100 })}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums liquid-input rounded-xl disabled:opacity-60"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Mandatory-Pass Subject Codes (comma-separated)
            </label>
            <input
              type="text"
              disabled={!isAdmin}
              value={mandatoryText}
              onChange={(e) => setMandatoryText(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono liquid-input rounded-xl disabled:opacity-60"
            />
          </div>
        </div>

        {isAdmin && (
          <div className="pt-3 border-t border-slate-200/60 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 liquid-btn-primary text-white text-xs font-medium rounded-xl inline-flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{saving ? 'Saving Rules...' : 'Save Institutional Rules'}</span>
            </button>
          </div>
        )}
      </form>

      <div className="liquid-glass rounded-2xl p-6 space-y-3">
        <div className="flex items-center gap-2 text-slate-900">
          <ShieldCheck className="w-4 h-4 text-blue-700" aria-hidden="true" />
          <h3 className="font-display text-sm font-semibold">Responsible Use & Model Limitations</h3>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">
          This platform is an academic early-warning and support tool. Machine Learning predictions may be inaccurate due to small cohort sizes, class imbalance, curriculum revisions, or unmeasured personal factors. Sensitive attributes (such as gender, caste, religion, or disability) are excluded from model training and inference. Faculty must review student records before initiating mentoring or intervention.
        </p>
      </div>
    </div>
  );
}
