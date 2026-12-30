import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { X, FileSpreadsheet, Save, Loader2, Plus, Trash2, CheckCircle2 } from 'lucide-react';
import { parsePrice, formatBRL } from '../lib/formatters';

export default function ManualQuoteModal({
  isOpen,
  onClose,
  activeRecords = [],
  suppliers = [],
  storeName = 'Só Madeiras',
  onSaveQuote,
}) {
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
  }, []);

  const handleClose = useCallback(() => {
    if (isSaving) return;
    resetForm();
    onClose();
  }, [isSaving, resetForm, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleClose]);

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
    setSelectedSupplierId(supId);
    const sup = suppliers.find((s) => String(s.id) === String(supId));
    if (sup) {
      setSupplierName(sup.nome || '');
      setRepresentativeName(sup.representante || '');
      setSupplierPhone(sup.telefone || '');
    }
  };

  const handleAddExtraItem = () => {
    if (!newExtraName.trim()) return;
    const parsedQty = parseInt(newExtraQty, 10);
    const qty = Number.isFinite(parsedQty) && parsedQty > 0 ? parsedQty : 10;
    const id = `manual_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setExtraItems((prev) => [
      ...prev,
      { id, produto_nome: newExtraName.trim().toUpperCase(), setor: 'Geral', quantidade: qty }
    ]);
    if (newExtraPrice.trim()) {
      setPrices((prev) => ({ ...prev, [id]: newExtraPrice.trim() }));
    }
    setNewExtraName('');
    setNewExtraPrice('');
    setNewExtraQty('10');
  };

  const handleUpdateExtraQty = (id, rawQty) => {
    const parsed = parseInt(rawQty, 10);
    setExtraItems((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, quantidade: rawQty === '' ? '' : (Number.isFinite(parsed) && parsed > 0 ? parsed : 1) }
          : item
      )
    );
  };

  const handleRemoveExtra = (id) => {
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
    setUnavailable((prev) => ({ ...prev, [id]: checked }));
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

    const trimmedMinOrder = minOrderValue.trim();
    const parsedMinOrder = trimmedMinOrder ? parsePrice(trimmedMinOrder) : 0;
    if (trimmedMinOrder && parsedMinOrder === null) {
      setErrorMsg('O valor de Pedido Mínimo informado é inválido.');
      return;
    }

    const invalidProducts = [];
    const quoteItems = rows
      .map((row) => {
        const isUnavail = Boolean(unavailable[row.id]);
        if (isUnavail) {
          return {
            id: row.id,
            produto_nome: row.produto_nome,
            setor: row.setor || 'Geral',
            quantidade: Number(row.quantidade) > 0 ? Number(row.quantidade) : 10,
            price: null,
            indisponivel: true
          };
        }
        const rawPrice = prices[row.id];
        const hasText = rawPrice !== undefined && rawPrice !== null && String(rawPrice).trim() !== '';
        if (!hasText) return null;
        const price = parsePrice(rawPrice);
        if (price === null) {
          invalidProducts.push(row.produto_nome);
          return null;
        }
        return {
          id: row.id,
          produto_nome: row.produto_nome,
          setor: row.setor || 'Geral',
          quantidade: Number(row.quantidade) > 0 ? Number(row.quantidade) : 10,
          price,
          indisponivel: false
        };
      })
      .filter(Boolean);

    if (invalidProducts.length > 0) {
      setErrorMsg(`Preço inválido em: ${invalidProducts.join(', ')}. Use valores positivos como 12,50 ou 1.234,56.`);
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
      minOrderValue: parsedMinOrder || 0,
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

      resetForm();
      onClose();
    } catch (err) {
      setErrorMsg(err?.message || 'Erro ao salvar cotação manual.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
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
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '900px',
          maxHeight: '92vh',
          overflowY: 'auto',
          padding: '1.75rem',
          background: 'var(--bg-secondary)',
          position: 'relative'
        }}
      >
        <button
          type="button"
          onClick={handleClose}
          disabled={isSaving}
          aria-label="Fechar modal"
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

        <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', margin: '0 0 0.25rem 0', color: 'var(--status-green)' }}>
          <FileSpreadsheet size={22} /> Lançar Cotação Manual (Folha / WhatsApp)
        </h3>
        <p style={{ margin: '0 0 1.25rem 0', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          Quando o representante mandar uma folha, foto ou mensagem com os valores, digite os preços aqui. Ele entra na mesma comparação e simulação dos links!
        </p>

        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: '1.25rem' }}>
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
                onChange={(e) => setSupplierName(e.target.value)}
                style={{ width: '100%', padding: '0.65rem', borderRadius: 'var(--radius-sm)', background: 'var(--input-bg)', border: '1px solid var(--border-color)', color: '#fff' }}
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
                onChange={(e) => setRepresentativeName(e.target.value)}
                style={{ width: '100%', padding: '0.65rem', borderRadius: 'var(--radius-sm)', background: 'var(--input-bg)', border: '1px solid var(--border-color)', color: '#fff' }}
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
                onChange={(e) => setSupplierPhone(e.target.value)}
                style={{ width: '100%', padding: '0.65rem', borderRadius: 'var(--radius-sm)', background: 'var(--input-bg)', border: '1px solid var(--border-color)', color: '#fff' }}
              />
            </div>

            <div>
              <label style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '0.25rem' }}>
                Previsão Entrega
              </label>
              <input
                type="date"
                value={deliveryDate}
                onChange={(e) => setDeliveryDate(e.target.value)}
                style={{ width: '100%', padding: '0.65rem', borderRadius: 'var(--radius-sm)', background: 'var(--input-bg)', border: '1px solid var(--border-color)', color: '#fff' }}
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
                onChange={(e) => setPaymentTerms(e.target.value.toUpperCase())}
                style={{ width: '100%', padding: '0.65rem', borderRadius: 'var(--radius-sm)', background: 'var(--input-bg)', border: '1px solid var(--border-color)', color: '#fff' }}
              />
            </div>

            <div>
              <label style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '0.25rem' }}>
                Pedido Mínimo (R$)
              </label>
              <input
                type="text"
                inputMode="decimal"
                placeholder="EX: 300,00"
                value={minOrderValue}
                onChange={(e) => setMinOrderValue(e.target.value)}
                style={{ width: '100%', padding: '0.65rem', borderRadius: 'var(--radius-sm)', background: 'var(--input-bg)', border: '1px solid var(--border-color)', color: '#fff' }}
              />
            </div>
          </div>

          {/* Fast price input table */}
          <div style={{ overflowX: 'auto', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
              <thead>
                <tr style={{ background: 'rgba(255,255,255,0.04)', borderBottom: '1px solid var(--border-color)', color: 'var(--text-secondary)', textAlign: 'left' }}>
                  <th style={{ padding: '0.65rem 0.75rem' }}>Produto</th>
                  <th style={{ padding: '0.65rem', width: '96px', textAlign: 'center' }}>Qtd</th>
                  <th style={{ padding: '0.65rem', width: '150px', textAlign: 'right' }}>Valor Unit. (R$)</th>
                  <th style={{ padding: '0.65rem', width: '120px', textAlign: 'center' }}>Indisponível</th>
                  <th style={{ padding: '0.65rem', width: '48px' }} />
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                      Nenhum item na lista de falta. Adicione produtos extras abaixo.
                    </td>
                  </tr>
                ) : (
                  rows.map((row) => {
                    const isExtra = String(row.id).startsWith('manual_');
                    const isUnavail = Boolean(unavailable[row.id]);
                    return (
                      <tr key={row.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                        <td style={{ padding: '0.55rem 0.75rem', color: '#fff', fontWeight: 500 }}>
                          {row.produto_nome}
                        </td>
                        <td style={{ padding: '0.45rem 0.65rem', textAlign: 'center' }}>
                          {isExtra ? (
                            <input
                              type="number"
                              min="1"
                              value={row.quantidade}
                              onChange={(e) => handleUpdateExtraQty(row.id, e.target.value)}
                              aria-label={`Quantidade de ${row.produto_nome}`}
                              style={{
                                width: '70px',
                                padding: '0.4rem 0.4rem',
                                textAlign: 'center',
                                borderRadius: 'var(--radius-sm)',
                                background: 'var(--input-bg)',
                                border: '1px solid var(--border-color)',
                                color: '#fff',
                                fontWeight: 600
                              }}
                            />
                          ) : (
                            <span style={{ color: 'var(--text-secondary)' }}>{row.quantidade}</span>
                          )}
                        </td>
                        <td style={{ padding: '0.45rem 0.65rem', textAlign: 'right' }}>
                          <input
                            type="text"
                            inputMode="decimal"
                            disabled={isUnavail}
                            placeholder="0,00"
                            value={isUnavail ? '' : (prices[row.id] || '')}
                            onChange={(e) => setPrices((prev) => ({ ...prev, [row.id]: e.target.value }))}
                            style={{
                              width: '120px',
                              padding: '0.45rem 0.6rem',
                              textAlign: 'right',
                              borderRadius: 'var(--radius-sm)',
                              background: isUnavail ? 'rgba(255,255,255,0.03)' : 'var(--input-bg)',
                              border: '1px solid var(--border-color)',
                              color: 'var(--status-green)',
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
              onChange={(e) => setNewExtraName(e.target.value)}
              style={{ flex: '1 1 240px', padding: '0.55rem 0.75rem', borderRadius: 'var(--radius-sm)', background: 'var(--input-bg)', border: '1px solid var(--border-color)', color: '#fff' }}
            />
            <input
              type="number"
              min="1"
              placeholder="Qtd"
              value={newExtraQty}
              onChange={(e) => setNewExtraQty(e.target.value)}
              style={{ width: '80px', padding: '0.55rem 0.65rem', borderRadius: 'var(--radius-sm)', background: 'var(--input-bg)', border: '1px solid var(--border-color)', color: '#fff' }}
            />
            <input
              type="text"
              inputMode="decimal"
              placeholder="Preço (R$)"
              value={newExtraPrice}
              onChange={(e) => setNewExtraPrice(e.target.value)}
              style={{ width: '120px', padding: '0.55rem 0.65rem', borderRadius: 'var(--radius-sm)', background: 'var(--input-bg)', border: '1px solid var(--border-color)', color: '#fff' }}
            />
            <button
              type="button"
              onClick={handleAddExtraItem}
              style={{ padding: '0.55rem 0.9rem', borderRadius: 'var(--radius-sm)', background: 'var(--btn-glass-bg)', border: '1px solid var(--border-color)', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.35rem', fontWeight: 'bold' }}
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

            <div style={{ display: 'flex', gap: '0.6rem' }}>
              <button
                type="button"
                onClick={handleClose}
                disabled={isSaving}
                style={{ padding: '0.75rem 1.2rem', borderRadius: 'var(--radius-sm)', background: 'transparent', border: '1px solid var(--border-color)', color: 'var(--text-secondary)', cursor: isSaving ? 'not-allowed' : 'pointer' }}
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSaving}
                style={{
                  padding: '0.75rem 1.4rem',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--status-green)',
                  border: 'none',
                  color: '#fff',
                  fontWeight: 'bold',
                  cursor: isSaving ? 'wait' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem'
                }}
              >
                {isSaving ? <Loader2 size={17} /> : <Save size={17} />}
                {isSaving ? 'Salvando...' : 'Salvar Cotação na Comparação'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
