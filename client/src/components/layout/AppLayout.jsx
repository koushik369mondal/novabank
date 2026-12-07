import { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Landmark,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Settings2,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/useAuth';
import { isMockMode } from '../../services/bankService';
import { Badge } from '../ui/Badge';

const CURRENT_YEAR = new Date().getFullYear();

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Banking Dashboard', icon: LayoutDashboard },
  { to: '/manage', label: 'Account Management', icon: Settings2 },
];

export function AppLayout({ children }) {
  const { user, isAdmin, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const activeNav = NAV_ITEMS.find((item) => location.pathname.startsWith(item.to));

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex bg-slate-50 text-slate-900">
      {/* Desktop Left Banking Sidebar */}
      <aside className="hidden lg:flex lg:w-64 xl:w-68 shrink-0 flex-col justify-between bg-navy-900 text-white sticky top-0 h-screen border-r border-navy-800/80 no-print">
        <div className="p-5 space-y-7">
          {/* Brand */}
          <NavLink to="/dashboard" className="flex items-center gap-3 group px-1">
            <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 text-blue-300 flex items-center justify-center group-hover:bg-white/15 transition-colors">
              <Landmark className="w-5 h-5" />
            </div>
            <div className="leading-tight">
              <span className="font-display text-lg font-extrabold tracking-tight text-white">
                Nova<span className="text-blue-400">Bank</span>
              </span>
              <p className="text-[10px] font-medium text-slate-300 uppercase tracking-widest">
                Digital Banking
              </p>
            </div>
          </NavLink>

          {/* Primary Navigation */}
          <div className="space-y-1.5">
            <p className="px-3 text-[10px] font-semibold uppercase tracking-widest text-slate-400">
              Workspace
            </p>
            <nav className="space-y-1" aria-label="Sidebar Navigation">
              {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all duration-150 ${
                      isActive
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-300 hover:text-white hover:bg-white/10'
                    }`
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{label}</span>
                </NavLink>
              ))}
            </nav>
          </div>
        </div>

        {/* Bottom Sidebar Info + User Profile */}
        <div className="p-4 space-y-3 border-t border-white/10">
          <div className="rounded-xl bg-white/5 border border-white/10 px-3.5 py-2.5 space-y-1.5">
            <div className="flex items-center gap-2 text-[11px] font-semibold text-blue-200">
              <Lock className="w-3.5 h-3.5 text-blue-300 shrink-0" />
              <span>256-bit TLS Encrypted</span>
            </div>
            {isMockMode && (
              <div className="flex items-center gap-2 text-[11px] text-slate-300">
                <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                <span>Sandbox Mock API Active</span>
              </div>
            )}
          </div>

          <div className="rounded-xl bg-white/5 border border-white/10 p-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-full bg-white/10 border border-white/15 flex items-center justify-center text-blue-200 shrink-0">
                {isAdmin ? (
                  <ShieldCheck className="w-4 h-4 text-blue-300" />
                ) : (
                  <User className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate">
                  {user?.fullName || 'Account Holder'}
                </p>
                <p className="text-[11px] text-slate-300">
                  {isAdmin ? 'Administrator' : 'Personal Banking'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              title="Sign Out"
              aria-label="Sign Out"
              className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-rose-500/25 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Full-Width Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80 no-print">
          <div className="w-full px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
            {/* Mobile Brand + Desktop Section Title */}
            <div className="flex items-center gap-4">
              <NavLink to="/dashboard" className="lg:hidden flex items-center gap-2.5 group">
                <div className="w-9 h-9 rounded-xl bg-navy-900 text-white flex items-center justify-center shadow-sm group-hover:bg-navy-800 transition-colors">
                  <Landmark className="w-5 h-5" />
                </div>
                <div className="leading-tight">
                  <span className="font-display text-lg font-extrabold text-navy-900 tracking-tight">
                    Nova<span className="text-blue-600">Bank</span>
                  </span>
                  <p className="text-[10px] font-medium text-slate-400 uppercase tracking-widest hidden sm:block">
                    Digital Banking
                  </p>
                </div>
              </NavLink>

              <div className="hidden lg:flex items-center gap-2.5">
                <span className="text-sm font-bold text-navy-900">
                  {activeNav?.label || 'NovaBank Portal'}
                </span>
                <span className="text-slate-300">&bull;</span>
                <span className="text-xs text-slate-500">Real-Time Ledger &amp; Account Suite</span>
              </div>
            </div>

            {/* Desktop Right Utility Controls */}
            <div className="hidden md:flex items-center gap-3">
              {isMockMode && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200/80">
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />
                  Sandbox API
                </span>
              )}

              <div className="flex items-center gap-2.5 pl-3 border-l border-slate-200">
                <div className="w-8 h-8 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-navy-900">
                  {isAdmin ? (
                    <ShieldCheck className="w-4 h-4 text-blue-600" />
                  ) : (
                    <User className="w-4 h-4" />
                  )}
                </div>
                <div className="text-left leading-tight">
                  <p className="text-xs font-bold text-navy-900 max-w-[160px] truncate">
                    {user?.fullName || 'Account Holder'}
                  </p>
                  <div className="mt-0.5">
                    <Badge variant={isAdmin ? 'navy' : 'info'} className="text-[10px] px-1.5 py-0">
                      {isAdmin ? 'Admin' : 'Customer'}
                    </Badge>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer disabled:opacity-50"
              >
                <LogOut className="w-4 h-4" />
                <span>{loggingOut ? 'Signing out...' : 'Sign Out'}</span>
              </button>
            </div>

            {/* Mobile Hamburger */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label="Toggle navigation menu"
              className="lg:hidden p-2 rounded-xl text-slate-600 hover:bg-slate-100 hover:text-navy-900 transition-colors cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>

          {/* Mobile Drawer */}
          {mobileMenuOpen && (
            <div className="lg:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-3">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center text-navy-900">
                    {isAdmin ? (
                      <ShieldCheck className="w-4 h-4 text-blue-600" />
                    ) : (
                      <User className="w-4 h-4" />
                    )}
                  </div>
                  <div>
                    <p className="text-sm font-bold text-navy-900">{user?.fullName}</p>
                    <p className="text-xs text-slate-500">
                      {isAdmin ? 'Administrator' : 'Personal Banking'}
                    </p>
                  </div>
                </div>
                <Badge variant={isAdmin ? 'navy' : 'info'}>
                  {isAdmin ? 'Admin' : 'Customer'}
                </Badge>
              </div>

              <nav className="space-y-1">
                {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
                  <NavLink
                    key={to}
                    to={to}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                        isActive
                          ? 'bg-navy-900 text-white'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`
                    }
                  >
                    <Icon className="w-4 h-4" />
                    <span>{label}</span>
                  </NavLink>
                ))}
              </nav>

              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>{loggingOut ? 'Signing out...' : 'Sign Out'}</span>
              </button>
            </div>
          )}
        </header>

        <main className="flex-1 w-full px-4 sm:px-6 lg:px-8 py-6 sm:py-7">
          {children}
        </main>

        <footer className="border-t border-slate-200/80 bg-white/70 py-4 px-4 sm:px-6 lg:px-8 text-xs text-slate-500 no-print">
          <div className="w-full flex flex-col sm:flex-row items-center justify-between gap-2">
            <span>NovaBank Digital Banking &copy; {CURRENT_YEAR}</span>
            <span>256-bit TLS Encrypted &bull; Ready for AWS Lambda API Gateway</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
