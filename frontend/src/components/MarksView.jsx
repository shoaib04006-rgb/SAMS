import { useEffect, useState } from 'react';
import { Award, CheckCircle2, Download, Save } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { supabase } from '../supabaseClient';
import { computeGrade } from '../utils/analytics';
import { exportReportCardPdf } from '../utils/exporters';

export default function MarksView({ user }) {
  const isStaff = user.role === 'admin' || user.role === 'faculty';
  const [records, setRecords] = useState([]);
  const [sgpaList, setSgpaList] = useState([]);
  const [students, setStudents] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [form, setForm] = useState({
    student_id: '',
    subject_id: '',
    internal_marks: 25,
    mid_sem_marks: 16,
    end_sem_marks: 40,
  });
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  async function loadMarks(stuFilter = '') {
    try {
      let query = supabase
        .from('marks')
        .select(
          'id, student_id, subject_id, internal_marks, mid_sem_marks, end_sem_marks, student:profiles!student_id(name, roll_no, department, semester), subjects(code, name, credits)'
        );

      if (!isStaff) {
        query = query.eq('student_id', user.id);
      } else if (stuFilter) {
        query = query.eq('student_id', stuFilter);
      }

      const { data, error } = await query;
      if (error) throw error;

      const enriched = (data || []).map((r) => {
        const total = Math.round((Number(r.internal_marks) + Number(r.mid_sem_marks) + Number(r.end_sem_marks)) * 10) / 10;
        const { grade, point } = computeGrade(total);
        return {
          ...r,
          student_name: r.student?.name,
          roll_no: r.student?.roll_no,
          department: r.student?.department,
          semester: r.student?.semester,
          subject_code: r.subjects?.code,
          subject_name: r.subjects?.name,
          credits: r.subjects?.credits || 4,
          total_marks: total,
          grade,
          grade_point: point,
        };
      });

      setRecords(enriched);

      const map = {};
      enriched.forEach((rec) => {
        if (!map[rec.student_id]) {
          map[rec.student_id] = {
            student_id: rec.student_id,
            student_name: rec.student_name,
            roll_no: rec.roll_no,
            department: rec.department,
            semester: rec.semester,
            weighted: 0,
            credits: 0,
          };
        }
        map[rec.student_id].weighted += rec.grade_point * rec.credits;
        map[rec.student_id].credits += rec.credits;
      });

      setSgpaList(
        Object.values(map).map((v) => ({
          ...v,
          sgpa: v.credits > 0 ? Math.round((v.weighted / v.credits) * 100) / 100 : 0.0,
        }))
      );
    } catch (e) {
      setErr(e.message);
    }
  }

  useEffect(() => {
    loadMarks();
    if (isStaff) {
      Promise.all([
        supabase.from('profiles').select('id, name, roll_no, department, semester').eq('role', 'student').order('roll_no'),
        supabase.from('subjects').select('id, code, name').order('code'),
      ]).then(([{ data: stus }, { data: subs }]) => {
        const stuArr = stus || [];
        const subArr = subs || [];
        setStudents(stuArr);
        setSubjects(subArr);
        setForm((f) => ({
          ...f,
          student_id: stuArr[0]?.id || '',
          subject_id: subArr[0]?.id ? String(subArr[0].id) : '',
        }));
      });
    }
  }, []);

  async function handleSaveMarks(e) {
    e.preventDefault();
    setMsg('');
    setErr('');
    try {
      const { error } = await supabase.from('marks').upsert(
        {
          student_id: form.student_id,
          subject_id: Number(form.subject_id),
          internal_marks: Number(form.internal_marks),
          mid_sem_marks: Number(form.mid_sem_marks),
          end_sem_marks: Number(form.end_sem_marks),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'student_id,subject_id' }
      );
      if (error) throw error;
      setMsg('Marks saved and SGPA recalculated.');
      await loadMarks(selectedStudentId);
    } catch (e2) {
      setErr(e2.message);
    }
  }

  const chartData = records.slice(0, 10).map((r) => ({
    label: isStaff ? `${r.roll_no} ${r.subject_code}` : r.subject_code,
    total: r.total_marks,
  }));

  function handleDownloadReportCard() {
    const targetId = isStaff ? selectedStudentId || sgpaList[0]?.student_id : user.id;
    const stuMarks = records.filter((r) => r.student_id === targetId);
    const stuInfo =
      sgpaList.find((s) => s.student_id === targetId) ||
      (user.role === 'student' ? { ...user, student_name: user.name, sgpa: 0 } : null);
    if (!stuInfo) return;
    exportReportCardPdf(
      {
        name: stuInfo.student_name || user.name,
        roll_no: stuInfo.roll_no || user.roll_no,
        department: stuInfo.department || user.department,
        semester: stuInfo.semester || user.semester,
      },
      stuMarks,
      stuInfo.sgpa
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
        <div>
          <h2 className="text-base font-bold text-slate-900">Marks &amp; SGPA Analytics</h2>
          <p className="text-xs text-slate-500">
            Internal (30) + Mid-Sem (20) + End-Sem (50) = 100 Marks | 10-Point B.Tech SGPA Scale
          </p>
        </div>
        <div className="flex items-center gap-2">
          {isStaff && (
            <select
              value={selectedStudentId}
              onChange={(e) => {
                setSelectedStudentId(e.target.value);
                loadMarks(e.target.value);
              }}
              className="px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
            >
              <option value="">All Students</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.roll_no} - {s.name}
                </option>
              ))}
            </select>
          )}
          <button
            onClick={handleDownloadReportCard}
            disabled={records.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-xs font-semibold text-white cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Download Report Card PDF
          </button>
        </div>
      </div>

      {msg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          {msg}
        </div>
      )}
      {err && <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-sm">{err}</div>}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {sgpaList.map((s) => (
          <div
            key={s.student_id}
            className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex items-center justify-between"
          >
            <div>
              <p className="text-xs font-mono text-slate-500">{s.roll_no}</p>
              <p className="text-sm font-bold text-slate-900">{s.student_name}</p>
            </div>
            <div className="flex items-center gap-1.5 bg-indigo-50 text-indigo-700 px-3 py-1.5 rounded-lg font-bold text-sm">
              <Award className="w-4 h-4" />
              SGPA {s.sgpa}
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <h3 className="text-sm font-bold text-slate-900 mb-3">Subject Score Comparison (Out of 100)</h3>
          {chartData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-xs text-slate-400">
              No marks entered yet.
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="total" fill="#6366f1" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {isStaff && (
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
            <h3 className="text-sm font-bold text-slate-900 mb-3">Update Student Marks</h3>
            {students.length === 0 ? (
              <p className="text-xs text-slate-400">Register students first to enter marks.</p>
            ) : (
              <form onSubmit={handleSaveMarks} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Student</label>
                  <select
                    value={form.student_id}
                    onChange={(e) => setForm({ ...form, student_id: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.roll_no} - {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Subject</label>
                  <select
                    value={form.subject_id}
                    onChange={(e) => setForm({ ...form, subject_id: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    {subjects.map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.code} - {sub.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Int (/30)</label>
                    <input
                      type="number"
                      min="0"
                      max="30"
                      step="0.5"
                      value={form.internal_marks}
                      onChange={(e) => setForm({ ...form, internal_marks: e.target.value })}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Mid (/20)</label>
                    <input
                      type="number"
                      min="0"
                      max="20"
                      step="0.5"
                      value={form.mid_sem_marks}
                      onChange={(e) => setForm({ ...form, mid_sem_marks: e.target.value })}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">End (/50)</label>
                    <input
                      type="number"
                      min="0"
                      max="50"
                      step="0.5"
                      value={form.end_sem_marks}
                      onChange={(e) => setForm({ ...form, end_sem_marks: e.target.value })}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  Save Marks
                </button>
              </form>
            )}
          </div>
        )}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs overflow-x-auto">
        {records.length === 0 ? (
          <p className="text-xs text-slate-400 py-4">No marks recorded yet.</p>
        ) : (
          <table className="w-full text-sm text-left">
            <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                {isStaff && <th className="py-2 pr-3">Student</th>}
                <th className="py-2 pr-3">Subject</th>
                <th className="py-2 pr-3">Internal (30)</th>
                <th className="py-2 pr-3">Mid-Sem (20)</th>
                <th className="py-2 pr-3">End-Sem (50)</th>
                <th className="py-2 pr-3">Total (100)</th>
                <th className="py-2">Grade</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {records.map((r) => (
                <tr key={r.id}>
                  {isStaff && (
                    <td className="py-2.5 pr-3 text-slate-800">
                      <span className="font-mono text-xs text-slate-500 mr-1.5">{r.roll_no}</span>
                      {r.student_name}
                    </td>
                  )}
                  <td className="py-2.5 pr-3 font-medium text-slate-800">
                    {r.subject_code} - {r.subject_name}
                  </td>
                  <td className="py-2.5 pr-3">{r.internal_marks}</td>
                  <td className="py-2.5 pr-3">{r.mid_sem_marks}</td>
                  <td className="py-2.5 pr-3">{r.end_sem_marks}</td>
                  <td className="py-2.5 pr-3 font-bold text-slate-900">{r.total_marks}</td>
                  <td className="py-2.5">
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700">
                      {r.grade}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
