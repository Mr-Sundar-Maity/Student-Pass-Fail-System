import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Edit3, Search, X } from 'lucide-react';
import { apiFetch } from '../../utils/api';
import { AnimatedModal } from '../MotionPrimitives';
import type { AcademicRecordRow, AuthUser } from '../../lib/types';

interface AcademicRecordsViewProps {
  user: AuthUser;
}

export function AcademicRecordsView({ user }: AcademicRecordsViewProps) {
  const [records, setRecords] = useState<AcademicRecordRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<AcademicRecordRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  // Edit form values
  const [attendance, setAttendance] = useState(0);
  const [internalMarks, setInternalMarks] = useState(0);
  const [assignmentMarks, setAssignmentMarks] = useState(0);
  const [practicalMarks, setPracticalMarks] = useState(0);
  const [classTestMarks, setClassTestMarks] = useState(0);
  const [studyHours, setStudyHours] = useState(0);

  async function loadRecords() {
    setLoading(true);
    try {
      const res = await apiFetch<{ records: AcademicRecordRow[] }>('/api/academic-records');
      setRecords(res.records);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadRecords();
  }, [user.id]);

  function openEdit(row: AcademicRecordRow) {
    setEditing(row);
    setAttendance(row.attendance);
    setInternalMarks(row.internalMarks);
    setAssignmentMarks(row.assignmentMarks);
    setPracticalMarks(row.practicalMarks);
    setClassTestMarks(row.classTestMarks);
    setStudyHours(row.studyHours);
    setError(null);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/api/academic-records/${editing.enrollmentId}`, {
        method: 'PUT',
        body: JSON.stringify({
          attendance,
          internalMarks,
          assignmentMarks,
          practicalMarks,
          classTestMarks,
          studyHours,
          previousSemesterPercentage: editing.previousSemesterPercentage,
          previousBacklogs: editing.previousBacklogs,
        }),
      });
      setSaveNotice(`Saved academic record for ${editing.studentNumber} (${editing.subjectCode}).`);
      setEditing(null);
      await loadRecords();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return records;
    return records.filter(
      (r) =>
        r.studentNumber.toLowerCase().includes(q) ||
        r.studentName.toLowerCase().includes(q) ||
        r.subjectCode.toLowerCase().includes(q) ||
        r.subjectName.toLowerCase().includes(q)
    );
  }, [records, search]);

  const canEdit = user.role === 'admin' || user.role === 'faculty';

  return (
    <div className="space-y-6">
      <div className="liquid-glass liquid-sheen rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            {user.role === 'student' ? 'My Attendance & Assessment Marks' : 'Academic Records Ledger'}
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            {user.role === 'student'
              ? 'Verified attendance percentage and continuous assessment marks across your enrolled subjects.'
              : 'Enter and validate attendance and assessment scores within institutional maximums.'}
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search student or subject..."
            aria-label="Search academic records"
            className="w-full pl-9 pr-3 py-2 text-xs liquid-input rounded-xl"
          />
        </div>
      </div>

      {saveNotice && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-medium text-emerald-800 flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{saveNotice}</span>
          </span>
          <button type="button" onClick={() => setSaveNotice(null)} aria-label="Dismiss notice">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {error && !editing && (
        <div role="alert" className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      <div className="liquid-glass rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-10 bg-white/50 rounded-xl animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200/60 bg-white/45 text-xs font-medium text-slate-600">
                  {user.role !== 'student' && <th className="py-3 px-6">Student</th>}
                  <th className="py-3 px-4">Subject</th>
                  <th className="py-3 px-4 text-right">Attendance</th>
                  <th className="py-3 px-4 text-right">Internal</th>
                  <th className="py-3 px-4 text-right">Assignment</th>
                  <th className="py-3 px-4 text-right">Practical</th>
                  <th className="py-3 px-4 text-right">Class Test</th>
                  <th className="py-3 px-4 text-right">Prior %</th>
                  {canEdit && <th className="py-3 px-6 text-right">Edit</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/50">
                {filtered.map((row) => (
                  <tr key={row.enrollmentId} className="hover:bg-white/45 transition-colors">
                    {user.role !== 'student' && (
                      <td className="py-3 px-6 whitespace-nowrap">
                        <span className="font-mono text-xs text-slate-500">{row.studentNumber}</span>
                        <p className="font-medium text-slate-900">{row.studentName}</p>
                      </td>
                    )}
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="font-mono text-xs text-slate-500">{row.subjectCode}</span>
                      <p className="text-xs text-slate-800">{row.subjectName}</p>
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums text-xs font-medium ${
                        row.attendance < 75 ? 'text-red-700' : 'text-slate-900'
                      }`}
                    >
                      {row.attendance}%
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                      {row.internalMarks}/{row.maxInternalMarks}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                      {row.assignmentMarks}/{row.maxAssignmentMarks}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                      {row.practicalMarks}/{row.maxPracticalMarks}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                      {row.classTestMarks}/{row.maxClassTestMarks}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                      {row.previousSemesterPercentage}%
                    </td>
                    {canEdit && (
                      <td className="py-3 px-6 text-right">
                        <button
                          type="button"
                          onClick={() => openEdit(row)}
                          aria-label={`Edit marks for ${row.studentNumber} ${row.subjectCode}`}
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800"
                        >
                          <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Animated Edit Modal */}
      <AnimatedModal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        labelledBy="edit-record-title"
      >
        {editing && (
          <>
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-3">
              <div>
                <h3 id="edit-record-title" className="font-display text-base font-semibold text-slate-900">
                  Update Academic Record
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {editing.studentNumber} · {editing.studentName} · {editing.subjectCode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                aria-label="Close modal"
                className="p-1 text-slate-500 hover:text-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {error && (
              <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="edit-att" className="block text-xs font-medium text-slate-700 mb-1">
                  Attendance (0–100%)
                </label>
                <input
                  id="edit-att"
                  type="number"
                  min={0}
                  max={100}
                  step={0.1}
                  value={attendance}
                  onChange={(e) => setAttendance(Number(e.target.value))}
                  required
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums liquid-input rounded-xl"
                />
              </div>
              <div>
                <label htmlFor="edit-int" className="block text-xs font-medium text-slate-700 mb-1">
                  Internal (Max {editing.maxInternalMarks})
                </label>
                <input
                  id="edit-int"
                  type="number"
                  min={0}
                  max={editing.maxInternalMarks}
                  step={0.1}
                  value={internalMarks}
                  onChange={(e) => setInternalMarks(Number(e.target.value))}
                  required
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums liquid-input rounded-xl"
                />
              </div>
              <div>
                <label htmlFor="edit-assign" className="block text-xs font-medium text-slate-700 mb-1">
                  Assignment (Max {editing.maxAssignmentMarks})
                </label>
                <input
                  id="edit-assign"
                  type="number"
                  min={0}
                  max={editing.maxAssignmentMarks}
                  step={0.1}
                  value={assignmentMarks}
                  onChange={(e) => setAssignmentMarks(Number(e.target.value))}
                  required
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums liquid-input rounded-xl"
                />
              </div>
              <div>
                <label htmlFor="edit-prac" className="block text-xs font-medium text-slate-700 mb-1">
                  Practical (Max {editing.maxPracticalMarks})
                </label>
                <input
                  id="edit-prac"
                  type="number"
                  min={0}
                  max={editing.maxPracticalMarks}
                  step={0.1}
                  value={practicalMarks}
                  onChange={(e) => setPracticalMarks(Number(e.target.value))}
                  required
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums liquid-input rounded-xl"
                />
              </div>
              <div>
                <label htmlFor="edit-ct" className="block text-xs font-medium text-slate-700 mb-1">
                  Class Test (Max {editing.maxClassTestMarks})
                </label>
                <input
                  id="edit-ct"
                  type="number"
                  min={0}
                  max={editing.maxClassTestMarks}
                  step={0.1}
                  value={classTestMarks}
                  onChange={(e) => setClassTestMarks(Number(e.target.value))}
                  required
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums liquid-input rounded-xl"
                />
              </div>
              <div>
                <label htmlFor="edit-hours" className="block text-xs font-medium text-slate-700 mb-1">
                  Study Hours / Day
                </label>
                <input
                  id="edit-hours"
                  type="number"
                  min={0}
                  max={18}
                  step={0.1}
                  value={studyHours}
                  onChange={(e) => setStudyHours(Number(e.target.value))}
                  required
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums liquid-input rounded-xl"
                />
              </div>

              <div className="sm:col-span-2 pt-3 border-t border-slate-200/60 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="px-4 py-2 liquid-btn-secondary rounded-xl text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 liquid-btn-primary text-white rounded-xl text-xs font-medium"
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </>
        )}
      </AnimatedModal>
    </div>
  );
}
