export const formatBRL = (value) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value) || 0);

export const toCents = (value) => Math.round((Number(value) || 0) * 100);

export const fromCents = (cents) => (Number(cents) || 0) / 100;

export const parsePrice = (raw) => {
  if (raw === null || raw === undefined) return null;
  let str = String(raw).replace(/r\$/gi, '').replace(/\s+/g, '').trim();
  if (!str) return null;

  const hasDot = str.includes('.');
  const hasComma = str.includes(',');

  if (hasDot && hasComma) {
    str = str.replace(/\./g, '').replace(',', '.');
  } else if (hasComma) {
    str = str.replace(',', '.');
  }

  const num = Number(str);
  if (!Number.isFinite(num) || num <= 0) return null;
  return num;
};

export const buildWhatsAppUrl = (phone, text) => {
  let digits = String(phone || '').replace(/\D/g, '').replace(/^0+/, '');
  if (digits.length === 10 || digits.length === 11) {
    digits = `55${digits}`;
  }
  const encodedText = encodeURIComponent(text || '');
  if (digits.length < 10) {
    return `https://api.whatsapp.com/send?text=${encodedText}`;
  }
  return `https://api.whatsapp.com/send?phone=${digits}&text=${encodedText}`;
};

export const normStr = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

export const safeJsonParse = (str, fallback = null, requireArray = false) => {
  if (str === null || str === undefined || str === '') return fallback;
  try {
    const parsed = JSON.parse(str);
    if (requireArray && !Array.isArray(parsed)) return fallback;
    return parsed === null || parsed === undefined ? fallback : parsed;
  } catch {
    return fallback;
  }
};

export const smartSearch = (text, query) => {
  const trimmed = String(query || '').trim();
  if (!trimmed) return true;

  const normalizedText = normStr(text);
  const normalizedQuery = normStr(trimmed);
  if (!normalizedQuery) return true;

  const escaped = normalizedQuery
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/%/g, '.*');

  const regex = new RegExp(escaped, 'i');
  return regex.test(normalizedText);
};
