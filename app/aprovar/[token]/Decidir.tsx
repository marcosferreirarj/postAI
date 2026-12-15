'use client';

import { useState, useTransition } from 'react';
import { responder, type Resposta } from './acoes';

/** Nome de quem responde, "Aprovar" e "Pedir ajuste". */
export function Decidir({ token, semAjuste }: { token: string; /** Refações do plano já usadas. */ semAjuste: boolean }) {
  const [nome, setNome] = useState('');
  const [pedido, setPedido] = useState('');
  const [ajustando, setAjustando] = useState(false);
  const [r, setR] = useState<Resposta | null>(null);
  const [pendente, iniciar] = useTransition();
  const mandar = (acao: 'aprovar' | 'refazer') => iniciar(async () => setR(await responder(token, acao, nome, pedido)));

  if (r?.ok)
    return (
      <p role="status" style={{ margin: 0, padding: 14, borderRadius: 12, background: 'var(--oks)', color: 'var(--ok)', fontWeight: 600 }}>
        {r.msg}
      </p>
    );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        mandar(ajustando ? 'refazer' : 'aprovar');
      }}
      style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
    >
      <label className="f">
        Seu nome
        <input type="text" value={nome} onChange={(e) => setNome(e.target.value)} required minLength={2} maxLength={60} autoComplete="name" />
      </label>
      {ajustando && (
        <label className="f">
          O que precisa mudar?
          <textarea value={pedido} onChange={(e) => setPedido(e.target.value)} required minLength={3} maxLength={500} rows={3} autoFocus />
        </label>
      )}
      {r && !r.ok && (
        <p role="alert" className="small" style={{ margin: 0, color: 'var(--bad)', fontWeight: 600 }}>
          {r.erro}
        </p>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        <button className="btn" disabled={pendente} style={{ flex: '1 1 160px', minHeight: 48 }}>
          {pendente && <span className="spin" />}
          {ajustando ? 'Enviar pedido' : 'Aprovar'}
        </button>
        {!semAjuste && (
          <button type="button" className="btn2" disabled={pendente} onClick={() => setAjustando(!ajustando)} style={{ flex: '1 1 160px', minHeight: 48 }}>
            {ajustando ? 'Voltar' : 'Pedir ajuste'}
          </button>
        )}
      </div>
      {semAjuste && <span className="xs mu">Os ajustes deste post já foram usados. Para mudar algo, fale com quem mandou o link.</span>}
    </form>
  );
}
