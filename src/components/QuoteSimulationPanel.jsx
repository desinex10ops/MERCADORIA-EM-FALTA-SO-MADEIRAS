import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calculator,
  Printer,
  MessageCircle,
  RotateCcw,
  Sparkles,
  TrendingDown,
  CheckCircle2,
  Package,
  Phone,
  AlertCircle,
  ShoppingCart,
} from 'lucide-react';

const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

const formatCurrency = (value) => {
  const num = Number(value);
  return brlFormatter.format(Number.isFinite(num) ? num : 0);
};

const normStr = (val) =>
  String(val || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const getItemKey = (item, fallbackIdx = 0) => {
  if (item?.id !== undefined && item?.id !== null && String(item.id).trim() !== '') {
    return `id:${String(item.id)}`;
  }
  const normalizedName = normStr(item?.produto_nome);
  return normalizedName ? `name:${normalizedName}` : `idx:${fallbackIdx}`;
};

const sanitizeQty = (val) => {
  const num = parseInt(val, 10);
  return Number.isFinite(num) && num > 0 ? num : 0;
};

const formatPrintDateTime = (date = new Date()) => {
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} às ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
};

const buildWhatsAppUrl = (phone, text) => {
  const digits = String(phone || '').replace(/\D/g, '');
  const encoded = encodeURIComponent(text);
  if (!digits) {
    return `https://api.whatsapp.com/send?text=${encoded}`;
  }
  const normalizedPhone = digits.length === 10 || digits.length === 11 ? `55${digits}` : digits;
  return `https://api.whatsapp.com/send?phone=${normalizedPhone}&text=${encoded}`;
};

