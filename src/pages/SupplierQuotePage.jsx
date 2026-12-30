import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useData } from '../context/DataContext';
import { Hexagon, CheckCircle2, Send, ShoppingBag, Loader2, Clock, BookmarkPlus, RotateCcw } from 'lucide-react';
import { parsePrice, formatBRL, normStr } from '../lib/formatters';
import { loadDraft, saveDraft, clearDraft, hasMeaningfulDraft, formatDraftTime } from '../lib/draftStorage';

export default function SupplierQuotePage() {
  const [searchParams] = useSearchParams();
  const { records, submitSupplierQuote, loading } = useData();

  const storeName = searchParams.get('store') || 'Só Madeiras';
  const itemsParam = searchParams.get('items') || '';
  const itemIds = useMemo(
    () => (itemsParam ? itemsParam.split(',').map(id => id.trim()).filter(Boolean) : []),
    [itemsParam]
  );
  const idParam = searchParams.get('id');
  const [quoteLinkId, setQuoteLinkId] = useState(() => idParam || 'quote_' + Date.now());

  useEffect(() => {
    if (idParam) {
      setQuoteLinkId(idParam);
    }
  }, [idParam]);

  const [supplierName, setSupplierName] = useState('');
  const [representativeName, setRepresentativeName] = useState('');
  const [supplierPhone, setSupplierPhone] = useState('');
  const [deliveryDate, setDeliveryDate] = useState('');
  const [prices, setPrices] = useState({});
  const [packModes, setPackModes] = useState({}); // { [id]: 'unit' | 'pack' }
  const [packSizes, setPackSizes] = useState({}); // { [id]: 12 }
  const [packPrices, setPackPrices] = useState({}); // { [id]: 36.00 }
  const [paymentTerms, setPaymentTerms] = useState('');
  const [minOrderValue, setMinOrderValue] = useState('');
  const [unavailable, setUnavailable] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const draftKey = `@MercadoriaData:draft:supplierQuote:${idParam || itemsParam || normStr(storeName) || 'default'}`;
  const [pendingDraft, setPendingDraft] = useState(null);
  const [lastSavedAt, setLastSavedAt] = useState(null);
  const [hasInteracted, setHasInteracted] = useState(false);
  const autoSaveTimerRef = useRef(null);

  useEffect(() => {
    const existing = loadDraft(draftKey);
    if (existing && hasMeaningfulDraft(existing)) {
      setPendingDraft(existing);
      setLastSavedAt(existing.updatedAt || null);
    }
  }, [draftKey]);

  useEffect(() => {
    if (pendingDraft || isSubmitted) return;
    const payload = {
      quoteLinkId,
      supplierName,
      representativeName,
      supplierPhone,
      deliveryDate,
      paymentTerms,
      minOrderValue,
      prices,
      packModes,
      packSizes,
      packPrices,
      unavailable
    };
    if (!hasMeaningfulDraft(payload, ['version', 'updatedAt', 'quoteLinkId'])) return;
    if (!hasInteracted) setHasInteracted(true);
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = setTimeout(() => {
      const res = saveDraft(draftKey, payload);
      if (res.ok) setLastSavedAt(res.updatedAt);
    }, 600);
    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    };
  }, [pendingDraft, hasInteracted, isSubmitted, draftKey, quoteLinkId, supplierName, representativeName, supplierPhone, deliveryDate, paymentTerms, minOrderValue, prices, packModes, packSizes, packPrices, unavailable]);

  const handleRestoreDraft = () => {
    if (!pendingDraft) return;
    setSupplierName(pendingDraft.supplierName || '');
    setRepresentativeName(pendingDraft.representativeName || '');
    setSupplierPhone(pendingDraft.supplierPhone || '');
    setDeliveryDate(pendingDraft.deliveryDate || '');
    setPaymentTerms(pendingDraft.paymentTerms || '');
    setMinOrderValue(pendingDraft.minOrderValue || '');
    setPrices(pendingDraft.prices || {});
    setPackModes(pendingDraft.packModes || {});
    setPackSizes(pendingDraft.packSizes || {});
    setPackPrices(pendingDraft.packPrices || {});
    setUnavailable(pendingDraft.unavailable || {});
    setPendingDraft(null);
    setHasInteracted(true);
  };

  const handleDiscardDraft = () => {
    if (!window.confirm('Descartar o rascunho salvo?')) return;
    clearDraft(draftKey);
    setPendingDraft(null);
    setLastSavedAt(null);
    setSupplierName('');
    setRepresentativeName('');
    setSupplierPhone('');
    setDeliveryDate('');
    setPaymentTerms('');
    setMinOrderValue('');
    setPrices({});
    setPackModes({});
    setPackSizes({});
    setPackPrices({});
    setUnavailable({});
    setHasInteracted(false);
  };

  const handleManualSaveDraft = () => {
    const res = saveDraft(draftKey, {
      quoteLinkId,
      supplierName,
      representativeName,
      supplierPhone,
      deliveryDate,
      paymentTerms,
      minOrderValue,
      prices,
      packModes,
      packSizes,
      packPrices,
      unavailable
    });
    if (res.ok) setLastSavedAt(res.updatedAt);
  };

  // Find requested records based on itemIds query param (exact match first, then unique prefix >= 6) or all active pending records
  const requestedItems = useMemo(() => {
    const activeRecords = records.filter(
      r => !r.chegou && r.status_compra !== 'Comprou' && r.status_compra !== 'Comprado'
    );
    if (itemIds.length > 0) {
      const matchedIds = new Set();
      itemIds.forEach(tok => {
        const exact = activeRecords.filter(r => String(r.id) === tok);
        if (exact.length > 0) {
          exact.forEach(r => matchedIds.add(String(r.id)));
          return;
        }
        if (tok.length >= 6) {
          const prefixMatches = activeRecords.filter(r => String(r.id).startsWith(tok));
          if (prefixMatches.length === 1) {
            matchedIds.add(String(prefixMatches[0].id));
          }
        }
      });
      return activeRecords.filter(r => matchedIds.has(String(r.id)));
    }
    return activeRecords;
  }, [records, itemIds]);

  const handlePriceChange = (id, val) => {
    setPrices(prev => ({ ...prev, [id]: val }));
  };

  const handlePackSizeChange = (id, sizeVal) => {
    setPackSizes(prev => ({ ...prev, [id]: sizeVal }));
  };

  const handlePackPriceChange = (id, packPriceVal) => {
    setPackPrices(prev => ({ ...prev, [id]: packPriceVal }));
  };

  const handleTogglePackMode = (id, mode) => {
    setPackModes(prev => ({ ...prev, [id]: mode }));
  };

  const handleToggleUnavailable = (id) => {
    setUnavailable(prev => {
      const nextState = !prev[id];
      if (nextState) {
        setPrices(p => ({ ...p, [id]: '' }));
        setPackPrices(pp => ({ ...pp, [id]: '' }));
        setPackSizes(ps => ({ ...ps, [id]: '' }));
      }
      return { ...prev, [id]: nextState };
    });
  };

  const handleSubmitQuote = async (e) => {
    e.preventDefault();
    setSubmitError('');

    if (!supplierName.trim()) {
      setSubmitError('Por favor, informe o nome da sua empresa/distribuidora.');
      return;
    }

    const trimmedMinOrder = minOrderValue.trim();
    const parsedMinOrder = trimmedMinOrder ? parsePrice(trimmedMinOrder) : 0;
    if (trimmedMinOrder && parsedMinOrder === null) {
      setSubmitError('O valor mínimo por pedido informado é inválido. Use um número positivo como 1.500,00.');
      return;
    }

    const allUnavailable = requestedItems.length > 0 && requestedItems.every(item => !!unavailable[item.id]);
    if (allUnavailable) {
      const confirmed = window.confirm(
        'Todos os itens estão marcados como "Não tenho o produto". Deseja enviar a cotação mesmo assim?'
      );
      if (!confirmed) return;
    }

    const validationErrors = [];
    let unroundedTotal = 0;

    const itemsSummary = requestedItems.map(item => {
      const suggestedQty = item.quantidade_ideal ? Math.max(Number(item.quantidade_ideal || 0) - Number(item.quantidade_atual || 0), 1) : 10;
      const isItemUnavailable = !!unavailable[item.id];
      const mode = packModes[item.id] || 'unit';

      let finalUnitPrice = null;
      let packInfo = null;

      if (!isItemUnavailable) {
        if (mode === 'pack') {
          const rawSize = Number(packSizes[item.id]);
          const pPrice = parsePrice(packPrices[item.id]);
          if (!Number.isFinite(rawSize) || rawSize <= 0) {
            validationErrors.push(`${item.produto_nome}: informe uma quantidade no pacote maior que zero.`);
          } else if (pPrice === null || pPrice <= 0) {
            validationErrors.push(`${item.produto_nome}: informe um preço total do pacote válido (maior que zero).`);
          } else {
            const unitCalc = pPrice / rawSize;
            if (!Number.isFinite(unitCalc) || unitCalc <= 0) {
              validationErrors.push(`${item.produto_nome}: preço unitário calculado inválido.`);
            } else {
              finalUnitPrice = unitCalc;
              packInfo = `Pacote c/ ${rawSize} un (${formatBRL(pPrice)}/pct)`;
            }
          }
        } else {
          const unitVal = parsePrice(prices[item.id]);
          if (unitVal === null || unitVal <= 0) {
            validationErrors.push(`${item.produto_nome}: informe um preço unitário válido (maior que zero).`);
          } else {
            finalUnitPrice = unitVal;
          }
        }
      }

      if (finalUnitPrice !== null) {
        unroundedTotal += finalUnitPrice * suggestedQty;
      }

      return {
        id: item.id,
        produto_nome: item.produto_nome,
        setor: item.setor || 'Geral',
        quantidade: suggestedQty,
        price: finalUnitPrice !== null ? Math.round(finalUnitPrice * 100) / 100 : null,
        packInfo: packInfo,
        indisponivel: isItemUnavailable
      };
    });

    if (validationErrors.length > 0) {
      setSubmitError(validationErrors.join(' '));
      return;
    }

    const totalValue = Math.round(unroundedTotal * 100) / 100;

    setIsSubmitting(true);
    try {
      const quoteData = {
        storeName,
        quoteLinkId,
        supplierName: supplierName.trim().toUpperCase(),
        representativeName: representativeName.trim() || 'Representante de Vendas',
        supplierPhone: supplierPhone.trim(),
        deliveryDate: deliveryDate || null,
        paymentTerms: paymentTerms.trim().toUpperCase() || 'À VISTA',
        minOrderValue: parsedMinOrder || 0,
        items: itemsSummary,
        totalValue,
        timestamp: new Date().toISOString(),
        status: 'Pendente'
      };

      const result = await submitSupplierQuote(quoteData);
      if ((result && result.ok === false) || result?.error) {
        const detail = typeof result?.error === 'string'
          ? result.error
          : (result?.error?.message || '');
        setSubmitError(
          detail
            ? `Não foi possível enviar sua cotação: ${detail}`
            : 'Não foi possível enviar sua cotação para o servidor. Verifique sua conexão e tente novamente.'
        );
        return;
      }
      clearDraft(draftKey);
      setPendingDraft(null);
      setLastSavedAt(null);
      setIsSubmitted(true);
    } catch (err) {
      setSubmitError(
        err?.message
          ? `Não foi possível enviar sua cotação: ${err.message}`
          : 'Não foi possível enviar sua cotação para o servidor. Verifique sua conexão e tente novamente.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--bg-primary, #0f172a)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem' }}>
        <div className="glass-panel" style={{ maxWidth: '440px', width: '100%', padding: '2.5rem', textAlign: 'center', borderRadius: 'var(--radius-md, 12px)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1.25rem' }}>
          <div style={{ width: '48px', height: '48px', border: '4px solid rgba(59,130,246,0.2)', borderTop: '4px solid var(--accent-blue)', borderRadius: '50%' }} className="spinner" />
          <div>
            <h3 style={{ fontSize: '1.3rem', fontWeight: 800, color: '#fff', marginBottom: '0.4rem' }}>
              Carregando Cotação...
            </h3>
            <p style={{ color: 'var(--text-secondary, #94a3b8)', fontSize: '0.85rem', lineHeight: 1.5 }}>
              Buscando a lista de produtos solicitados.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (isSubmitted) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--bg-primary, #0f172a)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem' }}>
        <div className="glass-panel" style={{ maxWidth: '480px', width: '100%', padding: '2.5rem', textAlign: 'center', borderRadius: 'var(--radius-md, 12px)', border: '1px solid var(--status-green, #10b981)' }}>
          <CheckCircle2 size={54} color="var(--status-green, #34d399)" style={{ margin: '0 auto 1rem auto' }} />
          <h2 style={{ fontSize: '1.6rem', fontWeight: 800, color: '#fff', marginBottom: '0.5rem' }}>
            Cotação Enviada com Sucesso!
          </h2>
          <p style={{ color: 'var(--text-secondary, #94a3b8)', fontSize: '0.95rem', marginBottom: '1.5rem', lineHeight: 1.5 }}>
            Obrigado, <strong>{supplierName}</strong>! Sua proposta de preços foi transmitida diretamente para o setor de compras.
          </p>
          <div style={{ padding: '0.75rem', background: 'rgba(16,185,129,0.15)', color: 'var(--status-green, #34d399)', borderRadius: '8px', fontSize: '0.85rem', fontWeight: '600' }}>
            ✓ O comprador analisará os valores e separará o pedido pelo mais em conta!
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-primary, #0f172a)', color: 'var(--text-primary, #f8fafc)', padding: '2rem 1.5rem' }}>
      <div style={{ maxWidth: '680px', margin: '0 auto' }}>
        
        {/* Header */}
        <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', background: 'var(--accent-blue, #2563eb)', padding: '0.35rem 0.85rem', borderRadius: '20px', fontSize: '0.8rem', fontWeight: 700, marginBottom: '0.75rem' }}>
            <Hexagon size={16} /> PORTAL DE COTAÇÃO PARA REPRESENTANTES & FORNECEDORES
          </div>
          <h1 style={{ fontSize: '2rem', fontWeight: 800, color: '#fff', marginBottom: '0.5rem' }}>
            Solicitação de Cotação de Preços
          </h1>
          <p style={{ color: 'var(--text-secondary, #94a3b8)', fontSize: '0.9rem' }}>
            Preencha seus valores unitários ou marque "Não tenho o produto" caso esteja em falta no seu estoque.
          </p>
        </div>

        <form onSubmit={handleSubmitQuote} className="glass-panel" style={{ padding: '2rem', borderRadius: 'var(--radius-md, 12px)' }}>
          
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
            <div>
              <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary, #94a3b8)', display: 'block', marginBottom: '0.3rem' }}>Nome da Empresa / Distribuidora *</label>
              <input 
                type="text" 
                placeholder="EX: ATACADÃO MADEIRAS" 
                value={supplierName}
                onChange={e => setSupplierName(e.target.value)}
                style={{ width: '100%', padding: '0.75rem', borderRadius: 'var(--radius-sm, 6px)', background: 'rgba(0,0,0,0.2)', border: '1px solid var(--border-color)', color: '#fff' }}
                required
              />
            </div>
            <div>
              <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary, #94a3b8)', display: 'block', marginBottom: '0.3rem' }}>Nome do Representante de Vendas</label>
              <input 
                type="text" 
                placeholder="EX: João Silva" 
                value={representativeName}
                onChange={e => setRepresentativeName(e.target.value)}
                style={{ width: '100%', padding: '0.75rem', borderRadius: 'var(--radius-sm, 6px)', background: 'rgba(0,0,0,0.2)', border: '1px solid var(--border-color)', color: '#fff' }}
              />
            </div>
            <div>
              <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary, #94a3b8)', display: 'block', marginBottom: '0.3rem' }}>Telefone / WhatsApp *</label>
              <input 
                type="text" 
                placeholder="(79) 99811-2233" 
                value={supplierPhone}
                onChange={e => setSupplierPhone(e.target.value)}
                style={{ width: '100%', padding: '0.75rem', borderRadius: 'var(--radius-sm, 6px)', background: 'rgba(0,0,0,0.2)', border: '1px solid var(--border-color)', color: '#fff' }}
                required
              />
            </div>
            <div>
              <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary, #94a3b8)', display: 'block', marginBottom: '0.3rem' }}>Previsão de Entrega no Estoque</label>
              <input 
                type="date" 
                value={deliveryDate}
                onChange={e => setDeliveryDate(e.target.value)}
                style={{ width: '100%', padding: '0.75rem', borderRadius: 'var(--radius-sm, 6px)', background: 'rgba(0,0,0,0.2)', border: '1px solid var(--border-color)', color: '#fff' }}
              />
            </div>
          </div>

          <h3 style={{ fontSize: '1rem', fontWeight: 700, color: '#fff', marginBottom: '1rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <ShoppingBag size={18} color="var(--accent-blue)" /> Produtos Solicitados pela Loja ({requestedItems.length})
          </h3>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '1.5rem' }}>
            {requestedItems.length === 0 ? (
              <div style={{ padding: '1.5rem', background: 'rgba(255,255,255,0.03)', borderRadius: '8px', color: 'var(--text-secondary)', fontSize: '0.85rem', textAlign: 'center' }}>
                Nenhum produto pendente encontrado para esta cotação.
              </div>
            ) : (
              requestedItems.map(item => {
                const suggestedQty = item.quantidade_ideal ? Math.max(Number(item.quantidade_ideal || 0) - Number(item.quantidade_atual || 0), 1) : 10;
                const isNoStock = !!unavailable[item.id];
                const mode = packModes[item.id] || 'unit';
                const pSize = Number(packSizes[item.id]);
                const pPrice = parsePrice(packPrices[item.id]);
                const calcUnit = (Number.isFinite(pSize) && pSize > 0 && pPrice !== null && pPrice > 0)
                  ? formatBRL(pPrice / pSize)
                  : null;

                return (
                  <div key={item.id} style={{ background: isNoStock ? 'rgba(239,68,68,0.05)' : 'rgba(0,0,0,0.2)', padding: '1rem', borderRadius: '8px', border: isNoStock ? '1px solid rgba(239,68,68,0.3)' : '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                      <div>
                        <strong style={{ fontSize: '1rem', color: isNoStock ? 'var(--text-secondary)' : '#fff', textDecoration: isNoStock ? 'line-through' : 'none' }}>
                          {item.produto_nome}
                        </strong>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                          Setor: {item.setor || 'Geral'} • Qtd desejada: <span style={{ color: 'var(--accent-blue)', fontWeight: 700 }}>{suggestedQty} un</span>
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                        {!isNoStock && (
                          <div style={{ display: 'flex', background: 'rgba(0,0,0,0.3)', padding: '2px', borderRadius: '6px', border: '1px solid var(--border-color)' }}>
                            <button
                              type="button"
                              onClick={() => handleTogglePackMode(item.id, 'unit')}
                              style={{ padding: '0.3rem 0.6rem', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '0.75rem', fontWeight: 'bold', background: mode === 'unit' ? 'var(--accent-blue)' : 'transparent', color: mode === 'unit' ? '#fff' : 'var(--text-secondary)' }}
                            >
                              Individual
                            </button>
                            <button
                              type="button"
                              onClick={() => handleTogglePackMode(item.id, 'pack')}
                              style={{ padding: '0.3rem 0.6rem', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '0.75rem', fontWeight: 'bold', background: mode === 'pack' ? 'var(--accent-blue)' : 'transparent', color: mode === 'pack' ? '#fff' : 'var(--text-secondary)' }}
                            >
                              Pacote / Caixa
                            </button>
                          </div>
                        )}

                        <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.75rem', color: 'var(--status-red)', cursor: 'pointer', userSelect: 'none', background: 'rgba(239,68,68,0.1)', padding: '0.35rem 0.6rem', borderRadius: '6px', border: '1px solid rgba(239,68,68,0.2)' }}>
                          <input 
                            type="checkbox"
                            checked={isNoStock}
                            onChange={() => handleToggleUnavailable(item.id)}
                            style={{ cursor: 'pointer', accentColor: 'var(--status-red)' }}
                          />
                          Não tenho o produto
                        </label>
                      </div>
                    </div>

                    {!isNoStock && (
                      <div style={{ background: 'rgba(255,255,255,0.02)', padding: '0.75rem', borderRadius: '6px', border: '1px solid rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                        {mode === 'unit' ? (
                          <div style={{ flex: '1 1 200px' }}>
                            <label style={{ fontSize: '0.75rem', color: 'var(--status-green)', display: 'block', fontWeight: 700, marginBottom: '0.2rem' }}>Preço Unitário Individual (R$) *</label>
                            <input 
                              type="text" 
                              inputMode="decimal"
                              placeholder="0,00" 
                              value={prices[item.id] || ''}
                              onChange={e => handlePriceChange(item.id, e.target.value)}
                              style={{ width: '100%', padding: '0.5rem', borderRadius: 'var(--radius-sm, 6px)', background: 'rgba(0,0,0,0.3)', border: '1px solid var(--border-color)', color: '#fff', fontWeight: 'bold' }}
                              required
                            />
                          </div>
                        ) : (
                          <>
                            <div style={{ flex: '1 1 130px' }}>
                              <label style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', display: 'block', fontWeight: 700, marginBottom: '0.2rem' }}>Qtd no Pacote/Caixa</label>
                              <input 
                                type="number" 
                                min="1"
                                step="any"
                                placeholder="Ex: 12" 
                                value={packSizes[item.id] || ''}
                                onChange={e => handlePackSizeChange(item.id, e.target.value)}
                                style={{ width: '100%', padding: '0.5rem', borderRadius: 'var(--radius-sm, 6px)', background: 'rgba(0,0,0,0.3)', border: '1px solid var(--border-color)', color: '#fff', fontWeight: 'bold' }}
                                required
                              />
                            </div>

                            <div style={{ flex: '1 1 150px' }}>
                              <label style={{ fontSize: '0.75rem', color: 'var(--status-green)', display: 'block', fontWeight: 700, marginBottom: '0.2rem' }}>Preço Total do Pacote (R$)</label>
                              <input 
                                type="text" 
                                inputMode="decimal"
                                placeholder="Ex: 36,00" 
                                value={packPrices[item.id] || ''}
                                onChange={e => handlePackPriceChange(item.id, e.target.value)}
                                style={{ width: '100%', padding: '0.5rem', borderRadius: 'var(--radius-sm, 6px)', background: 'rgba(0,0,0,0.3)', border: '1px solid var(--border-color)', color: '#fff', fontWeight: 'bold' }}
                                required
                              />
                            </div>

                            {calcUnit && (
                              <div style={{ background: 'rgba(16,185,129,0.15)', border: '1px solid var(--status-green)', padding: '0.5rem 0.75rem', borderRadius: '6px', color: 'var(--status-green)', fontSize: '0.8rem', fontWeight: 'bold', alignSelf: 'flex-end', marginBottom: '2px' }}>
                                = {calcUnit} / unidade
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    )}

                  </div>
                );
              })
            )}
          </div>

          {/* Condições Comerciais (Ao final da lista de produtos) */}
          <div style={{ background: 'rgba(59,130,246,0.1)', border: '1px solid var(--accent-blue)', padding: '1.25rem', borderRadius: 'var(--radius-sm, 8px)', marginBottom: '1.5rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
            <div>
              <label style={{ fontSize: '0.8rem', color: '#fff', display: 'block', fontWeight: 'bold', marginBottom: '0.35rem' }}>
                💳 Melhor Prazo de Pagamento
              </label>
              <input 
                type="text" 
                placeholder="EX: 30 / 40 / 60 DIAS, À VISTA..." 
                value={paymentTerms}
                onChange={e => setPaymentTerms(e.target.value.toUpperCase())}
                spellCheck={true}
                lang="pt-BR"
                style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: 'var(--radius-sm, 6px)', background: 'rgba(0,0,0,0.3)', border: '1px solid var(--border-color)', color: '#fff', fontSize: '0.85rem' }}
              />
            </div>

            <div>
              <label style={{ fontSize: '0.8rem', color: '#fff', display: 'block', fontWeight: 'bold', marginBottom: '0.35rem' }}>
                🏷️ Valor Mínimo por Pedido (R$)
              </label>
              <input 
                type="text" 
                inputMode="decimal"
                placeholder="EX: 1.500,00 (Deixe em branco se não houver)" 
                value={minOrderValue}
                onChange={e => setMinOrderValue(e.target.value)}
                style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: 'var(--radius-sm, 6px)', background: 'rgba(0,0,0,0.3)', border: '1px solid var(--border-color)', color: '#fff', fontSize: '0.85rem' }}
              />
            </div>
          </div>

          {submitError && (
            <div style={{ marginBottom: '1rem', padding: '0.85rem 1rem', borderRadius: 'var(--radius-sm, 6px)', background: 'rgba(239,68,68,0.12)', border: '1px solid var(--status-red, #ef4444)', color: '#fecaca', fontSize: '0.9rem', fontWeight: 600 }}>
              {submitError}
            </div>
          )}

          {pendingDraft && (
            <div style={{ marginBottom: '1rem', padding: '0.8rem 1rem', borderRadius: 'var(--radius-sm, 6px)', background: 'rgba(245,158,11,0.12)', border: '1px solid var(--status-yellow, #f59e0b)', color: '#fef3c7', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', fontSize: '0.85rem' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                <Clock size={15} /> Rascunho salvo em {formatDraftTime(pendingDraft.updatedAt)}. Continuar preenchendo?
              </span>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button type="button" onClick={handleRestoreDraft} style={{ padding: '0.35rem 0.75rem', borderRadius: '6px', border: 'none', background: '#f59e0b', color: '#111827', fontWeight: 'bold', cursor: 'pointer', fontSize: '0.8rem' }}>
                  Restaurar
                </button>
                <button type="button" onClick={handleDiscardDraft} style={{ padding: '0.35rem 0.65rem', borderRadius: '6px', border: '1px solid rgba(255,255,255,0.2)', background: 'transparent', color: '#fef3c7', cursor: 'pointer', fontSize: '0.8rem' }}>
                  Descartar
                </button>
              </div>
            </div>
          )}

          <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '0.75rem' }}>
            <button
              type="button"
              onClick={() => { setHasInteracted(true); handleManualSaveDraft(); }}
              style={{ padding: '0.55rem 0.9rem', fontSize: '0.82rem', background: 'rgba(255,255,255,0.08)', color: '#fff', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm, 6px)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
            >
              <BookmarkPlus size={15} /> Salvar Rascunho
            </button>
            {lastSavedAt && (
              <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                Salvo em {formatDraftTime(lastSavedAt)}
              </span>
            )}
            {(lastSavedAt || hasInteracted) && (
              <button
                type="button"
                onClick={handleDiscardDraft}
                style={{ padding: '0.4rem 0.7rem', fontSize: '0.75rem', background: 'transparent', color: '#fca5a5', border: '1px solid rgba(239,68,68,0.4)', borderRadius: '6px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', marginLeft: 'auto' }}
              >
                <RotateCcw size={13} /> Limpar
              </button>
            )}
          </div>

          <button 
            type="submit" 
            disabled={requestedItems.length === 0 || isSubmitting}
            style={{ width: '100%', justifyContent: 'center', padding: '0.85rem', fontSize: '1rem', background: 'var(--accent-blue)', color: '#fff', border: 'none', borderRadius: 'var(--radius-sm, 6px)', fontWeight: 'bold', cursor: requestedItems.length === 0 || isSubmitting ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', gap: '0.5rem', opacity: requestedItems.length === 0 || isSubmitting ? 0.5 : 1 }}
          >
            {isSubmitting ? (
              <>
                <Loader2 size={18} className="spinner" /> Enviando...
              </>
            ) : (
              <>
                <Send size={18} /> Enviar Minha Proposta de Preços
              </>
            )}
          </button>
        </form>

      </div>
    </div>
  );
}
