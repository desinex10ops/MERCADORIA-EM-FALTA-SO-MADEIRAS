import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://wxsxsqfapoasmeixxkpa.supabase.co';
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_UG6nPGSPhrVTRHi1TnKw1Q_MYD1A939';

let client;

try {
  if (supabaseUrl && supabaseKey) {
    client = createClient(supabaseUrl, supabaseKey);
  }
} catch (e) {
  console.warn('Supabase initialization error, fallback activated:', e);
}

if (!client) {
  const notConfiguredResult = { data: [], error: { message: 'Supabase não configurado.' } };
  const dummyChain = {
    select: function() { return this; },
    insert: function() { return this; },
    update: function() { return this; },
    upsert: function() { return this; },
    delete: function() { return this; },
    eq: function() { return this; },
    neq: function() { return this; },
    gt: function() { return this; },
    gte: function() { return this; },
    lt: function() { return this; },
    lte: function() { return this; },
    like: function() { return this; },
    ilike: function() { return this; },
    in: function() { return this; },
    is: function() { return this; },
    order: function() { return this; },
    limit: function() { return this; },
    range: function() { return this; },
    single: function() { return this; },
    maybeSingle: function() { return this; },
    then: function(onFulfilled, onRejected) {
      return Promise.resolve(notConfiguredResult).then(onFulfilled, onRejected);
    },
    catch: function(onRejected) {
      return Promise.resolve(notConfiguredResult).catch(onRejected);
    }
  };

  client = {
    from: () => dummyChain,
    channel: () => ({
      on: function() { return this; },
      subscribe: function() {
        return { unsubscribe: () => {} };
      }
    }),
    removeChannel: () => {}
  };
}

export const supabase = client;
