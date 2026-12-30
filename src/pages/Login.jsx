import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { PackageOpen } from 'lucide-react';

export default function Login() {
  const { login } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [keepConnected, setKeepConnected] = useState(true);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setIsSubmitting(true);
    try {
      await login(username, password, keepConnected);
    } catch (err) {
      setError(err?.message || 'Erro ao fazer login. Verifique suas credenciais.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
      <div className="glass-panel" style={{ width: '100%', maxWidth: '400px', padding: '2rem' }}>
        <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
          <PackageOpen size={48} color="var(--accent-blue)" style={{ marginBottom: '1rem' }} />
          <h2>Controle de Faltas</h2>
          <p>Login na sua conta</p>
        </div>

        {error && (
          <div className="bg-red-soft" style={{ padding: '0.75rem', borderRadius: 'var(--radius-sm)', marginBottom: '1rem', fontSize: '0.875rem' }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div>
            <label htmlFor="login-username" style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.875rem', color: 'var(--text-secondary)' }}>Usuário</label>
            <input 
              id="login-username"
              type="text" 
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Ex: admin"
              autoComplete="username"
              style={{
                width: '100%', padding: '0.75rem 1rem', borderRadius: 'var(--radius-sm)', 
                background: 'var(--input-bg)', border: '1px solid var(--border-color)',
                color: 'var(--text-primary)', transition: 'border-color var(--transition-fast)'
              }}
              required 
            />
          </div>
          <div>
            <label htmlFor="login-password" style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.875rem', color: 'var(--text-secondary)' }}>Senha</label>
            <input 
              id="login-password"
              type="password" 
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Digite sua senha"
              autoComplete="current-password"
              style={{
                width: '100%', padding: '0.75rem 1rem', borderRadius: 'var(--radius-sm)', 
                background: 'var(--input-bg)', border: '1px solid var(--border-color)',
                color: 'var(--text-primary)'
              }}
              required 
            />
          </div>
          
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <input 
              type="checkbox" 
              id="keepConnected" 
              checked={keepConnected} 
              onChange={(e) => setKeepConnected(e.target.checked)} 
              style={{ cursor: 'pointer', width: '16px', height: '16px', accentColor: 'var(--accent-blue)' }} 
            />
            <label htmlFor="keepConnected" style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', cursor: 'pointer', userSelect: 'none' }}>
              Manter conectado
            </label>
          </div>

          <button 
            type="submit" 
            disabled={isSubmitting}
            style={{
              background: 'var(--accent-blue)', color: '#fff', padding: '0.75rem', borderRadius: 'var(--radius-sm)',
              border: 'none', fontWeight: '600', cursor: isSubmitting ? 'not-allowed' : 'pointer',
              opacity: isSubmitting ? 0.7 : 1, marginTop: '1rem'
            }}
          >
            {isSubmitting ? 'Entrando...' : 'Entrar'}
          </button>
        </form>

      </div>
    </div>
  );
}
