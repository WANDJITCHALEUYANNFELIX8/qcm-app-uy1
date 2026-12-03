function emit(detail) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('qcm:download-progress', { detail }));
  }
}

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename || 'telechargement';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function downloadFileWithProgress(url, { headers = {}, filename = 'telechargement', id = '' } = {}) {
  const downloadId = id || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const name = filename || 'telechargement';
  emit({ id: downloadId, name, loaded: 0, total: 0, status: 'start' });

  try {
    const res = await fetch(url, { headers });
    if (!res.ok) {
      let message = `Erreur ${res.status}`;
      try {
        const data = await res.json();
        if (data?.error) message = data.error;
      } catch { /* ignore */ }
      throw new Error(message);
    }

    const total = Number(res.headers.get('content-length')) || 0;
    const disposition = res.headers.get('content-disposition') || '';
    const match = disposition.match(/filename\*=UTF-8''([^;]+)|filename="?([^";]+)"?/i);
    const resolvedName = filename || decodeURIComponent(match?.[1] || match?.[2] || 'telechargement');

    if (!res.body || !res.body.getReader) {
      const blob = await res.blob();
      emit({ id: downloadId, name: resolvedName, loaded: blob.size, total: blob.size, status: 'progress' });
      saveBlob(blob, resolvedName);
      emit({ id: downloadId, name: resolvedName, loaded: blob.size, total: blob.size, status: 'done' });
      return { name: resolvedName, size: blob.size };
    }

    const reader = res.body.getReader();
    const chunks = [];
    let loaded = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loaded += value.length;
        emit({ id: downloadId, name: resolvedName, loaded, total, status: 'progress' });
      }
    }

    const blob = new Blob(chunks, { type: res.headers.get('content-type') || 'application/octet-stream' });
    saveBlob(blob, resolvedName);
    emit({ id: downloadId, name: resolvedName, loaded, total: total || loaded, status: 'done' });
    return { name: resolvedName, size: blob.size };
  } catch (err) {
    emit({ id: downloadId, name, loaded: 0, total: 0, status: 'error', error: err?.message || 'Téléchargement impossible' });
    throw err;
  }
}
