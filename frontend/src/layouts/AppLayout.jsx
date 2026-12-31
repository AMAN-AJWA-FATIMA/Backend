import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { BookOpen, GraduationCap, LogOut, MessageCircle, Users, Sun, Moon, ShieldCheck, ClipboardList } from 'lucide-react';
import { useAuth } from '../features/auth/useAuth';
import { useTheme } from '../features/theme/useTheme';

export default function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  const links = [
    { to: '/dashboard', label: 'Overview', icon: GraduationCap },
    { to: '/curriculum', label: 'Curriculum', icon: BookOpen, role: 'student' },
    { to: '/tutor', label: 'AI Tutor', icon: MessageCircle, role: 'student' },
    { to: '/tasks', label: 'Tasks', icon: ClipboardList, role: 'student' },
    { to: '/tasks', label: 'Tasks', icon: ClipboardList, role: 'admin' },
    { to: '/family', label: 'Family', icon: Users, role: 'parent' },
    { to: '/admin', label: 'Administration', icon: Users, role: 'admin' },
    { to: '/security', label: 'Security & API', icon: ShieldCheck },
  ];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark"><GraduationCap size={22} /></span>
          <span>Learn<span className="brand-accent">Space</span></span>
        </div>

        <div className="profile-chip">
          <div className="avatar">{(user?.name || user?.email || 'U')[0].toUpperCase()}</div>
          <div className="profile-copy">
            <strong>{user?.name || user?.email || 'User'}</strong>
            <span>{user?.role || 'Account'}</span>
          </div>
        </div>

        <nav className="navigation" aria-label="Main navigation">
          {links
            .filter((link) => !link.role || link.role === user?.role)
            .map(({ to, label, icon: Icon }) => (
              <NavLink key={to} to={to} className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}>
                <Icon size={18} />
                <span>{label}</span>
              </NavLink>
            ))}
        </nav>

        <button className="logout-button" onClick={handleLogout}>
          <LogOut size={18} /> Sign out
        </button>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div>
            <span className="eyebrow">YOUR LEARNING WORKSPACE</span>
            <h1>Learn at your own pace.</h1>
          </div>
          <div className="topbar-actions">
            <button
              type="button"
              className="theme-toggle"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
              title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
            >
              {theme === 'light' ? <Moon size={19} /> : <Sun size={19} />}
              <span>{theme === 'light' ? 'Dark mode' : 'Light mode'}</span>
            </button>
            <div className="topbar-status"><span /> Account active</div>
          </div>
        </header>
        <section className="page-content"><Outlet /></section>
      </main>
    </div>
  );
}
