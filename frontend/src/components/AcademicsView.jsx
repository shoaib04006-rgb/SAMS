import { useEffect, useState } from 'react';
import { Bell, Calendar, CheckCircle2, ClipboardList, Plus, Trash2 } from 'lucide-react';
import { supabase } from '../supabaseClient';

const DAY_ORDER = { Monday: 1, Tuesday: 2, Wednesday: 3, Thursday: 4, Friday: 5, Saturday: 6 };

export default function AcademicsView({ user }) {
  const isStaff = user.role === 'admin' || user.role === 'faculty';
  const [timetable, setTimetable] = useState([]);
  const [notices, setNotices] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [ttForm, setTtForm] = useState({ day_of_week: 'Monday', time_slot: '09:00 - 10:00', subject_id: '', room: 'CSE-LH1' });
  const [noticeForm, setNoticeForm] = useState({ title: '', content: '', priority: 'normal' });
  const [assignForm, setAssignForm] = useState({ subject_id: '', title: '', description: '', due_date: '' });
  const [subNotes, setSubNotes] = useState({});
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  async function loadAll() {
    const [{ data: tt }, { data: nts }, { data: asg }, { data: subs }, { data: mySubs }] = await Promise.all([
      supabase.from('timetable').select('id, day_of_week, time_slot, room, subjects(code, name, faculty:profiles!faculty_id(name))'),
      supabase.from('notices').select('id, title, content, priority, created_at, author:profiles!created_by(name)').order('id', { ascending: false }),
      supabase.from('assignments').select('id, subject_id, title, description, due_date, subjects(code, name), assignment_submissions(id, student_id, submission_note)').order('due_date'),
      supabase.from('subjects').select('id, code, name').order('code'),
      user.role === 'student'
        ? supabase.from('assignment_submissions').select('assignment_id, submission_note').eq('student_id', user.id)
        : Promise.resolve({ data: [] }),
    ]);

    const sortedTt = (tt || []).sort(
      (a, b) => (DAY_ORDER[a.day_of_week] || 9) - (DAY_ORDER[b.day_of_week] || 9) || a.time_slot.localeCompare(b.time_slot)
    );
    setTimetable(sortedTt);
    setNotices(nts || []);
    setSubjects(subs || []);

    const myMap = {};
    (mySubs || []).forEach((s) => {
      myMap[s.assignment_id] = s.submission_note;
    });
    setAssignments(
      (asg || []).map((a) => ({
        ...a,
        submission_count: a.assignment_submissions?.length || 0,
        submitted: Boolean(myMap[a.id]),
        submission_note: myMap[a.id] || null,
      }))
    );

    if (subs?.length) {
      setAssignForm((f) => ({ ...f, subject_id: f.subject_id || String(subs[0].id) }));
      setTtForm((f) => ({ ...f, subject_id: f.subject_id || String(subs[0].id) }));
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleAddTimetable(e) {
    e.preventDefault();
    setErr('');
    const { error } = await supabase.from('timetable').insert({
      day_of_week: ttForm.day_of_week,
      time_slot: ttForm.time_slot.trim(),
      subject_id: Number(ttForm.subject_id),
      room: ttForm.room.trim(),
    });
    if (error) {
      setErr(error.message);
      return;
    }
    setMsg('Timetable slot added.');
    loadAll();
  }

  async function handleDeleteTimetable(id) {
    await supabase.from('timetable').delete().eq('id', id);
    loadAll();
  }

  async function handlePostNotice(e) {
    e.preventDefault();
    setErr('');
    const { error } = await supabase.from('notices').insert({
      title: noticeForm.title.trim(),
      content: noticeForm.content.trim(),
      priority: noticeForm.priority,
      created_by: user.id,
    });
    if (error) {
      setErr(error.message);
      return;
    }
    setNoticeForm({ title: '', content: '', priority: 'normal' });
    setMsg('Notice published.');
    loadAll();
  }

  async function handleDeleteNotice(id) {
    await supabase.from('notices').delete().eq('id', id);
    loadAll();
  }

  async function handleCreateAssignment(e) {
    e.preventDefault();
    setErr('');
    const { error } = await supabase.from('assignments').insert({
      subject_id: Number(assignForm.subject_id),
      title: assignForm.title.trim(),
      description: assignForm.description.trim(),
      due_date: assignForm.due_date,
      created_by: user.id,
    });
    if (error) {
      setErr(error.message);
      return;
    }
    setAssignForm((f) => ({ ...f, title: '', description: '', due_date: '' }));
    setMsg('Assignment added.');
    loadAll();
  }

  async function handleSubmitAssignment(assignmentId) {
    const note = subNotes[assignmentId];
    if (!note || note.trim().length < 2) return;
    const { error } = await supabase.from('assignment_submissions').upsert(
      {
        assignment_id: assignmentId,
        student_id: user.id,
        submission_note: note.trim(),
      },
      { onConflict: 'assignment_id,student_id' }
    );
    if (error) {
      setErr(error.message);
      return;
    }
    setMsg('Assignment submitted!');
    loadAll();
  }

  return (
    <div className="space-y-6">
      {msg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          {msg}
        </div>
      )}
      {err && <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-sm">{err}</div>}

      {/* Weekly Timetable */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Calendar className="w-4 h-4 text-indigo-600" />
          3rd Semester CSE Weekly Timetable
        </h3>

        {isStaff && (
          <form onSubmit={handleAddTimetable} className="grid grid-cols-1 sm:grid-cols-5 gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200">
            <select
              value={ttForm.day_of_week}
              onChange={(e) => setTtForm({ ...ttForm, day_of_week: e.target.value })}
              className="px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
            >
              {Object.keys(DAY_ORDER).map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
            <input
              type="text"
              required
              value={ttForm.time_slot}
              onChange={(e) => setTtForm({ ...ttForm, time_slot: e.target.value })}
              placeholder="09:00 - 10:00"
              className="px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
            />
            <select
              value={ttForm.subject_id}
              onChange={(e) => setTtForm({ ...ttForm, subject_id: e.target.value })}
              className="px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>{s.code} - {s.name}</option>
              ))}
            </select>
            <input
              type="text"
              required
              value={ttForm.room}
              onChange={(e) => setTtForm({ ...ttForm, room: e.target.value })}
              placeholder="Room (CSE-LH1)"
              className="px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
            />
            <button type="submit" className="px-3 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold cursor-pointer">
              Add Slot
            </button>
          </form>
        )}

        {timetable.length === 0 ? (
          <p className="text-xs text-slate-400 py-4">No timetable entries yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2 pr-3">Day</th>
                  <th className="py-2 pr-3">Time Slot</th>
                  <th className="py-2 pr-3">Subject</th>
                  <th className="py-2 pr-3">Faculty</th>
                  <th className="py-2">Room</th>
                  {isStaff && <th className="py-2"></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {timetable.map((t) => (
                  <tr key={t.id}>
                    <td className="py-2.5 pr-3 font-semibold text-slate-800">{t.day_of_week}</td>
                    <td className="py-2.5 pr-3 font-mono text-xs text-slate-600">{t.time_slot}</td>
                    <td className="py-2.5 pr-3 font-medium text-indigo-700">
                      {t.subjects?.code} - {t.subjects?.name}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-600">{t.subjects?.faculty?.name || 'TBA'}</td>
                    <td className="py-2.5 text-xs font-semibold text-slate-700">{t.room}</td>
                    {isStaff && (
                      <td className="py-2.5 text-right">
                        <button onClick={() => handleDeleteTimetable(t.id)} className="text-slate-400 hover:text-rose-600 cursor-pointer">
                          <Trash2 className="w-4 h-4" />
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

      {/* Notices & Assignments */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Bell className="w-4 h-4 text-indigo-600" />
            Notice Board
          </h3>

          {isStaff && (
            <form onSubmit={handlePostNotice} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <input
                type="text"
                required
                placeholder="Notice title..."
                value={noticeForm.title}
                onChange={(e) => setNoticeForm({ ...noticeForm, title: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
              />
              <textarea
                rows={2}
                required
                placeholder="Notice details..."
                value={noticeForm.content}
                onChange={(e) => setNoticeForm({ ...noticeForm, content: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
              />
              <div className="flex items-center justify-between gap-2">
                <select
                  value={noticeForm.priority}
                  onChange={(e) => setNoticeForm({ ...noticeForm, priority: e.target.value })}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  <option value="normal">Normal</option>
                  <option value="important">Important</option>
                  <option value="urgent">Urgent</option>
                </select>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Post Notice
                </button>
              </div>
            </form>
          )}

          <div className="space-y-3">
            {notices.map((n) => (
              <div key={n.id} className="p-3.5 rounded-xl border border-slate-200">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-bold text-sm text-slate-900">{n.title}</span>
                    <span
                      className={`ml-2 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                        n.priority === 'urgent'
                          ? 'bg-rose-100 text-rose-700'
                          : n.priority === 'important'
                          ? 'bg-amber-100 text-amber-700'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {n.priority}
                    </span>
                  </div>
                  {isStaff && (
                    <button
                      onClick={() => handleDeleteNotice(n.id)}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <p className="text-xs text-slate-600 mt-1.5">{n.content}</p>
                <p className="text-[11px] text-slate-400 mt-2">Posted by {n.author?.name || 'Staff'}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-indigo-600" />
            Assignments Tracker
          </h3>

          {isStaff && (
            <form onSubmit={handleCreateAssignment} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={assignForm.subject_id}
                  onChange={(e) => setAssignForm({ ...assignForm, subject_id: e.target.value })}
                  className="px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} - {s.name}
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  required
                  value={assignForm.due_date}
                  onChange={(e) => setAssignForm({ ...assignForm, due_date: e.target.value })}
                  className="px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                />
              </div>
              <input
                type="text"
                required
                placeholder="Assignment title..."
                value={assignForm.title}
                onChange={(e) => setAssignForm({ ...assignForm, title: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
              />
              <textarea
                rows={2}
                required
                placeholder="Instructions..."
                value={assignForm.description}
                onChange={(e) => setAssignForm({ ...assignForm, description: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Create Assignment
              </button>
            </form>
          )}

          <div className="space-y-3">
            {assignments.map((a) => (
              <div key={a.id} className="p-3.5 rounded-xl border border-slate-200">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-indigo-700">{a.subjects?.code}</span>
                  <span className="text-xs text-slate-500">Due: {a.due_date}</span>
                </div>
                <h4 className="font-bold text-sm text-slate-900 mt-0.5">{a.title}</h4>
                <p className="text-xs text-slate-600 mt-1">{a.description}</p>

                {isStaff ? (
                  <p className="text-xs font-semibold text-emerald-700 mt-2">
                    Submissions received: {a.submission_count}
                  </p>
                ) : a.submitted ? (
                  <div className="mt-2.5 p-2 rounded-lg bg-emerald-50 text-emerald-800 text-xs">
                    Submitted: {a.submission_note}
                  </div>
                ) : (
                  <div className="mt-3 flex gap-2">
                    <input
                      type="text"
                      placeholder="Paste GitHub link or submission note..."
                      value={subNotes[a.id] || ''}
                      onChange={(e) => setSubNotes({ ...subNotes, [a.id]: e.target.value })}
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleSubmitAssignment(a.id)}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
                    >
                      Submit
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
