const KEY = 'qcm_favorites_v1';

function read() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function write(data) {
  localStorage.setItem(KEY, JSON.stringify(data));
  window.dispatchEvent(new Event('qcm:favorites-changed'));
}

export function getFavorites() {
  return read();
}

export function isFavorite(type, id) {
  const data = read();
  return Boolean(data?.[type]?.[String(id)]);
}

export function toggleFavorite(type, id, meta = {}) {
  const data = read();
  const bucket = { ...(data[type] || {}) };
  const key = String(id);
  if (bucket[key]) delete bucket[key];
  else bucket[key] = { id: key, ...meta, savedAt: new Date().toISOString() };
  data[type] = bucket;
  write(data);
  return Boolean(bucket[key]);
}
