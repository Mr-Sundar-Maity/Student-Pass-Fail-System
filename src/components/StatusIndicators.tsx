import { AlertCircle, AlertTriangle, CheckCircle2, HelpCircle } from 'lucide-react';
import type { PredictionOutcome, RiskLevel, SemesterStatus } from '../lib/types';

export function OutcomeStatus({ outcome }: { outcome: PredictionOutcome | 'UNPREDICTED' }) {
  if (outcome === 'PASS') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>PASS</span>
      </span>
    );
  }
  if (outcome === 'FAIL') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 whitespace-nowrap">
        <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>FAIL</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 whitespace-nowrap">
      <HelpCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>Unpredicted</span>
    </span>
  );
}

export function RiskStatus({ risk }: { risk: RiskLevel | null }) {
  if (!risk) {
    return <span className="text-xs text-slate-400">—</span>;
  }
  if (risk === 'Low') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Low Risk</span>
      </span>
    );
  }
  if (risk === 'Medium') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Medium Risk</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 whitespace-nowrap">
      <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>High Risk</span>
    </span>
  );
}

export function SemesterStatusLabel({ status }: { status: SemesterStatus }) {
  if (status === 'LIKELY PASS') {
    return (
      <span className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-700">
        <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>Likely Pass</span>
      </span>
    );
  }
  if (status === 'PROGRESSION WITH BACKLOGS') {
    return (
      <span className="inline-flex items-center gap-2 text-sm font-semibold text-amber-700">
        <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>Progression with Backlogs</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-2 text-sm font-semibold text-red-700">
      <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span>At Risk of Detention</span>
    </span>
  );
}
