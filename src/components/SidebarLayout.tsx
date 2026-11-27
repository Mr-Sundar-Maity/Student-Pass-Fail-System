import { useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  ClipboardList,
  Cpu,
  Database,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Sparkles,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { EASE_SETTLE, LiquidBackdrop } from './MotionPrimitives';
import type { AuthUser, UserRole } from '../lib/types';

export type NavSectionId =
  | 'dashboard'
  | 'individual_prediction'
  | 'bulk_prediction'
  | 'semester_assessment'
  | 'academic_records'
  | 'at_risk'
  | 'history_reports'
  | 'students'
  | 'faculty'
  | 'departments_subjects'
  | 'datasets'
  | 'models'
  | 'settings';

interface NavItem {
  id: NavSectionId;
  label: string;
  icon: ReactNode;
}

function getNavForRole(role: UserRole): NavItem[] {
  if (role === 'admin') {
    return [
      { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
      { id: 'students', label: 'Students', icon: <Users className="w-4 h-4" /> },
      { id: 'faculty', label: 'Faculty', icon: <GraduationCap className="w-4 h-4" /> },
      { id: 'departments_subjects', label: 'Departments & Subjects', icon: <BookOpen className="w-4 h-4" /> },
      { id: 'academic_records', label: 'Academic Records', icon: <ClipboardList className="w-4 h-4" /> },
      { id: 'individual_prediction', label: 'Individual Prediction', icon: <TrendingUp className="w-4 h-4" /> },
      { id: 'bulk_prediction', label: 'Bulk Prediction', icon: <FileSpreadsheet className="w-4 h-4" /> },
      { id: 'semester_assessment', label: 'Semester Assessment', icon: <BarChart3 className="w-4 h-4" /> },
      { id: 'datasets', label: 'Dataset Management', icon: <Database className="w-4 h-4" /> },
      // { id: 'models', label: 'Model Management', icon: <Cpu className="w-4 h-4" /> },
      { id: 'history_reports', label: 'Analytics & Reports', icon: <FileText className="w-4 h-4" /> },
      { id: 'settings', label: 'Settings & Rules', icon: <Settings className="w-4 h-4" /> },
    ];
  }
  if (role === 'faculty') {
    return [
      { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
      { id: 'students', label: 'My Students', icon: <Users className="w-4 h-4" /> },
      { id: 'academic_records', label: 'Academic Records', icon: <ClipboardList className="w-4 h-4" /> },
      { id: 'individual_prediction', label: 'Individual Prediction', icon: <TrendingUp className="w-4 h-4" /> },
      { id: 'bulk_prediction', label: 'Bulk Prediction', icon: <FileSpreadsheet className="w-4 h-4" /> },
      { id: 'semester_assessment', label: 'Semester Assessment', icon: <BarChart3 className="w-4 h-4" /> },
      { id: 'at_risk', label: 'At-Risk Students', icon: <AlertTriangle className="w-4 h-4" /> },
      { id: 'history_reports', label: 'History & Reports', icon: <History className="w-4 h-4" /> },
      { id: 'settings', label: 'Rules & Limitations', icon: <Settings className="w-4 h-4" /> },
    ];
  }
  return [
    { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'academic_records', label: 'Attendance & Marks', icon: <ClipboardList className="w-4 h-4" /> },
    { id: 'semester_assessment', label: 'Semester Assessment', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'history_reports', label: 'Predictions & History', icon: <History className="w-4 h-4" /> },
    { id: 'settings', label: 'Advisory Policy', icon: <Sparkles className="w-4 h-4" /> },
  ];
}

interface SidebarLayoutProps {
  user: AuthUser;
  activeSection: NavSectionId;
  onSelectSection: (section: NavSectionId) => void;
  onLogout: () => void;
  primaryAction?: { label: string; onClick: () => void };
  children: ReactNode;
}

export function SidebarLayout({
  user,
  activeSection,
  onSelectSection,
  onLogout,
  primaryAction,
  children,
}: SidebarLayoutProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const navItems = getNavForRole(user.role);
  const activeItem = navItems.find((n) => n.id === activeSection) ?? navItems[0];
  const roleLabel =
    user.role === 'admin' ? 'Administrator' : user.role === 'faculty' ? 'Faculty' : 'Student';

  const renderSidebar = (idPrefix: string) => (
    <div className="relative flex flex-col h-full liquid-glass-dark text-slate-100 overflow-hidden">
      {/* Subtle fluid ocean sheen behind sidebar glass */}
      <div
        aria-hidden="true"
        className="animate-liquid-a pointer-events-none absolute -top-24 -left-20 w-72 h-72 rounded-full blur-3xl opacity-35"
        style={{
          background: 'radial-gradient(circle, rgba(56, 189, 248, 0.35), transparent 70%)',
        }}
      />
      <div
        aria-hidden="true"
        className="animate-liquid-b pointer-events-none absolute -bottom-24 -right-16 w-72 h-72 rounded-full blur-3xl opacity-30"
        style={{
          background: 'radial-gradient(circle, rgba(37, 99, 235, 0.45), transparent 70%)',
        }}
      />

      <div className="relative z-10 px-5 py-5 border-b border-white/15 flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-blue-500/30 border border-white/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] flex items-center justify-center shrink-0">
            <GraduationCap className="w-4 h-4 text-sky-100" aria-hidden="true" />
          </div>
          <span className="font-display text-sm font-semibold text-white truncate">
            PassFail Analytics
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 text-slate-300 hover:text-white"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav aria-label="Primary Workspace Navigation" className="relative z-10 flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {navItems.map((item) => {
          const isActive = item.id === activeSection;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSection(item.id);
                setMobileOpen(false);
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`relative w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors text-left ${
                isActive ? 'text-white' : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId={`${idPrefix}-active-nav`}
                  transition={{ duration: 0.22, ease: EASE_SETTLE }}
                  className="absolute inset-0 bg-gradient-to-r from-blue-500/75 to-sky-500/55 border border-white/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.38),0_4px_14px_rgba(37,99,235,0.28)] rounded-xl"
                  aria-hidden="true"
                />
              )}
              <span className="relative z-10 shrink-0" aria-hidden="true">
                {item.icon}
              </span>
              <span className="relative z-10 truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="relative z-10 p-4 border-t border-white/15 bg-white/[0.03]">
        <div className="min-w-0">
          <p className="text-sm font-medium text-white truncate">{user.name}</p>
          <p className="text-xs text-slate-300 truncate mt-0.5">
            {roleLabel} · {user.studentNumber ?? user.facultyNumber ?? user.username}
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="mt-3 w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-slate-100 bg-white/12 border border-white/15 hover:bg-white/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] transition-all active:scale-[0.98]"
        >
          <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="relative min-h-screen flex">
      <LiquidBackdrop />

      {/* Desktop Fixed Sidebar */}
      <aside className="relative z-20 hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {renderSidebar('desktop')}
      </aside>

      {/* Animated Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="fixed inset-0 bg-slate-900/50"
              onClick={() => setMobileOpen(false)}
              aria-hidden="true"
            />
            <motion.aside
              initial={{ x: -264 }}
              animate={{ x: 0 }}
              exit={{ x: -264 }}
              transition={{ duration: 0.24, ease: EASE_SETTLE }}
              className="relative w-64 max-w-[80vw] h-full z-10 shadow-xl"
            >
              {renderSidebar('mobile')}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="relative z-10 flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on left, 1 primary action on right */}
        <header className="sticky top-0 z-30 liquid-glass-header px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-slate-700 hover:text-slate-900 rounded-xl hover:bg-white/50"
            >
              <Menu className="w-5 h-5" />
            </button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-500 whitespace-nowrap">{roleLabel}</span>
              <span className="hidden sm:inline text-slate-400" aria-hidden="true">/</span>
              <h1 className="font-display font-semibold text-slate-900 truncate max-w-[155px] sm:max-w-none">
                {activeItem.label}
              </h1>
            </nav>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {primaryAction && (
              <button
                type="button"
                onClick={primaryAction.onClick}
                className="px-3 sm:px-4 py-1.5 sm:py-2 liquid-btn-primary text-white text-xs sm:text-sm font-medium rounded-xl active:scale-[0.98] whitespace-nowrap shrink-0"
              >
                {primaryAction.label}
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
