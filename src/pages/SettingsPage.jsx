import React, { useState, useRef, useEffect } from 'react';
import Layout from '../components/Layout';
import { useData } from '../context/DataContext';
import { Settings, CheckCircle2, PackageCheck, ShoppingCart, ShieldCheck } from 'lucide-react';

export default function SettingsPage() {
  const { appSettings, updateAppSettings } = useData();
  const [savedToast, setSavedToast] = useState(false);
  const toastTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const currentRule = appSettings?.removeFromShortageWhen || 'chegou';

  const handleSelectRule = async (value) => {
    if (value === currentRule) return;
    const res = await updateAppSettings({ removeFromShortageWhen: value });
    if (res && res.ok === false) return;
    setSavedToast(true);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setSavedToast(false), 3000);
  };

  const options = [
    {
      value: 'chegou',
      title: 'Ao Conferente/Vendedor marcar "Chegou"',
      description:
        "O item continua na lista de falta após o comprador marcar 'Comprou' (mostrando que já foi comprado) e só sai quando o conferente/vendedor confirmar que chegou na loja.",
      icon: PackageCheck,
      accent: 'var(--status-green)',
      selectedBg: 'rgba(16, 185, 129, 0.1)'
    },
    {
      value: 'comprou',
      title: 'Ao Comprador marcar "Comprou"',
      description:
        "Assim que o comprador marcar 'Comprou', o item sai automaticamente da lista de falta e vai para o histórico.",
      icon: ShoppingCart,
      accent: 'var(--accent-blue)',
      selectedBg: 'rgba(59, 130, 246, 0.1)'
    }
  ];

  return (
    <Layout>
      <div style={{ display: 'grid', gap: '1.5rem', maxWidth: '820px', margin: '0 auto' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '1rem',
            borderBottom: '1px solid var(--border-color)',
            paddingBottom: '1rem'
          }}
        >
          <div>
            <h1 style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', margin: 0 }}>
              <Settings size={26} color="var(--accent-blue)" /> Configurações
            </h1>
            <p style={{ margin: '0.25rem 0 0', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
              Personalize o comportamento do controle de faltas da loja.
            </p>
          </div>
        </div>

        {savedToast && (
          <div
            className="glass-panel"
            style={{
              padding: '0.85rem 1.25rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.6rem',
              borderLeft: '4px solid var(--status-green)',
              color: 'var(--status-green)',
              fontWeight: 600,
              fontSize: '0.9rem'
            }}
          >
            <CheckCircle2 size={18} />
            Configuração salva com sucesso!
          </div>
        )}

        <div className="glass-panel" style={{ padding: '1.75rem' }}>
          <h2 style={{ margin: '0 0 0.5rem', fontSize: '1.15rem', color: 'var(--text-primary)' }}>
            Regra de Saída da Lista de Falta
          </h2>
          <p style={{ margin: '0 0 1.5rem', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
            Escolha em qual momento um produto deve sair da lista de faltas ativas e ir para o histórico.
          </p>

          <div style={{ display: 'grid', gap: '1rem' }}>
            {options.map((opt) => {
              const Icon = opt.icon;
              const isSelected = currentRule === opt.value;

              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handleSelectRule(opt.value)}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '1.25rem',
                    borderRadius: 'var(--radius-md)',
                    border: isSelected ? `2px solid ${opt.accent}` : '1px solid var(--border-color)',
                    background: isSelected ? opt.selectedBg : 'rgba(0, 0, 0, 0.15)',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '1rem',
                    transition: 'all 0.2s ease'
                  }}
                >
                  <div
                    style={{
                      padding: '0.65rem',
                      borderRadius: 'var(--radius-sm)',
                      background: isSelected ? opt.accent : 'rgba(255, 255, 255, 0.08)',
                      color: '#fff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0
                    }}
                  >
                    <Icon size={20} />
                  </div>

                  <div style={{ flex: 1 }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.5rem',
                        marginBottom: '0.35rem',
                        flexWrap: 'wrap'
                      }}
                    >
                      <span style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--text-primary)' }}>
                        {opt.title}
                      </span>
                      {isSelected && (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.3rem',
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            color: opt.accent
                          }}
                        >
                          <CheckCircle2 size={15} /> Ativo
                        </span>
                      )}
                    </div>
                    <p style={{ margin: 0, fontSize: '0.87rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                      {opt.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          <div
            style={{
              marginTop: '1.5rem',
              padding: '0.9rem 1rem',
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--border-color)',
              background: 'rgba(16, 185, 129, 0.06)',
              display: 'flex',
              alignItems: 'center',
              gap: '0.65rem',
              fontSize: '0.85rem',
              color: 'var(--text-secondary)'
            }}
          >
            <ShieldCheck size={18} color="var(--status-green)" style={{ flexShrink: 0 }} />
            <span>Nenhuma informação existente é apagada ao alternar esta configuração.</span>
          </div>
        </div>
      </div>
    </Layout>
  );
}
