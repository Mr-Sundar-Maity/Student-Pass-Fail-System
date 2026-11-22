import { useEffect, useState, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { PredictionOutcome, RiskLevel } from '../lib/types';

export const EASE_SETTLE = [0.16, 1, 0.3, 1] as const;

export function LiquidBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none overflow-hidden z-0 bg-[radial-gradient(circle_at_12%_10%,#F6FAFF_0%,#E7EFFA_45%,#DFEAFA_100%)]"
    >
      <div
        className="animate-liquid-a absolute -top-32 -left-24 w-[46rem] h-[46rem] rounded-full opacity-75 blur-3xl"
        style={{
          background:
            'radial-gradient(circle at 40% 40%, rgba(125, 211, 252, 0.42), rgba(59, 130, 246, 0.14) 55%, transparent 75%)',
        }}
      />
      <div
        className="animate-liquid-b absolute top-1/4 -right-32 w-[44rem] h-[44rem] rounded-full opacity-70 blur-3xl"
        style={{
          background:
            'radial-gradient(circle at 50% 50%, rgba(96, 165, 250, 0.32), rgba(14, 165, 233, 0.14) 55%, transparent 76%)',
        }}
      />
      <div
        className="animate-liquid-c absolute -bottom-36 left-1/3 w-[42rem] h-[42rem] rounded-full opacity-70 blur-3xl"
        style={{
          background:
            'radial-gradient(circle at 50% 50%, rgba(153, 246, 228, 0.36), rgba(56, 189, 248, 0.14) 52%, transparent 75%)',
        }}
      />
    </div>
  );
}

export function FadePanel({
  children,
  delay = 0,
  className = '',
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, delay, ease: EASE_SETTLE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function AnimatedNumber({
  value,
  decimals = 0,
  suffix = '',
  prefix = '',
}: {
  value: number;
  decimals?: number;
  suffix?: string;
  prefix?: string;
}) {
  const prefersReduced = useReducedMotion();
  const [display, setDisplay] = useState(prefersReduced ? value : 0);

  useEffect(() => {
    if (prefersReduced) {
      setDisplay(value);
      return;
    }
    let rafId = 0;
    const startVal = display;
    const startTime = performance.now();
    const duration = 420;

    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(startVal + (value - startVal) * eased);
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, prefersReduced]);

  return (
    <span className="tabular-nums">
      {prefix}
      {display.toFixed(decimals)}
      {suffix}
    </span>
  );
}

export function AnimatedBarFill({
  ratio,
  colorClass,
  heightClass = 'h-2',
  delay = 0.05,
}: {
  ratio: number;
  colorClass: string;
  heightClass?: string;
  delay?: number;
}) {
  const clamped = Math.max(0.02, Math.min(1, ratio));
  return (
    <div className={`w-full ${heightClass} bg-slate-200/60 rounded-full overflow-hidden`}>
      <motion.div
        initial={{ scaleX: 0 }}
        animate={{ scaleX: clamped }}
        transition={{ duration: 0.45, delay, ease: EASE_SETTLE }}
        style={{ transformOrigin: 'left center' }}
        className={`w-full h-full rounded-full ${colorClass}`}
      />
    </div>
  );
}

export function RiskGaugeSvg({
  failProbability,
  risk,
  prediction,
}: {
  failProbability: number;
  risk: RiskLevel;
  prediction: PredictionOutcome;
}) {
  const pct = Math.max(0, Math.min(100, failProbability * 100));
  const radius = 48;
  const circumference = 2 * Math.PI * radius;
  const strokeColor =
    risk === 'High' ? '#DC2626' : risk === 'Medium' ? '#D97706' : '#15803D';

  return (
    <div className="flex items-center gap-5">
      <div className="relative w-28 h-28 shrink-0 flex items-center justify-center">
        <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90" aria-hidden="true">
          <circle
            cx="60"
            cy="60"
            r={radius}
            fill="none"
            stroke="rgba(148, 163, 184, 0.28)"
            strokeWidth="10"
          />
          <motion.circle
            cx="60"
            cy="60"
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={circumference}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset: circumference * (1 - pct / 100) }}
            transition={{ duration: 0.55, ease: EASE_SETTLE }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-mono text-xl font-semibold text-slate-900 tabular-nums">
            <AnimatedNumber value={pct} decimals={1} suffix="%" />
          </span>
          <span className="text-[11px] font-medium text-slate-500">Fail Risk</span>
        </div>
      </div>

      <div className="min-w-0 space-y-1">
        <p className="text-xs font-medium text-slate-500">Projected Subject Outcome</p>
        <p
          className={`font-display text-lg font-semibold ${
            prediction === 'FAIL' ? 'text-red-700' : 'text-emerald-700'
          }`}
        >
          {prediction} · {risk} Risk
        </p>
        <p className="text-xs text-slate-600 tabular-nums">
          Pass confidence {(100 - pct).toFixed(1)}%
        </p>
      </div>
    </div>
  );
}

export function AnimatedModal({
  open,
  onClose,
  labelledBy,
  children,
}: {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  children: ReactNode;
}) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/35 backdrop-blur-md"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby={labelledBy}
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.2, ease: EASE_SETTLE }}
            className="w-full max-w-lg liquid-glass-modal liquid-sheen rounded-2xl p-6 space-y-5"
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
