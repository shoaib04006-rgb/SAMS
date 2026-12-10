import { useEffect, useState } from 'react';
import { GraduationCap } from 'lucide-react';
import { supabase } from './supabaseClient';
import LoginView from './components/LoginView';
import DashboardView from './components/DashboardView';
import AttendanceView from './components/AttendanceView';
import MarksView from './components/MarksView';
import AcademicsView from './components/AcademicsView';
import AdminUsersView from './components/AdminUsersView';
import ProfileView from './components/ProfileView';

export default function App() {
  const [user, setUser] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [tab, setTab] = useState('dashboard');

  async function loadProfile(authUser) {
    if (!authUser) {
      setUser(null);
      return;
    }
    const { data, error } = await supabase
      .from('profiles')
      .select('id, name, email, role, roll_no, department, semester')
      .eq('id', authUser.id)
      .single();

    if (error || !data) {
      setUser(null);
    } else {
      setUser(data);
    }
  }

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (mounted) {
        await loadProfile(session?.user ?? null);
        setCheckingAuth(false);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      loadProfile(session?.user ?? null);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  if (checkingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-500 text-sm">
        Connecting to SSMS Portal...
      </div>
    );
  }

  if (!user) {
    return <LoginView onAuthSuccess={(profile) => { setUser(profile); setTab('dashboard'); }} />;
  }

  const navItems = [
    { id: 'dashboard', label: 'Dashboard' },
    { id: 'attendance', label: 'Smart Attendance' },
    { id: 'marks', label: 'Marks & SGPA' },
    { id: 'academics', label: 'Timetable & Notices' },
    { id: 'profile', label: 'Profile' },
    ...(user.role === 'admin' ? [{ id: 'admin', label: 'Users & Subjects' }] : []),
  ];

  async function handleLogout() {
    await supabase.auth.signOut();
    setUser(null);
    setTab('dashboard');
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row">
      <aside className="w-full md:w-64 bg-slate-900 text-white flex flex-col justify-between shrink-0">
        <div>
          <div className="p-5 flex items-center gap-3 border-b border-slate-800">
            <div className="p-2 rounded-lg bg-indigo-600">
              <GraduationCap className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="font-bold text-base tracking-tight">SSMS Portal</h1>
              <p className="text-[11px] text-slate-400">B.Tech CSE - Sem 3</p>
            </div>
          </div>

          <nav className="p-3 space-y-1">
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`w-full text-left px-3.5 py-2.5 rounded-lg text-sm font-medium transition cursor-pointer ${
                    active
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-800">
          <button
            type="button"
            onClick={() => setTab('profile')}
            className="w-full text-left mb-3 p-2 -mx-2 rounded-lg hover:bg-slate-800 transition cursor-pointer"
          >
            <p className="text-sm font-semibold text-white truncate">{user.name}</p>
            <p className="text-xs text-slate-400 capitalize">
              {user.role} {user.roll_no ? `(${user.roll_no})` : ''}
            </p>
          </button>
          <button
            onClick={handleLogout}
            className="w-full py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 transition cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </aside>

      <main className="flex-1 p-5 md:p-8 overflow-y-auto">
        <div className="max-w-6xl mx-auto">
          {tab === 'dashboard' && <DashboardView user={user} onNavigate={setTab} />}
          {tab === 'attendance' && <AttendanceView user={user} />}
          {tab === 'marks' && <MarksView user={user} />}
          {tab === 'academics' && <AcademicsView user={user} />}
          {tab === 'profile' && <ProfileView user={user} onProfileUpdated={setUser} />}
          {tab === 'admin' && user.role === 'admin' && <AdminUsersView user={user} />}
        </div>
      </main>
    </div>
  );
}
