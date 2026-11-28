import { useCallback, useState } from 'react';
import Icon from './icons.jsx';
import { ToastContext } from './toast.js';

/** Fournisseur de notifications discrètes, partagé par toute l'application. */
export default function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const showToast = useCallback((message, type = 'success') => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts(current => [...current, { id, message, type }]);
    window.setTimeout(() => {
      setToasts(current => current.filter(toast => toast.id !== id));
    }, 3500);
  }, []);

  return (
    <ToastContext.Provider value={showToast}>
      {children}
      <div className="pointer-events-none fixed bottom-24 right-4 z-[100] flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-2 md:bottom-6" role="status" aria-live="polite">
        {toasts.map(toast => (
          <div
            key={toast.id}
            className="toast-in pointer-events-auto flex items-start gap-2.5 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-xs font-bold text-slate-100 shadow-xl shadow-black/30"
          >
            <Icon
              name={toast.type === 'error' ? 'alert' : toast.type === 'info' ? 'info' : 'sparkles'}
              size={16}
              className={toast.type === 'error' ? 'text-red-400' : 'text-blue-400'}
            />
            <span className="flex-1 leading-relaxed">{toast.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
