import { useEffect, useState } from 'react';

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} o`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} Ko`;
  return `${(n / (1024 * 1024)).toFixed(1)} Mo`;
}

export default function DownloadProgress() {
  const [items, setItems] = useState([]);

  useEffect(() => {
    const onProgress = (e) => {
      const d = e.detail || {};
      if (!d.id) return;
      setItems((prev) => {
        const next = [...prev];
        const idx = next.findIndex((x) => x.id === d.id);
        const item = {
          id: d.id,
          name: d.name || 'Téléchargement',
          loaded: Number(d.loaded) || 0,
          total: Number(d.total) || 0,
          status: d.status || 'progress',
          error: d.error || '',
          updatedAt: Date.now(),
        };
        if (idx >= 0) next[idx] = { ...next[idx], ...item };
        else next.push(item);
        return next.slice(-4);
      });
    };
    window.addEventListener('qcm:download-progress', onProgress);
    return () => window.removeEventListener('qcm:download-progress', onProgress);
  }, []);

  useEffect(() => {
    const t = setInterval(() => {
      setItems((prev) => prev.filter((i) => !(i.status === 'done' && Date.now() - i.updatedAt > 4500) && !(i.status === 'error' && Date.now() - i.updatedAt > 7000)));
    }, 1000);
    return () => clearInterval(t);
  }, []);

  if (!items.length) return null;

  return (
    <div className="fixed bottom-4 right-4 z-[200] w-[min(92vw,360px)] space-y-2">
      {items.map((item) => {
        const pct = item.total > 0 ? Math.min(100, Math.round((item.loaded / item.total) * 100)) : null;
        const done = item.status === 'done';
        const error = item.status === 'error';
        return (
          <div key={item.id} className="bg-slate-900/95 border border-slate-700 rounded-2xl shadow-2xl p-3 backdrop-blur">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-black text-white truncate">{item.name}</p>
                <p className={`text-[10px] mt-0.5 ${error ? 'text-red-400' : done ? 'text-emerald-400' : 'text-slate-400'}`}>
                  {error ? (item.error || 'Échec du téléchargement')
                    : done ? 'Téléchargement terminé'
                    : pct !== null ? `${pct}% • ${formatBytes(item.loaded)} / ${formatBytes(item.total)}`
                    : `${formatBytes(item.loaded)} téléchargés`}
                </p>
              </div>
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${error ? 'bg-red-500/15 text-red-300' : done ? 'bg-emerald-500/15 text-emerald-300' : 'bg-blue-500/15 text-blue-300'}`}>
                {error ? 'Erreur' : done ? 'Terminé' : 'En cours'}
              </span>
            </div>
            <div className="mt-2 h-1.5 bg-slate-800 rounded-full overflow-hidden">
              {pct !== null ? (
                <div className={`h-full transition-all duration-200 ${error ? 'bg-red-500' : done ? 'bg-emerald-500' : 'bg-blue-500'}`} style={{ width: `${pct}%` }} />
              ) : (
                <div className={`h-full w-1/3 ${error ? 'bg-red-500' : done ? 'bg-emerald-500' : 'bg-blue-500 animate-pulse'}`} />
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
