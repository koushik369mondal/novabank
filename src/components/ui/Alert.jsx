import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';

const ALERT_CONFIG = {
  error: {
    wrapper: 'bg-rose-50 border-rose-200 text-rose-900',
    icon: AlertCircle,
    iconColor: 'text-rose-600',
  },
  success: {
    wrapper: 'bg-emerald-50 border-emerald-200 text-emerald-900',
    icon: CheckCircle2,
    iconColor: 'text-emerald-600',
  },
  warning: {
    wrapper: 'bg-amber-50 border-amber-200 text-amber-900',
    icon: TriangleAlert,
    iconColor: 'text-amber-600',
  },
  info: {
    wrapper: 'bg-blue-50 border-blue-200 text-navy-900',
    icon: Info,
    iconColor: 'text-blue-600',
  },
};

export function Alert({ type = 'info', title, message, onClose, className = '' }) {
  if (!message && !title) return null;
  const cfg = ALERT_CONFIG[type] || ALERT_CONFIG.info;
  const Icon = cfg.icon;

  return (
    <div
      role="alert"
      className={`rounded-xl border px-4 py-3 flex items-start gap-3 ${cfg.wrapper} ${className}`}
    >
      <Icon className={`w-4.5 h-4.5 mt-0.5 shrink-0 ${cfg.iconColor}`} />
      <div className="flex-1 text-sm leading-relaxed">
        {title && <p className="font-semibold">{title}</p>}
        {message && <p className={title ? 'text-xs opacity-90 mt-0.5' : ''}>{message}</p>}
      </div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Dismiss notification"
          className="p-0.5 rounded-lg opacity-65 hover:opacity-100 transition-opacity cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}
