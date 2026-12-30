import React, { createContext, useContext, useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { v4 as uuidv4 } from 'uuid';
import { correctSpellingAndUppercase } from '../lib/spellChecker';
import { safeJsonParse } from '../lib/formatters';

const DataContext = createContext();

export const useData = () => useContext(DataContext);

const normalizeQuote = (q) => ({
  id: q.id || uuidv4(),
  storeName: q.storeName || q.store_id || 'Só Madeiras',
  quoteLinkId: q.quoteLinkId || q.quote_link_id || 'default',
  supplierName: q.supplierName || q.supplier_name || 'Fornecedor',
  representativeName: q.representativeName || q.representative_name || '',
  supplierPhone: q.supplierPhone || q.supplier_phone || '',
  paymentTerms: q.paymentTerms || q.payment_terms || '',
  minOrderValue: q.minOrderValue ?? q.min_order_value ?? '',
  deliveryDate: q.deliveryDate || q.delivery_date || '',
  items: q.items || [],
  totalValue: Number(q.totalValue ?? q.total_value ?? 0),
  created_at: q.created_at || new Date().toISOString(),
  status: q.status || 'Pendente'
});

const enrichRecordWithStore = (r) => {
  if (!r) return r;
  return {
    ...r,
    loja: r.loja || 'Só Madeiras'
  };
};

const defaultSuppliersList = [
  { id: 'sup_1', nome: 'ATACADÃO MADEIRAS', representante: 'João Silva', telefone: '(79) 99811-2233', email: 'joao@atacadaomadeiras.com.br', ultimaCotacao: new Date().toISOString(), totalCotacoes: 5 },
  { id: 'sup_2', nome: 'DISTRIBUIDORA ESTÂNCIA', representante: 'Carlos Eduardo', telefone: '(79) 99122-4455', email: 'carlos@estancia.com.br', ultimaCotacao: new Date().toISOString(), totalCotacoes: 3 },
  { id: 'sup_3', nome: 'MEGA FORNECIMENTOS', representante: 'Luciana Santos', telefone: '(79) 98877-6655', email: 'luciana@mega.com.br', ultimaCotacao: new Date().toISOString(), totalCotacoes: 4 },
  { id: 'sup_4', nome: 'MADEIREIRA RIO REAL', representante: 'Marcos Oliveira', telefone: '(79) 99655-3322', email: 'marcos@rioreal.com.br', ultimaCotacao: new Date().toISOString(), totalCotacoes: 2 },
  { id: 'sup_5', nome: 'GIGA ATACADO DA CONSTRUÇÃO', representante: 'Fernando Costa', telefone: '(79) 98111-9988', email: 'fernando@giga.com.br', ultimaCotacao: new Date().toISOString(), totalCotacoes: 6 }
];

const safeLocalStorageSet = (key, value) => {
  try {
    const stringified = typeof value === 'string' ? value : JSON.stringify(value);
    localStorage.setItem(key, stringified);
    return true;
  } catch (err) {
    console.warn(`LocalStorage write warning for ${key}:`, err);
    if (key === '@MercadoriaData:records' && Array.isArray(value)) {
      try {
        const cleaned = value.map(item => {
          if (item && typeof item === 'object' && item.foto) {
            const { foto, ...rest } = item;
            return rest;
          }
          return item;
        });
        localStorage.setItem(key, JSON.stringify(cleaned));
        console.warn(`LocalStorage quota recovery: stripped photos from ${key}`);
        return true;
      } catch (e) {
        console.error(`LocalStorage quota recovery failed for ${key}:`, e);
        return false;
      }
    }
    return false;
  }
};

const DEMO_SUPPLIER_NAMES = new Set([
  'atacadão madeiras (teste)',
  'distribuidora estância (teste)',
  'mega fornecimentos (teste)'
]);

const defaultProductsList = [];
const defaultRecordsList = [];
const defaultPurchasesList = [];

export const DataProvider = ({ children }) => {
  const [records, setRecords] = useState(() => {
    const parsed = safeJsonParse(localStorage.getItem('@MercadoriaData:records'), [], true);
    return parsed.map(enrichRecordWithStore);
  });
  const [purchases, setPurchases] = useState(() =>
    safeJsonParse(localStorage.getItem('@MercadoriaData:purchases'), [], true)
  );
  const [products, setProducts] = useState(() =>
    safeJsonParse(localStorage.getItem('@MercadoriaData:products'), [], true)
  );
  const [deletedSupplierIds, setDeletedSupplierIds] = useState(() =>
    safeJsonParse(localStorage.getItem('@MercadoriaData:deleted_supplier_ids'), [], true)
  );

  const [suppliers, setSuppliers] = useState(() => {
    const delList = safeJsonParse(localStorage.getItem('@MercadoriaData:deleted_supplier_ids'), [], true);
    const parsed = safeJsonParse(localStorage.getItem('@MercadoriaData:suppliers'), null, true);
    const baseList = parsed || defaultSuppliersList;
    return baseList.filter(s => s && !delList.includes(s.id) && !delList.includes(String(s.id)) && !delList.includes((s.nome || '').toLowerCase().trim()));
  });
  const [supplierQuotes, setSupplierQuotes] = useState([]);
  const [economyHistory, setEconomyHistory] = useState([]);
  const [appSettings, setAppSettings] = useState(() => {
    const parsed = safeJsonParse(localStorage.getItem('@MercadoriaData:settings'), null);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { removeFromShortageWhen: 'chegou', ...parsed };
    }
    return { removeFromShortageWhen: 'chegou' };
  });

  const updateAppSettings = (patch) => {
    const next = { ...appSettings, ...patch };
    const ok = safeLocalStorageSet('@MercadoriaData:settings', next);
    setAppSettings(next);
    return { ok };
  };

  const isItemRemovedFromShortage = (record) => {
    if (!record) return false;
    if (appSettings.removeFromShortageWhen === 'comprou') {
      return Boolean(record.chegou) || record.status_compra === 'Comprou' || record.status_compra === 'Comprado';
    }
    return Boolean(record.chegou);
  };

  const [readNotificationIds, setReadNotificationIds] = useState(() => {
    const parsed = safeJsonParse(localStorage.getItem('@MercadoriaData:read_notifications'), [], true);
    return parsed.map(id => String(id));
  });
  const [archivedQuoteIds, setArchivedQuoteIds] = useState(() => {
    const parsed = safeJsonParse(localStorage.getItem('@MercadoriaData:archived_quote_ids'), [], true);
    return parsed.map(id => String(id));
  });
  const [loading, setLoading] = useState(true);

  // Load records, quotes and economy from local storage and Supabase
  useEffect(() => {
    const storedRecords = safeJsonParse(localStorage.getItem('@MercadoriaData:records'), null, true);
    if (storedRecords) {
      setRecords(storedRecords.map(enrichRecordWithStore));
    }

    const storedPurchases = safeJsonParse(localStorage.getItem('@MercadoriaData:purchases'), null, true);
    if (storedPurchases) {
      setPurchases(storedPurchases);
    }

    const storedQuotes = safeJsonParse(localStorage.getItem('@MercadoriaData:supplier_quotes'), null, true);
    if (storedQuotes) {
      const isFakeDemoQuote = (q) => {
        const linkId = String(q?.quoteLinkId || q?.quote_link_id || '');
        const supName = String(q?.supplierName || q?.supplier_name || '').toLowerCase().trim();
        return linkId.startsWith('quote_demo_') || DEMO_SUPPLIER_NAMES.has(supName);
      };
      const cleanedQuotes = storedQuotes.map(normalizeQuote).filter(q => !isFakeDemoQuote(q));
      if (cleanedQuotes.length !== storedQuotes.length) {
        safeLocalStorageSet('@MercadoriaData:supplier_quotes', cleanedQuotes);
      }
      setSupplierQuotes(cleanedQuotes);
    }

    // Remove only exact temporary test suppliers created by demo quotes, preserving deletedSupplierIds filter
    const storedSuppliersForCleanup = safeJsonParse(localStorage.getItem('@MercadoriaData:suppliers'), null, true);
    if (storedSuppliersForCleanup) {
      const delList = safeJsonParse(localStorage.getItem('@MercadoriaData:deleted_supplier_ids'), [], true);
      const cleanedSup = storedSuppliersForCleanup.filter(s => {
        if (!s) return false;
        const supName = String(s.nome || '').toLowerCase().trim();
        if (DEMO_SUPPLIER_NAMES.has(supName)) return false;
        if (delList.includes(s.id) || delList.includes(String(s.id)) || delList.includes(supName)) return false;
        return true;
      });
      if (cleanedSup.length !== storedSuppliersForCleanup.length) {
        safeLocalStorageSet('@MercadoriaData:suppliers', cleanedSup);
        setSuppliers(cleanedSup);
      }
    }

    const storedEconomy = safeJsonParse(localStorage.getItem('@MercadoriaData:economy_history'), null, true);
    if (storedEconomy) {
      setEconomyHistory(storedEconomy);
    }

    const fetchData = async () => {
      try {
        const [
          { data: localRecords, error: recErr },
          { data: localProducts, error: prodErr },
          { data: localSuppliers, error: supErr },
          { data: localQuotes, error: quoteErr }
        ] = await Promise.all([
          supabase.from('records').select('*').order('data_criacao', { ascending: false }),
          supabase.from('products').select('*').order('created_at', { ascending: false }),
          supabase.from('suppliers').select('*').order('nome', { ascending: true }),
          supabase.from('supplier_quotes').select('*').order('created_at', { ascending: false })
        ]);
        if (recErr) console.warn('Supabase records fetch warning:', recErr);
        if (prodErr) console.warn('Supabase products fetch warning:', prodErr);
        if (supErr) console.warn('Supabase suppliers fetch warning:', supErr);
        if (quoteErr) console.warn('Supabase supplier_quotes fetch warning:', quoteErr);
        if (localRecords) {
          setRecords(prev => {
            const enrichedDbRecords = localRecords.map(dbItem => {
              const localMatch = prev.find(p => p.id === dbItem.id);
              const base = localMatch ? { ...localMatch, ...dbItem } : dbItem;
              return enrichRecordWithStore(base);
            });

            const merged = [...enrichedDbRecords];
            prev.forEach(localItem => {
              const enrichedLocal = enrichRecordWithStore(localItem);
              if (!merged.some(dbItem => dbItem.id === enrichedLocal.id || (dbItem.produto_nome === enrichedLocal.produto_nome && dbItem.vendedor_nome === enrichedLocal.vendedor_nome && dbItem.data_criacao === enrichedLocal.data_criacao))) {
                merged.push(enrichedLocal);
              }
            });
            safeLocalStorageSet('@MercadoriaData:records', merged);
            return merged;
          });
        }
        if (localProducts && localProducts.length > 0) {
          setProducts(prev => {
            const map = new Map();
            localProducts.forEach(p => {
              const key = String(p?.nome || '').toLowerCase().trim();
              if (key) map.set(key, p);
            });
            prev.forEach(p => {
              const key = String(p?.nome || '').toLowerCase().trim();
              if (key && !map.has(key)) {
                map.set(key, p);
              }
            });
            const merged = Array.from(map.values());
            safeLocalStorageSet('@MercadoriaData:products', merged);
            return merged;
          });
        }
        if (localSuppliers) {
          const delList = safeJsonParse(localStorage.getItem('@MercadoriaData:deleted_supplier_ids'), [], true);
          const isDeleted = (s) => !s || delList.includes(s.id) || delList.includes(String(s.id)) || delList.includes(String(s.nome || '').toLowerCase().trim());

          setSuppliers(prev => {
            const norm = (str) => String(str || '').toLowerCase().trim();
            const merged = localSuppliers.filter(s => !isDeleted(s)).map(dbSup => {
              const localMatch = prev.find(p => String(p.id) === String(dbSup.id) || (norm(p.nome) && norm(p.nome) === norm(dbSup.nome)));
              return localMatch ? {
                ...localMatch,
                ...dbSup,
                email: dbSup.email || localMatch.email || '',
                observacao: dbSup.observacao || localMatch.observacao || '',
                ultimaCotacao: dbSup.ultimaCotacao || localMatch.ultimaCotacao || '',
                totalCotacoes: localMatch.totalCotacoes || dbSup.totalCotacoes || 1
              } : dbSup;
            });

            prev.forEach(localSup => {
              if (isDeleted(localSup)) return;
              const exists = merged.some(m => String(m.id) === String(localSup.id) || (norm(m.nome) && norm(m.nome) === norm(localSup.nome)));
              if (!exists) {
                merged.push(localSup);
              }
            });

            safeLocalStorageSet('@MercadoriaData:suppliers', merged);
            return merged;
          });
        }
        if (localQuotes && localQuotes.length > 0) {
          setSupplierQuotes(prev => {
            const normDb = localQuotes.map(normalizeQuote);
            const combined = [...prev];
            normDb.forEach(dbQ => {
              if (!combined.find(c => String(c.id) === String(dbQ.id))) {
                combined.push(dbQ);
              }
            });
            safeLocalStorageSet('@MercadoriaData:supplier_quotes', combined);
            return combined;
          });
        }
      } catch (err) {
        console.warn('Supabase fetch error, using local state:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
    const timeoutId = setTimeout(() => setLoading(false), 1500);

    // Supabase Real-time Subscriptions!
    const channel = supabase.channel('schema-db-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'records' }, (payload) => {
        if (payload.eventType === 'INSERT') {
          const incoming = enrichRecordWithStore(payload.new);
          saveRecords(prev => {
            if (prev.find(r => String(r.id) === String(incoming.id))) return prev;
            return [incoming, ...prev];
          });
        } else if (payload.eventType === 'UPDATE') {
          saveRecords(prev => prev.map(r =>
            String(r.id) === String(payload.new.id)
              ? enrichRecordWithStore({ ...r, ...payload.new, loja: payload.new.loja || r.loja })
              : r
          ));
        } else if (payload.eventType === 'DELETE') {
          saveRecords(prev => prev.filter(r => String(r.id) !== String(payload.old.id)));
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, (payload) => {
        if (payload.eventType === 'INSERT') {
          const incomingName = String(payload.new?.nome || '').toLowerCase().trim();
          saveProducts(prev => {
            if (prev.find(p => String(p.id) === String(payload.new.id) || (incomingName && String(p?.nome || '').toLowerCase().trim() === incomingName))) return prev;
            return [payload.new, ...prev];
          });
        } else if (payload.eventType === 'UPDATE') {
          saveProducts(prev => prev.map(p => String(p.id) === String(payload.new.id) ? { ...p, ...payload.new } : p));
        } else if (payload.eventType === 'DELETE') {
          saveProducts(prev => prev.filter(p => String(p.id) !== String(payload.old.id)));
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'suppliers' }, (payload) => {
        const delList = safeJsonParse(localStorage.getItem('@MercadoriaData:deleted_supplier_ids'), [], true);
        const isSupDeleted = (s) => !s || delList.includes(s.id) || delList.includes(String(s.id)) || delList.includes(String(s.nome || '').toLowerCase().trim());

        if (payload.eventType === 'INSERT') {
          if (isSupDeleted(payload.new)) return;
          saveSuppliers(prev => {
            if (prev.find(s => String(s.id) === String(payload.new.id))) return prev;
            return [...prev, payload.new].sort((a, b) => String(a?.nome || '').localeCompare(String(b?.nome || '')));
          });
        } else if (payload.eventType === 'UPDATE') {
          if (isSupDeleted(payload.new)) return;
          saveSuppliers(prev => prev
            .map(s => String(s.id) === String(payload.new.id) ? { ...s, ...payload.new } : s)
            .sort((a, b) => String(a?.nome || '').localeCompare(String(b?.nome || '')))
          );
        } else if (payload.eventType === 'DELETE') {
          saveSuppliers(prev => prev.filter(s => String(s.id) !== String(payload.old.id)));
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'supplier_quotes' }, (payload) => {
        if (payload.eventType === 'INSERT') {
          const incoming = normalizeQuote(payload.new);
          saveSupplierQuotes(prev => {
            if (prev.find(q => String(q.id) === String(incoming.id))) return prev;
            return [incoming, ...prev];
          });
        } else if (payload.eventType === 'UPDATE') {
          const incoming = normalizeQuote(payload.new);
          saveSupplierQuotes(prev => prev.map(q => {
            if (String(q.id) !== String(incoming.id)) return q;
            return {
              ...q,
              ...incoming,
              representativeName: incoming.representativeName || q.representativeName || '',
              paymentTerms: incoming.paymentTerms || q.paymentTerms || '',
              minOrderValue: incoming.minOrderValue !== '' && incoming.minOrderValue !== null && incoming.minOrderValue !== undefined
                ? incoming.minOrderValue
                : (q.minOrderValue ?? '')
            };
          }));
        } else if (payload.eventType === 'DELETE') {
          saveSupplierQuotes(prev => prev.filter(q => String(q.id) !== String(payload.old.id)));
        }
      })
      .subscribe();

    return () => {
      clearTimeout(timeoutId);
      supabase.removeChannel(channel);
    };
  }, []);

  const saveRecords = (updateFn) => {
    setRecords(prev => {
      const nextRecords = typeof updateFn === 'function' ? updateFn(prev) : updateFn;
      safeLocalStorageSet('@MercadoriaData:records', nextRecords);
      return nextRecords;
    });
  };

  const savePurchases = (updateFn) => {
    setPurchases(prev => {
      const next = typeof updateFn === 'function' ? updateFn(prev) : updateFn;
      safeLocalStorageSet('@MercadoriaData:purchases', next);
      return next;
    });
  };

  const saveSuppliers = (updateFn) => {
    setSuppliers(prev => {
      const next = typeof updateFn === 'function' ? updateFn(prev) : updateFn;
      safeLocalStorageSet('@MercadoriaData:suppliers', next);
      return next;
    });
  };

  const saveSupplierQuotes = (updateFn) => {
    setSupplierQuotes(prev => {
      const next = typeof updateFn === 'function' ? updateFn(prev) : updateFn;
      safeLocalStorageSet('@MercadoriaData:supplier_quotes', next);
      return next;
    });
  };

  const saveEconomyHistory = (updateFn) => {
    setEconomyHistory(prev => {
      const next = typeof updateFn === 'function' ? updateFn(prev) : updateFn;
      safeLocalStorageSet('@MercadoriaData:economy_history', next);
      return next;
    });
  };

  const saveProducts = (updateFn) => {
    setProducts(prev => {
      const next = typeof updateFn === 'function' ? updateFn(prev) : updateFn;
      safeLocalStorageSet('@MercadoriaData:products', next);
      return next;
    });
  };

  const updateProduct = async (id, nome, setor) => {
    saveProducts(prev => prev.map(p => p.id === id ? { ...p, nome: nome.trim(), setor: setor.trim() } : p));
    try {
      await supabase.from('products').update({ nome: nome.trim(), setor: setor.trim() }).eq('id', id);
    } catch (e) {}
  };

  const addProduct = async (nome, setor) => {
    const nameStd = nome.trim().toLowerCase();
    if (products.find(p => p.nome.toLowerCase() === nameStd)) {
      throw new Error('Produto já existente no catálogo!');
    }
    const newProduct = {
      id: uuidv4(),
      nome: nome.trim(),
      setor: setor.trim() || 'Geral'
    };
    saveProducts(prev => [newProduct, ...prev.filter(p => p.id !== newProduct.id)]);
    
    try {
      const { data, error } = await supabase.from('products').insert([{ nome: newProduct.nome, setor: newProduct.setor }]).select();
      if (!error && data && data.length > 0) {
        saveProducts(prev => [data[0], ...prev.filter(p => p.id !== newProduct.id && p.id !== data[0].id)]);
        return data[0];
      }
    } catch (e) {
      console.warn('Saved product locally:', e);
    }
    return newProduct;
  };

  const addSupplier = (nome, representante, telefone, email, observacao) => {
    if (!nome || !nome.trim()) return;
    addOrUpdateSupplierContact({ nome, representante, telefone, email, observacao }, { fromQuote: false });
  };

  const addOrUpdateSupplierContact = async (data, options = {}) => {
    const { fromQuote = false } = options;
    if (!data || !data.nome || !data.nome.trim()) {
      return { ok: false, error: 'Nome da empresa/fornecedor é obrigatório.', savedLocally: false };
    }
    const norm = (s) => String(s || '').toLowerCase().trim();
    const digitsOnly = (s) => String(s || '').replace(/\D/g, '');
    const searchName = norm(data.nome);
    const trimmedName = data.nome.trim();
    const trimmedRep = data.representante ? data.representante.trim() : 'Representante de Vendas';
    const trimmedPhone = data.telefone ? data.telefone.trim() : '';
    const phoneDigits = digitsOnly(trimmedPhone);
    const trimmedEmail = data.email ? data.email.trim() : '';
    const trimmedObs = data.observacao ? data.observacao.trim() : '';
    const tempId = uuidv4();

    // Compute updatedList / savedLocalItem OUTSIDE setSuppliers updater (StrictMode safe)
    const existingIdx = suppliers.findIndex(s => {
      if (norm(s?.nome) === searchName) return true;
      if (phoneDigits.length >= 10) {
        const sDigits = digitsOnly(s?.telefone);
        return sDigits.length >= 10 && sDigits === phoneDigits;
      }
      return false;
    });

    const existing = existingIdx >= 0 ? suppliers[existingIdx] : null;
    let savedLocalItem = null;
    let updatedList = [];

    if (existing) {
      savedLocalItem = {
        ...existing,
        nome: trimmedName,
        representante: trimmedRep || (existing.representante || 'Representante'),
        telefone: trimmedPhone || (existing.telefone || ''),
        email: trimmedEmail || (existing.email || ''),
        observacao: trimmedObs || (existing.observacao || ''),
        ultimaCotacao: fromQuote ? new Date().toISOString() : (existing.ultimaCotacao || new Date().toISOString()),
        totalCotacoes: fromQuote ? (existing.totalCotacoes || 0) + 1 : (existing.totalCotacoes || 1)
      };
      updatedList = [...suppliers];
      updatedList[existingIdx] = savedLocalItem;
    } else {
      savedLocalItem = {
        id: tempId,
        nome: trimmedName,
        representante: trimmedRep,
        telefone: trimmedPhone,
        email: trimmedEmail,
        observacao: trimmedObs,
        dataCadastro: new Date().toISOString(),
        ultimaCotacao: new Date().toISOString(),
        totalCotacoes: 1
      };
      updatedList = [savedLocalItem, ...suppliers];
    }

    safeLocalStorageSet('@MercadoriaData:suppliers', updatedList);
    setSuppliers(updatedList);

    // Remove both existing.id and searchName from deletedSupplierIds when re-adding
    const idsToRestore = new Set([searchName]);
    if (existing?.id !== undefined && existing?.id !== null) {
      idsToRestore.add(existing.id);
      idsToRestore.add(String(existing.id));
    }
    setDeletedSupplierIds(prev => {
      const next = prev.filter(id => !idsToRestore.has(id) && !idsToRestore.has(String(id)));
      if (next.length !== prev.length) {
        safeLocalStorageSet('@MercadoriaData:deleted_supplier_ids', next);
      }
      return next;
    });

    const hasPersistedDbId = Boolean(existing && existing.id && !String(existing.id).startsWith('sup_'));
    const dbPayload = {
      nome: trimmedName,
      representante: trimmedRep,
      telefone: trimmedPhone
    };

    try {
      const query = hasPersistedDbId
        ? supabase.from('suppliers').update(dbPayload).eq('id', existing.id).select()
        : supabase.from('suppliers').insert([dbPayload]).select();

      const { data: resultRows, error } = await query;

      if (error) {
        console.warn('Supabase suppliers sync warning (saved locally):', error);
        return { ok: true, savedLocally: true, synced: false, error, data: savedLocalItem };
      }

      if (resultRows && resultRows.length > 0) {
        const dbRow = resultRows[0];
        const targetLocalId = existing ? existing.id : tempId;
        saveSuppliers(prev => prev.map(s =>
          (String(s.id) === String(targetLocalId) || norm(s.nome) === searchName)
            ? { ...s, ...dbRow, email: s.email || trimmedEmail, observacao: s.observacao || trimmedObs }
            : s
        ));
        return { ok: true, savedLocally: true, synced: true, error: null, data: dbRow };
      }

      return { ok: true, savedLocally: true, synced: true, error: null, data: savedLocalItem };
    } catch (e) {
      console.warn('Supabase suppliers sync exception (saved locally):', e);
      return { ok: true, savedLocally: true, synced: false, error: e, data: savedLocalItem };
    }
  };

  const deleteSupplierContact = async (id) => {
    const targetIdStr = String(id);
    const supplierToDelete = suppliers.find(s => String(s.id) === targetIdStr);
    const deletedIdentifiers = [targetIdStr];
    if (supplierToDelete && supplierToDelete.nome) {
      deletedIdentifiers.push(supplierToDelete.nome.toLowerCase().trim());
    }

    setDeletedSupplierIds(prev => {
      const updatedDel = Array.from(new Set([...prev.map(String), ...deletedIdentifiers]));
      safeLocalStorageSet('@MercadoriaData:deleted_supplier_ids', updatedDel);
      return updatedDel;
    });

    saveSuppliers(prev => prev.filter(s =>
      String(s.id) !== targetIdStr &&
      (supplierToDelete?.nome ? String(s.nome || '').toLowerCase().trim() !== supplierToDelete.nome.toLowerCase().trim() : true)
    ));

    try {
      const { error } = await supabase.from('suppliers').delete().eq('id', id);
      if (error) {
        console.warn('Supabase delete supplier warning:', error);
        return { ok: false, error };
      }
      return { ok: true, error: null };
    } catch (e) {
      console.warn('Supabase delete supplier exception:', e);
      return { ok: false, error: e };
    }
  };

  const calculateUrgency = (atual, ideal) => {
    const numAtual = Number(atual);
    const numIdeal = ideal ? Number(ideal) : null;
    if (numAtual === 0) return 'Alta';
    if (!numIdeal) return 'Média'; // Fallback if no ideal
    if (numAtual < numIdeal * 0.3) return 'Alta';
    if (numAtual < numIdeal * 0.6) return 'Média';
    return 'Baixa';
  };

  const ALLOWED_DB_COLUMNS = [
    'id',
    'produto_nome',
    'vendedor_nome',
    'vendedor_id',
    'setor',
    'quantidade_atual',
    'quantidade_ideal',
    'chegou',
    'cliente_esperando',
    'foto',
    'urgencia',
    'status_compra',
    'data_criacao',
    'data_atualizacao',
    'comprador_nome'
  ];

  const sanitizeDbRecord = (record) => {
    const sanitized = {};
    ALLOWED_DB_COLUMNS.forEach(key => {
      if (record[key] !== undefined && record[key] !== null) {
        sanitized[key] = record[key];
      }
    });
    if (!sanitized.vendedor_id) {
      sanitized.vendedor_id = record.vendedor_id || 'u_vendedor_sistema';
    }
    return sanitized;
  };

  const addRecord = async (record) => {
    const formattedProductName = correctSpellingAndUppercase(record.produto_nome);
    const formattedSetor = correctSpellingAndUppercase(record.setor || 'Geral');
    const formattedVendedor = correctSpellingAndUppercase(record.vendedor_nome || '');

    const recordFormatted = {
      ...record,
      produto_nome: formattedProductName,
      setor: formattedSetor,
      vendedor_nome: formattedVendedor
    };

    const prodExists = products.find(p => p.nome.toLowerCase() === recordFormatted.produto_nome.toLowerCase());
    if (!prodExists) {
      const newProd = { id: uuidv4(), nome: recordFormatted.produto_nome, setor: recordFormatted.setor };
      setProducts(prev => [newProd, ...prev]);
      try {
        await supabase.from('products').insert([{ nome: recordFormatted.produto_nome, setor: recordFormatted.setor }]);
      } catch (e) {}
    }

    const urgency = calculateUrgency(recordFormatted.quantidade_atual, recordFormatted.quantidade_ideal);
    const newRecord = {
      id: recordFormatted.id || uuidv4(),
      ...recordFormatted,
      vendedor_id: recordFormatted.vendedor_id || 'u_vendedor_sistema',
      loja: recordFormatted.loja || 'Só Madeiras',
      urgencia: urgency,
      status_compra: recordFormatted.status_compra || 'Pendente',
      chegou: recordFormatted.chegou || false,
      data_criacao: new Date().toISOString(),
      data_atualizacao: new Date().toISOString(),
    };

    // Save immediately to React state AND localStorage so it is 100% persistent!
    saveRecords(prev => [newRecord, ...prev.filter(r => r.id !== newRecord.id)]);

    try {
      const dbInsert = sanitizeDbRecord(newRecord);
      delete dbInsert.id; // Let database assign ID or handle primary key
      const { data: insertedData, error } = await supabase.from('records').insert([dbInsert]).select();
      if (error) {
        console.warn('Supabase insert warning (record saved locally):', error);
      } else if (insertedData && insertedData.length > 0) {
        const fullRecord = { ...newRecord, ...insertedData[0] };
        saveRecords(prev => [fullRecord, ...prev.filter(r => r.id !== newRecord.id && r.id !== insertedData[0].id)]);
        return fullRecord;
      }
    } catch (e) {
      console.warn('Saved record locally (Supabase exception):', e);
    }
    return newRecord;
  };

  const updateRecordStatus = async (id, newStatus) => {
    if (!id) return;
    const shouldMarkArrived =
      newStatus === 'Chegou' ||
      (newStatus === 'Comprou' && appSettings.removeFromShortageWhen === 'comprou');

    saveRecords(prev => prev.map(r => (r.id === id || String(r.id) === String(id)) ? {
      ...r,
      status_compra: newStatus,
      chegou: shouldMarkArrived ? true : r.chegou,
      data_atualizacao: new Date().toISOString()
    } : r));
    try {
      const numId = Number(id);
      const targetId = !isNaN(numId) && String(numId) === String(id).trim() ? numId : id;
      const updateData = { status_compra: newStatus, data_atualizacao: new Date().toISOString() };
      if (shouldMarkArrived) updateData.chegou = true;
      const { error } = await supabase.from('records').update(updateData).eq('id', targetId);
      if (error) {
        console.warn('Supabase update status warning:', error);
        await supabase.from('records').update(updateData).eq('id', String(id));
      }
    } catch (e) {
      console.warn('Supabase update status exception:', e);
    }
  };

  const markAsArrived = async (id) => {
    if (!id) return;
    const now = new Date().toISOString();
    saveRecords(prev => prev.map(r => (r.id === id || String(r.id) === String(id)) ? {
      ...r,
      chegou: true,
      status_compra: r.status_compra || 'Pendente',
      data_atualizacao: now
    } : r));
    try {
      const numId = Number(id);
      const targetId = !isNaN(numId) && String(numId) === String(id).trim() ? numId : id;
      const updateData = { chegou: true, data_atualizacao: now };
      const { error } = await supabase.from('records').update(updateData).eq('id', targetId);
      if (error) {
        await supabase.from('records').update(updateData).eq('id', String(id));
      }
    } catch (e) {}
  };

  const deleteRecord = async (id) => {
    if (!id) return;
    saveRecords(prev => prev.filter(r => r.id !== id && String(r.id) !== String(id)));
    try {
      const numId = Number(id);
      const targetId = !isNaN(numId) && String(numId) === String(id).trim() ? numId : id;
      const { error } = await supabase.from('records').delete().eq('id', targetId);
      if (error) {
        console.warn('Supabase delete record warning:', error);
        await supabase.from('records').delete().eq('id', String(id)).catch(() => {});
      }
    } catch (e) {
      console.warn('Supabase delete record exception:', e);
    }
  };

  const addPurchase = (recordId, fornecedor, valorUnitario, quantidade, prodNomeOverride, options = {}) => {
    const { skipStatusUpdate = false } = options;
    const record = records.find(r => r.id === recordId || String(r.id) === String(recordId));
    const prodNome = prodNomeOverride || (record ? record.produto_nome : 'Produto');

    const newPurchase = {
      id: uuidv4(),
      record_id: recordId,
      produto_nome: prodNome,
      fornecedor,
      valor_unitario: Number(valorUnitario),
      quantidade: Number(quantidade),
      valor_total: Number(valorUnitario) * Number(quantidade),
      data_compra: new Date().toISOString()
    };

    savePurchases(prev => [newPurchase, ...prev]);
    if (recordId && !skipStatusUpdate) {
      if (appSettings.removeFromShortageWhen === 'comprou') {
        markAsArrived(recordId);
      } else {
        updateRecordStatus(recordId, 'Comprou');
      }
    }
    // Auto-save supplier only if non-empty
    if (fornecedor && String(fornecedor).trim()) {
      addOrUpdateSupplierContact({ nome: fornecedor }, { fromQuote: false });
    }
    return newPurchase;
  };

  const revertPurchaseToRecord = (recordId, currentUser) => {
    if (!recordId) return { success: false, message: 'Registro inválido.' };
    const record = records.find(r => String(r.id) === String(recordId));
    if (!record) return { success: false, message: 'Registro não encontrado.' };

    const norm = (s) => (s || '').toLowerCase().trim();
    const currentId = currentUser?.uid || currentUser?.id || '';
    const ownerId = record.vendedor_id || '';
    const currentName = norm(currentUser?.nome || currentUser?.username);
    const ownerName = norm(record.vendedor_nome);

    // STRICT PERMISSION: ONLY the exact seller who created this missing record can revert it!
    let isOwnerSeller = false;
    if (ownerId && ownerId !== 'u_vendedor_sistema') {
      isOwnerSeller = Boolean(currentId) && String(currentId) === String(ownerId);
    } else {
      if (!currentName || !ownerName) {
        return {
          success: false,
          message: '⚠️ Permissão negada! Não foi possível identificar o vendedor responsável.'
        };
      }
      isOwnerSeller = currentName === ownerName;
    }

    if (!isOwnerSeller) {
      return {
        success: false,
        message: `⚠️ Permissão negada! Apenas o vendedor "${record.vendedor_nome}" (que deu a baixa) tem permissão para devolver este item.`
      };
    }

    saveRecords(prev => prev.map(r => String(r.id) === String(recordId) ? {
      ...r,
      chegou: false,
      status_compra: 'Pendente',
      data_atualizacao: new Date().toISOString()
    } : r));

    savePurchases(prev => prev.filter(p => String(p.record_id) !== String(recordId)));

    try {
      const numId = Number(recordId);
      const targetId = !isNaN(numId) && String(numId) === String(recordId).trim() ? numId : recordId;
      supabase.from('records').update({
        chegou: false,
        status_compra: 'Pendente',
        data_atualizacao: new Date().toISOString()
      }).eq('id', targetId).then(({ error }) => {
        if (error) {
          supabase.from('records').update({
            chegou: false,
            status_compra: 'Pendente',
            data_atualizacao: new Date().toISOString()
          }).eq('id', String(recordId)).then().catch(() => {});
        }
      }).catch(() => {});
    } catch (e) {}

    return { success: true, message: `Mercadoria "${record.produto_nome}" devolvida para a lista de faltas com sucesso!` };
  };

  const refreshSupplierQuotes = async () => {
    try {
      const { data, error } = await supabase
        .from('supplier_quotes')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) {
        console.warn('Supabase refreshSupplierQuotes warning:', error);
        return { data: null, error };
      }

      if (Array.isArray(data)) {
        const normDb = data.map(normalizeQuote);
        saveSupplierQuotes(prev => {
          const merged = [...normDb];
          prev.forEach(localQ => {
            if (!merged.some(dbQ => String(dbQ.id) === String(localQ.id))) {
              merged.push(localQ);
            }
          });
          return merged;
        });
      }

      return { data, error: null };
    } catch (err) {
      console.warn('Supabase refreshSupplierQuotes exception:', err);
      return { data: null, error: err };
    }
  };

  const submitSupplierQuote = async (quoteData, options = {}) => {
    const { skipAgendaSync = false } = options;
    const dbPayload = {
      store_id: quoteData.storeName || 'Só Madeiras',
      quote_link_id: quoteData.quoteLinkId || 'default',
      supplier_name: quoteData.supplierName,
      supplier_phone: quoteData.supplierPhone || '',
      items: quoteData.items,
      total_value: quoteData.totalValue || 0,
      delivery_date: quoteData.deliveryDate || null
    };

    try {
      const { data, error } = await supabase
        .from('supplier_quotes')
        .insert([dbPayload])
        .select();

      if (error) {
        console.warn('Supabase submitSupplierQuote error:', error);
        return { ok: false, data: null, error };
      }

      const savedRow = data && data.length > 0 ? data[0] : null;
      const normalizedQuote = savedRow
        ? normalizeQuote({ ...quoteData, ...savedRow })
        : normalizeQuote({ ...quoteData, id: uuidv4(), created_at: new Date().toISOString() });

      saveSupplierQuotes(prev => [
        normalizedQuote,
        ...prev.filter(q => String(q.id) !== String(normalizedQuote.id))
      ]);

      // Auto-register representative contact into contact agenda!
      if (!skipAgendaSync) {
        addOrUpdateSupplierContact({
          nome: quoteData.supplierName,
          representante: quoteData.representativeName || '',
          telefone: quoteData.supplierPhone || ''
        }, { fromQuote: true });
      }

      return { ok: true, data: savedRow || normalizedQuote, error: null };
    } catch (err) {
      console.warn('Supabase submitSupplierQuote exception:', err);
      return { ok: false, data: null, error: err };
    }
  };

  const addMultipleSupplierQuotes = (quotesArray) => {
    const newQuotes = quotesArray.map(q => ({
      id: uuidv4(),
      ...q,
      created_at: new Date().toISOString()
    }));
    saveSupplierQuotes(prev => [...newQuotes, ...prev]);

    quotesArray.forEach(q => {
      addOrUpdateSupplierContact({
        nome: q.supplierName,
        representante: q.representativeName || '',
        telefone: q.supplierPhone || ''
      }, { fromQuote: true });
    });
  };

  const approveCheapestQuotes = (itemIds, quotesList) => {
    if (!itemIds || itemIds.length === 0 || !quotesList || quotesList.length === 0) return 0;

    let totalEconomiaGerada = 0;
    const newEconomyLogs = [];

    itemIds.forEach(recordId => {
      const record = records.find(r => String(r.id) === String(recordId));
      if (!record) return;

      // Collect all quoted prices for this item
      const itemQuotes = [];
      quotesList.forEach(q => {
        const itemObj = (q.items || []).find(it => String(it.id) === String(recordId) || it.produto_nome === record.produto_nome);
        if (itemObj && itemObj.price && Number(itemObj.price) > 0) {
          itemQuotes.push({
            supplierName: q.supplierName,
            price: Number(itemObj.price),
            quantidade: itemObj.quantidade || (record.quantidade_ideal ? Math.max(record.quantidade_ideal - record.quantidade_atual, 1) : 10)
          });
        }
      });

      if (itemQuotes.length === 0) return;

      // Sort by price ascending to find the cheapest
      itemQuotes.sort((a, b) => a.price - b.price);
      const cheapest = itemQuotes[0];
      const highest = itemQuotes[itemQuotes.length - 1];

      // Calculate savings compared to highest quoted price (or baseline)
      const qty = cheapest.quantidade;
      const refPrice = itemQuotes.length > 1 ? highest.price : (cheapest.price * 1.15);
      const economiaItem = (refPrice - cheapest.price) * qty;

      // Launch purchase
      addPurchase(record.id, cheapest.supplierName, cheapest.price, qty);

      if (economiaItem > 0) {
        totalEconomiaGerada += economiaItem;
        newEconomyLogs.push({
          id: uuidv4(),
          data: new Date().toISOString(),
          tipo: 'Inteligente',
          produto_nome: record.produto_nome,
          fornecedor_vencedor: cheapest.supplierName,
          quantidade: qty,
          preco_pago: cheapest.price,
          preco_referencia: refPrice,
          total_pago: cheapest.price * qty,
          economia_bruta: economiaItem,
          percentual_economia: Math.round(((refPrice - cheapest.price) / refPrice) * 100)
        });
      }
    });

    if (newEconomyLogs.length > 0) {
      saveEconomyHistory(prev => [...newEconomyLogs, ...prev]);
    }

    return totalEconomiaGerada;
  };

  const getProductPriceStats = (produto_nome) => {
    const prodPurchases = purchases.filter(p => p.produto_nome === produto_nome);
    if (prodPurchases.length === 0) return null;

    const lowestPurchase = prodPurchases.reduce((prev, curr) => (curr.valor_unitario < prev.valor_unitario ? curr : prev));
    const sortedByDate = [...prodPurchases].sort((a, b) => new Date(b.data_compra) - new Date(a.data_compra));
    const latestPurchase = sortedByDate[0];
    const avgPrice = prodPurchases.reduce((acc, curr) => acc + curr.valor_unitario, 0) / prodPurchases.length;

    return {
      historyCount: prodPurchases.length,
      menor_preco: lowestPurchase.valor_unitario,
      melhor_fornecedor: lowestPurchase.fornecedor,
      ultimo_preco: latestPurchase.valor_unitario,
      media_preco: avgPrice
    };
  };

  const getProductPriceHistory = (produto_nome) => {
    return purchases
      .filter(p => p.produto_nome === produto_nome)
      .sort((a, b) => new Date(b.data_compra) - new Date(a.data_compra))
      .slice(0, 100);
  };

  const addProductsBulk = async (lines, defaultSetor) => {
    let toInsertLocal = [];
    let toInsertDb = [];
    
    for (let line of lines) {
      const nameStd = line.trim().toLowerCase();
      if (!nameStd) continue;
      
      if (!products.find(p => p.nome.toLowerCase() === nameStd) && !toInsertLocal.find(p => p.nome.toLowerCase() === nameStd)) {
        const prodItem = {
          id: uuidv4(),
          nome: line.trim(),
          setor: defaultSetor || 'Geral'
        };
        toInsertLocal.push(prodItem);
        toInsertDb.push({
          nome: line.trim(),
          setor: defaultSetor || 'Geral'
        });
      }
    }
    
    if (toInsertLocal.length > 0) {
      saveProducts(prev => [...toInsertLocal, ...prev]);
      try {
        await supabase.from('products').insert(toInsertDb);
      } catch (e) {
        console.warn('Saved bulk products locally:', e);
      }
    }
    return toInsertLocal.length;
  };

  const clearSupplierQuotes = () => {
    setSupplierQuotes([]);
    localStorage.removeItem('@MercadoriaData:supplier_quotes');
  };

  const isQuoteArchived = (quoteId) => {
    if (quoteId === null || quoteId === undefined) return false;
    return archivedQuoteIds.includes(String(quoteId));
  };

  const archiveSupplierQuote = (quoteId) => {
    if (quoteId === null || quoteId === undefined) return;
    const strId = String(quoteId);
    setArchivedQuoteIds(prev => {
      if (prev.includes(strId)) return prev;
      const next = [...prev, strId];
      safeLocalStorageSet('@MercadoriaData:archived_quote_ids', next);
      return next;
    });
  };

  const archiveAllSupplierQuotes = (quoteIds = []) => {
    const idsToArchive = (Array.isArray(quoteIds) && quoteIds.length > 0
      ? quoteIds
      : supplierQuotes.map(q => q.id)
    ).filter(id => id !== null && id !== undefined).map(String);
    if (idsToArchive.length === 0) return;

    setArchivedQuoteIds(prev => {
      const next = Array.from(new Set([...prev, ...idsToArchive]));
      safeLocalStorageSet('@MercadoriaData:archived_quote_ids', next);
      return next;
    });
  };

  const unarchiveSupplierQuote = (quoteId) => {
    if (quoteId === null || quoteId === undefined) return;
    const strId = String(quoteId);
    setArchivedQuoteIds(prev => {
      const next = prev.filter(id => id !== strId);
      safeLocalStorageSet('@MercadoriaData:archived_quote_ids', next);
      return next;
    });
  };

  const deleteSupplierQuote = async (quoteId) => {
    if (quoteId === null || quoteId === undefined) {
      return { ok: false, error: 'ID da cotação inválido.' };
    }
    const strId = String(quoteId);

    // Remove locally first for responsive UI
    saveSupplierQuotes(prev => prev.filter(q => String(q.id) !== strId));
    setArchivedQuoteIds(prev => {
      if (!prev.includes(strId)) return prev;
      const next = prev.filter(id => id !== strId);
      safeLocalStorageSet('@MercadoriaData:archived_quote_ids', next);
      return next;
    });

    try {
      const numId = Number(quoteId);
      const targetId = !isNaN(numId) && String(numId) === strId.trim() ? numId : quoteId;
      let { error } = await supabase.from('supplier_quotes').delete().eq('id', targetId);
      if (error && targetId !== strId) {
        const retry = await supabase.from('supplier_quotes').delete().eq('id', strId);
        error = retry.error;
      }
      if (error) {
        console.warn('Supabase deleteSupplierQuote warning:', error);
        return { ok: false, error };
      }
      return { ok: true, error: null };
    } catch (err) {
      console.warn('Supabase deleteSupplierQuote exception:', err);
      return { ok: false, error: err };
    }
  };

  const addItemToSupplierQuote = async (quoteId, newItem) => {
    if (quoteId === null || quoteId === undefined) {
      return { ok: false, error: 'ID da cotação inválido.' };
    }
    const nome = String(newItem?.produto_nome || '').trim();
    if (!nome) {
      return { ok: false, error: 'Informe o nome do produto.' };
    }
    const isUnavail = Boolean(newItem?.indisponivel);
    const priceNum = isUnavail ? null : Number(newItem?.price);
    if (!isUnavail && (!Number.isFinite(priceNum) || priceNum <= 0)) {
      return { ok: false, error: 'Informe um preço unitário válido maior que zero.' };
    }
    const qtyNum = Math.max(1, Number(newItem?.quantidade) || 1);
    const strId = String(quoteId);
    const targetQuote = supplierQuotes.find(q => String(q.id) === strId);
    if (!targetQuote) {
      return { ok: false, error: 'Orçamento não encontrado.' };
    }

    const itemToAdd = {
      id: newItem?.id || `manual_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      produto_nome: nome.toUpperCase(),
      setor: newItem?.setor || 'Geral',
      quantidade: qtyNum,
      price: priceNum,
      indisponivel: isUnavail
    };

    const updatedItems = [...(targetQuote.items || []), itemToAdd];
    const totalCents = updatedItems.reduce((acc, it) => {
      if (it?.indisponivel) return acc;
      const p = Number(it?.price || 0);
      const q = Number(it?.quantidade || 1);
      if (!Number.isFinite(p) || p <= 0) return acc;
      return acc + Math.round(p * 100) * q;
    }, 0);
    const updatedTotal = totalCents / 100;

    saveSupplierQuotes(prev => prev.map(q =>
      String(q.id) === strId
        ? { ...q, items: updatedItems, totalValue: updatedTotal }
        : q
    ));

    try {
      const numId = Number(quoteId);
      const dbTargetId = !isNaN(numId) && String(numId) === strId.trim() ? numId : quoteId;
      let { error } = await supabase
        .from('supplier_quotes')
        .update({ items: updatedItems, total_value: updatedTotal })
        .eq('id', dbTargetId);
      if (error && dbTargetId !== strId) {
        const retry = await supabase
          .from('supplier_quotes')
          .update({ items: updatedItems, total_value: updatedTotal })
          .eq('id', strId);
        error = retry.error;
      }
      if (error) {
        console.warn('Supabase addItemToSupplierQuote warning:', error);
        return { ok: false, error, savedLocally: true };
      }
      return { ok: true, error: null, savedLocally: true };
    } catch (err) {
      console.warn('Supabase addItemToSupplierQuote exception:', err);
      return { ok: false, error: err, savedLocally: true };
    }
  };

  const markNotificationAsRead = (id) => {
    const strId = String(id);
    setReadNotificationIds(prev => {
      if (prev.includes(strId)) return prev;
      const updated = [...prev, strId];
      safeLocalStorageSet('@MercadoriaData:read_notifications', updated);
      return updated;
    });
  };

  const markAllNotificationsAsRead = (ids = []) => {
    const normalizedIds = ids.map(id => String(id));
    setReadNotificationIds(prev => {
      const set = new Set([...prev.map(String), ...normalizedIds]);
      const updated = Array.from(set);
      safeLocalStorageSet('@MercadoriaData:read_notifications', updated);
      return updated;
    });
  };

  const toggleNotificationRead = (id) => {
    const strId = String(id);
    setReadNotificationIds(prev => {
      const normalized = prev.map(String);
      const updated = normalized.includes(strId) ? normalized.filter(item => item !== strId) : [...normalized, strId];
      safeLocalStorageSet('@MercadoriaData:read_notifications', updated);
      return updated;
    });
  };

  return (
    <DataContext.Provider value={{ 
      records, 
      products,
      purchases,
      suppliers,
      supplierQuotes,
      economyHistory,
      loading,
      addRecord, 
      updateRecordStatus, 
      markAsArrived,
      calculateUrgency,
      addPurchase,
      revertPurchaseToRecord,
      addSupplier,
      addOrUpdateSupplierContact,
      deleteSupplierContact,
      submitSupplierQuote,
      addMultipleSupplierQuotes,
      clearSupplierQuotes,
      archivedQuoteIds,
      isQuoteArchived,
      archiveSupplierQuote,
      archiveAllSupplierQuotes,
      unarchiveSupplierQuote,
      deleteSupplierQuote,
      addItemToSupplierQuote,
      approveCheapestQuotes,
      getProductPriceStats,
      getProductPriceHistory,
      updateProduct,
      addProduct,
      addProductsBulk,
      deleteRecord,
      readNotificationIds,
      markNotificationAsRead,
      markAllNotificationsAsRead,
      toggleNotificationRead,
      appSettings,
      updateAppSettings,
      isItemRemovedFromShortage,
      refreshSupplierQuotes
    }}>
      {children}
    </DataContext.Provider>
  );
};
