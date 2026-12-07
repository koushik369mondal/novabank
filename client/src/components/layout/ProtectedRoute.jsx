import { Link, Navigate, useLocation } from 'react-router-dom';
import { Loader2, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../context/useAuth';

export function ProtectedRoute({ children, requiredRole = null }) {
  const { user, isAuthenticated, initializing } = useAuth();
  const location = useLocation();

  if (initializing) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 gap-3">
        <Loader2 className="w-8 h-8 text-navy-900 animate-spin" />
        <p className="text-sm font-medium text-slate-600">Securing your NovaBank session...</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (requiredRole && user?.role !== requiredRole) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-card p-7 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-rose-600">
              HTTP 403 &bull; Access Denied
            </p>
            <h1 className="text-xl font-extrabold text-navy-900 mt-1">
              Administrator Privileges Required
            </h1>
            <p className="text-sm text-slate-500 mt-1.5">
              You are signed in as a Customer. Access to <span className="font-mono">/admin</span>{' '}
              is restricted to NovaBank Administrators.
            </p>
          </div>
          <Link
            to="/dashboard"
            className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl text-sm font-semibold bg-navy-900 text-white hover:bg-navy-800 transition-colors"
          >
            Return to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return children;
}
