import React, { createContext, useContext, useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { safeJsonParse } from '../lib/formatters';

const AuthContext = createContext(null);

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
};

const VALID_ROLES = ['comprador', 'cotador', 'vendedor'];

const normalizeUser = (u) => {
  if (!u || typeof u !== 'object') return u;
  const copy = { ...u };
  if (!copy.loja || copy.loja === 'Ki Madeiras') {
    copy.loja = 'Só Madeiras';
  }
  if (copy.role === 'admin_filial') {
    copy.role = 'comprador';
  }
  return copy;
};

const generateUid = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `u_${crypto.randomUUID()}`;
  }
  return `u_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
};

const defaultInitialUsers = [
  {
    uid: 'u_admin',
    username: 'admin',
    password: '123',
    role: 'comprador',
    nome: 'Juliano (Comprador Admin)',
    setor: 'Compras'
  },
  {
    uid: 'u_cotador',
    username: 'cotador',
    password: '123',
    role: 'cotador',
    nome: 'Carlos (Auxiliar de Cotações)',
    setor: 'Cotação & Vendas'
  },
  {
    uid: 'u_vendedor_matriz',
    username: 'vendedor_matriz',
    password: '123',
    role: 'vendedor',
    nome: 'Mateus (Vendedor)',
    setor: 'Balcão'
  }
];

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Synchronously initialize users list from localStorage or defaults
  const [usersInfo, setUsersInfo] = useState(() => {
    const delUsers = safeJsonParse(localStorage.getItem('@MercadoriaAuth:deleted_usernames'), [], true);

    const map = new Map();
    defaultInitialUsers.forEach(u => {
      if (!delUsers.includes(u.username.toLowerCase())) {
        map.set(u.username.toLowerCase(), normalizeUser(u));
      }
    });

    const parsed = safeJsonParse(localStorage.getItem('@MercadoriaAuth:users_list'), null, true);
    if (parsed) {
      parsed.forEach(u => {
        if (u && u.username && !delUsers.includes(u.username.toLowerCase())) {
          map.set(u.username.toLowerCase(), normalizeUser(u));
        }
      });
    }
    return Array.from(map.values());
  });

  // Persist usersInfo changes to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('@MercadoriaAuth:users_list', JSON.stringify(usersInfo));
    } catch (e) {
      console.warn('LocalStorage write warning for users_list:', e);
    }
  }, [usersInfo]);

  // Load active user and sync remote users on mount
  useEffect(() => {
    const fetchUsers = async () => {
      try {
        const { data } = await supabase.from('users').select('*');
        if (data && data.length > 0) {
          const delUsers = safeJsonParse(localStorage.getItem('@MercadoriaAuth:deleted_usernames'), [], true);

          setUsersInfo(prev => {
            const map = new Map();
            // Put remote users first
            data.forEach(u => {
              if (u && u.username && !delUsers.includes(u.username.toLowerCase())) {
                map.set(u.username.toLowerCase(), normalizeUser(u));
              }
            });
            // Supplement with local users
            prev.forEach(u => {
              if (u && u.username && !delUsers.includes(u.username.toLowerCase()) && !map.has(u.username.toLowerCase())) {
                map.set(u.username.toLowerCase(), normalizeUser(u));
              }
            });
            return Array.from(map.values());
          });
        }
      } catch (e) {}
    };

    const storedLocalUser = localStorage.getItem('@MercadoriaAuth:user');
    const storedSessionUser = sessionStorage.getItem('@MercadoriaAuth:user');
    if (storedLocalUser) {
      const parsed = safeJsonParse(storedLocalUser, null);
      if (parsed) setUser(normalizeUser(parsed));
    } else if (storedSessionUser) {
      const parsed = safeJsonParse(storedSessionUser, null);
      if (parsed) setUser(normalizeUser(parsed));
    }
    
    fetchUsers().finally(() => setLoading(false));
    const timer = setTimeout(() => setLoading(false), 1500);
    return () => clearTimeout(timer);
  }, []);

  const login = async (username, password, keepConnected = true) => {
    const searchUsername = (username || '').trim().toLowerCase();
    
    let foundUser = null;

    // Check loaded users list first
    const norm = (s) => (s || '').trim().toLowerCase();
    foundUser = usersInfo.find(u => norm(u.username) === searchUsername && String(u.password) === String(password));

    // Try Supabase if not found locally
    if (!foundUser) {
      try {
        const { data: dbUsers } = await supabase
          .from('users')
          .select('*')
          .eq('username', searchUsername)
          .eq('password', password);

        if (dbUsers && dbUsers.length > 0) {
          foundUser = dbUsers[0];
        }
      } catch (e) {}
    }

    if (!foundUser) {
      throw new Error('Usuário ou senha inválidos.');
    }

    const normalizedUser = normalizeUser(foundUser);
    setUser(normalizedUser);
    
    if (keepConnected) {
      localStorage.setItem('@MercadoriaAuth:user', JSON.stringify(normalizedUser));
      sessionStorage.removeItem('@MercadoriaAuth:user');
    } else {
      sessionStorage.setItem('@MercadoriaAuth:user', JSON.stringify(normalizedUser));
      localStorage.removeItem('@MercadoriaAuth:user');
    }
    
    return normalizedUser;
  };

  const registerUser = (userData, paramNome, paramSetor, paramLoja, paramRole) => {
    let input = {};
    if (typeof userData === 'object' && userData !== null) {
      input = userData;
    } else {
      input = {
        username: userData,
        nome: paramNome,
        setor: paramSetor,
        loja: paramLoja,
        role: paramRole
      };
    }

    const usernameStandard = (input.username || '').trim().toLowerCase();
    const nomeStr = (input.nome || '').trim();

    if (!usernameStandard || !nomeStr) {
      return { success: false, message: 'Por favor, preencha o nome de usuário e o nome completo.' };
    }

    const norm = (s) => (s || '').trim().toLowerCase();
    const existingUser = usersInfo.find(u => norm(u.username) === usernameStandard);
    if (existingUser) {
      return { success: false, message: 'Já existe um membro cadastrado com este nome de usuário / login.' };
    }

    // Clear from deleted_usernames if re-registering a previously deleted username
    const delUsers = safeJsonParse(localStorage.getItem('@MercadoriaAuth:deleted_usernames'), [], true);
    if (delUsers.includes(usernameStandard)) {
      const nextDel = delUsers.filter(u => u !== usernameStandard);
      localStorage.setItem('@MercadoriaAuth:deleted_usernames', JSON.stringify(nextDel));
    }

    const newUser = normalizeUser({
      uid: generateUid(),
      username: usernameStandard,
      password: input.password ? String(input.password).trim() : '123',
      role: VALID_ROLES.includes(input.role) ? input.role : 'cotador',
      nome: nomeStr,
      setor: (input.setor || 'Geral').trim(),
      loja: input.loja || 'Só Madeiras'
    });

    const updatedUsers = [newUser, ...usersInfo];
    setUsersInfo(updatedUsers);

    try {
      supabase.from('users').insert([newUser]).then().catch(() => {});
    } catch (e) {}

    return { success: true, user: newUser };
  };

  const updateUserRole = (username, newRole) => {
    if (!VALID_ROLES.includes(newRole)) {
      console.warn(`Invalid role ignored: ${newRole}`);
      return { ok: false, error: 'Perfil inválido.' };
    }
    const norm = (s) => (s || '').trim().toLowerCase();
    const targetNorm = norm(username);

    setUsersInfo(prev => prev.map(u => norm(u.username) === targetNorm ? normalizeUser({ ...u, role: newRole }) : u));

    if (user && norm(user.username) === targetNorm) {
      const updatedSession = normalizeUser({ ...user, role: newRole });
      setUser(updatedSession);
      if (localStorage.getItem('@MercadoriaAuth:user')) {
        localStorage.setItem('@MercadoriaAuth:user', JSON.stringify(updatedSession));
      } else if (sessionStorage.getItem('@MercadoriaAuth:user')) {
        sessionStorage.setItem('@MercadoriaAuth:user', JSON.stringify(updatedSession));
      }
    }

    try {
      supabase.from('users').update({ role: newRole }).eq('username', targetNorm).then().catch(() => {});
    } catch (e) {}

    return { ok: true, error: null };
  };

  const changePassword = async (newPassword) => {
    if (!user) return { ok: false, error: 'Nenhum usuário autenticado.' };
    const cleanPassword = typeof newPassword === 'string' ? newPassword.trim() : '';
    if (cleanPassword.length < 6) {
      return { ok: false, error: 'A nova senha deve ter pelo menos 6 caracteres.' };
    }

    try {
      const { error } = await supabase.from('users').update({ password: cleanPassword }).eq('uid', user.uid);
      if (error) {
        console.warn('Supabase changePassword warning:', error);
      }
    } catch (e) {
      return { ok: false, error: e?.message || 'Erro ao atualizar senha.' };
    }

    setUsersInfo(prev => prev.map(u => u.uid === user.uid ? normalizeUser({ ...u, password: cleanPassword }) : u));
    
    const updatedSession = normalizeUser({ ...user, password: cleanPassword });
    setUser(updatedSession);
    
    if (localStorage.getItem('@MercadoriaAuth:user')) {
      localStorage.setItem('@MercadoriaAuth:user', JSON.stringify(updatedSession));
    } else if (sessionStorage.getItem('@MercadoriaAuth:user')) {
      sessionStorage.setItem('@MercadoriaAuth:user', JSON.stringify(updatedSession));
    }

    return { ok: true, error: null };
  };

  const deleteUser = async (target) => {
    const norm = (s) => (s || '').trim().toLowerCase();
    const targetNorm = norm(target);

    const matchedUser = usersInfo.find(u => norm(u.username) === targetNorm || String(u.uid) === String(target));
    const resolvedUsername = matchedUser ? norm(matchedUser.username) : targetNorm;

    // Save to deleted usernames list
    const delUsers = safeJsonParse(localStorage.getItem('@MercadoriaAuth:deleted_usernames'), [], true);
    if (resolvedUsername && !delUsers.includes(resolvedUsername)) {
      delUsers.push(resolvedUsername);
      localStorage.setItem('@MercadoriaAuth:deleted_usernames', JSON.stringify(delUsers));
    }

    setUsersInfo(prev => prev.filter(u => norm(u.username) !== resolvedUsername && String(u.uid) !== String(target)));

    if (user && (norm(user.username) === resolvedUsername || String(user.uid) === String(target))) {
      logout();
    }

    try {
      await supabase.from('users').delete().eq('username', resolvedUsername);
    } catch (e) {}
  };

  const logout = () => {
    setUser(null);
    localStorage.removeItem('@MercadoriaAuth:user');
    sessionStorage.removeItem('@MercadoriaAuth:user');
  };

  return (
    <AuthContext.Provider value={{ 
      user, 
      users: usersInfo, 
      usersList: usersInfo, 
      login, 
      logout, 
      loading, 
      registerUser, 
      updateUserRole, 
      changePassword, 
      deleteUser 
    }}>
      {children}
    </AuthContext.Provider>
  );
};
