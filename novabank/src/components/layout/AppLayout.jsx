import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Landmark,
  LayoutDashboard,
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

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
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80 no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          {/* Brand */}
          <div className="flex items-center gap-6">
            <NavLink to="/dashboard" className="flex items-center gap-2.5 group">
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

            {/* Desktop Navigation */}
            <nav className="hidden md:flex items-center gap-1.5" aria-label="Primary Navigation">
              {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  className={({ isActive }) =>
                    `inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-semibold transition-all duration-150 ${
                      isActive
                        ? 'bg-navy-900 text-white shadow-xs'
                        : 'text-slate-600 hover:text-navy-900 hover:bg-slate-100'
                    }`
                  }
                >
                  <Icon className="w-4 h-4" />
                  <span>{label}</span>
                </NavLink>
              ))}
            </nav>
          </div>

          {/* Right User Controls */}
          <div className="hidden md:flex items-center gap-3">
            {isMockMode && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200/80">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />
                Sandbox API
              </span>
            )}

            <div className="flex items-center gap-2.5 pl-3 border-l border-slate-200">
              <div className="w-8 h-8 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-navy-900">
                {isAdmin ? <ShieldCheck className="w-4 h-4 text-blue-600" /> : <User className="w-4 h-4" />}
              </div>
              <div className="text-left leading-tight">
                <p className="text-xs font-bold text-navy-900 max-w-[140px] truncate">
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
            className="md:hidden p-2 rounded-xl text-slate-600 hover:bg-slate-100 hover:text-navy-900 transition-colors cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-3">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center text-navy-900">
                  {isAdmin ? <ShieldCheck className="w-4 h-4 text-blue-600" /> : <User className="w-4 h-4" />}
                </div>
                <div>
                  <p className="text-sm font-bold text-navy-900">{user?.fullName}</p>
                  <p className="text-xs text-slate-500">{isAdmin ? 'Administrator' : 'Personal Banking'}</p>
                </div>
              </div>
              <Badge variant={isAdmin ? 'navy' : 'info'}>{isAdmin ? 'Admin' : 'Customer'}</Badge>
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

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {children}
      </main>

      <footer className="border-t border-slate-200/80 bg-white/70 py-4 text-center text-xs text-slate-500 no-print">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>NovaBank Digital Banking &copy; {CURRENT_YEAR}</span>
          <span>256-bit TLS Encrypted &bull; Ready for AWS Lambda API Gateway</span>
        </div>
      </footer>
    </div>
  );
}
