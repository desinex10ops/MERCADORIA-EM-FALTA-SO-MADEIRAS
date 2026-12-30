import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  FileSpreadsheet,
  Save,
  Loader2,
  Plus,
  Trash2,
  CheckCircle2,
  Clock,
  RotateCcw,
  BookmarkPlus,
  ClipboardPaste,
  ChevronDown,
  ChevronUp,
  Link2,
  PlusCircle,
  Ban,
  AlertTriangle,
  Wand2
} from 'lucide-react';
import { parsePrice, formatBRL, normStr } from '../lib/formatters';
import { loadDraft, saveDraft, clearDraft, hasMeaningfulDraft, formatDraftTime } from '../lib/draftStorage';
import { parsePriceList, matchParsedItemsToRows } from '../lib/priceListParser';

export default function ManualQuoteModal({
  isOpen,
  onClose,
  activeRecords = [],
  suppliers = [],
  storeName = 'Só Madeiras',
  onSaveQuote,
}) {
  const draftKey = `@MercadoriaData:draft:manualQuote:${normStr(storeName || 'default') || 'default'}`;

  const [selectedSupplierId, setSelectedSupplierId] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [representativeName, setRepresentativeName] = useState('');
  const [supplierPhone, setSupplierPhone] = useState('');
  const [deliveryDate, setDeliveryDate] = useState('');
  const [paymentTerms, setPaymentTerms] = useState('');
  const [minOrderValue, setMinOrderValue] = useState('');
  const [prices, setPrices] = useState({});
  const [unavailable, setUnavailable] = useState({});
  const [extraItems, setExtraItems] = useState([]);
  const [newExtraName, setNewExtraName] = useState('');
  const [newExtraPrice, setNewExtraPrice] = useState('');
  const [newExtraQty, setNewExtraQty] = useState('10');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Draft state
  const [pendingDraft, setPendingDraft] = useState(null);
  const [lastSavedAt, setLastSavedAt] = useState(null);
  const [draftNotice, setDraftNotice] = useState('');
  const [hasInteracted, setHasInteracted] = useState(false);
  const autoSaveTimerRef = useRef(null);

  // Paste list state
  const [showPastePanel, setShowPastePanel] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [pasteAddExtras, setPasteAddExtras] = useState(false);
  const [pasteOverrides, setPasteOverrides] = useState({}); // { [lineNumber]: rowId | '__extra__' | '__ignore__' }
  const [pasteNotice, setPasteNotice] = useState('');

  const buildDraftPayload = useCallback(() => ({
    selectedSupplierId,
    supplierName,
    representativeName,
    supplierPhone,
    deliveryDate,
    paymentTerms,
    minOrderValue,
    prices,
    unavailable,
    extraItems,
    newExtraName,
    newExtraPrice,
    newExtraQty
  }), [
    selectedSupplierId,
    supplierName,
    representativeName,
    supplierPhone,
    deliveryDate,
    paymentTerms,
    minOrderValue,
    prices,
    unavailable,
    extraItems,
    newExtraName,
    newExtraPrice,
    newExtraQty
  ]);

  const isDirty = useMemo(
    () => hasMeaningfulDraft(buildDraftPayload(), ['version', 'updatedAt', 'newExtraQty']),
    [buildDraftPayload]
  );

  // Check for saved draft whenever modal opens
  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    setPasteNotice('');
    setDraftNotice('');
    setHasInteracted(false);

    const existing = loadDraft(draftKey);
    if (existing && hasMeaningfulDraft(existing, ['version', 'updatedAt', 'newExtraQty'])) {
      setPendingDraft(existing);
      setLastSavedAt(existing.updatedAt || null);
    } else {
      setPendingDraft(null);
    }
  }, [isOpen, draftKey]);

  // Debounced auto-save when form has meaningful changes
  useEffect(() => {
    if (!isOpen || !hasInteracted) return;
    const payload = buildDraftPayload();
    if (!hasMeaningfulDraft(payload, ['version', 'updatedAt', 'newExtraQty'])) return;

    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = setTimeout(() => {
      const res = saveDraft(draftKey, payload);
      if (res.ok) setLastSavedAt(res.updatedAt);
    }, 500);

    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    };
  }, [isOpen, hasInteracted, buildDraftPayload, draftKey]);

  // Flush draft on page unload/refresh
  useEffect(() => {
    if (!isOpen) return;
    const onBeforeUnload = () => {
      if (!isDirty) return;
      saveDraft(draftKey, buildDraftPayload());
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isOpen, isDirty, draftKey, buildDraftPayload]);

  const resetForm = useCallback(() => {
    setSelectedSupplierId('');
    setSupplierName('');
    setRepresentativeName('');
    setSupplierPhone('');
    setDeliveryDate('');
    setPaymentTerms('');
    setMinOrderValue('');
    setPrices({});
    setUnavailable({});
    setExtraItems([]);
    setNewExtraName('');
    setNewExtraPrice('');
    setNewExtraQty('10');
    setErrorMsg('');
    setPasteText('');
    setPasteNotice('');
    setHasInteracted(false);
  }, []);

  const handleSaveDraftAndClose = useCallback(() => {
    if (isSaving) return;
    if (isDirty) {
      const res = saveDraft(draftKey, buildDraftPayload());
      if (res.ok) setLastSavedAt(res.updatedAt);
    }
    onClose();
  }, [isSaving, isDirty, draftKey, buildDraftPayload, onClose]);

  const handleDiscardDraft = useCallback(() => {
    if (isSaving) return;
    const hasContent = isDirty || Boolean(pendingDraft);
    if (hasContent && !window.confirm('Descartar o rascunho salvo? Essa ação não pode ser desfeita.')) {
      return;
    }
    clearDraft(draftKey);
    setPendingDraft(null);
    setLastSavedAt(null);
    resetForm();
    setDraftNotice('Rascunho descartado.');
    setTimeout(() => setDraftNotice(''), 3000);
  }, [isSaving, isDirty, pendingDraft, draftKey, resetForm]);

  const handleRestoreDraft = useCallback(() => {
    if (!pendingDraft) return;
    setSelectedSupplierId(pendingDraft.selectedSupplierId || '');
    setSupplierName(pendingDraft.supplierName || '');
    setRepresentativeName(pendingDraft.representativeName || '');
    setSupplierPhone(pendingDraft.supplierPhone || '');
    setDeliveryDate(pendingDraft.deliveryDate || '');
    setPaymentTerms(pendingDraft.paymentTerms || '');
    setMinOrderValue(pendingDraft.minOrderValue || '');
    setPrices(pendingDraft.prices && typeof pendingDraft.prices === 'object' ? pendingDraft.prices : {});
    setUnavailable(pendingDraft.unavailable && typeof pendingDraft.unavailable === 'object' ? pendingDraft.unavailable : {});
    setExtraItems(Array.isArray(pendingDraft.extraItems) ? pendingDraft.extraItems : []);
    setNewExtraName(pendingDraft.newExtraName || '');
    setNewExtraPrice(pendingDraft.newExtraPrice || '');
    setNewExtraQty(pendingDraft.newExtraQty || '10');
    setLastSavedAt(pendingDraft.updatedAt || null);
    setPendingDraft(null);
    setHasInteracted(true);
    setDraftNotice('Rascunho restaurado!');
    setTimeout(() => setDraftNotice(''), 3000);
  }, [pendingDraft]);

  // Escape key preserves draft instead of wiping!
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        handleSaveDraftAndClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleSaveDraftAndClose]);

  const markInteracted = () => {
    if (!hasInteracted) setHasInteracted(true);
    if (pendingDraft) setPendingDraft(null);
  };

  const rows = useMemo(() => {
    const base = activeRecords.map((r) => ({
      id: r.id,
      produto_nome: r.produto_nome,
      setor: r.setor || 'Geral',
      quantidade: r.quantidade_ideal
        ? Math.max(Number(r.quantidade_ideal || 0) - Number(r.quantidade_atual || 0), 1)
        : 10
    }));
    return [...base, ...extraItems];
  }, [activeRecords, extraItems]);

  // Live preview for pasted price list
  const pastePreview = useMemo(() => {
    if (!pasteText.trim()) return null;
    const { items, ignored } = parsePriceList(pasteText);
    const matched = matchParsedItemsToRows(items, rows).map((m) => {
      const override = pasteOverrides[m.lineNumber];
      let targetChoice = override;
      if (!targetChoice) {
        if (m.matchedRow && (m.matchTier === 'auto' || m.matchTier === 'review')) {
          targetChoice = String(m.matchedRow.id);
        } else {
          targetChoice = pasteAddExtras ? '__extra__' : '__ignore__';
        }
      }
      return { ...m, targetChoice };
    });

    const linkedCount = matched.filter((m) => m.targetChoice !== '__extra__' && m.targetChoice !== '__ignore__' && m.status === 'available').length;
    const unavailCount = matched.filter((m) => m.targetChoice !== '__ignore__' && m.status === 'unavailable').length;
    const extrasCount = matched.filter((m) => m.targetChoice === '__extra__' && m.status === 'available').length;
    const ignoredChoiceCount = matched.filter((m) => m.targetChoice === '__ignore__').length;
    const unrecognizedCount = ignored.filter((ig) => ig.reason === 'no_price_or_status').length;

    return {
      matched,
      autoCount: linkedCount,
      unavailCount,
      extrasCount,
      ignoredChoiceCount,
      unrecognizedCount
    };
  }, [pasteText, rows, pasteOverrides, pasteAddExtras]);

  const filledCount = useMemo(() => {
    return rows.reduce((acc, row) => {
      const p = parsePrice(prices[row.id]);
      if (p || unavailable[row.id]) return acc + 1;
      return acc;
    }, 0);
  }, [rows, prices, unavailable]);

  const totalEstimate = useMemo(() => {
    return rows.reduce((acc, row) => {
      if (unavailable[row.id]) return acc;
      const p = parsePrice(prices[row.id]);
      if (!p) return acc;
      return acc + p * Number(row.quantidade || 1);
    }, 0);
  }, [rows, prices, unavailable]);

  if (!isOpen) return null;

  const handleSelectSupplier = (supId) => {
    markInteracted();
    setSelectedSupplierId(supId);
    const sup = suppliers.find((s) => String(s.id) === String(supId));
    if (sup) {
      setSupplierName(sup.nome || '');
      setRepresentativeName(sup.representante || '');
      setSupplierPhone(sup.telefone || '');
    }
  };

  const handleApplyPastedList = () => {
    if (!pastePreview) return;
    markInteracted();

    const nextPrices = { ...prices };
    const nextUnavail = { ...unavailable };
    const newExtrasToAdd = [];
    let appliedCount = 0;
    let unavailCount = 0;
    let extraCount = 0;

    pastePreview.matched.forEach((entry, idx) => {
      const choice = entry.targetChoice;
      if (!choice || choice === '__ignore__') return;

      if (choice === '__extra__') {
        const id = `manual_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`;
        newExtrasToAdd.push({
          id,
          produto_nome: entry.name.toUpperCase(),
          setor: 'Geral',
          quantidade: entry.quantity ? Math.max(1, Math.round(entry.quantity)) : 10
        });
        if (entry.status === 'unavailable') {
          nextUnavail[id] = true;
          unavailCount++;
        } else if (entry.price !== null) {
          nextPrices[id] = entry.price.toFixed(2).replace('.', ',');
          extraCount++;
        }
        return;
      }

      const targetRow = rows.find((r) => String(r.id) === String(choice));
      if (!targetRow) return;
      const targetId = targetRow.id;
      if (entry.status === 'unavailable') {
        nextUnavail[targetId] = true;
        delete nextPrices[targetId];
        unavailCount++;
      } else if (entry.price !== null) {
        nextPrices[targetId] = entry.price.toFixed(2).replace('.', ',');
        delete nextUnavail[targetId];
        appliedCount++;
      }
    });

    setPrices(nextPrices);
    setUnavailable(nextUnavail);
    if (newExtrasToAdd.length > 0) {
      setExtraItems((prev) => [...prev, ...newExtrasToAdd]);
    }

    const parts = [];
    if (appliedCount > 0) parts.push(`${appliedCount} preço(s) vinculados`);
    if (unavailCount > 0) parts.push(`${unavailCount} indisponível(is)`);
    if (extraCount > 0) parts.push(`${extraCount} extra(s) adicionado(s)`);

    setPasteNotice(parts.length > 0 ? `Aplicado: ${parts.join(', ')}.` : 'Nenhum preço aplicável selecionado.');
    if (parts.length > 0) {
      setPasteText('');
      setPasteOverrides({});
      setShowPastePanel(false);
    }
    setTimeout(() => setPasteNotice(''), 6000);
  };

  const handleAddExtraItem = () => {
    setErrorMsg('');
    if (!newExtraName.trim()) return;
    if (newExtraPrice.trim() && parsePrice(newExtraPrice) === null) {
      setErrorMsg(`Preço inválido para o item extra "${newExtraName.trim()}". Use ex: 12,50 ou 1.234,56.`);
      return;
    }
    markInteracted();
    const qtyNum = Math.max(1, Number(newExtraQty) || 10);
    const id = `manual_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setExtraItems((prev) => [
      ...prev,
      { id, produto_nome: newExtraName.trim().toUpperCase(), setor: 'Geral', quantidade: qtyNum }
    ]);
    if (newExtraPrice.trim()) {
      setPrices((prev) => ({ ...prev, [id]: newExtraPrice.trim() }));
    }
    setNewExtraName('');
    setNewExtraPrice('');
    setNewExtraQty('10');
  };

  const handleUpdateExtraQty = (id, qtyRaw) => {
    markInteracted();
    const qtyNum = Math.max(1, Number(qtyRaw) || 1);
    setExtraItems((prev) => prev.map((item) => (item.id === id ? { ...item, quantidade: qtyNum } : item)));
  };

  const handleRemoveExtra = (id) => {
    markInteracted();
    setExtraItems((prev) => prev.filter((item) => item.id !== id));
    setPrices((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setUnavailable((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const handleToggleUnavailable = (id, checked) => {
    markInteracted();
    setUnavailable((prev) => {
      const next = { ...prev };
      if (checked) {
        next[id] = true;
      } else {
        delete next[id];
      }
      return next;
    });
    if (checked) {
      setPrices((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!supplierName.trim()) {
      setErrorMsg('Informe o nome da empresa ou representante.');
      return;
    }

    if (minOrderValue.trim() && parsePrice(minOrderValue) === null) {
      setErrorMsg('Valor de Pedido Mínimo inválido. Use ex: 1.500,00 ou deixe em branco.');
      return;
    }

    const invalidProducts = [];
    const quoteItems = [];

    for (const row of rows) {
      const isUnavail = Boolean(unavailable[row.id]);
      if (isUnavail) {
        quoteItems.push({
          id: row.id,
          produto_nome: row.produto_nome,
          setor: row.setor || 'Geral',
          quantidade: Number(row.quantidade || 10),
          price: null,
          indisponivel: true
        });
        continue;
      }

      const rawPrice = prices[row.id];
      const hasRawInput = rawPrice !== undefined && rawPrice !== null && String(rawPrice).trim() !== '';
      if (!hasRawInput) continue;

      const parsed = parsePrice(rawPrice);
      if (parsed === null) {
        invalidProducts.push(row.produto_nome);
        continue;
      }

      quoteItems.push({
        id: row.id,
        produto_nome: row.produto_nome,
        setor: row.setor || 'Geral',
        quantidade: Number(row.quantidade || 10),
        price: parsed,
        indisponivel: false
      });
    }

    if (invalidProducts.length > 0) {
      setErrorMsg(`Valor inválido nos seguintes produto(s): ${invalidProducts.join(', ')}. Use ex: 12,50 ou 1.234,56.`);
      return;
    }

    if (quoteItems.length === 0) {
      setErrorMsg('Preencha o valor de pelo menos 1 produto (ou marque como indisponível).');
      return;
    }

    const quoteData = {
      storeName,
      quoteLinkId: `manual_sheet_${Date.now()}`,
      supplierName: supplierName.trim().toUpperCase(),
      representativeName: representativeName.trim().toUpperCase(),
      supplierPhone: supplierPhone.trim(),
      deliveryDate: deliveryDate || null,
      paymentTerms: paymentTerms.trim().toUpperCase(),
      minOrderValue: minOrderValue.trim() ? (parsePrice(minOrderValue) || 0) : 0,
      items: quoteItems,
      totalValue: Math.round(totalEstimate * 100) / 100,
      timestamp: new Date().toISOString(),
      status: 'Pendente'
    };

    setIsSaving(true);
    try {
      const result = await onSaveQuote(quoteData);
      if ((result && result.ok === false) || result?.error) {
        const detail = typeof result?.error === 'string'
          ? result.error
          : (result?.error?.message || '');
        setErrorMsg(
          detail
            ? `Não foi possível salvar no servidor: ${detail}`
            : 'Não foi possível salvar no servidor agora. Verifique a conexão e tente novamente.'
        );
        return;
      }

      // Clear draft ONLY after successful save!
      clearDraft(draftKey);
      setPendingDraft(null);
      setLastSavedAt(null);
      resetForm();
      onClose();
    } catch (err) {
      setErrorMsg(err?.message || 'Erro ao salvar cotação manual.');
    } finally {
      setIsSaving(false);
    }
  };

  const canApplyPaste =
    pastePreview &&
    (pastePreview.autoCount > 0 || pastePreview.unavailCount > 0 || pastePreview.extrasCount > 0);

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9998,
        background: 'rgba(0,0,0,0.82)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem'
      }}
    >
      <div
        className="glass-panel"
        style={{
          width: '100%',
          maxWidth: '920px',
          maxHeight: '92vh',
          overflowY: 'auto',
          padding: '1.75rem',
          background: 'var(--bg-secondary)',
          position: 'relative'
        }}
      >
        <button
          type="button"
          onClick={handleSaveDraftAndClose}
          disabled={isSaving}
          aria-label="Salvar rascunho e fechar"
          title="Salva o rascunho automaticamente e fecha"
          style={{
            position: 'absolute',
            top: '14px',
            right: '14px',
            background: 'transparent',
            border: 'none',
            color: 'var(--text-secondary)',
            cursor: isSaving ? 'not-allowed' : 'pointer'
          }}
        >
          <X size={22} />
        </button>

        {/* Header Row */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem', flexWrap: 'wrap', paddingRight: '2rem', marginBottom: '0.75rem' }}>
          <div>
            <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', margin: '0 0 0.25rem 0', color: 'var(--status-green)' }}>
              <FileSpreadsheet size={22} /> Lançar Cotação Manual (Folha / WhatsApp)
            </h3>
            <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              Rascunho automático ativo — mesmo se fechar sem querer, nada é perdido!
            </p>
          </div>

          {(lastSavedAt || isDirty) && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              {lastSavedAt && (
                <span
                  className="bg-yellow-soft"
                  style={{
                    borderRadius: 'var(--radius-full)',
                    padding: '0.28rem 0.65rem',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem'
                  }}
                >
                  <Clock size={13} /> Rascunho salvo ({formatDraftTime(lastSavedAt)})
                </span>
              )}
              <button
                type="button"
                onClick={handleDiscardDraft}
                disabled={isSaving}
                style={{
                  background: 'transparent',
                  border: '1px solid var(--status-red-transparent)',
                  color: 'var(--status-red)',
                  borderRadius: 'var(--radius-full)',
                  padding: '0.28rem 0.65rem',
                  fontSize: '0.75rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.3rem',
                  fontWeight: 600
                }}
              >
                <RotateCcw size={13} /> Descartar Rascunho
              </button>
            </div>
          )}
        </div>

        {/* Restore Draft Banner */}
        {pendingDraft && (
          <div
            className="bg-yellow-soft"
            style={{
              padding: '0.8rem 1rem',
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--status-yellow)',
              marginBottom: '1rem',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.75rem',
              fontSize: '0.85rem'
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', color: 'var(--text-primary)' }}>
              <Clock size={16} color="var(--status-yellow)" />
              Rascunho salvo em <strong>{formatDraftTime(pendingDraft.updatedAt)}</strong> encontrado. Deseja continuar de onde parou?
            </span>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                type="button"
                onClick={handleRestoreDraft}
                style={{
                  padding: '0.4rem 0.85rem',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--status-yellow)',
                  border: 'none',
                  color: '#111827',
                  fontWeight: 'bold',
                  fontSize: '0.8rem',
                  cursor: 'pointer'
                }}
              >
                Restaurar Rascunho
              </button>
              <button
                type="button"
                onClick={handleDiscardDraft}
                style={{
                  padding: '0.4rem 0.75rem',
                  borderRadius: 'var(--radius-sm)',
                  background: 'transparent',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-secondary)',
                  fontSize: '0.8rem',
                  cursor: 'pointer'
                }}
              >
                Descartar
              </button>
            </div>
          </div>
        )}

        {draftNotice && (
          <div className="bg-green-soft" style={{ padding: '0.55rem 0.9rem', borderRadius: 'var(--radius-sm)', fontSize: '0.82rem', marginBottom: '0.9rem', fontWeight: 600 }}>
            {draftNotice}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: '1.15rem' }}>
          {/* Quick select from agenda */}
          {suppliers.length > 0 && (
            <div>
              <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '0.3rem' }}>
                Selecionar da Agenda (opcional)
              </label>
              <select
                value={selectedSupplierId}
                onChange={(e) => handleSelectSupplier(e.target.value)}
                style={{
                  width: '100%',
                  padding: '0.65rem',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--input-bg)',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-primary)'
                }}
              >
                <option value="">-- Digitar novo representante --</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nome} {s.representante ? `(${s.representante})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Supplier details */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.75rem' }}>
            <div>
              <label style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '0.25rem' }}>
                Empresa / Fornecedor *
              </label>
              <input
                type="text"
                required
                placeholder="EX: MADEIREIRA SILVA"
                value={supplierName}
                onChange={(e) => { markInteracted(); setSupplierName(e.target.value); }}
                style={{ width: '100%', padding: '0.65rem', borderRadius: 'var(--radius-sm)', background: 'var(--input-bg)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', textTransform: 'uppercase' }}
              />
            </div>

            <div>
              <label style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '0.25rem' }}>
                Representante
              </label>
              <input
                type="text"
                placeholder="EX: CARLOS"
                value={representativeName}
                onChange={(e) => { markInteracted(); setRepresentativeName(e.target.value); }}
                style={{ width: '100%', padding: '0.65rem', borderRadius: 'var(--radius-sm)', background: 'var(--input-bg)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', textTransform: 'uppercase' }}
              />
            </div>

            <div>
              <label style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '0.25rem' }}>
                Telefone / WhatsApp
              </label>
              <input
                type="text"
                placeholder="(79) 99999-9999"
                value={supplierPhone}
                onChange={(e) => { markInteracted(); setSupplierPhone(e.target.value); }}
                style={{ width: '100%', padding: '0.65rem', borderRadius: 'var(--radius-sm)', background: 'var(--input-bg)', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}
              />
            </div>

            <div>
              <label style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '0.25rem' }}>
                Previsão Entrega
              </label>
              <input
                type="date"
                value={deliveryDate}
                onChange={(e) => { markInteracted(); setDeliveryDate(e.target.value); }}
                style={{ width: '100%', padding: '0.65rem', borderRadius: 'var(--radius-sm)', background: 'var(--input-bg)', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}
              />
            </div>

            <div>
              <label style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '0.25rem' }}>
                Condição de Pagamento
              </label>
              <input
                type="text"
                placeholder="EX: 30/60 DDL"
                value={paymentTerms}
                onChange={(e) => { markInteracted(); setPaymentTerms(e.target.value); }}
                style={{ width: '100%', padding: '0.65rem', borderRadius: 'var(--radius-sm)', background: 'var(--input-bg)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', textTransform: 'uppercase' }}
              />
            </div>

            <div>
              <label style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '0.25rem' }}>
                Pedido Mínimo (R$)
              </label>
              <input
                type="text"
                inputMode="decimal"
                placeholder="EX: 1.500,00"
                value={minOrderValue}
                onChange={(e) => { markInteracted(); setMinOrderValue(e.target.value); }}
                style={{ width: '100%', padding: '0.65rem', borderRadius: 'var(--radius-sm)', background: 'var(--input-bg)', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}
              />
            </div>
          </div>

          {/* Expandable "Colar Lista de Preços" Panel */}
          <div>
            {!showPastePanel ? (
              <button
                type="button"
                onClick={() => setShowPastePanel(true)}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0.65rem 0.9rem',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--btn-glass-bg)',
                  border: '1px dashed var(--accent-blue)',
                  color: 'var(--text-primary)',
                  cursor: 'pointer'
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600, fontSize: '0.88rem' }}>
                  <ClipboardPaste size={16} color="var(--accent-blue)" />
                  Colar Lista de Preços
                  <span style={{ color: 'var(--text-secondary)', fontWeight: 400, fontSize: '0.8rem' }}>
                    (WhatsApp, texto ou planilha)
                  </span>
                </span>
                <ChevronDown size={16} color="var(--text-secondary)" />
              </button>
            ) : (
              <div
                style={{
                  border: '1px solid var(--border-color)',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--input-bg)',
                  padding: '0.9rem',
                  display: 'grid',
                  gap: '0.75rem'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700, fontSize: '0.88rem', color: 'var(--text-primary)' }}>
                    <ClipboardPaste size={16} color="var(--accent-blue)" /> Colar Lista de Preços
                  </span>
                  <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                    {pasteText && (
                      <button
                        type="button"
                        onClick={() => setPasteText('')}
                        style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', fontSize: '0.78rem', cursor: 'pointer' }}
                      >
                        Limpar
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowPastePanel(false)}
                      style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center' }}
                      title="Fechar painel"
                    >
                      <ChevronUp size={16} />
                    </button>
                  </div>
                </div>

                <textarea
                  rows={5}
                  className="no-uppercase"
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder={`Cole uma linha por produto. Ex:\nPREGO 18X27 - 24,50\nCIMENTO CP-II 50KG   36,90\nPARAFUSO SEXT. 1/4: INDISPONIVEL\nTABUA PINUS 3M | 15 un | R$ 28,00`}
                  style={{
                    width: '100%',
                    resize: 'vertical',
                    minHeight: '110px',
                    padding: '0.65rem 0.75rem',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-secondary)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                    fontSize: '0.82rem',
                    lineHeight: 1.5,
                    textTransform: 'none'
                  }}
                />

                {pastePreview && (
                  <div style={{ display: 'grid', gap: '0.65rem' }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', alignItems: 'center' }}>
                      <span
                        className="bg-green-soft"
                        style={{ padding: '0.25rem 0.6rem', borderRadius: 'var(--radius-full)', fontSize: '0.75rem', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.3rem', opacity: pastePreview.autoCount > 0 ? 1 : 0.45 }}
                      >
                        <Link2 size={13} /> {pastePreview.autoCount} vinculados à lista
                      </span>
                      <span
                        style={{ padding: '0.25rem 0.6rem', borderRadius: 'var(--radius-full)', fontSize: '0.75rem', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.3rem', background: 'rgba(59,130,246,0.15)', color: 'var(--accent-blue)', opacity: pastePreview.extrasCount > 0 ? 1 : 0.45 }}
                      >
                        <PlusCircle size={13} /> {pastePreview.extrasCount} novos extras
                      </span>
                      <span
                        className="bg-red-soft"
                        style={{ padding: '0.25rem 0.6rem', borderRadius: 'var(--radius-full)', fontSize: '0.75rem', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.3rem', opacity: pastePreview.unavailCount > 0 ? 1 : 0.45 }}
                      >
                        <Ban size={13} /> {pastePreview.unavailCount} indisponíveis
                      </span>
                      <span
                        className="bg-yellow-soft"
                        style={{ padding: '0.25rem 0.6rem', borderRadius: 'var(--radius-full)', fontSize: '0.75rem', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.3rem', opacity: (pastePreview.ignoredChoiceCount + pastePreview.unrecognizedCount) > 0 ? 1 : 0.45 }}
                      >
                        <AlertTriangle size={13} /> {pastePreview.ignoredChoiceCount + pastePreview.unrecognizedCount} ignorados
                      </span>
                    </div>

                    {pastePreview.matched.length > 0 && (
                      <div style={{ maxHeight: '220px', overflowY: 'auto', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)', background: 'var(--bg-secondary)', padding: '0.5rem', display: 'grid', gap: '0.45rem' }}>
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', fontWeight: 600, padding: '0 0.25rem' }}>
                          Confira o vínculo antes de aplicar (se mudar a marca, basta escolher o produto da sua lista):
                        </div>
                        {pastePreview.matched.map((entry) => {
                          const isLinked = entry.targetChoice !== '__extra__' && entry.targetChoice !== '__ignore__';
                          return (
                            <div
                              key={entry.lineNumber}
                              style={{
                                display: 'grid',
                                gridTemplateColumns: 'minmax(160px, 1.1fr) auto minmax(180px, 1.2fr)',
                                gap: '0.5rem',
                                alignItems: 'center',
                                padding: '0.4rem 0.5rem',
                                borderRadius: '6px',
                                background: isLinked ? 'rgba(16,185,129,0.08)' : 'rgba(255,255,255,0.03)',
                                border: `1px solid ${isLinked ? 'rgba(16,185,129,0.35)' : 'var(--border-color)'}`,
                                fontSize: '0.78rem'
                              }}
                            >
                              <div style={{ color: 'var(--text-primary)', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={entry.name}>
                                {entry.name}
                              </div>
                              <div style={{ color: entry.status === 'unavailable' ? 'var(--status-red)' : 'var(--status-green)', fontWeight: 700, whiteSpace: 'nowrap' }}>
                                {entry.status === 'unavailable' ? 'Indisp.' : formatBRL(entry.price)}
                              </div>
                              <select
                                value={entry.targetChoice}
                                onChange={(e) => setPasteOverrides((prev) => ({ ...prev, [entry.lineNumber]: e.target.value }))}
                                style={{
                                  width: '100%',
                                  padding: '0.32rem 0.45rem',
                                  borderRadius: '4px',
                                  background: 'var(--input-bg)',
                                  border: '1px solid var(--border-color)',
                                  color: 'var(--text-primary)',
                                  fontSize: '0.76rem'
                                }}
                              >
                                <option value="__ignore__">— Ignorar (não criar)</option>
                                <option value="__extra__">➕ Criar como item extra</option>
                                {rows.map((r) => (
                                  <option key={r.id} value={String(r.id)}>
                                    ✓ {r.produto_nome}
                                  </option>
                                ))}
                              </select>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', paddingTop: '0.2rem' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.82rem', color: 'var(--text-primary)', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={pasteAddExtras}
                      onChange={(e) => setPasteAddExtras(e.target.checked)}
                      style={{ accentColor: 'var(--accent-blue)', width: '16px', height: '16px', cursor: 'pointer' }}
                    />
                    Adicionar itens não encontrados como extras
                  </label>

                  <button
                    type="button"
                    disabled={!canApplyPaste}
                    onClick={handleApplyPastedList}
                    style={{
                      background: 'var(--accent-blue)',
                      color: '#fff',
                      border: 'none',
                      borderRadius: 'var(--radius-sm)',
                      padding: '0.55rem 1rem',
                      fontWeight: 600,
                      fontSize: '0.84rem',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      cursor: canApplyPaste ? 'pointer' : 'not-allowed',
                      opacity: canApplyPaste ? 1 : 0.5
                    }}
                  >
                    <Wand2 size={16} /> Aplicar Preços ao Formulário
                  </button>
                </div>
              </div>
            )}

            {pasteNotice && (
              <div className="bg-green-soft" style={{ marginTop: '0.5rem', padding: '0.55rem 0.9rem', borderRadius: 'var(--radius-sm)', fontSize: '0.82rem', fontWeight: 600 }}>
                {pasteNotice}
              </div>
            )}
          </div>

          {/* Fast price input table */}
          <div style={{ overflowX: 'auto', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
              <thead>
                <tr style={{ background: 'var(--input-bg)', borderBottom: '1px solid var(--border-color)', color: 'var(--text-secondary)', textAlign: 'left' }}>
                  <th style={{ padding: '0.65rem 0.75rem' }}>Produto</th>
                  <th style={{ padding: '0.65rem', width: '90px', textAlign: 'center' }}>Qtd</th>
                  <th style={{ padding: '0.65rem', width: '150px', textAlign: 'right' }}>Valor Unit. (R$)</th>
                  <th style={{ padding: '0.65rem', width: '110px', textAlign: 'center' }}>Indisponível</th>
                  <th style={{ padding: '0.65rem', width: '44px' }} />
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                      Nenhum item na lista de falta. Cole uma lista acima ou adicione produtos extras abaixo.
                    </td>
                  </tr>
                ) : (
                  rows.map((row) => {
                    const isExtra = String(row.id).startsWith('manual_');
                    const isUnavail = Boolean(unavailable[row.id]);
                    const rawVal = prices[row.id] || '';
                    const isInvalid = !isUnavail && String(rawVal).trim() !== '' && parsePrice(rawVal) === null;
                    return (
                      <tr key={row.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                        <td style={{ padding: '0.55rem 0.75rem', color: 'var(--text-primary)', fontWeight: 500 }}>
                          {row.produto_nome}
                        </td>
                        <td style={{ padding: '0.45rem 0.5rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                          {isExtra ? (
                            <input
                              type="number"
                              min="1"
                              step="1"
                              value={row.quantidade}
                              onChange={(e) => handleUpdateExtraQty(row.id, e.target.value)}
                              style={{
                                width: '64px',
                                padding: '0.35rem 0.45rem',
                                textAlign: 'center',
                                borderRadius: 'var(--radius-sm)',
                                background: 'var(--input-bg)',
                                border: '1px solid var(--border-color)',
                                color: 'var(--text-primary)'
                              }}
                            />
                          ) : (
                            `${row.quantidade} un`
                          )}
                        </td>
                        <td style={{ padding: '0.45rem 0.65rem', textAlign: 'right' }}>
                          <input
                            type="text"
                            inputMode="decimal"
                            disabled={isUnavail}
                            placeholder="0,00"
                            value={isUnavail ? '' : rawVal}
                            onChange={(e) => {
                              markInteracted();
                              setPrices((prev) => ({ ...prev, [row.id]: e.target.value }));
                            }}
                            style={{
                              width: '120px',
                              padding: '0.45rem 0.6rem',
                              textAlign: 'right',
                              borderRadius: 'var(--radius-sm)',
                              background: isUnavail ? 'transparent' : 'var(--input-bg)',
                              border: `1px solid ${isInvalid ? 'var(--status-red)' : 'var(--border-color)'}`,
                              color: isInvalid ? 'var(--status-red)' : 'var(--status-green)',
                              fontWeight: 'bold'
                            }}
                          />
                        </td>
                        <td style={{ padding: '0.45rem 0.65rem', textAlign: 'center' }}>
                          <input
                            type="checkbox"
                            checked={isUnavail}
                            onChange={(e) => handleToggleUnavailable(row.id, e.target.checked)}
                            style={{ accentColor: 'var(--status-red)', cursor: 'pointer', width: '16px', height: '16px' }}
                          />
                        </td>
                        <td style={{ padding: '0.45rem', textAlign: 'center' }}>
                          {isExtra && (
                            <button
                              type="button"
                              onClick={() => handleRemoveExtra(row.id)}
                              style={{ background: 'transparent', border: 'none', color: 'var(--status-red)', cursor: 'pointer' }}
                              title="Remover item extra"
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Add extra item */}
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              type="text"
              placeholder="Adicionar outro produto da folha (opcional)..."
              value={newExtraName}
              onChange={(e) => { markInteracted(); setNewExtraName(e.target.value); }}
              style={{ flex: '1 1 220px', padding: '0.55rem 0.75rem', borderRadius: 'var(--radius-sm)', background: 'var(--input-bg)', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}
            />
            <input
              type="number"
              min="1"
              step="1"
              placeholder="Qtd"
              value={newExtraQty}
              onChange={(e) => { markInteracted(); setNewExtraQty(e.target.value); }}
              style={{ width: '76px', padding: '0.55rem 0.6rem', textAlign: 'center', borderRadius: 'var(--radius-sm)', background: 'var(--input-bg)', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}
            />
            <input
              type="text"
              inputMode="decimal"
              placeholder="Preço (R$)"
              value={newExtraPrice}
              onChange={(e) => { markInteracted(); setNewExtraPrice(e.target.value); }}
              style={{ width: '120px', padding: '0.55rem 0.65rem', borderRadius: 'var(--radius-sm)', background: 'var(--input-bg)', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}
            />
            <button
              type="button"
              onClick={handleAddExtraItem}
              style={{ padding: '0.55rem 0.9rem', borderRadius: 'var(--radius-sm)', background: 'var(--btn-glass-bg)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.35rem', fontWeight: 'bold' }}
            >
              <Plus size={16} /> Incluir
            </button>
          </div>

          {errorMsg && (
            <div className="bg-red-soft" style={{ padding: '0.75rem 1rem', borderRadius: 'var(--radius-sm)', fontSize: '0.85rem' }}>
              {errorMsg}
            </div>
          )}

          {/* Footer summary + submit */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', borderTop: '1px solid var(--border-color)', paddingTop: '1rem' }}>
            <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', color: 'var(--text-primary)' }}>
                <CheckCircle2 size={16} color="var(--status-green)" /> {filledCount} item(ns) preenchido(s)
              </span>
              <span>
                Estimativa: <strong style={{ color: 'var(--status-green)' }}>{formatBRL(totalEstimate)}</strong>
              </span>
            </div>

            <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={handleSaveDraftAndClose}
                disabled={isSaving}
                style={{
                  padding: '0.7rem 1.05rem',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--btn-glass-bg)',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-primary)',
                  fontWeight: 600,
                  cursor: isSaving ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem'
                }}
              >
                <BookmarkPlus size={16} /> Salvar e Fechar (Rascunho)
              </button>
              <button
                type="submit"
                disabled={isSaving}
                style={{
                  padding: '0.7rem 1.35rem',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--status-green)',
                  border: 'none',
                  color: '#fff',
                  fontWeight: 'bold',
                  cursor: isSaving ? 'wait' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem'
                }}
              >
                {isSaving ? <Loader2 size={17} className="spinner" /> : <Save size={17} />}
                {isSaving ? 'Salvando...' : 'Salvar Cotação na Comparação'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
