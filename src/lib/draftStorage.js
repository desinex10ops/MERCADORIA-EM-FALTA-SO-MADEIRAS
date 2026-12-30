// Non-destructive localStorage draft storage helpers

export const loadDraft = (key) => {
  if (!key) return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) return null;
    return parsed;
  } catch {
    return null;
  }
};

export const saveDraft = (key, data) => {
  if (!key || !data || typeof data !== 'object') return { ok: false, error: 'invalid_args' };
  try {
    const payload = {
      ...data,
      version: 1,
      updatedAt: new Date().toISOString()
    };
    localStorage.setItem(key, JSON.stringify(payload));
    return { ok: true, updatedAt: payload.updatedAt, error: null };
  } catch (err) {
    console.warn('saveDraft warning:', err);
    return { ok: false, updatedAt: null, error: err };
  }
};

export const clearDraft = (key) => {
  if (!key) return { ok: false };
  try {
    localStorage.removeItem(key);
    return { ok: true };
  } catch {
    return { ok: false };
  }
};

export const hasMeaningfulDraft = (data, ignoreKeys = ['version', 'updatedAt']) => {
  if (!data || typeof data !== 'object') return false;
  const ignore = new Set(ignoreKeys);

  for (const [k, v] of Object.entries(data)) {
    if (ignore.has(k)) continue;
    if (v === null || v === undefined || v === false || v === '') continue;
    if (typeof v === 'string' && v.trim() === '') continue;
    if (Array.isArray(v) && v.length === 0) continue;
    if (typeof v === 'object' && !Array.isArray(v)) {
      const hasNonEmptyEntry = Object.values(v).some(
        (val) => val !== null && val !== undefined && val !== false && String(val).trim() !== ''
      );
      if (!hasNonEmptyEntry) continue;
    }
    return true;
  }
  return false;
};

export const formatDraftTime = (isoString) => {
  if (!isoString) return '';
  try {
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return '';
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${dd}/${mm} às ${hh}:${min}`;
  } catch {
    return '';
  }
};