export default function QuoteSimulationPanel({
  items = [],
  supplierQuotes = [],
  supplierOverrides = {},
  storeName = 'Só Madeiras',
  onConfirmSupplierOrder,
}) {
  const [quantities, setQuantities] = useState(() => {
    const initial = {};
    items.forEach((item, idx) => {
      initial[getItemKey(item, idx)] = sanitizeQty(item.defaultQty);
    });
    return initial;
  });

  const [printTimestamp, setPrintTimestamp] = useState(() => formatPrintDateTime());

  // Ensure any newly introduced items get their defaultQty without overwriting user edits
  useEffect(() => {
    setQuantities((prev) => {
      let changed = false;
      const next = { ...prev };
      items.forEach((item, idx) => {
        const key = getItemKey(item, idx);
        if (!(key in next)) {
          next[key] = sanitizeQty(item.defaultQty);
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [items]);

  // Clean up printing class if component unmounts during print
  useEffect(() => {
    const handleAfterPrint = () => {
      document.body.classList.remove('printing-simulation');
    };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('afterprint', handleAfterPrint);
      document.body.classList.remove('printing-simulation');
    };
  }, []);

  // Build comparison rows for each product
  const evaluatedItems = useMemo(() => {
    return items.map((item, idx) => {
      const key = getItemKey(item, idx);
      const validOffers = [];

      supplierQuotes.forEach((quote) => {
        if (!quote || !Array.isArray(quote.items)) return;
        const matched = quote.items.find(
          (it) =>
            (it?.id && item?.id && String(it.id) === String(item.id)) ||
            normStr(it?.produto_nome) === normStr(item?.produto_nome)
        );
        if (!matched) return;
        const numericPrice = Number(matched.price);
        if (matched.indisponivel || !Number.isFinite(numericPrice) || numericPrice <= 0) return;

        validOffers.push({
          supplierName: quote.supplierName || 'Fornecedor',
          supplierPhone: quote.supplierPhone || '',
          supplierQuote: quote,
          quoteItem: matched,
          price: numericPrice,
        });
      });

      const hasQuote = validOffers.length > 0;
      let bestOffer = null;
      let maxPrice = 0;
      let isOverridden = false;

      if (hasQuote) {
        const sorted = [...validOffers].sort((a, b) => a.price - b.price);
        bestOffer = sorted[0];
        maxPrice = sorted[sorted.length - 1].price;

        const overrideName =
          supplierOverrides?.[item.produto_nome] ??
          supplierOverrides?.[normStr(item.produto_nome)];

        if (overrideName) {
          const overrideMatch = validOffers.find(
            (offer) => normStr(offer.supplierName) === normStr(overrideName)
          );
          if (overrideMatch) {
            bestOffer = overrideMatch;
            isOverridden = true;
          }
        }
      }

      const qty = sanitizeQty(quantities[key]);
      const bestPrice = bestOffer ? bestOffer.price : 0;
      const subtotal = hasQuote ? bestPrice * qty : 0;
      const maxSubtotal = hasQuote ? maxPrice * qty : 0;
      const itemSavings = hasQuote && maxPrice > bestPrice ? (maxPrice - bestPrice) * qty : 0;

      return {
        key,
        item,
        hasQuote,
        bestOffer,
        bestPrice,
        maxPrice,
        isOverridden,
        qty,
        subtotal,
        maxSubtotal,
        itemSavings,
        offerCount: validOffers.length,
      };
    });
  }, [items, supplierQuotes, supplierOverrides, quantities]);

  // Global simulation totals
  const summary = useMemo(() => {
    let totalOptimized = 0;
    let totalWorst = 0;
    let totalUnits = 0;
    let activeProductCount = 0;

    evaluatedItems.forEach((row) => {
      if (row.hasQuote && row.qty > 0) {
        totalOptimized += row.subtotal;
        totalWorst += row.maxSubtotal;
        totalUnits += row.qty;
        activeProductCount += 1;
      }
    });

    const totalSavings = Math.max(0, totalWorst - totalOptimized);
    const savingsPercent = totalWorst > 0 ? (totalSavings / totalWorst) * 100 : 0;

    return {
      totalOptimized,
      totalWorst,
      totalSavings,
      savingsPercent,
      totalUnits,
      activeProductCount,
    };
  }, [evaluatedItems]);

  // Group allocated products (qty > 0) by winning supplier
  const supplierOrders = useMemo(() => {
    const map = new Map();

    evaluatedItems.forEach((row) => {
      if (!row.hasQuote || row.qty <= 0 || !row.bestOffer) return;
      const supName = row.bestOffer.supplierName;
      if (!map.has(supName)) {
        map.set(supName, {
          supplierName: supName,
          supplierPhone: row.bestOffer.supplierPhone || '',
          supplierQuote: row.bestOffer.supplierQuote,
          items: [],
          totalValue: 0,
          totalUnits: 0,
        });
      }
      const group = map.get(supName);
      group.items.push({
        id: row.item.id,
        produto_nome: row.item.produto_nome,
        qty: row.qty,
        unitPrice: row.bestPrice,
        maxPrice: row.maxPrice,
        subtotal: row.subtotal,
        itemSavings: row.itemSavings,
        quoteItem: row.bestOffer.quoteItem,
      });
      group.totalValue += row.subtotal;
      group.totalUnits += row.qty;
    });

    return Array.from(map.values()).sort((a, b) => b.totalValue - a.totalValue);
  }, [evaluatedItems]);

  const activeSimulatedRows = useMemo(
    () => evaluatedItems.filter((row) => row.hasQuote && row.qty > 0),
    [evaluatedItems]
  );

  const handleQtyChange = (key, rawValue) => {
    if (rawValue === '') {
      setQuantities((prev) => ({ ...prev, [key]: 0 }));
      return;
    }
    const parsed = parseInt(rawValue, 10);
    setQuantities((prev) => ({
      ...prev,
      [key]: Number.isFinite(parsed) && parsed >= 0 ? parsed : 0,
    }));
  };

  const handleZeroAll = () => {
    const next = {};
    items.forEach((item, idx) => {
      next[getItemKey(item, idx)] = 0;
    });
    setQuantities(next);
  };

  const handleUseSuggested = () => {
    const next = {};
    items.forEach((item, idx) => {
      next[getItemKey(item, idx)] = sanitizeQty(item.defaultQty);
    });
    setQuantities(next);
  };

  const handlePrint = () => {
    setPrintTimestamp(formatPrintDateTime(new Date()));
    document.body.classList.add('printing-simulation');
    requestAnimationFrame(() => {
      try {
        window.print();
      } finally {
        setTimeout(() => {
          document.body.classList.remove('printing-simulation');
        }, 300);
      }
    });
  };

  const buildOrderWhatsAppMessage = (order) => {
    const lines = [
      `Olá! Gostaria de confirmar o pedido personalizado da *${storeName}*:`,
      '',
      ...order.items.map(
        (it) =>
          `• ${it.qty}x ${it.produto_nome} — ${formatCurrency(it.unitPrice)} (Subtotal: ${formatCurrency(
            it.subtotal
          )})`
      ),
      '',
      `*Total do Pedido: ${formatCurrency(order.totalValue)}*`,
      `(${order.items.length} ${order.items.length === 1 ? 'item' : 'itens'} / ${order.totalUnits} unid.)`,
    ];

    if (order.supplierQuote?.paymentTerms) {
      lines.push(`Cond. Pagamento: ${order.supplierQuote.paymentTerms}`);
    }
    if (order.supplierQuote?.deliveryDate) {
      lines.push(`Prazo/Entrega: ${order.supplierQuote.deliveryDate}`);
    }

    return lines.join('\n');
  };

  const quotedItemsCount = evaluatedItems.filter((r) => r.hasQuote).length;

  const printReportNode = (
    <div className="simulation-print-report" aria-hidden="true">
      <div className="spr-header">
        <div>
          <h1 className="spr-title">Relatório de Simulação — Compra Inteligente</h1>
          <p className="spr-subtitle">
            <strong>{storeName}</strong> &bull; Gerado em {printTimestamp}
          </p>
        </div>
        <div className="spr-badge">
          {summary.activeProductCount} {summary.activeProductCount === 1 ? 'item' : 'itens'} &bull;{' '}
          {summary.totalUnits} unid.
        </div>
      </div>

      {/* Big Highlighted Savings Summary Box */}
      <div className="spr-savings-box">
        <div className="spr-savings-main">
          <div className="spr-savings-label">ECONOMIA TOTAL DA SIMULAÇÃO</div>
          <div className="spr-savings-value">
            {formatCurrency(summary.totalSavings)}
            <span className="spr-savings-pct">
              ({summary.savingsPercent.toFixed(1).replace('.', ',')}% economizado)
            </span>
          </div>
        </div>
        <div className="spr-savings-metrics">
          <div>
            <div className="spr-metric-label">Total no Maior Preço</div>
            <div className="spr-metric-value spr-strike">
              {formatCurrency(summary.totalWorst)}
            </div>
          </div>
          <div>
            <div className="spr-metric-label">Total Otimizado</div>
            <div className="spr-metric-value spr-optimized">
              {formatCurrency(summary.totalOptimized)}
            </div>
          </div>
        </div>
      </div>

      {/* Simulated Products Table */}
      <div className="spr-section">
        <h2 className="spr-section-title">Itens Simulados</h2>
        {activeSimulatedRows.length === 0 ? (
          <p className="spr-empty">Nenhum produto com quantidade maior que zero.</p>
        ) : (
          <table className="spr-table">
            <thead>
              <tr>
                <th>Produto</th>
                <th className="spr-center">Qtd</th>
                <th>Melhor Fornecedor</th>
                <th className="spr-right">Preço Unit.</th>
                <th className="spr-right">Maior Preço</th>
                <th className="spr-right">Subtotal</th>
                <th className="spr-right">Economia</th>
              </tr>
            </thead>
            <tbody>
              {activeSimulatedRows.map((row) => (
                <tr key={row.key}>
                  <td>{row.item.produto_nome}</td>
                  <td className="spr-center">{row.qty}</td>
                  <td>{row.bestOffer?.supplierName}</td>
                  <td className="spr-right">{formatCurrency(row.bestPrice)}</td>
                  <td className="spr-right">
                    {row.maxPrice > row.bestPrice ? (
                      <span className="spr-strike">{formatCurrency(row.maxPrice)}</span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="spr-right">
                    <strong>{formatCurrency(row.subtotal)}</strong>
                  </td>
                  <td className="spr-right spr-green">
                    {row.itemSavings > 0 ? `+ ${formatCurrency(row.itemSavings)}` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Personalized Orders by Representative */}
      <div className="spr-section">
        <h2 className="spr-section-title">
          Pedidos Personalizados por Representante ({supplierOrders.length})
        </h2>
        {supplierOrders.length === 0 ? (
          <p className="spr-empty">Nenhum pedido gerado para esta simulação.</p>
        ) : (
          supplierOrders.map((order) => (
            <div key={order.supplierName} className="spr-supplier-card">
              <div className="spr-supplier-header">
                <div>
                  <div className="spr-supplier-name">{order.supplierName}</div>
                  {order.supplierPhone && (
                    <div className="spr-supplier-meta">Tel: {order.supplierPhone}</div>
                  )}
                  {(order.supplierQuote?.paymentTerms || order.supplierQuote?.deliveryDate) && (
                    <div className="spr-supplier-meta">
                      {order.supplierQuote?.paymentTerms
                        ? `Pagamento: ${order.supplierQuote.paymentTerms}`
                        : ''}
                      {order.supplierQuote?.paymentTerms && order.supplierQuote?.deliveryDate
                        ? ' • '
                        : ''}
                      {order.supplierQuote?.deliveryDate
                        ? `Entrega: ${order.supplierQuote.deliveryDate}`
                        : ''}
                    </div>
                  )}
                </div>
                <div className="spr-supplier-total">
                  <div className="spr-metric-label">Total do Pedido</div>
                  <div className="spr-supplier-total-val">
                    {formatCurrency(order.totalValue)}
                  </div>
                </div>
              </div>
              <table className="spr-table spr-table-compact">
                <thead>
                  <tr>
                    <th>Produto</th>
                    <th className="spr-center">Qtd</th>
                    <th className="spr-right">Preço Unit.</th>
                    <th className="spr-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody>
                  {order.items.map((it, i) => (
                    <tr key={`${order.supplierName}-${it.id || it.produto_nome}-${i}`}>
                      <td>{it.produto_nome}</td>
                      <td className="spr-center">{it.qty}</td>
                      <td className="spr-right">{formatCurrency(it.unitPrice)}</td>
                      <td className="spr-right">
                        <strong>{formatCurrency(it.subtotal)}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))
        )}
      </div>
    </div>
  );

  return (
    <>
      <section
        className="glass-panel no-print"
        style={{
          marginTop: '1.5rem',
          padding: '1.5rem',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--radius-md)',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
            marginBottom: '1.25rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: 'var(--radius-md)',
                background: 'var(--status-green-transparent)',
                color: 'var(--status-green)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Calculator size={20} />
            </div>
            <div>
              <h2 style={{ fontSize: '1.25rem', margin: 0, color: 'var(--text-primary)' }}>
                Simulação de Quantidades &amp; Pedido Personalizado
              </h2>
              <p style={{ fontSize: '0.85rem', margin: '0.15rem 0 0', color: 'var(--text-secondary)' }}>
                Ajuste as quantidades em tempo real para calcular a economia e montar pedidos por representante.
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
            <button
              type="button"
              onClick={handleZeroAll}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.55rem 0.9rem',
                borderRadius: 'var(--radius-sm)',
                border: '1px solid var(--border-color)',
                background: 'var(--btn-glass-bg)',
                color: 'var(--text-primary)',
                fontSize: '0.85rem',
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              <RotateCcw size={15} />
              Zerar
            </button>
            <button
              type="button"
              onClick={handleUseSuggested}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.55rem 0.9rem',
                borderRadius: 'var(--radius-sm)',
                border: '1px solid var(--border-color)',
                background: 'var(--btn-glass-bg)',
                color: 'var(--text-primary)',
                fontSize: '0.85rem',
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              <Sparkles size={15} />
              Usar Sugeridas
            </button>
            <button
              type="button"
              onClick={handlePrint}
              disabled={summary.activeProductCount === 0}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                padding: '0.55rem 1rem',
                borderRadius: 'var(--radius-sm)',
                border: 'none',
                background:
                  summary.activeProductCount === 0 ? 'var(--btn-glass-bg)' : 'var(--accent-blue)',
                color: summary.activeProductCount === 0 ? 'var(--text-secondary)' : '#ffffff',
                fontSize: '0.85rem',
                fontWeight: 600,
                cursor: summary.activeProductCount === 0 ? 'not-allowed' : 'pointer',
                opacity: summary.activeProductCount === 0 ? 0.6 : 1,
              }}
            >
              <Printer size={16} />
              Imprimir Relatório da Simulação
            </button>
          </div>
        </div>

        {/* Live Savings Highlight Banner */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: '1rem',
            padding: '1.15rem 1.25rem',
            marginBottom: '1.25rem',
            borderRadius: 'var(--radius-md)',
            background:
              'linear-gradient(135deg, var(--status-green-transparent) 0%, rgba(59, 130, 246, 0.08) 100%)',
            border: '1px solid rgba(16, 185, 129, 0.35)',
          }}
        >
          <div>
            <div
              style={{
                fontSize: '0.75rem',
                fontWeight: 600,
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                color: 'var(--text-secondary)',
              }}
            >
              Total sem otimização (maior preço)
            </div>
            <div
              style={{
                fontSize: '1.2rem',
                fontWeight: 600,
                color: 'var(--text-secondary)',
                textDecoration: summary.totalSavings > 0 ? 'line-through' : 'none',
                marginTop: '0.2rem',
              }}
            >
              {formatCurrency(summary.totalWorst)}
            </div>
          </div>

          <div>
            <div
              style={{
                fontSize: '0.75rem',
                fontWeight: 600,
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                color: 'var(--text-secondary)',
              }}
            >
              Total otimizado (melhor preço)
            </div>
            <div
              style={{
                fontSize: '1.2rem',
                fontWeight: 700,
                color: 'var(--text-primary)',
                marginTop: '0.2rem',
              }}
            >
              {formatCurrency(summary.totalOptimized)}
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.1rem' }}>
              {summary.activeProductCount} {summary.activeProductCount === 1 ? 'produto' : 'produtos'}{' '}
              &bull; {summary.totalUnits} unid.
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem',
              padding: '0.5rem 0.75rem',
              borderRadius: 'var(--radius-sm)',
              background: 'rgba(16, 185, 129, 0.14)',
              border: '1px solid rgba(16, 185, 129, 0.4)',
            }}
          >
            <TrendingDown size={28} style={{ color: 'var(--status-green)', flexShrink: 0 }} />
            <div>
              <div
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                  color: 'var(--status-green)',
                }}
              >
                Economia Total da Simulação
              </div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'baseline',
                  gap: '0.5rem',
                  flexWrap: 'wrap',
                  marginTop: '0.1rem',
                }}
              >
                <span
                  style={{
                    fontSize: '1.5rem',
                    fontWeight: 800,
                    color: 'var(--status-green)',
                    lineHeight: 1.1,
                  }}
                >
                  {formatCurrency(summary.totalSavings)}
                </span>
                <span
                  style={{
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    padding: '0.1rem 0.45rem',
                    borderRadius: 'var(--radius-full)',
                    background: 'var(--status-green)',
                    color: '#ffffff',
                  }}
                >
                  -{summary.savingsPercent.toFixed(1).replace('.', ',')}%
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Simulation Input Table */}
        <div className="scroll-box-container" style={{ marginBottom: '1.5rem' }}>
          <table
            style={{
              width: '100%',
              borderCollapse: 'collapse',
              minWidth: '760px',
              fontSize: '0.88rem',
            }}
          >
            <thead>
              <tr
                style={{
                  borderBottom: '1px solid var(--border-color)',
                  color: 'var(--text-secondary)',
                  textAlign: 'left',
                  fontSize: '0.78rem',
                  textTransform: 'uppercase',
                  letterSpacing: '0.03em',
                }}
              >
                <th style={{ padding: '0.7rem 0.65rem' }}>Produto</th>
                <th style={{ padding: '0.7rem 0.65rem' }}>Melhor Fornecedor</th>
                <th style={{ padding: '0.7rem 0.65rem', textAlign: 'right' }}>Menor Preço</th>
                <th style={{ padding: '0.7rem 0.65rem', textAlign: 'right' }}>Maior Preço</th>
                <th style={{ padding: '0.7rem 0.65rem', textAlign: 'center', width: '120px' }}>
                  Quantidade
                </th>
                <th style={{ padding: '0.7rem 0.65rem', textAlign: 'right' }}>Subtotal</th>
                <th style={{ padding: '0.7rem 0.65rem', textAlign: 'right' }}>Economia</th>
              </tr>
            </thead>
            <tbody>
              {evaluatedItems.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    style={{
                      padding: '1.5rem',
                      textAlign: 'center',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    Nenhum produto disponível para simulação.
                  </td>
                </tr>
              ) : (
                evaluatedItems.map((row) => {
                  const hasHigherPrice = row.hasQuote && row.maxPrice > row.bestPrice;
                  const isActive = row.hasQuote && row.qty > 0;
                  return (
                    <tr
                      key={row.key}
                      style={{
                        borderBottom: '1px solid var(--border-color)',
                        opacity: row.hasQuote ? 1 : 0.6,
                        background: isActive ? 'rgba(16, 185, 129, 0.04)' : 'transparent',
                      }}
                    >
                      <td style={{ padding: '0.65rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                        {row.item.produto_nome}
                      </td>
                      <td style={{ padding: '0.65rem', color: 'var(--text-primary)' }}>
                        {row.hasQuote ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                            <span>{row.bestOffer?.supplierName}</span>
                            {row.isOverridden && (
                              <span
                                style={{
                                  fontSize: '0.68rem',
                                  fontWeight: 600,
                                  padding: '0.1rem 0.4rem',
                                  borderRadius: 'var(--radius-full)',
                                  background: 'var(--status-yellow-transparent)',
                                  color: 'var(--status-yellow)',
                                }}
                              >
                                Manual
                              </span>
                            )}
                          </div>
                        ) : (
                          <span style={{ color: 'var(--text-secondary)' }}>—</span>
                        )}
                      </td>
                      <td
                        style={{
                          padding: '0.65rem',
                          textAlign: 'right',
                          fontWeight: 600,
                          color: row.hasQuote ? 'var(--status-green)' : 'var(--text-secondary)',
                        }}
                      >
                        {row.hasQuote ? formatCurrency(row.bestPrice) : '—'}
                      </td>
                      <td
                        style={{
                          padding: '0.65rem',
                          textAlign: 'right',
                          color: 'var(--text-secondary)',
                          textDecoration: hasHigherPrice ? 'line-through' : 'none',
                        }}
                      >
                        {row.hasQuote ? formatCurrency(row.maxPrice) : '—'}
                      </td>
                      <td style={{ padding: '0.65rem', textAlign: 'center' }}>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          disabled={!row.hasQuote}
                          value={row.qty}
                          onChange={(e) => handleQtyChange(row.key, e.target.value)}
                          aria-label={`Quantidade de ${row.item.produto_nome}`}
                          style={{
                            width: '86px',
                            padding: '0.4rem 0.5rem',
                            borderRadius: 'var(--radius-sm)',
                            border: isActive
                              ? '1px solid var(--status-green)'
                              : '1px solid var(--border-color)',
                            background: 'var(--input-bg)',
                            color: 'var(--text-primary)',
                            fontSize: '0.9rem',
                            fontWeight: 600,
                            textAlign: 'center',
                          }}
                        />
                      </td>
                      <td
                        style={{
                          padding: '0.65rem',
                          textAlign: 'right',
                          fontWeight: 700,
                          color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
                        }}
                      >
                        {row.hasQuote ? formatCurrency(row.subtotal) : '—'}
                      </td>
                      <td style={{ padding: '0.65rem', textAlign: 'right' }}>
                        {row.itemSavings > 0 ? (
                          <span
                            className="bg-green-soft"
                            style={{
                              display: 'inline-block',
                              padding: '0.2rem 0.55rem',
                              borderRadius: 'var(--radius-full)',
                              fontSize: '0.78rem',
                              fontWeight: 700,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            + {formatCurrency(row.itemSavings)}
                          </span>
                        ) : (
                          <span style={{ color: 'var(--text-secondary)' }}>—</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Live Personalized Orders per Representative */}
        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.5rem',
              marginBottom: '1rem',
            }}
          >
            <h3
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                fontSize: '1.1rem',
                margin: 0,
                color: 'var(--text-primary)',
              }}
            >
              <ShoppingCart size={18} style={{ color: 'var(--accent-blue)' }} />
              Pedidos Personalizados por Representante
              <span
                style={{
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  padding: '0.15rem 0.55rem',
                  borderRadius: 'var(--radius-full)',
                  background: 'var(--btn-glass-bg)',
                  color: 'var(--text-secondary)',
                }}
              >
                {supplierOrders.length}
              </span>
            </h3>
            {quotedItemsCount < items.length && (
              <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                {items.length - quotedItemsCount} produto(s) sem cotação válida
              </span>
            )}
          </div>

          {supplierOrders.length === 0 ? (
            <div
              style={{
                padding: '1.5rem',
                textAlign: 'center',
                borderRadius: 'var(--radius-md)',
                border: '1px dashed var(--border-color)',
                color: 'var(--text-secondary)',
                fontSize: '0.9rem',
              }}
            >
              <Package size={24} style={{ opacity: 0.6, marginBottom: '0.4rem' }} />
              <div>
                Informe quantidades maiores que zero na tabela acima para montar automaticamente os pedidos por representante.
              </div>
            </div>
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
                gap: '1rem',
              }}
            >
              {supplierOrders.map((order) => {
                const minOrder = Number(order.supplierQuote?.minOrderValue || 0);
                const belowMinOrder = minOrder > 0 && order.totalValue < minOrder;
                const whatsappUrl = buildWhatsAppUrl(
                  order.supplierPhone,
                  buildOrderWhatsAppMessage(order)
                );

                return (
                  <div
                    key={order.supplierName}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid var(--border-color)',
                      background: 'var(--bg-secondary)',
                      overflow: 'hidden',
                    }}
                  >
                    {/* Card Header */}
                    <div
                      style={{
                        padding: '0.95rem 1rem',
                        borderBottom: '1px solid var(--border-color)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: '0.75rem',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: '1rem',
                            fontWeight: 700,
                            color: 'var(--text-primary)',
                            wordBreak: 'break-word',
                          }}
                        >
                          {order.supplierName}
                        </div>
                        {order.supplierPhone && (
                          <div
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.3rem',
                              fontSize: '0.8rem',
                              color: 'var(--text-secondary)',
                              marginTop: '0.2rem',
                            }}
                          >
                            <Phone size={12} />
                            {order.supplierPhone}
                          </div>
                        )}
                        <div
                          style={{
                            fontSize: '0.78rem',
                            color: 'var(--text-secondary)',
                            marginTop: '0.2rem',
                          }}
                        >
                          {order.items.length} {order.items.length === 1 ? 'item' : 'itens'} &bull;{' '}
                          {order.totalUnits} unid.
                        </div>
                      </div>
                      <div style={{ textAlign: 'right', flexShrink: 0 }}>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                          Total do Pedido
                        </div>
                        <div
                          style={{
                            fontSize: '1.15rem',
                            fontWeight: 800,
                            color: 'var(--status-green)',
                          }}
                        >
                          {formatCurrency(order.totalValue)}
                        </div>
                      </div>
                    </div>

                    {/* Min Order Warning */}
                    {belowMinOrder && (
                      <div
                        className="bg-yellow-soft"
                        style={{
                          padding: '0.45rem 1rem',
                          fontSize: '0.78rem',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.4rem',
                        }}
                      >
                        <AlertCircle size={14} style={{ flexShrink: 0 }} />
                        Pedido mínimo: {formatCurrency(minOrder)} (faltam{' '}
                        {formatCurrency(minOrder - order.totalValue)})
                      </div>
                    )}

                    {/* Allocated Items List */}
                    <div style={{ padding: '0.5rem 1rem', flex: 1 }}>
                      <table
                        style={{
                          width: '100%',
                          borderCollapse: 'collapse',
                          fontSize: '0.82rem',
                        }}
                      >
                        <thead>
                          <tr
                            style={{
                              borderBottom: '1px solid var(--border-color)',
                              color: 'var(--text-secondary)',
                              fontSize: '0.72rem',
                            }}
                          >
                            <th style={{ textAlign: 'left', padding: '0.35rem 0' }}>Produto</th>
                            <th style={{ textAlign: 'center', padding: '0.35rem 0.4rem' }}>Qtd</th>
                            <th style={{ textAlign: 'right', padding: '0.35rem 0.4rem' }}>Unit.</th>
                            <th style={{ textAlign: 'right', padding: '0.35rem 0' }}>Subtotal</th>
                          </tr>
                        </thead>
                        <tbody>
                          {order.items.map((it, i) => (
                            <tr
                              key={`${order.supplierName}-${it.id || it.produto_nome}-${i}`}
                              style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}
                            >
                              <td
                                style={{
                                  padding: '0.45rem 0',
                                  color: 'var(--text-primary)',
                                  fontWeight: 500,
                                }}
                              >
                                {it.produto_nome}
                              </td>
                              <td
                                style={{
                                  padding: '0.45rem 0.4rem',
                                  textAlign: 'center',
                                  color: 'var(--text-primary)',
                                  fontWeight: 600,
                                }}
                              >
                                {it.qty}
                              </td>
                              <td
                                style={{
                                  padding: '0.45rem 0.4rem',
                                  textAlign: 'right',
                                  color: 'var(--text-secondary)',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {formatCurrency(it.unitPrice)}
                              </td>
                              <td
                                style={{
                                  padding: '0.45rem 0',
                                  textAlign: 'right',
                                  color: 'var(--text-primary)',
                                  fontWeight: 700,
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {formatCurrency(it.subtotal)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Card Actions */}
                    <div
                      style={{
                        padding: '0.75rem 1rem',
                        borderTop: '1px solid var(--border-color)',
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '0.5rem',
                      }}
                    >
                      <a
                        href={whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          flex: 1,
                          minWidth: '140px',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '0.4rem',
                          padding: '0.55rem 0.85rem',
                          borderRadius: 'var(--radius-sm)',
                          background: '#16a34a',
                          color: '#ffffff',
                          textDecoration: 'none',
                          fontSize: '0.82rem',
                          fontWeight: 600,
                        }}
                      >
                        <MessageCircle size={15} />
                        Enviar WhatsApp
                      </a>

                      {typeof onConfirmSupplierOrder === 'function' && (
                        <button
                          type="button"
                          onClick={() =>
                            onConfirmSupplierOrder(
                              order.supplierName,
                              order.items,
                              order.supplierQuote
                            )
                          }
                          style={{
                            flex: 1,
                            minWidth: '140px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '0.4rem',
                            padding: '0.55rem 0.85rem',
                            borderRadius: 'var(--radius-sm)',
                            border: 'none',
                            background: 'var(--accent-blue)',
                            color: '#ffffff',
                            fontSize: '0.82rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          <CheckCircle2 size={15} />
                          Gerar Pedido
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {typeof document !== 'undefined' ? createPortal(printReportNode, document.body) : null}
    </>
  );
}
