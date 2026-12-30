import { normStr, parsePrice } from './formatters';

// ---- Price list parser (WhatsApp, Excel/TSV, CSV, plain text) ----

const UNAVAIL_RE = /^(?:indisponivel|sem estoque|em falta|faltando|esgotado|esgotada|nao temos|nao disponivel|nao trabalhamos|sem previsao|fora de linha|zerado|n\/d|s\/e|nd|-+|—+)\.?$/;
const PRICE_TOKEN_RE = /^(?:r\$\s*)?(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})|\d{1,3}(?:,\d{3})*\.\d{1,2}|\d+(?:[.,]\d{1,2})?)(?:\s*(?:\/|p\/|por|cada|a\s+)?(?:un|und|unid|pc|pç|pct|cx|sc|kg|g|m|m2|m²|m3|m³|lt|l|rl|br|par)\.?)?\.?$/i;
const QTY_TOKEN_RE = /^(\d+(?:[.,]\d+)?)\s*(un|und|unid|unidade|pc|pç|peca|pct|pacote|cx|caixa|sc|saco|kg|g|m|mt|m2|m²|m3|m³|lt|l|rl|rolo|br|barra|par|dz|fr|fd|gl|bd|lata)?\.?$/i;
const SKU_CODE_RE = /^[a-z]{0,3}\d{2,}$/i;
const HEADER_WORD_RE = /^(?:produto|item|descricao|desc|material|mercadoria|nome|codigo|cod|qtd|qtde|quant|quantidade|un|und|unid|unidade|preco|valor|vlr|unit|unitario|total|status|obs|observacao|disponibilidade|marca|ref|referencia)(?:\s*\(.*\))?$/;
const NOTE_PREFIX_RE = /^(?:oi|ola|bom dia|boa tarde|boa noite|segue|orcamento|cotacao|tabela|precos|valores|validade|valido|prazo|frete|entrega|pagamento|pix|cartao|boleto|cnpj|cpf|tel|telefone|whats|whatsapp|att|atenciosamente|obrigad[oa]|duvidas|qualquer coisa|obs|nota|atencao)\b/;

const parseSmartPriceToken = (rawCell) => {
  if (!rawCell) return null;
  const trimmed = String(rawCell).trim();
  if (!trimmed) return null;

  const m = trimmed.match(PRICE_TOKEN_RE);
  if (!m) return null;

  let numStr = m[1].trim();
  // BR thousands without cents: 1.200 -> 1200
  if (/^\d{1,3}(?:\.\d{3})+$/.test(numStr)) {
    numStr = numStr.replace(/\./g, '');
  } else if (/^\d{1,3}(?:,\d{3})+\.\d{1,2}$/.test(numStr)) {
    // US format: 1,234.56 -> 1234.56
    numStr = numStr.replace(/,/g, '');
  }

  return parsePrice(numStr);
};

const isUnavailableCell = (rawCell) => {
  const n = normStr(rawCell);
  if (!n) return false;
  return UNAVAIL_RE.test(n);
};

const looksLikeMoney = (rawCell) => {
  const s = String(rawCell || '').trim();
  return /r\$/i.test(s) || /[.,]\d{2}\b/.test(s);
};

