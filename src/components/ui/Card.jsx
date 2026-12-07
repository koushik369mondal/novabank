export function Card({
  title,
  subtitle,
  action,
  children,
  className = '',
  bodyClassName = 'p-6',
}) {
  return (
    <section
      className={`bg-white rounded-2xl border border-slate-200/80 shadow-card transition-shadow duration-200 ${className}`}
    >
      {(title || subtitle || action) && (
        <div className="px-6 py-4.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            {title && (
              <h2 className="text-base font-bold text-navy-900 tracking-tight">{title}</h2>
            )}
            {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}
