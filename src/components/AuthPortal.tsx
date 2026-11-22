import { useEffect, useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { Eye, EyeOff, GraduationCap, Lock, ShieldCheck, UserCheck } from 'lucide-react';
import { apiFetch, setAuthToken } from '../utils/api';
import { EASE_SETTLE, LiquidBackdrop } from './MotionPrimitives';
import type { AuthUser } from '../lib/types';

interface AuthPortalProps {
  onAuthenticated: (user: AuthUser) => void;
}

export function AuthPortal({ onAuthenticated }: AuthPortalProps) {
  const [statusLoading, setStatusLoading] = useState(true);
  const [initialized, setInitialized] = useState(true);
  const [hasEnvPasscode, setHasEnvPasscode] = useState(false);

  const [adminPassword, setAdminPassword] = useState('');
  const [demoPassword, setDemoPassword] = useState('');

  const [identifier, setIdentifier] = useState('admin@college.edu');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch<{ initialized: boolean; hasEnvAdminPasscode: boolean }>('/api/auth/status')
      .then((res) => {
        if (!active) return;
        setInitialized(res.initialized);
        setHasEnvPasscode(res.hasEnvAdminPasscode);
      })
      .catch(() => {
        if (active) setError('Unable to reach authentication service.');
      })
      .finally(() => {
        if (active) setStatusLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleSetupSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (adminPassword.length < 8) {
      setError('Administrator password must be at least 8 characters.');
      return;
    }
    if (demoPassword && demoPassword.length < 6) {
      setError('Demo Faculty & Student password must be at least 6 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/setup', {
        method: 'POST',
        body: JSON.stringify({ adminPassword, demoPassword }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLoginSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!identifier.trim() || !password) {
      setError('Please enter both your email or username and password.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier: identifier.trim(), password }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative min-h-screen flex flex-col lg:flex-row overflow-hidden">
      <LiquidBackdrop />

      {/* Left Institutional Brief Panel */}
      <div className="relative z-10 lg:w-[46%] liquid-glass-dark text-white p-8 lg:p-14 flex flex-col justify-between overflow-hidden">
        <div
          aria-hidden="true"
          className="animate-liquid-a pointer-events-none -top-24 -left-20 absolute w-96 h-96 rounded-full blur-3xl opacity-45"
          style={{
            background: 'radial-gradient(circle, rgba(56, 189, 248, 0.36), transparent 70%)',
          }}
        />
        <div
          aria-hidden="true"
          className="animate-liquid-b pointer-events-none -bottom-24 -right-16 absolute w-96 h-96 rounded-full blur-3xl opacity-40"
          style={{
            background: 'radial-gradient(circle, rgba(37, 99, 235, 0.44), transparent 70%)',
          }}
        />

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, ease: EASE_SETTLE }}
          className="relative z-10"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-500/25 border border-white/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] flex items-center justify-center">
              <GraduationCap className="w-5 h-5 text-sky-100" aria-hidden="true" />
            </div>
            <span className="font-display text-lg font-semibold tracking-tight text-white">
              Student Pass Fail System
            </span>
          </div>

          <div className="mt-12 max-w-lg">
            <p className="text-xs font-medium tracking-wide text-sky-200">
              Academic Performance Prediction & Early-Warning Platform
            </p>
            <h1 className="mt-3 font-display text-3xl lg:text-4xl font-semibold tracking-tight text-white text-balance">
              Identify academic risk early with transparent Python AI insights
            </h1>
            <p className="mt-4 text-sm leading-relaxed text-slate-300">
              Unify attendance, internal assessments, class tests, and prior semester performance into
              evaluated subject-level forecasts and rule-based semester progression reviews.
            </p>
          </div>

          <div className="mt-10 border-t border-white/15 pt-8 space-y-5 max-w-lg">
            <div className="flex items-start gap-3.5">
              <ShieldCheck className="w-5 h-5 text-sky-300 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-white">Role-Based Academic Governance</h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">
                  Dedicated workspaces for Administrators, Faculty Advisors, and Students with strict
                  server-enforced record isolation.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3.5">
              <UserCheck className="w-5 h-5 text-sky-300 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-white">Advisory Support Principle</h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">
                  All predictions are advisory estimates designed to guide mentoring and academic support
                  before final exams—never automatic grades or exclusions.
                </p>
              </div>
            </div>
          </div>
        </motion.div>

        <div className="relative z-10 mt-10 pt-6 border-t border-white/15 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300">
          <span>Python 3.11 ML Engine: Logistic Regression · Decision Tree · Random Forest · SVM</span>
        </div>
      </div>

      {/* Right Authentication Form Surface */}
      <div className="relative z-10 flex-1 flex items-center justify-center p-6 sm:p-10 lg:p-16">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.06, ease: EASE_SETTLE }}
          className="w-full max-w-md liquid-glass liquid-sheen rounded-2xl p-8"
        >
          {statusLoading ? (
            <div className="space-y-4 py-6" aria-live="polite">
              <div className="h-6 w-48 bg-slate-100 rounded animate-pulse" />
              <div className="h-4 w-full bg-slate-100 rounded animate-pulse" />
              <div className="h-10 w-full bg-slate-100 rounded animate-pulse" />
              <div className="h-10 w-full bg-slate-100 rounded animate-pulse" />
            </div>
          ) : !initialized ? (
            <form onSubmit={handleSetupSubmit} className="space-y-5">
              <div>
                <p className="text-xs font-medium text-blue-700">First-Run Institution Setup</p>
                <h2 className="mt-1 font-display text-2xl font-semibold text-slate-900">
                  Initialize Administrator Access
                </h2>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Set the initial password for <span className="font-mono text-slate-800">admin@college.edu</span> and
                  optionally activate the seeded Faculty & Student demo accounts.
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700"
                >
                  {error}
                </div>
              )}

              <div>
                <label htmlFor="setup-admin-password" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Administrator Password (min 8 characters)
                </label>
                <div className="relative">
                  <input
                    id="setup-admin-password"
                    type={showPassword ? 'text' : 'password'}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="Enter strong admin password"
                    required
                    minLength={8}
                    className="w-full px-3.5 py-2.5 pr-10 text-sm liquid-input rounded-xl"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-700"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="setup-demo-password" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Demo Faculty & Student Password (optional, min 6 chars)
                </label>
                <input
                  id="setup-demo-password"
                  type={showPassword ? 'text' : 'password'}
                  value={demoPassword}
                  onChange={(e) => setDemoPassword(e.target.value)}
                  placeholder="Shared demo password (optional)"
                  minLength={6}
                  className="w-full px-3.5 py-2.5 text-sm liquid-input rounded-xl"
                />
                <p className="mt-1.5 text-xs text-slate-500">
                  Leave blank to configure Faculty & Student credentials later, or provide a password to test all three role dashboards immediately.
                </p>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 liquid-btn-primary active:scale-[0.99] disabled:opacity-60 text-white text-sm font-medium rounded-xl flex items-center justify-center gap-2"
              >
                <Lock className="w-4 h-4" aria-hidden="true" />
                <span>{submitting ? 'Initializing Workspace...' : 'Initialize & Sign In as Admin'}</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleLoginSubmit} className="space-y-5">
              <div>
                <p className="text-xs font-medium text-blue-700">Institutional Portal</p>
                <h2 className="mt-1 font-display text-2xl font-semibold text-slate-900">
                  Sign in to your workspace
                </h2>
                <p className="mt-1.5 text-sm text-slate-600">
                  Enter your institutional email or username to continue.
                </p>
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-600 mb-1.5">
                  Select Role Account Identifier
                </span>
                <div className="grid grid-cols-3 gap-1.5 p-1 liquid-glass-subtle rounded-xl">
                  {[
                    { label: 'Admin', email: 'admin@college.edu' },
                    { label: 'Faculty', email: 'faculty@college.edu' },
                    { label: 'Student', email: 'stu001@college.edu' },
                  ].map((opt) => {
                    const active = identifier.toLowerCase() === opt.email;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setIdentifier(opt.email)}
                        className={`relative px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                          active ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="role-selector-pill"
                            transition={{ duration: 0.2, ease: EASE_SETTLE }}
                            className="absolute inset-0 bg-white/90 border border-white rounded-lg shadow-sm"
                            aria-hidden="true"
                          />
                        )}
                        <span className="relative z-10">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700"
                >
                  {error}
                </div>
              )}

              <div>
                <label htmlFor="login-identifier" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Email or Username
                </label>
                <input
                  id="login-identifier"
                  type="text"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="e.g. faculty@college.edu"
                  required
                  className="w-full px-3.5 py-2.5 text-sm liquid-input rounded-xl"
                />
              </div>

              <div>
                <label htmlFor="login-password" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    required
                    className="w-full px-3.5 py-2.5 pr-10 text-sm liquid-input rounded-xl"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-700"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {hasEnvPasscode && (
                  <p className="mt-1.5 text-xs text-slate-500">
                    Environment admin passcode override is active for administrator sign-in.
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 liquid-btn-primary active:scale-[0.99] disabled:opacity-60 text-white text-sm font-medium rounded-xl"
              >
                {submitting ? 'Signing In...' : 'Sign In'}
              </button>
            </form>
          )}
        </motion.div>
      </div>
    </div>
  );
}
