'use client';

import { useCallback, useState, type FormEvent } from 'react';
import { Turnstile } from '../login/Turnstile';

export function FormCadastro() {
  const [token, setToken] = useState('');
  const [volta, setVolta] = useState(0);
  const [erro, setErro] = useState('');
  const [enviado, setEnviado] = useState('');
  const [enviando, setEnviando] = useState(false);
  const aoMudar = useCallback((t: string) => setToken(t), []);

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setErro('');
    setEnviando(true);
    try {
      const r = await fetch('/api/sessao/criar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nome: f.nome, email: f.email, whatsapp: f.whatsapp, turnstile: token }) });
      if (r.ok) setEnviado(f.email!);
      else setErro(((await r.json().catch(() => ({}))) as { erro?: string }).erro ?? 'Não foi possível agora. Tente de novo.');
    } catch {
      setErro('Sem conexão. Tente de novo.');
    } finally {
      setEnviando(false);
      setToken('');
      setVolta((v) => v + 1);
    }
  }

  if (enviado)
    return (
      <p role="status" style={{ margin: 0 }}>
        Mandamos um link para <strong>{enviado}</strong>. Abra o e-mail, crie a sua senha e entre. Confira também o spam.
      </p>
    );
  return (
    <form onSubmit={enviar} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <label className="f">
        Nome do negócio
        <input type="text" name="nome" required minLength={2} maxLength={80} autoComplete="organization" />
      </label>
      <label className="f">
        E-mail
        <input type="email" name="email" required maxLength={200} autoComplete="email" />
      </label>
      <label className="f">
        WhatsApp com DDD
        <input type="tel" name="whatsapp" required inputMode="tel" autoComplete="tel-national" placeholder="21 99999-8888" />
        <span className="xs mu">Os posts para aprovar chegam nele.</span>
      </label>
      <Turnstile key={volta} aoMudar={aoMudar} />
      <button type="submit" className="btn" style={{ minHeight: 46 }} disabled={enviando || !token}>
        {enviando && <span className="spin" />}
        Criar conta
      </button>
      {erro && (
        <p role="alert" className="small" style={{ margin: 0, color: 'var(--bad)', fontWeight: 500 }}>
          {erro}
        </p>
      )}
    </form>
  );
}
