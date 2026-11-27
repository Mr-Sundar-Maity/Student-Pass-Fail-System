import { useState, useEffect } from 'react';
import { MotionConfig, motion } from 'motion/react';
import { AuthPortal } from './components/AuthPortal';
import { EASE_SETTLE } from './components/MotionPrimitives';
import { SidebarLayout, type NavSectionId } from './components/SidebarLayout';
import { DashboardView } from './components/views/DashboardView';
import { IndividualPredictionView } from './components/views/IndividualPredictionView';
import { BulkPredictionView } from './components/views/BulkPredictionView';
import { SemesterAssessmentView } from './components/views/SemesterAssessmentView';
import { AcademicRecordsView } from './components/views/AcademicRecordsView';
import { AdminEntitiesView } from './components/views/AdminEntitiesView';
import { DatasetModelsView } from './components/views/DatasetModelsView';
import { HistoryReportsView } from './components/views/HistoryReportsView';
import { SettingsRulesView } from './components/views/SettingsRulesView';
import { setAuthToken, getAuthToken, apiFetch } from './utils/api';
import type { AuthUser } from './lib/types';

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isRestoring, setIsRestoring] = useState(true);
  const [activeSection, setActiveSection] = useState<NavSectionId>('dashboard');
  const [selectedStudentId, setSelectedStudentId] = useState<number | undefined>(undefined);

  useEffect(() => {
    let active = true;
    const token = getAuthToken();
    if (!token) {
      setIsRestoring(false);
      return;
    }
    apiFetch<{ user: AuthUser }>('/api/auth/me')
      .then((res) => {
        if (!active) return;
        setUser(res.user);
      })
      .catch(() => {
        if (!active) return;
        setAuthToken(null);
      })
      .finally(() => {
        if (active) setIsRestoring(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function handleAuthenticated(authUser: AuthUser) {
    setUser(authUser);
    setActiveSection('dashboard');
    setSelectedStudentId(undefined);
  }

  function handleLogout() {
    setAuthToken(null);
    setUser(null);
    setActiveSection('dashboard');
    setSelectedStudentId(undefined);
  }

  function handleNavigate(
    section: NavSectionId,
    context?: { studentId?: number; subjectId?: number }
  ) {
    setSelectedStudentId(context?.studentId);
    setActiveSection(section);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  const primaryAction = user
    ? user.role === 'student'
      ? {
          label: 'Semester Assessment',
          onClick: () => handleNavigate('semester_assessment'),
        }
      : {
          label: 'New Subject Prediction',
          onClick: () => handleNavigate('individual_prediction'),
        }
    : undefined;

  if (isRestoring) {
    return null;
  }

  return (
    <MotionConfig reducedMotion="user">
      {!user ? (
        <AuthPortal onAuthenticated={handleAuthenticated} />
      ) : (
        <SidebarLayout
          user={user}
          activeSection={activeSection}
          onSelectSection={(sec) => handleNavigate(sec)}
          onLogout={handleLogout}
          primaryAction={primaryAction}
        >
          <motion.div
            key={`${user.id}-${activeSection}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: EASE_SETTLE }}
          >
            {activeSection === 'dashboard' && (
              <DashboardView user={user} onNavigate={handleNavigate} />
            )}
            {activeSection === 'individual_prediction' && user.role !== 'student' && (
              <IndividualPredictionView initialStudentId={selectedStudentId} />
            )}
            {activeSection === 'bulk_prediction' && user.role !== 'student' && (
              <BulkPredictionView />
            )}
            {activeSection === 'semester_assessment' && <SemesterAssessmentView user={user} />}
            {activeSection === 'academic_records' && <AcademicRecordsView user={user} />}
            {activeSection === 'students' && user.role !== 'student' && (
              <AdminEntitiesView user={user} mode="students" />
            )}
            {activeSection === 'faculty' && user.role === 'admin' && (
              <AdminEntitiesView user={user} mode="faculty" />
            )}
            {activeSection === 'departments_subjects' && user.role === 'admin' && (
              <AdminEntitiesView user={user} mode="departments_subjects" />
            )}
            {activeSection === 'datasets' && user.role === 'admin' && (
              <DatasetModelsView user={user} mode="datasets" />
            )}
            {activeSection === 'models' && user.role === 'admin' && (
              <DatasetModelsView user={user} mode="models" />
            )}
            {activeSection === 'at_risk' && user.role !== 'student' && (
              <HistoryReportsView user={user} initialRiskFilter="High" />
            )}
            {activeSection === 'history_reports' && (
              <HistoryReportsView user={user} initialRiskFilter="ALL" />
            )}
            {activeSection === 'settings' && <SettingsRulesView user={user} />}
          </motion.div>
        </SidebarLayout>
      )}
    </MotionConfig>
  );
}