const sanitizeLine = (raw) => {
  let line = String(raw || '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/[\u2013\u2014]/g, '-')
    .trim();

  if (!line) return '';

  // Remove WhatsApp timestamp prefix: [30/12/2026 14:00] Nome:
  line = line.replace(/^\[\d{1,2}\/\d{1,2}(?:\/\d{2,4})?,?\s*\d{1,2}:\d{2}(?::\d{2})?\]\s*[^:]+:\s*/, '');
  line = line.replace(/^>\s*/, '');

  // Unwrap WhatsApp inline markdown (run twice for nested *_bolditalic_*)
  for (let i = 0; i < 2; i++) {
    line = line.replace(/([*_~`])(\S(?:.*?\S)?)\1/g, '$2');
  }

  // Strip leading bullets / emoji markers
  line = line.replace(/^\s*(?:[-•●▪▸►→]|✅|❌|🔸|🔹|📌|📦)\s+/, '');
  // Strip list numbering like "1. ", "2) ", "#3 " (keep "10x20", "1/2")
  line = line.replace(/^\s*(?:\d{1,3}[.)\-]|#\d{1,3})\s+/, '');

  return line.trim();
};

const parseCells = (cells) => {
  const cleaned = cells.map((c) => String(c || '').trim()).filter(Boolean);
  if (cleaned.length < 2) return null;

  if (cleaned.length === 2) {
    const [a, b] = cleaned;
    if (isUnavailableCell(b)) return { name: a, price: null, quantity: null, unit: null, status: 'unavailable' };
    const pb = parseSmartPriceToken(b);
    if (pb !== null) return { name: a, price: pb, quantity: null, unit: null, status: 'available' };
    const pa = parseSmartPriceToken(a);
    if (pa !== null && !SKU_CODE_RE.test(b)) return { name: b, price: pa, quantity: null, unit: null, status: 'available' };
    return null;
  }

  if (cleaned.length === 3) {
    const [a, b, c] = cleaned;
    // [code, name, price/status]
    if (SKU_CODE_RE.test(a) && !SKU_CODE_RE.test(b)) {
      if (isUnavailableCell(c)) return { name: b, price: null, quantity: null, unit: null, status: 'unavailable' };
      const pc = parseSmartPriceToken(c);
      if (pc !== null) return { name: b, price: pc, quantity: null, unit: null, status: 'available' };
    }
    // [name, unitPrice, totalPrice]
    if (looksLikeMoney(b) && looksLikeMoney(c)) {
      const pb = parseSmartPriceToken(b);
      if (pb !== null) return { name: a, price: pb, quantity: null, unit: null, status: 'available' };
    }
    // [name, qty, price/status]
    const qb = b.match(QTY_TOKEN_RE);
    if (qb) {
      const qty = parseFloat(qb[1].replace(',', '.'));
      if (isUnavailableCell(c)) {
        return { name: a, price: null, quantity: Number.isFinite(qty) && qty > 0 ? qty : null, unit: qb[2] || null, status: 'unavailable' };
      }
      const pc = parseSmartPriceToken(c);
      if (pc !== null) {
        return { name: a, price: pc, quantity: Number.isFinite(qty) && qty > 0 ? qty : null, unit: qb[2] || null, status: 'available' };
      }
    }
    // [name, qty/unit, unavailable] fallback
    if (isUnavailableCell(c)) return { name: a, price: null, quantity: null, unit: null, status: 'unavailable' };
    const pc = parseSmartPriceToken(c);
    if (pc !== null) return { name: a, price: pc, quantity: null, unit: null, status: 'available' };
    return null;
  }

  // 4+ cells: find price/status from the right
  let priceIdx = -1;
  let parsed = null;
  for (let i = cleaned.length - 1; i >= 1; i--) {
    if (isUnavailableCell(cleaned[i])) {
      priceIdx = i;
      parsed = { price: null, status: 'unavailable' };
      break;
    }
    const p = parseSmartPriceToken(cleaned[i]);
    if (p !== null) {
      // Prefer unitPrice if immediately left cell also looks like money
      if (i >= 2 && looksLikeMoney(cleaned[i]) && looksLikeMoney(cleaned[i - 1])) {
        const prevP = parseSmartPriceToken(cleaned[i - 1]);
        if (prevP !== null) {
          priceIdx = i - 1;
          parsed = { price: prevP, status: 'available' };
          break;
        }
      }
      priceIdx = i;
      parsed = { price: p, status: 'available' };
      break;
    }
  }
  if (!parsed || priceIdx < 1) return null;

  let quantity = null;
  let unit = null;
  if (priceIdx >= 2) {
    const qm = cleaned[priceIdx - 1].match(QTY_TOKEN_RE);
    if (qm) {
      const q = parseFloat(qm[1].replace(',', '.'));
      if (Number.isFinite(q) && q > 0) {
        quantity = q;
        unit = qm[2] || null;
      }
    }
  }

  const nameCell = cleaned.find((cell, idx) => idx < priceIdx && !SKU_CODE_RE.test(cell)) || cleaned[0];
  return { name: nameCell, price: parsed.price, quantity, unit, status: parsed.status };
};

export const parsePriceList = (rawText) => {
  const lines = String(rawText || '').split(/\r?\n/);
  const items = [];
  const ignored = [];

  lines.forEach((raw, idx) => {
    const lineNumber = idx + 1;
    const line = sanitizeLine(raw);

    if (!line) {
      ignored.push({ lineNumber, raw, reason: 'empty' });
      return;
    }

    if (/^[\s\-_=*~|.:;]+$/.test(line)) {
      ignored.push({ lineNumber, raw, reason: 'separator' });
      return;
    }

    // Header check for multi-column lines
    const headerParts = line.split(/[\t;|]+/).map((p) => normStr(p)).filter(Boolean);
    if (headerParts.length >= 2 && headerParts.every((p) => HEADER_WORD_RE.test(p))) {
      ignored.push({ lineNumber, raw, reason: 'header' });
      return;
    }

    // Single-line section title ending in colon
    if (/:\s*$/.test(line)) {
      ignored.push({ lineNumber, raw, reason: 'header' });
      return;
    }

    let result = null;

    // 1. Tab (Excel / Sheets)
    if (!result && line.includes('\t')) {
      result = parseCells(line.split(/\t+/));
    }

    // 2. Semicolon
    if (!result && line.includes(';')) {
      result = parseCells(line.split(/\s*;\s*/));
    }

    // 3. Pipe
    if (!result && line.includes('|')) {
      result = parseCells(line.split(/\s*\|\s*/));
    }

    // 4. Spaced dash " - " (preserves CP-II, 18-27)
    if (!result && /\s+-\s+/.test(line)) {
      result = parseCells(line.split(/\s+-\s+/));
    }

    // 5. Last colon ":" whose right side parses as price/status
    if (!result && line.includes(':')) {
      const lastColon = line.lastIndexOf(':');
      const left = line.slice(0, lastColon).trim();
      const right = line.slice(lastColon + 1).trim();
      if (left && right) {
        result = parseCells([left, right]);
      }
    }

    // 6. Free-text trailing fallback
    if (!result) {
      const parenStatus = line.match(/^(.*?)\s*\(([^()]+)\)\s*$/);
      if (parenStatus && isUnavailableCell(parenStatus[2])) {
        result = { name: parenStatus[1].trim(), price: null, quantity: null, unit: null, status: 'unavailable' };
      }
    }
    if (!result) {
      const trailingCurrency = line.match(/^(.*?)\s+(r\$\s*\d+(?:\.\d{3})*(?:,\d{1,2})?(?:\s*\/\s*\w+)?)\s*$/i);
      if (trailingCurrency) {
        const p = parseSmartPriceToken(trailingCurrency[2]);
        if (p !== null) {
          result = { name: trailingCurrency[1].trim(), price: p, quantity: null, unit: null, status: 'available' };
        }
      }
    }
    if (!result) {
      // Must include comma or 2-decimal dot so "Tubo PVC 50" is NOT mistaken for price 50
      const trailingDecimal = line.match(/^(.*?)\s+(\d{1,3}(?:\.\d{3})*,\d{1,2}|\d+,\d{1,2}|\d+\.\d{2})\s*$/);
      if (trailingDecimal) {
        const p = parseSmartPriceToken(trailingDecimal[2]);
        if (p !== null) {
          result = { name: trailingDecimal[1].trim(), price: p, quantity: null, unit: null, status: 'available' };
        }
      }
    }

    if (result && result.name && result.name.trim().length >= 2) {
      items.push({
        lineNumber,
        raw,
        name: result.name.trim(),
        price: result.price,
        quantity: result.quantity,
        unit: result.unit,
        status: result.status
      });
      return;
    }

    const n = normStr(line);
    if (NOTE_PREFIX_RE.test(n) || /[?!]$/.test(line)) {
      ignored.push({ lineNumber, raw, reason: 'note' });
    } else {
      ignored.push({ lineNumber, raw, reason: 'no_price_or_status' });
    }
  });

  return { items, ignored };
};

// ---- Fuzzy product matcher (with strict spec/dimension guards) ----

const STOP_WORDS = new Set([
  'de', 'do', 'da', 'dos', 'das', 'e', 'em', 'na', 'no', 'com', 'sem',
  'para', 'pra', 'por', 'tipo', 'ref', 'cod', 'un', 'und', 'unid', 'unidade',
  'unidades', 'pc', 'pcs', 'peca', 'pecas'
]);

const ABBR_MAP = {
  paraf: 'parafuso',
  pf: 'parafuso',
  bch: 'bucha',
  dobr: 'dobradica',
  rej: 'rejunte',
  ciment: 'cimento',
  argam: 'argamassa',
  pct: 'pacote',
  cx: 'caixa',
  gl: 'galao',
  bd: 'balde',
  rol: 'rolo',
  tub: 'tubo',
  tab: 'tabua',
  mad: 'madeira',
  comp: 'compensado',
  ext: 'externa',
  int: 'interna',
  bco: 'branco',
  br: 'branco',
  pto: 'preto',
  pt: 'preto'
};

const UNIT_CANON = {
  gr: 'g', g: 'g', grama: 'g', gramas: 'g',
  kg: 'kg', kgs: 'kg', kilo: 'kg', kilos: 'kg', quilo: 'kg', quilos: 'kg',
  ml: 'ml', mls: 'ml',
  l: 'l', lt: 'l', lts: 'l', litro: 'l', litros: 'l',
  mm: 'mm', mili: 'mm',
  cm: 'cm',
  m: 'm', mt: 'm', mts: 'm', metro: 'm', metros: 'm',
  pol: 'pol'
};

const normalizeSpecValue = (tok) => {
  const m = tok.match(/^(\d+(?:\.\d+)?)([a-z]*)$/);
  if (!m) return tok;
  const num = parseFloat(m[1]);
  const canonUnit = m[2] ? (UNIT_CANON[m[2]] || m[2]) : '';
  return Number.isFinite(num) ? `${num}${canonUnit}` : tok;
};

const extractFeatures = (rawName) => {
  let s = normStr(rawName);
  if (!s) return { fullNorm: '', specTokens: [], wordTokens: [] };

  s = s.replace(/(\d+),(\d+)/g, '$1.$2');
  s = s.replace(/(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)/g, '$1x$2');
  // Canonicalize attached or spaced units: "500mt" -> "500m", "50 g" -> "50g", "1,6mm" -> "1.6mm"
  s = s.replace(
    /(\d+(?:\.\d+)?)\s*(gr|g|gramas?|kg|kgs|kilos?|quilos?|ml|mls|lts?|litros?|l|mm|cm|mts?|metros?|m|pol)\b/g,
    (_, num, unit) => `${num}${UNIT_CANON[unit] || unit}`
  );
  s = s.replace(/[^a-z0-9./x\s]/g, ' ').replace(/\s+/g, ' ').trim();

  const rawTokens = s.split(' ').filter(Boolean);
  const specTokens = [];
  const wordTokens = [];

  for (const tok of rawTokens) {
    if (STOP_WORDS.has(tok)) continue;
    if (/\d/.test(tok)) {
      specTokens.push(normalizeSpecValue(tok));
    } else {
      const canon = ABBR_MAP[tok] || tok;
      if (canon.length >= 2) wordTokens.push(canon);
    }
  }

  return {
    fullNorm: [...wordTokens, ...specTokens].join(' '),
    specTokens: Array.from(new Set(specTokens)),
    wordTokens
  };
};

const parseSpecUnit = (tok) => {
  const m = tok.match(/^(\d+(?:\.\d+)?)([a-z]*)$/);
  if (!m) return null;
  return { val: parseFloat(m[1]), unit: m[2] || '' };
};

const editDistance = (a, b) => {
  if (a === b) return 0;
  const al = a.length;
  const bl = b.length;
  if (!al) return bl;
  if (!bl) return al;
  const prev = Array.from({ length: bl + 1 }, (_, i) => i);
  for (let i = 1; i <= al; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= bl; j++) {
      const tmp = prev[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + cost);
      diag = tmp;
    }
  }
  return prev[bl];
};

const tokSim = (a, b) => {
  if (a === b) return 1;
  const minLen = Math.min(a.length, b.length);
  const maxLen = Math.max(a.length, b.length);
  if (minLen >= 4 && (a.startsWith(b) || b.startsWith(a))) return 0.88;
  return 1 - editDistance(a, b) / maxLen;
};

const scoreFeatures = (q, c) => {
  if (!q.fullNorm || !c.fullNorm) return 0;
  if (q.fullNorm === c.fullNorm) return 1.0;

  const qSpecSet = new Set(q.specTokens);
  const cSpecSet = new Set(c.specTokens);

  // Hard spec/dimension conflict guard (50g vs 100g -> 0!)
  let specScore = 0.85;
  let capScore = 1.0;
  if (q.specTokens.length > 0 && c.specTokens.length > 0) {
    const overlap = q.specTokens.filter((t) => cSpecSet.has(t));
    if (overlap.length === 0) return 0;

    for (const qt of q.specTokens) {
      const qp = parseSpecUnit(qt);
      if (!qp) continue;
      for (const ct of c.specTokens) {
        const cp = parseSpecUnit(ct);
        if (!cp) continue;
        if (qp.unit === cp.unit && qp.val !== cp.val) return 0;
      }
    }

    const sameSet = qSpecSet.size === cSpecSet.size && overlap.length === qSpecSet.size;
    // Allow shortage item's specs to be a clean subset of supplier's specs
    // (e.g. "ARAME FARPADO 500MT" matched by "ARAME GERDAU FARPADO GIR 500MT 1,6MM")
    const candidateSpecsContainedInQuery = Array.from(cSpecSet).every((t) => qSpecSet.has(t));
    specScore = sameSet ? 1.0 : (candidateSpecsContainedInQuery ? 0.9 : 0.45);
    if (!sameSet && !candidateSpecsContainedInQuery) capScore = 0.78;
  } else if (q.specTokens.length > 0 || c.specTokens.length > 0) {
    specScore = 0.55;
    capScore = 0.78;
  }

  // Exact word set + spec set match (order-invariant)
  const qWordKey = Array.from(new Set(q.wordTokens)).sort().join(' ');
  const cWordKey = Array.from(new Set(c.wordTokens)).sort().join(' ');
  if (qWordKey && qWordKey === cWordKey && specScore === 1.0) return 0.98;

  if (q.wordTokens.length === 0 || c.wordTokens.length === 0) return 0;

  let qSum = 0;
  let qHits = 0;
  for (const qw of q.wordTokens) {
    let best = 0;
    for (const cw of c.wordTokens) {
      const sim = tokSim(qw, cw);
      if (sim > best) best = sim;
    }
    qSum += best;
    if (best >= 0.78) qHits++;
  }
  if (qHits === 0) return 0;

  let cSum = 0;
  let cHits = 0;
  for (const cw of c.wordTokens) {
    let best = 0;
    for (const qw of q.wordTokens) {
      const sim = tokSim(cw, qw);
      if (sim > best) best = sim;
    }
    cSum += best;
    if (best >= 0.78) cHits++;
  }

  const recall = qSum / q.wordTokens.length;
  const precision = cSum / c.wordTokens.length;
  const allCandidateWordsPresent = cHits === c.wordTokens.length;
  const f1 = recall + precision > 0 ? (2 * recall * precision) / (recall + precision) : 0;
  const jaccard = qHits / Math.max(q.wordTokens.length, c.wordTokens.length);
  let wordScore = 0.65 * f1 + 0.35 * jaccard;

  // Boost when ALL descriptive words from the shortage item exist in the supplier line
  // (handles supplier adding brand/model like GERDAU, CELITE, PIANOX, GIR, etc.)
  if (allCandidateWordsPresent && c.wordTokens.length >= 2) {
    wordScore = Math.max(wordScore, 0.88);
  }

  let score =
    q.specTokens.length > 0 && c.specTokens.length > 0
      ? 0.65 * wordScore + 0.35 * specScore
      : wordScore;

  // Head-noun bonus/penalty (Portuguese names lead with product type)
  const firstSim = tokSim(q.wordTokens[0], c.wordTokens[0]);
  if (firstSim >= 0.8) {
    score = Math.min(0.97, score + 0.05);
  } else if (firstSim < 0.5) {
    const appearsElsewhere = c.wordTokens.some((cw) => tokSim(q.wordTokens[0], cw) >= 0.8);
    if (!appearsElsewhere) score -= 0.12;
  }

  return Math.max(0, Math.min(capScore, score));
};

export const matchParsedItemsToRows = (parsedItems = [], rows = []) => {
  const rowFeatures = rows.map((row) => ({
    row,
    features: extractFeatures(row.produto_nome || row.nome || '')
  }));

  const pairs = [];
  const topScoresByLine = new Map();

  parsedItems.forEach((item, lineIdx) => {
    const qf = extractFeatures(item.name);
    const candidates = [];
    rowFeatures.forEach(({ row, features }, rowIdx) => {
      const score = scoreFeatures(qf, features);
      if (score >= 0.62) {
        candidates.push({ rowIdx, row, score });
        pairs.push({ lineIdx, rowIdx, row, score });
      }
    });
    candidates.sort((a, b) => b.score - a.score);
    topScoresByLine.set(lineIdx, candidates);
  });

  // Greedy 1-to-1 global assignment sorted by highest score
  pairs.sort((a, b) => b.score - a.score);
  const usedLines = new Set();
  const usedRows = new Set();
  const assignments = new Map();

  for (const p of pairs) {
    if (usedLines.has(p.lineIdx) || usedRows.has(p.rowIdx)) continue;
    const cands = topScoresByLine.get(p.lineIdx) || [];
    const secondBest = cands.find((c) => c.rowIdx !== p.rowIdx)?.score || 0;
    const marginOk = p.score - secondBest >= 0.06;
    const tier = p.score >= 0.82 && marginOk ? 'auto' : 'review';
    assignments.set(p.lineIdx, { row: p.row, score: p.score, tier });
    usedLines.add(p.lineIdx);
    usedRows.add(p.rowIdx);
  }

  return parsedItems.map((item, lineIdx) => {
    const assigned = assignments.get(lineIdx);
    if (assigned) {
      return {
        ...item,
        matchTier: assigned.tier, // 'auto' | 'review'
        matchedRow: assigned.row,
        matchScore: assigned.score
      };
    }
    return {
      ...item,
      matchTier: 'unmatched',
      matchedRow: null,
      matchScore: 0
    };
  });
};
