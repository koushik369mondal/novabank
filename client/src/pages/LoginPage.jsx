import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Eye,
  EyeOff,
  Landmark,
  Lock,
  Phone,
  ShieldCheck,
  Sparkles,
  User,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../context/useAuth';
import { isMockMode } from '../services/bankService';
import { validateFullName, validateMobile, validatePassword } from '../utils/validators';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';

export function LoginPage() {
  const {
    isAuthenticated,
    sessionExpiredMessage,
    clearSessionMessage,
    login,
    register,
    demoSignIn,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTarget = location.state?.from || '/dashboard';

  const [activeTab, setActiveTab] = useState('login'); // 'login' | 'register'
  const [role, setRole] = useState('user'); // 'user' | 'admin'
  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [demoLoadingRole, setDemoLoadingRole] = useState('');

  useEffect(() => {
    if (isAuthenticated) {
      navigate(redirectTarget, { replace: true });
    }
  }, [isAuthenticated, navigate, redirectTarget]);

  const switchTab = (tab) => {
    setActiveTab(tab);
    setErrors({});
    setApiError('');
  };

  const validateForm = () => {
    const nextErrors = {};
    if (activeTab === 'register') {
      const nameErr = validateFullName(fullName);
      if (nameErr) nextErrors.fullName = nameErr;
    }

    const mobileErr = validateMobile(mobile);
    if (mobileErr) nextErrors.mobile = mobileErr;

    const passErr = validatePassword(password, activeTab === 'register');
    if (passErr) nextErrors.password = passErr;

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setApiError('');
    if (!validateForm()) return;

    setSubmitting(true);
    try {
      if (activeTab === 'login') {
        await login({ mobile, password, role });
      } else {
        await register({ fullName, mobile, password, role });
      }
      navigate(redirectTarget, { replace: true });
    } catch (err) {
      setApiError(err.message || 'Authentication failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoSignIn = async (demoRole) => {
    setApiError('');
    setDemoLoadingRole(demoRole);
    try {
      await demoSignIn(demoRole);
      navigate(redirectTarget, { replace: true });
    } catch (err) {
      setApiError(err.message || 'Unable to launch sandbox session.');
    } finally {
      setDemoLoadingRole('');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Brand Showcase Panel */}
      <aside className="lg:w-[44%] bg-navy-900 text-white p-8 sm:p-12 lg:p-14 flex flex-col justify-between relative overflow-hidden">
        <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-blue-500/15 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-blue-400/10 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center">
            <Landmark className="w-5 h-5 text-blue-300" />
          </div>
          <div>
            <span className="font-display text-xl font-extrabold tracking-tight">
              Nova<span className="text-blue-400">Bank</span>
            </span>
            <p className="text-[11px] text-slate-300 uppercase tracking-widest">
              Digital Banking Suite
            </p>
          </div>
        </div>

        <div className="relative z-10 my-10 lg:my-0 space-y-6 max-w-md">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-xs font-medium text-blue-200">
            <ShieldCheck className="w-3.5 h-3.5 text-blue-300" />
            <span>Enterprise-Grade Security &amp; Real-Time Ledger</span>
          </div>

          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight text-white">
            Modern banking built for clarity and control.
          </h1>

          <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
            Monitor balances, execute instant deposits and withdrawals, inspect your digital
            passbook, and manage KYC verification in one unified workspace.
          </p>

          <div className="grid grid-cols-2 gap-3 pt-2">
            <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
              <p className="text-xs text-slate-300">Instant Transfers</p>
              <p className="text-lg font-bold text-white mt-1">24/7 Clearing</p>
            </div>
            <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
              <p className="text-xs text-slate-300">Digital Passbook</p>
              <p className="text-lg font-bold text-white mt-1">CSV &amp; Print</p>
            </div>
          </div>
        </div>

        <p className="relative z-10 text-xs text-slate-400">
          NovaBank Mini Digital Banking &bull; AWS Lambda Ready Frontend
        </p>
      </aside>

      {/* Right Auth Form Panel */}
      <main className="flex-1 flex items-center justify-center p-5 sm:p-10">
        <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200/80 shadow-card p-6 sm:p-8 space-y-6">
          {/* Login / Register Tabs */}
          <div className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 border border-slate-200/70">
            <button
              type="button"
              onClick={() => switchTab('login')}
              className={`py-2.5 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
                activeTab === 'login'
                  ? 'bg-white text-navy-900 shadow-xs'
                  : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchTab('register')}
              className={`py-2.5 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
                activeTab === 'register'
                  ? 'bg-white text-navy-900 shadow-xs'
                  : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              Register
            </button>
          </div>

          <div>
            <h2 className="text-2xl font-extrabold text-navy-900 tracking-tight">
              {activeTab === 'login' ? 'Welcome back' : 'Create your account'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              {activeTab === 'login'
                ? 'Sign in with your registered mobile number and password.'
                : 'Register a new NovaBank customer or administrator profile.'}
            </p>
          </div>

          {sessionExpiredMessage && !apiError && (
            <Alert
              type="warning"
              message={sessionExpiredMessage}
              onClose={clearSessionMessage}
            />
          )}

          {apiError && (
            <Alert type="error" message={apiError} onClose={() => setApiError('')} />
          )}

          {/* User / Admin Role Toggle */}
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-slate-700">Account Role</span>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setRole('user')}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                  role === 'user'
                    ? 'border-blue-600 bg-blue-50 text-blue-700 shadow-xs'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <UserCheck className="w-4 h-4" />
                <span>Customer</span>
              </button>
              <button
                type="button"
                onClick={() => setRole('admin')}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                  role === 'admin'
                    ? 'border-navy-900 bg-navy-900 text-white shadow-xs'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Administrator</span>
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {activeTab === 'register' && (
              <Input
                id="auth-fullname"
                label="Full Name"
                placeholder="e.g. Jordan Taylor"
                icon={User}
                value={fullName}
                error={errors.fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  if (errors.fullName) setErrors((p) => ({ ...p, fullName: '' }));
                }}
              />
            )}

            <Input
              id="auth-mobile"
              label="Mobile Number"
              type="tel"
              inputMode="numeric"
              placeholder="10-digit mobile number"
              icon={Phone}
              value={mobile}
              error={errors.mobile}
              onChange={(e) => {
                setMobile(e.target.value);
                if (errors.mobile) setErrors((p) => ({ ...p, mobile: '' }));
              }}
            />

            <Input
              id="auth-password"
              label="Password"
              type={showPassword ? 'text' : 'password'}
              placeholder={
                activeTab === 'register'
                  ? 'Min 6 chars with letter & number'
                  : 'Enter your password'
              }
              icon={Lock}
              value={password}
              error={errors.password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (errors.password) setErrors((p) => ({ ...p, password: '' }));
              }}
              rightElement={
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="p-1 text-slate-400 hover:text-navy-900 transition-colors cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              }
            />

            <Button
              type="submit"
              variant="primary"
              size="lg"
              icon={ArrowRight}
              loading={submitting}
              className="w-full"
            >
              {activeTab === 'login'
                ? `Sign In as ${role === 'admin' ? 'Administrator' : 'Customer'}`
                : `Register ${role === 'admin' ? 'Administrator' : 'Customer'} Account`}
            </Button>
          </form>

          {/* Sandbox Mock Mode Quick Sign-In (No hardcoded passwords) */}
          {isMockMode && (
            <div className="pt-4 border-t border-slate-100 space-y-2.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                <span>Sandbox Preview Access (Mock API)</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <Button
                  variant="secondary"
                  size="sm"
                  loading={demoLoadingRole === 'user'}
                  disabled={Boolean(demoLoadingRole)}
                  onClick={() => handleDemoSignIn('user')}
                >
                  Demo Customer
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={demoLoadingRole === 'admin'}
                  disabled={Boolean(demoLoadingRole)}
                  onClick={() => handleDemoSignIn('admin')}
                >
                  Demo Admin
                </Button>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
