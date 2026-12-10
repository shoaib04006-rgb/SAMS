import { useEffect, useState } from 'react';
import { CheckCircle2, Save } from 'lucide-react';
import { supabase } from '../supabaseClient';
import { computeAttendanceAdvisor, computeGrade } from '../utils/analytics';

export default function ProfileView({ user, onProfileUpdated }) {
  const isStaff = user.role === 'admin' || user.role === 'faculty';
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const [editForm, setEditForm] = useState({
    name: user.name || '',
    department: user.department || 'CSE',
    semester: user.semester || 3,
  });

  const [subjects, setSubjects] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [profiles, setProfiles] = useState([]);
  const [marks, setMarks] = useState([]);
  const [sessionsCount, setSessionsCount] = useState(0);
  const [selectedStudentId, setSelectedStudentId] = useState('');

  useEffect(() => {
    let active = true;

    async function loadProfileData() {
      setLoading(true);
      setErr('');
      try {
        const [{ data: subData }, { data: attData }, { data: markData }] = await Promise.all([
          supabase
            .from('subjects')
            .select('id, code, name, credits, faculty_id, faculty:profiles!faculty_id(name)')
            .order('code'),
          isStaff
            ? supabase
                .from('attendance')
                .select('id, student_id, subject_id, attendance_date, status, marked_by')
            : supabase
                .from('attendance')
                .select('id, student_id, subject_id, attendance_date, status')
                .eq('student_id', user.id),
          isStaff
            ? supabase
                .from('marks')
                .select('student_id, subject_id, internal_marks, mid_sem_marks, end_sem_marks, subjects(credits)')
            : supabase
                .from('marks')
                .select('student_id, subject_id, internal_marks, mid_sem_marks, end_sem_marks, subjects(credits)')
                .eq('student_id', user.id),
        ]);

        let profData = [];
        let sessCnt = 0;
        if (isStaff) {
          const [{ data: allProfs }, { count }] = await Promise.all([
            supabase
              .from('profiles')
              .select('id, name, email, role, roll_no, department, semester, created_at')
              .order('role')
              .order('roll_no'),
            supabase
              .from('attendance_sessions')
              .select('id', { count: 'exact', head: true })
              .eq('faculty_id', user.id),
          ]);
          profData = allProfs || [];
          sessCnt = count || 0;
        }

        if (!active) return;
        setSubjects(subData || []);
        setAttendance(attData || []);
        setMarks(markData || []);
        setProfiles(profData);
        setSessionsCount(sessCnt);

        const firstStudent = profData.find((p) => p.role === 'student');
        if (firstStudent && !selectedStudentId) {
          setSelectedStudentId(firstStudent.id);
        }
      } catch (e) {
        if (active) setErr(e.message || 'Failed to load profile data');
      } finally {
        if (active) setLoading(false);
      }
    }

    loadProfileData();
    return () => {
      active = false;
    };
  }, [user.id, isStaff]);

  async function handleSaveProfile(e) {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    setErr('');
    try {
      const updates = {
        name: editForm.name.trim(),
        department: editForm.department.trim() || 'CSE',
        ...(user.role === 'student' ? { semester: Number(editForm.semester) || 3 } : {}),
      };
      const { data, error } = await supabase
        .from('profiles')
        .update(updates)
        .eq('id', user.id)
        .select('id, name, email, role, roll_no, department, semester')
        .single();
      if (error) throw error;
      onProfileUpdated(data);
      setMsg('Profile updated successfully.');
    } catch (e2) {
      setErr(e2.message || 'Could not update profile');
    } finally {
      setSaving(false);
    }
  }

  function calcStudentSgpa(studentId) {
    const stuMarks = marks.filter((m) => m.student_id === studentId);
    const totalCredits = stuMarks.reduce((acc, m) => acc + (m.subjects?.credits || 0), 0);
    if (totalCredits === 0) return 0.0;
    const weighted = stuMarks.reduce((acc, m) => {
      const tot = Number(m.internal_marks) + Number(m.mid_sem_marks) + Number(m.end_sem_marks);
      return acc + computeGrade(tot).point * (m.subjects?.credits || 0);
    }, 0);
    return Math.round((weighted / totalCredits) * 100) / 100;
  }

  function buildStudentSubjectBreakdown(studentId) {
    return subjects.map((sub) => {
      const recs = attendance.filter((a) => a.student_id === studentId && a.subject_id === sub.id);
      const present = recs.filter((a) => a.status === 'present').length;
      const late = recs.filter((a) => a.status === 'late').length;
      const absent = recs.filter((a) => a.status === 'absent').length;
      const attended = present + late;
      const total = recs.length;
      return {
        ...sub,
        present,
        late,
        absent,
        attended,
        total,
        ...computeAttendanceAdvisor(attended, total),
      };
    });
  }

  if (loading) {
    return <div className="text-sm text-slate-500 py-10">Loading profile &amp; class records...</div>;
  }

  const students = profiles.filter((p) => p.role === 'student');
  const facultyList = profiles.filter((p) => p.role === 'faculty');

  const studentDirectory = students.map((stu) => {
    const recs = attendance.filter((a) => a.student_id === stu.id);
    const present = recs.filter((a) => a.status === 'present').length;
    const late = recs.filter((a) => a.status === 'late').length;
    const absent = recs.filter((a) => a.status === 'absent').length;
    const attended = present + late;
    const total = recs.length;
    return {
      ...stu,
      present,
      late,
      absent,
      attended,
      total,
      sgpa: calcStudentSgpa(stu.id),
      ...computeAttendanceAdvisor(attended, total),
    };
  });

  // For faculty: classes conducted per subject
  const facultySubjects = subjects.filter((s) => s.faculty_id === user.id);
  const facultyClassSessions = new Set(
    attendance
      .filter((a) => a.marked_by === user.id)
      .map((a) => `${a.subject_id}:${a.attendance_date}`)
  ).size;

  const inspectedStudentId = isStaff ? selectedStudentId : user.id;
  const inspectedStudent = isStaff
    ? studentDirectory.find((s) => s.id === inspectedStudentId)
    : null;
  const subjectBreakdown = inspectedStudentId ? buildStudentSubjectBreakdown(inspectedStudentId) : [];

  const myAttPresent = attendance.filter((a) => a.status === 'present').length;
  const myAttLate = attendance.filter((a) => a.status === 'late').length;
  const myAttAbsent = attendance.filter((a) => a.status === 'absent').length;
  const myAttTotal = attendance.length;
  const myAdvisor = computeAttendanceAdvisor(myAttPresent + myAttLate, myAttTotal);

  const initials = (user.name || 'U')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="space-y-6">
      {msg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {msg}
        </div>
      )}
      {err && <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-sm">{err}</div>}

      {/* Top Profile Header + Edit Form */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-indigo-600 text-white font-bold text-xl flex items-center justify-center shrink-0">
                {initials}
              </div>
              <div className="min-w-0">
                <h2 className="text-lg font-bold text-slate-900 truncate">{user.name}</h2>
                <p className="text-xs text-slate-500 truncate">{user.email}</p>
                <span className="inline-block mt-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase bg-indigo-50 text-indigo-700">
                  {user.role}
                </span>
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-slate-100 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Department</span>
                <span className="font-semibold text-slate-800">{user.department || 'CSE'}</span>
              </div>
              {user.role === 'student' && (
                <>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Roll Number</span>
                    <span className="font-mono font-semibold text-slate-800">{user.roll_no || '-'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Semester</span>
                    <span className="font-semibold text-slate-800">Sem {user.semester || 3}</span>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        <form
          onSubmit={handleSaveProfile}
          className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-4"
        >
          <div>
            <h3 className="text-sm font-bold text-slate-900">Edit My Profile</h3>
            <p className="text-xs text-slate-500">Update your personal details.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Full Name</label>
              <input
                type="text"
                required
                value={editForm.name}
                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Department</label>
              <input
                type="text"
                required
                value={editForm.department}
                onChange={(e) => setEditForm({ ...editForm, department: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            {user.role === 'student' && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Semester</label>
                <input
                  type="number"
                  min="1"
                  max="8"
                  value={editForm.semester}
                  onChange={(e) => setEditForm({ ...editForm, semester: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            )}
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Profile'}
          </button>
        </form>
      </div>

      {/* Role-Specific Overview Metrics */}
      {user.role === 'student' ? (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-semibold text-slate-500">Total Classes</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{myAttTotal}</p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-semibold text-slate-500">Present</p>
            <p className="text-2xl font-bold text-emerald-600 mt-1">{myAttPresent}</p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-semibold text-slate-500">Late</p>
            <p className="text-2xl font-bold text-amber-600 mt-1">{myAttLate}</p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-semibold text-slate-500">Absent</p>
            <p className="text-2xl font-bold text-rose-600 mt-1">{myAttAbsent}</p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-semibold text-slate-500">Overall % / SGPA</p>
            <p className="text-2xl font-bold text-indigo-700 mt-1">
              {myAdvisor.percentage}% <span className="text-xs font-semibold text-slate-500">/ {calcStudentSgpa(user.id)}</span>
            </p>
          </div>
        </div>
      ) : user.role === 'faculty' ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-semibold text-slate-500">Assigned Subjects</p>
            <p className="text-2xl font-bold text-indigo-700 mt-1">{facultySubjects.length}</p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-semibold text-slate-500">Classes Conducted</p>
            <p className="text-2xl font-bold text-emerald-600 mt-1">{facultyClassSessions}</p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-semibold text-slate-500">Smart Sessions</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{sessionsCount}</p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-semibold text-slate-500">Total Students</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{students.length}</p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-semibold text-slate-500">Total Students</p>
            <p className="text-2xl font-bold text-indigo-700 mt-1">{students.length}</p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-semibold text-slate-500">Total Faculty</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{facultyList.length}</p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-semibold text-slate-500">Total Subjects</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{subjects.length}</p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-semibold text-slate-500">Classes Conducted</p>
            <p className="text-2xl font-bold text-emerald-600 mt-1">
              {new Set(attendance.map((a) => `${a.subject_id}:${a.attendance_date}`)).size}
            </p>
          </div>
        </div>
      )}

      {/* Admin / Faculty: Faculty & Subject Classes Summary */}
      {isStaff && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <h3 className="text-sm font-bold text-slate-900 mb-3">
            Subjects &amp; Total Classes Conducted
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2 pr-3">Subject Code</th>
                  <th className="py-2 pr-3">Subject Name</th>
                  <th className="py-2 pr-3">Faculty</th>
                  <th className="py-2 pr-3">Classes Conducted</th>
                  <th className="py-2">Avg Attendance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subjects.map((sub) => {
                  const subAtt = attendance.filter((a) => a.subject_id === sub.id);
                  const conducted = new Set(subAtt.map((a) => a.attendance_date)).size;
                  const attended = subAtt.filter((a) => a.status === 'present' || a.status === 'late').length;
                  const pct = subAtt.length ? Math.round((attended / subAtt.length) * 1000) / 10 : 100.0;
                  return (
                    <tr key={sub.id}>
                      <td className="py-2.5 pr-3 font-mono text-xs font-bold text-indigo-700">{sub.code}</td>
                      <td className="py-2.5 pr-3 font-medium text-slate-800">{sub.name}</td>
                      <td className="py-2.5 pr-3 text-slate-600">{sub.faculty?.name || 'TBA'}</td>
                      <td className="py-2.5 pr-3 font-semibold text-slate-900">{conducted} classes</td>
                      <td className="py-2.5 font-semibold text-emerald-700">{pct}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Admin / Faculty: All Students Directory with Class Counts */}
      {isStaff && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <h3 className="text-sm font-bold text-slate-900 mb-1">
            All Students Profile &amp; Classes Summary
          </h3>
          <p className="text-xs text-slate-500 mb-3">
            Click any student row to inspect their subject-by-subject classes below.
          </p>
          {studentDirectory.length === 0 ? (
            <p className="text-xs text-slate-400 py-4">No students registered yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2 pr-3">Roll No</th>
                    <th className="py-2 pr-3">Student</th>
                    <th className="py-2 pr-3">Email</th>
                    <th className="py-2 pr-3">Classes Attended / Total</th>
                    <th className="py-2 pr-3">Absent</th>
                    <th className="py-2 pr-3">Attendance %</th>
                    <th className="py-2 pr-3">SGPA</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {studentDirectory.map((stu) => (
                    <tr
                      key={stu.id}
                      onClick={() => setSelectedStudentId(stu.id)}
                      className={`cursor-pointer transition ${
                        selectedStudentId === stu.id ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-2.5 pr-3 font-mono text-xs">{stu.roll_no || '-'}</td>
                      <td className="py-2.5 pr-3 font-semibold text-slate-800">{stu.name}</td>
                      <td className="py-2.5 pr-3 text-xs text-slate-500">{stu.email}</td>
                      <td className="py-2.5 pr-3 font-semibold text-slate-900">
                        {stu.attended} / {stu.total}
                      </td>
                      <td className="py-2.5 pr-3 text-rose-600">{stu.absent}</td>
                      <td className={`py-2.5 pr-3 font-bold ${stu.is_below_75 ? 'text-rose-600' : 'text-emerald-600'}`}>
                        {stu.percentage}%
                      </td>
                      <td className="py-2.5 pr-3 font-semibold text-indigo-700">{stu.sgpa}</td>
                      <td className="py-2.5">
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                            stu.is_below_75 ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {stu.is_below_75 ? 'LOW (<75%)' : 'ELIGIBLE'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Subject-Wise Classes Breakdown (For Student directly, or Inspected Student for Admin/Faculty) */}
      {(user.role === 'student' || inspectedStudent) && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {user.role === 'student'
                  ? 'My Subject-Wise Classes & Attendance'
                  : `Subject-Wise Classes for ${inspectedStudent.name} (${inspectedStudent.roll_no || '-'})`}
              </h3>
              <p className="text-xs text-slate-500">
                Shows exact classes attended, absent, and total classes held per subject.
              </p>
            </div>
            {isStaff && students.length > 0 && (
              <select
                value={selectedStudentId}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.roll_no} - {s.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2 pr-3">Subject</th>
                  <th className="py-2 pr-3">Faculty</th>
                  <th className="py-2 pr-3">Present</th>
                  <th className="py-2 pr-3">Late</th>
                  <th className="py-2 pr-3">Absent</th>
                  <th className="py-2 pr-3">Attended / Total</th>
                  <th className="py-2 pr-3">%</th>
                  <th className="py-2">Smart Advisor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subjectBreakdown.map((sub) => (
                  <tr key={sub.id}>
                    <td className="py-2.5 pr-3 font-medium text-slate-800">
                      <span className="font-mono text-xs text-indigo-700 mr-1.5">{sub.code}</span>
                      {sub.name}
                    </td>
                    <td className="py-2.5 pr-3 text-xs text-slate-600">{sub.faculty?.name || 'TBA'}</td>
                    <td className="py-2.5 pr-3 text-emerald-700 font-semibold">{sub.present}</td>
                    <td className="py-2.5 pr-3 text-amber-600 font-semibold">{sub.late}</td>
                    <td className="py-2.5 pr-3 text-rose-600 font-semibold">{sub.absent}</td>
                    <td className="py-2.5 pr-3 font-bold text-slate-900">
                      {sub.attended} / {sub.total}
                    </td>
                    <td className={`py-2.5 pr-3 font-bold ${sub.is_below_75 ? 'text-rose-600' : 'text-emerald-600'}`}>
                      {sub.percentage}%
                    </td>
                    <td className="py-2.5 text-xs text-slate-600">{sub.advice}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
