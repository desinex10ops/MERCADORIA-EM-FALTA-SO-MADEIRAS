import { correctSpellingAndUppercase } from './spellChecker';

/**
 * Parses numeric values from NF-e XML or user input, supporting Brazilian
 * decimal commas (e.g. "1.234,56", "12,50") and standard dot decimals.
 * @param {string|number|null|undefined} str - Raw numeric string.
 * @param {number} [fallback=0] - Value returned when parsing fails.
 * @returns {number}
 */
export function parseXmlNumber(str, fallback = 0) {
  if (str === null || str === undefined) return fallback;
  if (typeof str === 'number') return Number.isFinite(str) ? str : fallback;

  const trimmed = String(str).trim();
  if (!trimmed) return fallback;

  const hasComma = trimmed.includes(',');
  const hasDot = trimmed.includes('.');
  let normalized = trimmed;

  if (hasComma && hasDot) {
    // Whichever separator appears last is the decimal separator.
    if (trimmed.lastIndexOf(',') > trimmed.lastIndexOf('.')) {
      normalized = trimmed.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = trimmed.replace(/,/g, '');
    }
  } else if (hasComma) {
    normalized = trimmed.replace(',', '.');
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * Namespace-agnostic helpers for NF-e XML elements (handles <nfe:tag> and <tag>).
 */
function findFirst(root, tagName) {
  if (!root || typeof root.getElementsByTagNameNS !== 'function') return null;
  const nodes = root.getElementsByTagNameNS('*', tagName);
  return nodes && nodes.length > 0 ? nodes[0] : null;
}

function findAll(root, tagName) {
  if (!root || typeof root.getElementsByTagNameNS !== 'function') return [];
  return Array.from(root.getElementsByTagNameNS('*', tagName));
}

function findChild(parent, tagName) {
  if (!parent || !parent.childNodes) return null;
  for (let i = 0; i < parent.childNodes.length; i++) {
    const node = parent.childNodes[i];
    if (node.nodeType === 1 && node.localName === tagName) {
      return node;
    }
  }
  return null;
}

function getText(node) {
  return node && typeof node.textContent === 'string' ? node.textContent.trim() : '';
}

/**
 * Parses NF-e (DANFE) XML content and extracts structured invoice data and items.
 * @param {string} xmlString - Raw XML content of the NFe file.
 * @returns {object} Structured invoice object with emitente, nNF, items array, and total.
 */
export function parseNFeXml(xmlString) {
  try {
    if (typeof xmlString !== 'string' || !xmlString.trim()) {
      throw new Error('Arquivo XML vazio ou inválido.');
    }

    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(xmlString, 'text/xml');

    if (xmlDoc.getElementsByTagName('parsererror').length > 0) {
      throw new Error('Arquivo XML inválido ou corrompido.');
    }

    // Extract Emitente / Fornecedor (namespace-agnostic)
    const emitNode = findFirst(xmlDoc, 'emit');
    const emitNameNode = findChild(emitNode, 'xNome') || findChild(emitNode, 'xFant');
    const emitCnpjNode = findChild(emitNode, 'CNPJ');
    const fornecedorNome = getText(emitNameNode)
      ? getText(emitNameNode).toUpperCase()
      : 'FORNECEDOR DA NOTA';
    const cnpj = getText(emitCnpjNode);

    // Extract Note Info (namespace-agnostic)
    const ideNode = findFirst(xmlDoc, 'ide');
    const nNfNode = findChild(ideNode, 'nNF');
    const dhEmiNode = findChild(ideNode, 'dhEmi') || findChild(ideNode, 'dEmi');

    const totalNode = findFirst(xmlDoc, 'total');
    const icmsTotNode = findChild(totalNode, 'ICMSTot');
    const vNfNode = findChild(icmsTotNode, 'vNF');

    const infNFeNode = findFirst(xmlDoc, 'infNFe');
    let chaveAcesso = '';
    const idAttr = infNFeNode ? infNFeNode.getAttribute('Id') : '';
    if (idAttr) {
      chaveAcesso = idAttr.replace(/\D/g, '');
    }

    // Fall back to <chNFe> when infNFe/@Id is missing or incomplete
    if (chaveAcesso.length !== 44) {
      const chNfeFallback = getText(findFirst(xmlDoc, 'chNFe')).replace(/\D/g, '');
      if (chNfeFallback.length === 44) {
        chaveAcesso = chNfeFallback;
      } else {
        chaveAcesso = '';
      }
    }

    const numeroNota = getText(nNfNode) || 'N/A';
    const dataEmissao = getText(dhEmiNode) || new Date().toISOString();
    const valorTotalNota = parseXmlNumber(getText(vNfNode), 0);

    // Extract Product Items (<det>)
    const detNodes = findAll(xmlDoc, 'det');
    const items = [];

    detNodes.forEach((det, idx) => {
      const prodNode = findChild(det, 'prod');
      const cProdNode = findChild(prodNode, 'cProd');
      const xProdNode = findChild(prodNode, 'xProd');
      const qComNode = findChild(prodNode, 'qCom');
      const vUnComNode = findChild(prodNode, 'vUnCom');
      const vProdNode = findChild(prodNode, 'vProd');
      const uComNode = findChild(prodNode, 'uCom');

      const rawName = getText(xProdNode);
      if (rawName) {
        const produtoNome = correctSpellingAndUppercase(rawName);
        const qtd = parseXmlNumber(getText(qComNode), 1);
        const valorUnitario = parseXmlNumber(getText(vUnComNode), 0);
        const valorTotal = vProdNode
          ? parseXmlNumber(getText(vProdNode), qtd * valorUnitario)
          : qtd * valorUnitario;
        const unidade = getText(uComNode).toUpperCase() || 'UN';

        items.push({
          id: `nfe_item_${idx + 1}`,
          codigo_produto: getText(cProdNode) || `ITEM_${idx + 1}`,
          produto_nome: produtoNome,
          quantidade: qtd,
          unidade: unidade,
          valor_unitario: valorUnitario,
          valor_total: valorTotal,
          fornecedor: fornecedorNome
        });
      }
    });

    return {
      success: true,
      fornecedor: fornecedorNome,
      cnpj: cnpj,
      numeroNota: numeroNota,
      chaveAcesso: chaveAcesso,
      dataEmissao: dataEmissao,
      valorTotalNota: valorTotalNota,
      items: items
    };
  } catch (err) {
    return {
      success: false,
      message: err.message || 'Erro ao ler o arquivo XML da Nota Fiscal.'
    };
  }
}

/**
 * Fetches DANFE XML data by 44-digit Chave de Acesso via Meu DANFE v2 API.
 * Returns { success: false, offline: true, error } if the API is unreachable or returns no valid XML.
 * @param {string} chaveAcesso - 44-digit NFe Access Key
 * @param {object} [options]
 * @param {number} [options.timeoutMs=8000] - Request timeout in milliseconds
 * @returns {Promise<object>} Structured invoice data object or offline failure result
 */
export async function fetchNFeByChave(chaveAcesso, { timeoutMs = 8000 } = {}) {
  const cleanChave = (chaveAcesso || '').replace(/\D/g, '');
  if (cleanChave.length !== 44) {
    throw new Error('A Chave de Acesso do DANFE deve conter exatamente 44 dígitos numéricos.');
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    // Passo 1: Adicionar NF-e pela Chave de Acesso no Meu DANFE
    await fetch(`https://api.meudanfe.com.br/v2/fd/add/${cleanChave}`, {
      method: 'PUT',
      signal: controller.signal
    }).catch(() => {});

    // Passo 2: Baixar XML completo da NF-e
    const res = await fetch(`https://api.meudanfe.com.br/v2/fd/get/xml/${cleanChave}`, {
      signal: controller.signal
    });

    if (res.ok) {
      const xmlText = await res.text();
      if (xmlText && xmlText.trim()) {
        const parsed = parseNFeXml(xmlText);
        if (parsed.success && parsed.items.length > 0) {
          return parsed;
        }
      }
    }

    return {
      success: false,
      offline: true,
      error: 'A API não retornou um XML válido para esta Chave de Acesso.'
    };
  } catch (err) {
    const isTimeout = err && err.name === 'AbortError';
    return {
      success: false,
      offline: true,
      error: isTimeout
        ? 'Tempo limite excedido ao consultar a API do DANFE.'
        : 'Não foi possível consultar a API do DANFE no momento.'
    };
  } finally {
    clearTimeout(timeoutId);
  }
}
