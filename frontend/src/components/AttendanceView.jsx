import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  KeyRound,
  QrCode,
  Save,
  Sparkles,
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import { computeAttendanceAdvisor } from '../utils/analytics';
import { exportAttendanceCsv, exportAttendancePdf } from '../utils/exporters';

function generateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export default function AttendanceView({ user }) {
  const isStaff = user.role === 'admin' || user.role === 'faculty';
  const [subjects, setSubjects] = useState([]);
  const [students, setStudents] = useState([]);
  const [selectedSubject, setSelectedSubject] = useState('');
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [statusMap, setStatusMap] = useState({});
  const [studentSummaries, setStudentSummaries] = useState([]);
  const [subjectSummaries, setSubjectSummaries] = useState([]);
  const [records, setRecords] = useState([]);
  const [activeSessions, setActiveSessions] = useState([]);
  const [generatedSession, setGeneratedSession] = useState(null);
  const [checkInCode, setCheckInCode] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function loadAll() {
    setError('');
    try {
      const [{ data: subs }, { data: recs }] = await Promise.all([
        supabase.from('subjects').select('id, code, name, faculty:profiles!faculty_id(name)').order('code'),
        supabase
          .from('attendance')
          .select(
            'id, student_id, subject_id, attendance_date, status, source, student:profiles!student_id(name, roll_no), subjects(code, name)'
          )
          .order('attendance_date', { ascending: false })
          .limit(300),
      ]);

      const subList = subs || [];
      const recList = recs || [];
      setSubjects(subList);
      setRecords(recList);

      if (subList.length > 0 && !selectedSubject) {
        setSelectedSubject(String(subList[0].id));
      }

      if (isStaff) {
        const [{ data: stuList }, { data: allAtt }, { data: sessList }] = await Promise.all([
          supabase
            .from('profiles')
            .select('id, name, roll_no, department, semester')
            .eq('role', 'student')
            .order('roll_no'),
          supabase.from('attendance').select('student_id, status'),
          supabase
            .from('attendance_sessions')
            .select('id, subject_id, code, session_date, expires_at, subjects(code, name)')
            .eq('is_active', true)
            .gte('expires_at', new Date().toISOString())
            .order('id', { ascending: false }),
        ]);

        const stus = stuList || [];
        const attAll = allAtt || [];
        setStudents(stus);
        setActiveSessions(sessList || []);

        const initMap = {};
        stus.forEach((s) => {
          initMap[s.id] = 'present';
        });
        setStatusMap(initMap);

        const overviews = stus.map((stu) => {
          const mine = attAll.filter((a) => a.student_id === stu.id);
          const total = mine.length;
          const attended = mine.filter((a) => a.status === 'present' || a.status === 'late').length;
          return {
            student_id: stu.id,
            name: stu.name,
            roll_no: stu.roll_no,
            department: stu.department,
            semester: stu.semester,
            total_classes: total,
            attended_classes: attended,
            ...computeAttendanceAdvisor(attended, total),
          };
        });
        setStudentSummaries(overviews);
      } else {
        const subSums = subList.map((sub) => {
          const mine = recList.filter((r) => r.subject_id === sub.id);
          const total = mine.length;
          const attended = mine.filter((r) => r.status === 'present' || r.status === 'late').length;
          return {
            subject_id: sub.id,
            subject_code: sub.code,
            subject_name: sub.name,
            faculty_name: sub.faculty?.name || 'TBA',
            total_classes: total,
            attended_classes: attended,
            ...computeAttendanceAdvisor(attended, total),
          };
        });
        setSubjectSummaries(subSums);

        const { data: fnData } = await supabase.functions.invoke('smart-checkin', { method: 'GET' });
        setActiveSessions(fnData?.sessions || []);
      }
    } catch (err) {
      setError(err.message || 'Failed to load attendance data');
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    if (!isStaff || !selectedSubject || !selectedDate || students.length === 0) return;
    supabase
      .from('attendance')
      .select('student_id, status')
      .eq('subject_id', Number(selectedSubject))
      .eq('attendance_date', selectedDate)
      .then(({ data }) => {
        const nextMap = {};
        students.forEach((s) => {
          nextMap[s.id] = 'present';
        });
        (data || []).forEach((r) => {
          nextMap[r.student_id] = r.status;
        });
        setStatusMap(nextMap);
      });
  }, [selectedSubject, selectedDate, isStaff, students.length]);

  async function handleSaveBulk() {
    if (!selectedSubject || students.length === 0) return;
    setSaving(true);
    setMessage('');
    setError('');
    try {
      const rows = students.map((s) => ({
        student_id: s.id,
        subject_id: Number(selectedSubject),
        attendance_date: selectedDate,
        status: statusMap[s.id] || 'present',
        marked_by: user.id,
        source: 'manual',
      }));
      const { error: upsertErr } = await supabase
        .from('attendance')
        .upsert(rows, { onConflict: 'student_id,subject_id,attendance_date' });
      if (upsertErr) throw upsertErr;

      setMessage(`Saved attendance for ${rows.length} students on ${selectedDate}.`);
      await loadAll();
    } catch (err) {
      setError(err.message || 'Failed to save attendance');
    } finally {
      setSaving(false);
    }
  }

  async function handleStartSmartSession() {
    if (!selectedSubject) return;
    setMessage('');
    setError('');
    try {
      const subId = Number(selectedSubject);
      await supabase
        .from('attendance_sessions')
        .update({ is_active: false })
        .eq('subject_id', subId)
        .eq('is_active', true);

      const code = generateCode();
      const today = new Date().toISOString().slice(0, 10);
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

      const { data: created, error: insErr } = await supabase
        .from('attendance_sessions')
        .insert({
          subject_id: subId,
          faculty_id: user.id,
          code,
          session_date: today,
          expires_at: expiresAt,
          is_active: true,
        })
        .select('id, code, session_date, expires_at, subjects(code, name)')
        .single();

      if (insErr) throw insErr;

      setGeneratedSession(created);
      setMessage(`Live Smart Check-In code ${created.code} created for ${created.subjects?.code}.`);
      await loadAll();
    } catch (err) {
      setError(err.message || 'Could not start smart session');
    }
  }

  async function handleStudentCheckIn(e) {
    e.preventDefault();
    setMessage('');
    setError('');
    try {
      const { data, error: fnErr } = await supabase.functions.invoke('smart-checkin', {
        body: { code: checkInCode.trim().toUpperCase() },
      });
      if (fnErr) {
        let detail = fnErr.message;
        try {
          const parsed = await fnErr.context?.json();
          if (parsed?.error) detail = parsed.error;
        } catch {
          // ignore
        }
        throw new Error(detail);
      }
      setMessage(`Checked in as Present for ${data.subject_code} (${data.subject_name}) on ${data.date}!`);
      setCheckInCode('');
      await loadAll();
    } catch (err) {
      setError(err.message || 'Invalid or expired code');
    }
  }

  const exportRows = isStaff ? studentSummaries : subjectSummaries;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            {isStaff ? 'Smart Attendance Management' : 'My Smart Attendance Tracker'}
          </h2>
          <p className="text-xs text-slate-500">
            {isStaff
              ? 'Mark daily attendance, generate live Smart Check-In codes, and monitor <75% defaulters.'
              : 'Track your 75% eligibility per subject and check in using live classroom codes.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => exportAttendanceCsv(exportRows, !isStaff)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            Export CSV
          </button>
          <button
            onClick={() => exportAttendancePdf(exportRows, !isStaff, user.name)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-xs font-semibold text-white cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export PDF
          </button>
        </div>
      </div>

      {message && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {message}
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      {isStaff ? (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="flex flex-wrap gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Subject</label>
                    <select
                      value={selectedSubject}
                      onChange={(e) => setSelectedSubject(e.target.value)}
                      className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                    >
                      {subjects.map((sub) => (
                        <option key={sub.id} value={sub.id}>
                          {sub.code} - {sub.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Date</label>
                    <input
                      type="date"
                      value={selectedDate}
                      onChange={(e) => setSelectedDate(e.target.value)}
                      className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const allPresent = {};
                      students.forEach((s) => {
                        allPresent[s.id] = 'present';
                      });
                      setStatusMap(allPresent);
                    }}
                    className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Mark All Present
                  </button>
                  <button
                    type="button"
                    disabled={saving || students.length === 0}
                    onClick={handleSaveBulk}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    {saving ? 'Saving...' : 'Save Attendance'}
                  </button>
                </div>
              </div>

              {students.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500 bg-slate-50 rounded-xl">
                  No students registered yet. Add students from Users &amp; Subjects or let them register.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="py-2 pr-3">Roll No</th>
                        <th className="py-2 pr-3">Student Name</th>
                        <th className="py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {students.map((stu) => {
                        const current = statusMap[stu.id] || 'present';
                        return (
                          <tr key={stu.id}>
                            <td className="py-2.5 pr-3 font-mono text-xs text-slate-600">{stu.roll_no}</td>
                            <td className="py-2.5 pr-3 font-medium text-slate-800">{stu.name}</td>
                            <td className="py-2.5">
                              <div className="inline-flex gap-1.5">
                                {['present', 'late', 'absent'].map((opt) => (
                                  <button
                                    key={opt}
                                    type="button"
                                    onClick={() => setStatusMap((prev) => ({ ...prev, [stu.id]: opt }))}
                                    className={`px-3 py-1 rounded-full text-xs font-semibold capitalize transition cursor-pointer ${
                                      current === opt
                                        ? opt === 'present'
                                          ? 'bg-emerald-600 text-white'
                                          : opt === 'late'
                                          ? 'bg-amber-500 text-white'
                                          : 'bg-rose-600 text-white'
                                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                    }`}
                                  >
                                    {opt}
                                  </button>
                                ))}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-col justify-between space-y-4">
              <div>
                <div className="flex items-center gap-2 text-indigo-700 font-bold text-sm">
                  <QrCode className="w-4 h-4" />
                  Smart Live Check-In
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Generate a 15-minute live code for the selected subject. Students enter it to mark
                  themselves Present automatically.
                </p>
                <button
                  type="button"
                  onClick={handleStartSmartSession}
                  className="mt-4 w-full py-2.5 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  Generate Smart Class Code
                </button>

                {generatedSession && (
                  <div className="mt-4 p-4 rounded-xl bg-indigo-50 border border-indigo-200 text-center">
                    <p className="text-xs font-semibold text-indigo-700">
                      {generatedSession.subjects?.code} Live Code
                    </p>
                    <p className="text-3xl font-mono font-extrabold tracking-widest text-indigo-950 my-2">
                      {generatedSession.code}
                    </p>
                    <p className="text-[11px] text-indigo-600">Valid for 15 minutes</p>
                  </div>
                )}
              </div>

              <div className="border-t border-slate-200 pt-3">
                <p className="text-xs font-semibold text-slate-600 mb-2">Active Sessions</p>
                {activeSessions.length === 0 ? (
                  <p className="text-xs text-slate-400">No active live check-in sessions.</p>
                ) : (
                  <div className="space-y-2">
                    {activeSessions.map((s) => (
                      <div
                        key={s.id}
                        className="flex items-center justify-between text-xs p-2 rounded-lg bg-slate-50 border border-slate-200"
                      >
                        <span className="font-semibold text-slate-800">{s.subjects?.code}</span>
                        <span className="font-mono font-bold text-indigo-700">{s.code}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
            <h3 className="text-sm font-bold text-slate-900 mb-3">
              Class Attendance Summary &amp; 75% Eligibility Status
            </h3>
            {studentSummaries.length === 0 ? (
              <p className="text-xs text-slate-400 py-4">No student attendance records yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-2 pr-3">Roll No</th>
                      <th className="py-2 pr-3">Name</th>
                      <th className="py-2 pr-3">Attended / Total</th>
                      <th className="py-2 pr-3">Percentage</th>
                      <th className="py-2 pr-3">Eligibility</th>
                      <th className="py-2">Smart Advisor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {studentSummaries.map((stu) => (
                      <tr key={stu.student_id}>
                        <td className="py-2.5 pr-3 font-mono text-xs">{stu.roll_no}</td>
                        <td className="py-2.5 pr-3 font-medium text-slate-800">{stu.name}</td>
                        <td className="py-2.5 pr-3 text-slate-600">
                          {stu.attended_classes} / {stu.total_classes}
                        </td>
                        <td
                          className={`py-2.5 pr-3 font-bold ${
                            stu.is_below_75 ? 'text-rose-600' : 'text-emerald-600'
                          }`}
                        >
                          {stu.percentage}%
                        </td>
                        <td className="py-2.5 pr-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                              stu.is_below_75
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-emerald-100 text-emerald-700'
                            }`}
                          >
                            {stu.is_below_75 ? 'LOW (<75%)' : 'ELIGIBLE'}
                          </span>
                        </td>
                        <td className="py-2.5 text-xs text-slate-600">{stu.advice}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
            <div className="flex items-center gap-2 text-indigo-700 font-bold text-sm">
              <KeyRound className="w-4 h-4" />
              Enter Smart Class Code
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Enter the 6-character code shared by your faculty during class.
            </p>
            <form onSubmit={handleStudentCheckIn} className="mt-4 space-y-3">
              <input
                type="text"
                required
                maxLength={8}
                value={checkInCode}
                onChange={(e) => setCheckInCode(e.target.value.toUpperCase())}
                placeholder="e.g. A7K9P2"
                className="w-full px-3 py-2.5 rounded-lg border border-slate-300 font-mono text-center text-lg tracking-widest uppercase focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="submit"
                className="w-full py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
              >
                Mark Myself Present
              </button>
            </form>

            <div className="mt-5 pt-4 border-t border-slate-200">
              <p className="text-xs font-semibold text-slate-600 mb-2 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                Live Class Sessions Right Now
              </p>
              {activeSessions.length === 0 ? (
                <p className="text-xs text-slate-400">No active classroom check-ins right now.</p>
              ) : (
                <div className="space-y-2">
                  {activeSessions.map((s) => (
                    <div
                      key={s.id}
                      className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs"
                    >
                      <div className="font-bold text-emerald-900">
                        {s.subjects?.code} - {s.subjects?.name}
                      </div>
                      <div className="text-emerald-700">By {s.faculty?.name || 'Faculty'}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
            <h3 className="text-sm font-bold text-slate-900 mb-4">
              Subject-Wise 75% Attendance Predictor
            </h3>
            <div className="space-y-3">
              {subjectSummaries.map((sub) => (
                <div key={sub.subject_id} className="p-3.5 rounded-xl border border-slate-200">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-sm text-slate-900">
                        {sub.subject_code}: {sub.subject_name}
                      </span>
                      <p className="text-xs text-slate-500">{sub.faculty_name}</p>
                    </div>
                    <div className="text-right">
                      <span
                        className={`text-base font-bold ${
                          sub.is_below_75 ? 'text-rose-600' : 'text-emerald-600'
                        }`}
                      >
                        {sub.percentage}%
                      </span>
                      <p className="text-xs text-slate-500">
                        {sub.attended_classes}/{sub.total_classes} classes
                      </p>
                    </div>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden my-2.5">
                    <div
                      className={`h-full rounded-full ${
                        sub.is_below_75 ? 'bg-rose-500' : 'bg-emerald-500'
                      }`}
                      style={{ width: `${Math.min(100, sub.percentage)}%` }}
                    />
                  </div>
                  <p
                    className={`text-xs font-medium ${
                      sub.is_below_75 ? 'text-rose-700' : 'text-emerald-700'
                    }`}
                  >
                    {sub.advice}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
        <h3 className="text-sm font-bold text-slate-900 mb-3">Recent Attendance Log</h3>
        {records.length === 0 ? (
          <p className="text-xs text-slate-400 py-4">No attendance records logged yet.</p>
        ) : (
          <div className="overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs uppercase text-slate-500 border-b border-slate-200 sticky top-0 bg-white">
                <tr>
                  <th className="py-2 pr-3">Date</th>
                  {isStaff && <th className="py-2 pr-3">Student</th>}
                  <th className="py-2 pr-3">Subject</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Method</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {records.slice(0, 50).map((r) => (
                  <tr key={r.id}>
                    <td className="py-2 pr-3 font-mono text-xs text-slate-600">{r.attendance_date}</td>
                    {isStaff && (
                      <td className="py-2 pr-3 text-slate-800">
                        {r.student?.roll_no} - {r.student?.name}
                      </td>
                    )}
                    <td className="py-2 pr-3 font-medium text-slate-800">
                      {r.subjects?.code} - {r.subjects?.name}
                    </td>
                    <td className="py-2 pr-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${
                          r.status === 'present'
                            ? 'bg-emerald-100 text-emerald-700'
                            : r.status === 'late'
                            ? 'bg-amber-100 text-amber-700'
                            : 'bg-rose-100 text-rose-700'
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="py-2 text-xs text-slate-500">
                      {r.source === 'smart_code' ? 'Smart Code' : 'Faculty Portal'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
