import { useEffect, useState } from 'react';
import { BookPlus, CheckCircle2, Trash2, UserPlus } from 'lucide-react';
import { supabase } from '../supabaseClient';

export default function AdminUsersView({ user }) {
  const [users, setUsers] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [userForm, setUserForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'student',
    roll_no: '',
    department: 'CSE',
    semester: 3,
  });
  const [subForm, setSubForm] = useState({
    code: '',
    name: '',
    credits: 4,
    faculty_id: '',
  });
  const [creating, setCreating] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  async function loadAll() {
    const [{ data: u }, { data: s }] = await Promise.all([
      supabase.from('profiles').select('id, name, email, role, roll_no, department, semester').order('role').order('roll_no'),
      supabase.from('subjects').select('id, code, name, credits, faculty:profiles!faculty_id(name)').order('code'),
    ]);
    const uList = u || [];
    setUsers(uList);
    setSubjects(s || []);
    const firstFaculty = uList.find((x) => x.role === 'faculty');
    if (firstFaculty && !subForm.faculty_id) {
      setSubForm((f) => ({ ...f, faculty_id: firstFaculty.id }));
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleCreateUser(e) {
    e.preventDefault();
    setMsg('');
    setErr('');
    setCreating(true);
    try {
      const { data, error } = await supabase.functions.invoke('admin-create-user', {
        body: {
          ...userForm,
          semester: Number(userForm.semester),
        },
      });
      if (error) {
        let detail = error.message;
        try {
          const parsed = await error.context?.json();
          if (parsed?.error) detail = parsed.error;
        } catch {
          // ignore
        }
        throw new Error(detail);
      }
      setUserForm({
        name: '',
        email: '',
        password: '',
        role: 'student',
        roll_no: '',
        department: 'CSE',
        semester: 3,
      });
      setMsg(`Created ${data.role}: ${data.name} (${data.email}) with instant login!`);
      loadAll();
    } catch (e2) {
      setErr(e2.message || 'Failed to create user');
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteUser(id) {
    if (id === user.id) return;
    setErr('');
    const { error } = await supabase.from('profiles').delete().eq('id', id);
    if (error) setErr(error.message);
    else loadAll();
  }

  async function handleCreateSubject(e) {
    e.preventDefault();
    setMsg('');
    setErr('');
    const { error } = await supabase.from('subjects').insert({
      code: subForm.code.trim().toUpperCase(),
      name: subForm.name.trim(),
      credits: Number(subForm.credits),
      faculty_id: subForm.faculty_id || null,
      semester: 3,
    });
    if (error) {
      setErr(error.message);
      return;
    }
    setSubForm((f) => ({ ...f, code: '', name: '' }));
    setMsg('Subject added.');
    loadAll();
  }

  const facultyList = users.filter((u) => u.role === 'faculty');

  return (
    <div className="space-y-6">
      {msg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          {msg}
        </div>
      )}
      {err && <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-sm">{err}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={handleCreateUser} className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-indigo-600" />
            Add Student / Faculty / Admin (Instant Login)
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <input
              type="text"
              required
              placeholder="Full Name"
              value={userForm.name}
              onChange={(e) => setUserForm({ ...userForm, name: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
            <select
              value={userForm.role}
              onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="student">Student</option>
              <option value="faculty">Faculty</option>
              <option value="admin">Admin</option>
            </select>
            <input
              type="email"
              required
              placeholder="Email"
              value={userForm.email}
              onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
            <input
              type="password"
              required
              minLength={6}
              placeholder="Password (6+ chars)"
              value={userForm.password}
              onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
            {userForm.role === 'student' && (
              <input
                type="text"
                required
                placeholder="Roll No (e.g. 24CSE101)"
                value={userForm.roll_no}
                onChange={(e) => setUserForm({ ...userForm, roll_no: e.target.value })}
                className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            )}
          </div>
          <button
            type="submit"
            disabled={creating}
            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
          >
            {creating ? 'Creating...' : 'Create User'}
          </button>
        </form>

        <form onSubmit={handleCreateSubject} className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <BookPlus className="w-4 h-4 text-indigo-600" />
            Add CSE Subject
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <input
              type="text"
              required
              placeholder="Code (e.g. CS306)"
              value={subForm.code}
              onChange={(e) => setSubForm({ ...subForm, code: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
            <input
              type="number"
              min="1"
              max="6"
              value={subForm.credits}
              onChange={(e) => setSubForm({ ...subForm, credits: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
            <input
              type="text"
              required
              placeholder="Subject Name"
              value={subForm.name}
              onChange={(e) => setSubForm({ ...subForm, name: e.target.value })}
              className="col-span-2 px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
            <select
              value={subForm.faculty_id}
              onChange={(e) => setSubForm({ ...subForm, faculty_id: e.target.value })}
              className="col-span-2 px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="">Assign Faculty (optional)</option>
              {facultyList.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
          >
            Add Subject
          </button>
        </form>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs overflow-x-auto">
        <h3 className="text-sm font-bold text-slate-900 mb-3">Registered Users ({users.length})</h3>
        <table className="w-full text-sm text-left">
          <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="py-2 pr-3">Name</th>
              <th className="py-2 pr-3">Email</th>
              <th className="py-2 pr-3">Role</th>
              <th className="py-2 pr-3">Roll No</th>
              <th className="py-2">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="py-2.5 pr-3 font-medium text-slate-800">{u.name}</td>
                <td className="py-2.5 pr-3 text-slate-600">{u.email}</td>
                <td className="py-2.5 pr-3 uppercase text-xs font-bold text-indigo-700">{u.role}</td>
                <td className="py-2.5 pr-3 font-mono text-xs">{u.roll_no || '-'}</td>
                <td className="py-2.5">
                  {u.id !== user.id && (
                    <button
                      onClick={() => handleDeleteUser(u.id)}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                      title="Delete user profile"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
        <h3 className="text-sm font-bold text-slate-900 mb-3">Subjects ({subjects.length})</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {subjects.map((s) => (
            <div key={s.id} className="p-3 rounded-lg border border-slate-200 bg-slate-50">
              <div className="font-bold text-xs text-indigo-700">
                {s.code} ({s.credits} Credits)
              </div>
              <div className="font-semibold text-sm text-slate-900">{s.name}</div>
              <div className="text-xs text-slate-500 mt-1">{s.faculty?.name || 'Faculty TBA'}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
