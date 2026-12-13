import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Bell,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { supabase } from '../supabaseClient';
import { computeAttendanceAdvisor, computeGrade } from '../utils/analytics';

function KpiCard({ title, value, subtitle, icon: Icon, accent }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{title}</p>
          <p className="text-2xl font-bold text-slate-900 mt-1.5">{value}</p>
          {subtitle && <p className="text-xs text-slate-500 mt-1">{subtitle}</p>}
        </div>
        <div className={`p-2.5 rounded-lg ${accent}`}>
          <Icon className="w-5 h-5" />
        </div>
      </div>
    </div>
  );
}

export default function DashboardView({ user, onNavigate }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const isStudent = user.role === 'student';

  useEffect(() => {
    let active = true;

    async function fetchDashboard() {
      try {
        const [{ data: subjects }, { data: notices }, { data: attendance }] = await Promise.all([
          supabase.from('subjects').select('id, code, name, credits').order('code'),
          supabase
            .from('notices')
            .select('id, title, content, priority, created_at, author:profiles!created_by(name)')
            .order('id', { ascending: false })
            .limit(5),
          isStudent
            ? supabase
                .from('attendance')
                .select('subject_id, attendance_date, status')
                .eq('student_id', user.id)
            : supabase.from('attendance').select('student_id, subject_id, attendance_date, status'),
        ]);

        const subList = subjects || [];
        const attList = attendance || [];

        // Trend by date (last 10 days)
        const byDate = {};
        attList.forEach((a) => {
          if (!byDate[a.attendance_date]) byDate[a.attendance_date] = { total: 0, attended: 0 };
          byDate[a.attendance_date].total += 1;
          if (a.status === 'present' || a.status === 'late') byDate[a.attendance_date].attended += 1;
        });
        const trend = Object.keys(byDate)
          .sort()
          .slice(-10)
          .map((d) => ({
            date: d.slice(5),
            percentage: Math.round((byDate[d].attended / byDate[d].total) * 1000) / 10,
          }));

        if (isStudent) {
          const [{ data: marks }, { data: assignments }, { data: submissions }] = await Promise.all([
            supabase
              .from('marks')
              .select('internal_marks, mid_sem_marks, end_sem_marks, subjects(credits)')
              .eq('student_id', user.id),
            supabase.from('assignments').select('id'),
            supabase.from('assignment_submissions').select('assignment_id').eq('student_id', user.id),
          ]);

          const subjectStats = subList.map((sub) => {
            const recs = attList.filter((a) => a.subject_id === sub.id);
            const total = recs.length;
            const attended = recs.filter((a) => a.status === 'present' || a.status === 'late').length;
            return {
              subject_id: sub.id,
              subject_code: sub.code,
              subject_name: sub.name,
              total_classes: total,
              attended_classes: attended,
              ...computeAttendanceAdvisor(attended, total),
            };
          });

          const totalClasses = subjectStats.reduce((s, x) => s + x.total_classes, 0);
          const attendedClasses = subjectStats.reduce((s, x) => s + x.attended_classes, 0);
          const overallAdvisor = computeAttendanceAdvisor(attendedClasses, totalClasses);

          const markRows = marks || [];
          const totalCredits = markRows.reduce((s, m) => s + (m.subjects?.credits || 0), 0);
          const weightedPts = markRows.reduce((s, m) => {
            const tot = Number(m.internal_marks) + Number(m.mid_sem_marks) + Number(m.end_sem_marks);
            return s + computeGrade(tot).point * (m.subjects?.credits || 0);
          }, 0);
          const sgpa = totalCredits > 0 ? Math.round((weightedPts / totalCredits) * 100) / 100 : 0.0;

          const submittedSet = new Set((submissions || []).map((s) => s.assignment_id));
          const pendingAssignments = (assignments || []).filter((a) => !submittedSet.has(a.id)).length;

          if (active) {
            setData({
              kpis: {
                overall_percentage: overallAdvisor.percentage,
                attended_classes: attendedClasses,
                total_classes: totalClasses,
                sgpa,
                low_attendance_subjects: subjectStats.filter((s) => s.is_below_75).length,
                pending_assignments: pendingAssignments,
              },
              overall_advisor: overallAdvisor,
              subject_stats: subjectStats,
              trend,
              notices: notices || [],
            });
          }
        } else {
          const { data: profiles } = await supabase
            .from('profiles')
            .select('id, name, roll_no, role');
          const allProfiles = profiles || [];
          const students = allProfiles.filter((p) => p.role === 'student');
          const faculty = allProfiles.filter((p) => p.role === 'faculty');

          const studentOverviews = students.map((stu) => {
            const recs = attList.filter((a) => a.student_id === stu.id);
            const total = recs.length;
            const attended = recs.filter((a) => a.status === 'present' || a.status === 'late').length;
            return {
              student_id: stu.id,
              name: stu.name,
              roll_no: stu.roll_no,
              total_classes: total,
              attended_classes: attended,
              ...computeAttendanceAdvisor(attended, total),
            };
          });

          const defaulters = studentOverviews.filter((s) => s.total_classes > 0 && s.is_below_75);
          const avgAtt =
            studentOverviews.length > 0
              ? Math.round(
                  (studentOverviews.reduce((acc, s) => acc + s.percentage, 0) /
                    studentOverviews.length) *
                    10
                ) / 10
              : 100.0;

          const subjectStats = subList.map((sub) => {
            const recs = attList.filter((a) => a.subject_id === sub.id);
            const total = recs.length;
            const attended = recs.filter((a) => a.status === 'present' || a.status === 'late').length;
            return {
              subject_id: sub.id,
              subject_code: sub.code,
              subject_name: sub.name,
              percentage: total > 0 ? Math.round((attended / total) * 1000) / 10 : 100.0,
            };
          });

          if (active) {
            setData({
              kpis: {
                total_students: students.length,
                avg_attendance: avgAtt,
                defaulters_count: defaulters.length,
                total_subjects: subList.length,
                total_faculty: faculty.length,
              },
              defaulters,
              subject_stats: subjectStats,
              trend,
              notices: notices || [],
            });
          }
        }
      } catch (err) {
        if (active) setError(err.message || 'Failed to load dashboard');
      } finally {
        if (active) setLoading(false);
      }
    }

    fetchDashboard();
    return () => {
      active = false;
    };
  }, [user.id, isStudent]);

  if (loading) return <div className="text-sm text-slate-500 py-10">Loading dashboard analytics...</div>;
  if (error) return <div className="p-4 bg-rose-50 text-rose-700 rounded-xl text-sm">{error}</div>;
  if (!data) return null;

  return (
    <div className="space-y-6">
      {!isStudent && data.kpis.total_students === 0 && (
        <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-sm">Welcome to your Student Smart Attendance System!</h3>
            <p className="text-xs mt-0.5 text-indigo-700">
              No students are registered yet. Add your first students &amp; faculty in Users &amp; Subjects
              (or have students register via Create Account).
            </p>
          </div>
          {user.role === 'admin' && (
            <button
              onClick={() => onNavigate('admin')}
              className="px-3.5 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold shrink-0 cursor-pointer"
            >
              Add Students Now
            </button>
          )}
        </div>
      )}

      {isStudent ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            title="Overall Attendance"
            value={`${data.kpis.overall_percentage}%`}
            subtitle={`${data.kpis.attended_classes} / ${data.kpis.total_classes} classes attended`}
            icon={CalendarCheck}
            accent={
              data.kpis.overall_percentage < 75
                ? 'bg-rose-50 text-rose-600'
                : 'bg-emerald-50 text-emerald-600'
            }
          />
          <KpiCard
            title="Current SGPA"
            value={data.kpis.sgpa}
            subtitle="Current Semester"
            icon={Award}
            accent="bg-indigo-50 text-indigo-600"
          />
          <KpiCard
            title="Low Subjects (<75%)"
            value={data.kpis.low_attendance_subjects}
            subtitle={data.kpis.low_attendance_subjects > 0 ? 'Needs attention' : 'All eligible'}
            icon={AlertTriangle}
            accent={
              data.kpis.low_attendance_subjects > 0
                ? 'bg-amber-50 text-amber-600'
                : 'bg-emerald-50 text-emerald-600'
            }
          />
          <KpiCard
            title="Pending Assignments"
            value={data.kpis.pending_assignments}
            subtitle="Check Timetable & Notices"
            icon={ClipboardList}
            accent="bg-sky-50 text-sky-600"
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            title="Total Students"
            value={data.kpis.total_students}
            subtitle="Registered Students"
            icon={Users}
            accent="bg-indigo-50 text-indigo-600"
          />
          <KpiCard
            title="Class Avg Attendance"
            value={`${data.kpis.avg_attendance}%`}
            subtitle="Target threshold: 75%"
            icon={CalendarCheck}
            accent="bg-emerald-50 text-emerald-600"
          />
          <KpiCard
            title="Defaulters (<75%)"
            value={data.kpis.defaulters_count}
            subtitle="Students below eligibility"
            icon={AlertTriangle}
            accent={
              data.kpis.defaulters_count > 0
                ? 'bg-rose-50 text-rose-600'
                : 'bg-emerald-50 text-emerald-600'
            }
          />
          <KpiCard
            title="Active Subjects"
            value={data.kpis.total_subjects}
            subtitle={`${data.kpis.total_faculty} Faculty members`}
            icon={BookOpen}
            accent="bg-sky-50 text-sky-600"
          />
        </div>
      )}

      {isStudent && data.overall_advisor && (
        <div
          className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            data.overall_advisor.is_below_75
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          <div className="flex items-start gap-3">
            {data.overall_advisor.is_below_75 ? (
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            )}
            <div>
              <h3 className="font-semibold text-sm">
                Smart Attendance Advisor:{' '}
                {data.overall_advisor.is_below_75 ? 'Below 75% Eligibility!' : 'On Track (>= 75%)'}
              </h3>
              <p className="text-xs opacity-90 mt-0.5">{data.overall_advisor.advice}</p>
            </div>
          </div>
          <button
            onClick={() => onNavigate('attendance')}
            className="px-3.5 py-2 rounded-lg bg-white text-slate-900 border border-slate-200 text-xs font-semibold hover:bg-slate-50 transition shrink-0 cursor-pointer"
          >
            Open Smart Check-In
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <h3 className="text-sm font-bold text-slate-900">Subject-Wise Attendance (%)</h3>
          <p className="text-xs text-slate-500 mb-4">Dashed red line marks the 75% threshold</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.subject_stats}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="subject_code" tick={{ fontSize: 12 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                <Tooltip formatter={(v) => [`${v}%`, 'Attendance']} />
                <ReferenceLine y={75} stroke="#ef4444" strokeDasharray="4 4" />
                <Bar dataKey="percentage" fill="#4f46e5" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <h3 className="text-sm font-bold text-slate-900">Recent Daily Attendance Trend</h3>
          <p className="text-xs text-slate-500 mb-4">Attendance percentage over recorded class days</p>
          {data.trend.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-xs text-slate-400">
              Attendance trend chart will appear once classes are marked.
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.trend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                  <Tooltip formatter={(v) => [`${v}%`, 'Present']} />
                  <ReferenceLine y={75} stroke="#ef4444" strokeDasharray="4 4" />
                  <Area
                    type="monotone"
                    dataKey="percentage"
                    stroke="#0ea5e9"
                    fill="#e0f2fe"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-slate-900">
              {isStudent ? 'Subject Attendance Breakdown' : 'Low Attendance Alerts (<75%)'}
            </h3>
            <button
              onClick={() => onNavigate('attendance')}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer"
            >
              View full details →
            </button>
          </div>

          {isStudent ? (
            <div className="space-y-3">
              {data.subject_stats.map((sub) => (
                <div key={sub.subject_id} className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-semibold text-slate-800">
                      {sub.subject_code} - {sub.subject_name}
                    </span>
                    <span
                      className={`font-bold ${
                        sub.is_below_75 ? 'text-rose-600' : 'text-emerald-600'
                      }`}
                    >
                      {sub.percentage}% ({sub.attended_classes}/{sub.total_classes})
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">{sub.advice}</p>
                </div>
              ))}
            </div>
          ) : data.defaulters.length === 0 ? (
            <div className="py-8 text-center text-sm text-emerald-700 bg-emerald-50 rounded-lg">
              No students are currently below 75% attendance.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2 pr-3">Roll No</th>
                    <th className="py-2 pr-3">Student</th>
                    <th className="py-2 pr-3">Attended</th>
                    <th className="py-2 pr-3">%</th>
                    <th className="py-2">Classes to 75%</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.defaulters.map((stu) => (
                    <tr key={stu.student_id}>
                      <td className="py-2.5 pr-3 font-mono text-xs">{stu.roll_no}</td>
                      <td className="py-2.5 pr-3 font-medium text-slate-800">{stu.name}</td>
                      <td className="py-2.5 pr-3 text-slate-600">
                        {stu.attended_classes}/{stu.total_classes}
                      </td>
                      <td className="py-2.5 pr-3 font-bold text-rose-600">{stu.percentage}%</td>
                      <td className="py-2.5 text-xs text-amber-700 font-medium">
                        +{stu.classes_needed} consecutive
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Bell className="w-4 h-4 text-indigo-600" />
              Recent Notices
            </h3>
            <button
              onClick={() => onNavigate('academics')}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer"
            >
              All notices →
            </button>
          </div>
          {data.notices.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">No notices posted yet.</p>
          ) : (
            <div className="space-y-3">
              {data.notices.map((n) => (
                <div key={n.id} className="p-3 rounded-lg border border-slate-200 bg-slate-50">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-xs text-slate-900">{n.title}</span>
                    <span
                      className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                        n.priority === 'urgent'
                          ? 'bg-rose-100 text-rose-700'
                          : n.priority === 'important'
                          ? 'bg-amber-100 text-amber-700'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {n.priority}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1 line-clamp-2">{n.content}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
