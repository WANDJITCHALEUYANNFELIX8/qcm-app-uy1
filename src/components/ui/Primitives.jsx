import { useEffect } from 'react';
import Icon from './icons.jsx';

const BUTTON_VARIANTS = {
  primary: 'bg-brand text-white shadow-soft hover:bg-brand-soft',
  secondary: 'border border-line bg-elevated text-ink-soft hover:bg-surface hover:text-ink',
  ghost: 'text-ink-soft hover:bg-elevated hover:text-ink',
  danger: 'border border-danger/40 bg-danger/15 text-danger hover:bg-danger/25'
};

const BUTTON_SIZES = {
  sm: 'px-2.5 py-1.5 text-xs',
  md: 'px-4 py-2.5 text-xs',
  lg: 'px-5 py-3 text-sm'
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  className = '',
  children,
  disabled,
  ...props
}) {
  return (
    <button
      type="button"
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`inline-flex items-center justify-center gap-2 rounded-control font-bold transition focus-ring disabled:cursor-not-allowed disabled:opacity-45 ${BUTTON_VARIANTS[variant]} ${BUTTON_SIZES[size]} ${className}`}
      {...props}
    >
      {loading && <span className="h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />}
      {children}
    </button>
  );
}

const BADGE_TONES = {
  neutral: 'border-line bg-elevated text-ink-soft',
  brand: 'border-brand/40 bg-brand/15 text-blue-300',
  ok: 'border-ok/40 bg-ok/15 text-emerald-300',
  warn: 'border-warn/40 bg-warn/15 text-amber-300',
  danger: 'border-danger/40 bg-danger/15 text-red-300'
};

export function Badge({ tone = 'neutral', children, className = '' }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold ${BADGE_TONES[tone]} ${className}`}>
      {children}
    </span>
  );
}

export function Card({ title, description, actions, children, className = '' }) {
  return (
    <section className={`panel p-4 sm:p-5 ${className}`}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            {title && <h3 className="text-sm font-black text-ink">{title}</h3>}
            {description && <p className="mt-0.5 text-xs text-ink-muted">{description}</p>}
          </div>
          {actions}
        </header>
      )}
      {children && <div className={title || actions ? 'mt-4' : ''}>{children}</div>}
    </section>
  );
}

const PROGRESS_TONES = {
  brand: 'bg-brand',
  ok: 'bg-ok',
  warn: 'bg-warn'
};

export function Progress({ value, tone = 'brand', label, className = '' }) {
  const safe = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div className={className}>
      {(label || value !== undefined) && (
        <div className="mb-1.5 flex items-center justify-between gap-2">
          {label && <span className="text-xs font-bold text-ink-soft">{label}</span>}
          <span className="font-mono text-xs font-bold text-ink-muted">{safe}%</span>
        </div>
      )}
      <div className="h-2 overflow-hidden rounded-full bg-elevated" role="progressbar" aria-valuenow={safe} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full rounded-full transition-[width] duration-500 ease-out ${PROGRESS_TONES[tone]}`} style={{ width: `${safe}%` }} />
      </div>
    </div>
  );
}

export function Modal({ open, onClose, title, description, children, actions }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onMouseDown={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(event) => event.stopPropagation()}
        className="modal-in w-full max-w-md rounded-t-panel border border-line bg-surface p-5 shadow-lift sm:rounded-panel"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            {title && <h2 className="text-sm font-black text-ink">{title}</h2>}
            {description && <p className="mt-0.5 text-xs text-ink-muted">{description}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Fermer" className="rounded-control p-1 text-ink-muted transition hover:bg-elevated hover:text-ink focus-ring">
            <Icon name="close" size={18} />
          </button>
        </div>
        {children && <div className="mt-4 text-xs leading-relaxed text-ink-soft">{children}</div>}
        {actions && <div className="mt-5 flex justify-end gap-2">{actions}</div>}
      </div>
    </div>
  );
}
