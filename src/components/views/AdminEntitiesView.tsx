import { useEffect, useState, type FormEvent } from 'react';
import { Archive, Plus, RotateCcw, Search } from 'lucide-react';
import { apiFetch } from '../../utils/api';
import type {
  AuthUser,
  Department,
  FacultyProfile,
  Semester,
  StudentProfile,
  Subject,
} from '../../lib/types';

interface AdminEntitiesViewProps {
  user: AuthUser;
  mode: 'students' | 'faculty' | 'departments_subjects';
}

export function AdminEntitiesView({ user, mode }: AdminEntitiesViewProps) {
  const [students, setStudents] = useState<StudentProfile[]>([]);
  const [faculty, setFaculty] = useState<FacultyProfile[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  // Create forms
  const [showAddForm, setShowAddForm] = useState(false);
  const [newStuNum, setNewStuNum] = useState('');
  const [newStuName, setNewStuName] = useState('');
  const [newStuEmail, setNewStuEmail] = useState('');
  const [newStuDept, setNewStuDept] = useState(1);
  const [newStuSem, setNewStuSem] = useState(1);
  const [newStuPrevPct, setNewStuPrevPct] = useState(70);
  const [newStuBacklogs, setNewStuBacklogs] = useState(0);
  const [newStuPass, setNewStuPass] = useState('');

  const [newDeptName, setNewDeptName] = useState('');
  const [newDeptCode, setNewDeptCode] = useState('');
  const [newSubCode, setNewSubCode] = useState('');
  const [newSubName, setNewSubName] = useState('');
  const [newSubCredits, setNewSubCredits] = useState(4);
  const [newSubMand, setNewSubMand] = useState(false);

  const [newFacNum, setNewFacNum] = useState('');
  const [newFacName, setNewFacName] = useState('');
  const [newFacEmail, setNewFacEmail] = useState('');
  const [newFacPass, setNewFacPass] = useState('');
  const [newFacSubIds, setNewFacSubIds] = useState<number[]>([]);

  async function loadAll() {
    setLoading(true);
    try {
      const [dRes, semRes, subRes] = await Promise.all([
        apiFetch<{ departments: Department[] }>('/api/departments'),
        apiFetch<{ semesters: Semester[] }>('/api/semesters'),
        apiFetch<{ subjects: Subject[] }>('/api/subjects'),
      ]);
      setDepartments(dRes.departments);
      setSemesters(semRes.semesters);
      setSubjects(subRes.subjects);
      if (dRes.departments[0]) setNewStuDept(dRes.departments[0].id);
      if (semRes.semesters[0]) setNewStuSem(semRes.semesters[0].id);

      if (mode === 'students') {
        const sRes = await apiFetch<{ students: StudentProfile[] }>('/api/students?archived=1');
        setStudents(sRes.students);
      } else if (mode === 'faculty' && user.role === 'admin') {
        const fRes = await apiFetch<{ faculty: FacultyProfile[] }>('/api/faculty');
        setFaculty(fRes.faculty);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setShowAddForm(false);
    setError(null);
    loadAll();
  }, [mode]);

  async function handleCreateStudent(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/api/students', {
        method: 'POST',
        body: JSON.stringify({
          studentNumber: newStuNum,
          name: newStuName,
          email: newStuEmail,
          departmentId: newStuDept,
          semesterId: newStuSem,
          previousSemesterPercentage: newStuPrevPct,
          previousBacklogs: newStuBacklogs,
          password: newStuPass,
        }),
      });
      setNewStuNum('');
      setNewStuName('');
      setNewStuEmail('');
      setNewStuPass('');
      setShowAddForm(false);
      await loadAll();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleToggleArchive(stu: StudentProfile) {
    try {
      await apiFetch(`/api/students/${stu.id}/archive`, {
        method: 'PATCH',
        body: JSON.stringify({ archived: !stu.archived }),
      });
      await loadAll();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleCreateFaculty(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/api/faculty', {
        method: 'POST',
        body: JSON.stringify({
          facultyNumber: newFacNum,
          name: newFacName,
          email: newFacEmail,
          departmentId: newStuDept,
          password: newFacPass,
          assignedSubjectIds: newFacSubIds,
        }),
      });
      setNewFacNum('');
      setNewFacName('');
      setNewFacEmail('');
      setNewFacPass('');
      setNewFacSubIds([]);
      setShowAddForm(false);
      await loadAll();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleCreateDepartment(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/api/departments', {
        method: 'POST',
        body: JSON.stringify({ name: newDeptName, code: newDeptCode }),
      });
      setNewDeptName('');
      setNewDeptCode('');
      await loadAll();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleCreateSubject(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/api/subjects', {
        method: 'POST',
        body: JSON.stringify({
          subjectCode: newSubCode,
          subjectName: newSubName,
          departmentId: newStuDept,
          semesterId: newStuSem,
          credits: newSubCredits,
          isMandatoryPass: newSubMand,
        }),
      });
      setNewSubCode('');
      setNewSubName('');
      await loadAll();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  if (loading) {
    return <div className="h-72 bg-white/60 backdrop-blur-md border border-white/75 rounded-2xl animate-pulse" />;
  }

  if (mode === 'students') {
    const filtered = students.filter((s) => {
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return (
        s.studentNumber.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.departmentName.toLowerCase().includes(q)
      );
    });

    return (
      <div className="space-y-6">
        <div className="liquid-glass liquid-sheen rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              {user.role === 'admin' ? 'Student Profiles & Enrollments' : 'My Assigned Students'}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              {filtered.length} student record(s) visible under your current role permissions.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search students..."
                aria-label="Search students"
                className="pl-9 pr-3 py-2 text-xs liquid-input rounded-xl w-48 sm:w-64"
              />
            </div>
            {user.role === 'admin' && (
              <button
                type="button"
                onClick={() => setShowAddForm((v) => !v)}
                className="px-4 py-2 liquid-btn-primary text-white text-xs font-medium rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add Student</span>
              </button>
            )}
          </div>
        </div>

        {error && (
          <div role="alert" className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700">
            {error}
          </div>
        )}

        {showAddForm && user.role === 'admin' && (
          <form onSubmit={handleCreateStudent} className="liquid-glass rounded-2xl p-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Student Number</label>
              <input type="text" required placeholder="e.g. STU015" value={newStuNum} onChange={(e) => setNewStuNum(e.target.value)} className="w-full px-3 py-2 text-sm liquid-input rounded-xl" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
              <input type="text" required value={newStuName} onChange={(e) => setNewStuName(e.target.value)} className="w-full px-3 py-2 text-sm liquid-input rounded-xl" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
              <input type="email" required value={newStuEmail} onChange={(e) => setNewStuEmail(e.target.value)} className="w-full px-3 py-2 text-sm liquid-input rounded-xl" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
              <select value={newStuDept} onChange={(e) => setNewStuDept(Number(e.target.value))} className="w-full px-3 py-2 text-sm liquid-input rounded-xl">
                {departments.map((d) => <option key={d.id} value={d.id}>{d.code} · {d.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Semester</label>
              <select value={newStuSem} onChange={(e) => setNewStuSem(Number(e.target.value))} className="w-full px-3 py-2 text-sm liquid-input rounded-xl">
                {semesters.map((s) => <option key={s.id} value={s.id}>Sem {s.semesterNumber} ({s.academicYear})</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Prior Sem % / Backlogs</label>
              <div className="flex gap-2">
                <input type="number" min={0} max={100} value={newStuPrevPct} onChange={(e) => setNewStuPrevPct(Number(e.target.value))} className="w-1/2 px-3 py-2 text-sm liquid-input rounded-xl font-mono" />
                <input type="number" min={0} max={20} value={newStuBacklogs} onChange={(e) => setNewStuBacklogs(Number(e.target.value))} className="w-1/2 px-3 py-2 text-sm liquid-input rounded-xl font-mono" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Portal Login Password (optional)</label>
              <input type="password" minLength={6} placeholder="Min 6 characters" value={newStuPass} onChange={(e) => setNewStuPass(e.target.value)} className="w-full px-3 py-2 text-sm liquid-input rounded-xl" />
            </div>
            <div className="sm:col-span-2 flex items-end justify-end gap-2">
              <button type="button" onClick={() => setShowAddForm(false)} className="px-4 py-2 liquid-btn-secondary rounded-xl text-xs font-medium text-slate-700">Cancel</button>
              <button type="submit" className="px-4 py-2 liquid-btn-primary text-white rounded-xl text-xs font-medium">Create & Enroll</button>
            </div>
          </form>
        )}

        <div className="liquid-glass rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200/60 bg-white/45 text-xs font-medium text-slate-600">
                  <th className="py-3 px-6">Student ID</th>
                  <th className="py-3 px-4">Name & Email</th>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4">Semester</th>
                  <th className="py-3 px-4 text-right">Prior %</th>
                  <th className="py-3 px-4 text-right">Backlogs</th>
                  <th className="py-3 px-4">Status</th>
                  {user.role === 'admin' && <th className="py-3 px-6 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/50">
                {filtered.map((stu) => (
                  <tr key={stu.id} className={stu.archived ? 'bg-slate-200/35 text-slate-400' : 'hover:bg-white/45 transition-colors'}>
                    <td className="py-3 px-6 font-mono text-xs font-medium text-slate-900">{stu.studentNumber}</td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{stu.name}</p>
                      <p className="text-xs text-slate-500">{stu.email}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700">{stu.departmentName}</td>
                    <td className="py-3 px-4 text-xs text-slate-700">Sem {stu.semesterNumber} · {stu.academicYear}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">{stu.previousSemesterPercentage}%</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">{stu.previousBacklogs}</td>
                    <td className="py-3 px-4 text-xs">{stu.archived ? 'Archived' : 'Active'}</td>
                    {user.role === 'admin' && (
                      <td className="py-3 px-6 text-right">
                        <button
                          type="button"
                          onClick={() => handleToggleArchive(stu)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-blue-700"
                        >
                          {stu.archived ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                          <span>{stu.archived ? 'Restore' : 'Archive'}</span>
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'faculty') {
    return (
      <div className="space-y-6">
        <div className="liquid-glass liquid-sheen rounded-2xl p-6 flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">Faculty Directory & Subject Assignments</h2>
            <p className="text-xs text-slate-500 mt-1">Manage faculty accounts and their assigned subjects for record-level authorization.</p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="px-4 py-2 liquid-btn-primary text-white text-xs font-medium rounded-xl inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add Faculty</span>
          </button>
        </div>

        {error && <div role="alert" className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700">{error}</div>}

        {showAddForm && (
          <form onSubmit={handleCreateFaculty} className="liquid-glass rounded-2xl p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Faculty ID</label>
                <input type="text" required placeholder="FAC105" value={newFacNum} onChange={(e) => setNewFacNum(e.target.value)} className="w-full px-3 py-2 text-sm liquid-input rounded-xl" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                <input type="text" required value={newFacName} onChange={(e) => setNewFacName(e.target.value)} className="w-full px-3 py-2 text-sm liquid-input rounded-xl" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                <input type="email" required value={newFacEmail} onChange={(e) => setNewFacEmail(e.target.value)} className="w-full px-3 py-2 text-sm liquid-input rounded-xl" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
                <select value={newStuDept} onChange={(e) => setNewStuDept(Number(e.target.value))} className="w-full px-3 py-2 text-sm liquid-input rounded-xl">
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.code} · {d.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Password (min 6 chars)</label>
                <input type="password" required minLength={6} value={newFacPass} onChange={(e) => setNewFacPass(e.target.value)} className="w-full px-3 py-2 text-sm liquid-input rounded-xl" />
              </div>
            </div>
            <div>
              <span className="block text-xs font-medium text-slate-700 mb-2">Assign Permitted Subjects</span>
              <div className="flex flex-wrap gap-3">
                {subjects.map((sub) => (
                  <label key={sub.id} className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={newFacSubIds.includes(sub.id)}
                      onChange={(e) =>
                        setNewFacSubIds((prev) =>
                          e.target.checked ? [...prev, sub.id] : prev.filter((id) => id !== sub.id)
                        )
                      }
                    />
                    <span className="font-mono">{sub.subjectCode}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowAddForm(false)} className="px-4 py-2 liquid-btn-secondary rounded-xl text-xs">Cancel</button>
              <button type="submit" className="px-4 py-2 liquid-btn-primary text-white rounded-xl text-xs font-medium">Create Faculty</button>
            </div>
          </form>
        )}

        <div className="liquid-glass rounded-2xl overflow-hidden">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200/60 bg-white/45 text-xs font-medium text-slate-600">
                <th className="py-3 px-6">Faculty ID</th>
                <th className="py-3 px-4">Name & Email</th>
                <th className="py-3 px-4">Department</th>
                <th className="py-3 px-6">Assigned Subjects</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/50">
              {faculty.map((f) => (
                <tr key={f.id} className="hover:bg-white/45 transition-colors">
                  <td className="py-3 px-6 font-mono text-xs">{f.facultyNumber}</td>
                  <td className="py-3 px-4">
                    <p className="font-medium text-slate-900">{f.name}</p>
                    <p className="text-xs text-slate-500">{f.email}</p>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-700">{f.departmentName}</td>
                  <td className="py-3 px-6 font-mono text-xs text-slate-700">
                    {f.assignedSubjectIds
                      .map((id) => subjects.find((s) => s.id === id)?.subjectCode)
                      .filter(Boolean)
                      .join(', ') || 'None'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // Departments, Semesters & Subjects
  return (
    <div className="space-y-6">
      {error && <div role="alert" className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700">{error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="liquid-glass rounded-2xl p-6 space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-900">Departments</h2>
          <form onSubmit={handleCreateDepartment} className="flex gap-2">
            <input type="text" required placeholder="Department Name" value={newDeptName} onChange={(e) => setNewDeptName(e.target.value)} className="flex-1 px-3 py-2 text-xs liquid-input rounded-xl" />
            <input type="text" required placeholder="Code" value={newDeptCode} onChange={(e) => setNewDeptCode(e.target.value)} className="w-24 px-3 py-2 text-xs font-mono liquid-input rounded-xl" />
            <button type="submit" className="px-3.5 py-2 liquid-btn-primary text-white text-xs font-medium rounded-xl whitespace-nowrap">Add</button>
          </form>
          <ul className="divide-y divide-slate-200/50 text-sm">
            {departments.map((d) => (
              <li key={d.id} className="py-2.5 flex justify-between">
                <span className="font-medium text-slate-900">{d.name}</span>
                <span className="font-mono text-xs text-slate-500">{d.code}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="liquid-glass rounded-2xl p-6 space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-900">Semesters</h2>
          <ul className="divide-y divide-slate-200/50 text-sm">
            {semesters.map((s) => (
              <li key={s.id} className="py-2.5 flex justify-between items-center">
                <span className="font-medium text-slate-900">Semester {s.semesterNumber}</span>
                <span className="text-xs text-slate-600 font-mono">
                  {s.academicYear} {s.isCurrent ? '· Current Term' : ''}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="liquid-glass rounded-2xl p-6 space-y-4">
        <h2 className="font-display text-base font-semibold text-slate-900">Subjects & Credit Rules</h2>
        <form onSubmit={handleCreateSubject} className="grid grid-cols-1 sm:grid-cols-6 gap-2.5">
          <input type="text" required placeholder="Code (CS305)" value={newSubCode} onChange={(e) => setNewSubCode(e.target.value)} className="px-3 py-2 text-xs font-mono liquid-input rounded-xl" />
          <input type="text" required placeholder="Subject Name" value={newSubName} onChange={(e) => setNewSubName(e.target.value)} className="sm:col-span-2 px-3 py-2 text-xs liquid-input rounded-xl" />
          <select value={newStuDept} onChange={(e) => setNewStuDept(Number(e.target.value))} className="px-3 py-2 text-xs liquid-input rounded-xl">
            {departments.map((d) => <option key={d.id} value={d.id}>{d.code}</option>)}
          </select>
          <input type="number" min={1} max={8} value={newSubCredits} onChange={(e) => setNewSubCredits(Number(e.target.value))} className="px-3 py-2 text-xs font-mono liquid-input rounded-xl" />
          <div className="flex items-center justify-between gap-2">
            <label className="inline-flex items-center gap-1 text-xs text-slate-700">
              <input type="checkbox" checked={newSubMand} onChange={(e) => setNewSubMand(e.target.checked)} />
              <span>Mandatory</span>
            </label>
            <button type="submit" className="px-3.5 py-2 liquid-btn-primary text-white text-xs font-medium rounded-xl">Add</button>
          </div>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200/60 bg-white/45 text-xs font-medium text-slate-600">
                <th className="py-2.5 px-4">Code</th>
                <th className="py-2.5 px-4">Subject Name</th>
                <th className="py-2.5 px-4">Dept</th>
                <th className="py-2.5 px-4">Sem</th>
                <th className="py-2.5 px-4 text-right">Credits</th>
                <th className="py-2.5 px-4">Pass Policy</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/50">
              {subjects.map((sub) => (
                <tr key={sub.id} className="hover:bg-white/45 transition-colors">
                  <td className="py-2.5 px-4 font-mono text-xs font-medium">{sub.subjectCode}</td>
                  <td className="py-2.5 px-4 text-slate-900">{sub.subjectName}</td>
                  <td className="py-2.5 px-4 text-xs text-slate-600">{sub.departmentCode}</td>
                  <td className="py-2.5 px-4 text-xs text-slate-600">Sem {sub.semesterNumber}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs">{sub.credits}</td>
                  <td className="py-2.5 px-4 text-xs text-slate-700">
                    {sub.isMandatoryPass ? 'Mandatory Pass' : 'Standard'} · {sub.passRulePct}% min
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
