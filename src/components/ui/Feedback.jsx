import { Link } from 'react-router-dom';
import Icon from './icons.jsx';

/** Bloc de chargement neutre, utilisable dans toutes les grilles. */
export function Skeleton({ className = '' }) {
  return <div className={`shimmer rounded-lg bg-slate-800/70 ${className}`} aria-hidden="true" />;
}

/** État vide explicite : icône, message et action optionnelle. */
export function EmptyState({ icon = 'document', title, description, action }) {
  return (
    <div className="rise-in flex flex-col items-center justify-center rounded-2xl border border-slate-700/60 bg-slate-800/40 px-6 py-10 text-center">
      <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-slate-400">
        <Icon name={icon} size={20} />
      </span>
      <h3 className="text-sm font-black text-white">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-400">{description}</p>}
      {action && (
        <Link
          to={action.to}
          className="mt-4 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-md shadow-blue-600/25 transition hover:bg-blue-500"
        >
          {action.label}
          <Icon name="arrow-right" size={14} />
        </Link>
      )}
    </div>
  );
}

/** Fil d'Ariane léger pour les pages de détail. */
export function Breadcrumbs({ items }) {
  return (
    <nav aria-label="Fil d'Ariane" className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-slate-400">
      {items.map((item, index) => (
        <span key={`${item.label}-${index}`} className="flex items-center gap-1.5">
          {index > 0 && <Icon name="arrow-right" size={12} className="text-slate-600" />}
          {item.to ? (
            <Link to={item.to} className="transition hover:text-white">{item.label}</Link>
          ) : (
            <span className="text-slate-200">{item.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}
