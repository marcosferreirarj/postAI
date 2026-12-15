'use client';

import { useCallback, useState, type FormEvent } from 'react';
import { Turnstile } from './Turnstile';

/** E-mail e senha, e "Esqueci a senha" no mesmo lugar. */
export function FormSenha() {
  const [modo, setModo] = useState<'entrar' | 'esqueci'>('entrar');
  const [token, setToken] = useState('');
  const [volta, setVolta] = useState(0);
  const [erro, setErro] = useState('');
  const [enviado, setEnviado] = useState('');
  const [enviando, setEnviando] = useState(false);
  const aoMudar = useCallback((t: string) => setToken(t), []);

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const email = String(f.get('email') ?? '');
    setErro('');
    setEnviando(true);
    try {
      const r = await fetch(modo === 'entrar' ? '/api/sessao/senha' : '/api/sessao/esqueci', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, senha: f.get('senha') ?? undefined, turnstile: token }),
      });
      if (r.ok && modo === 'entrar') return window.location.assign('/');
      if (r.ok) setEnviado(email);
      else setErro(((await r.json().catch(() => ({}))) as { erro?: string }).erro ?? 'Não foi possível agora. Tente de novo.');
    } catch {
      setErro('Sem conexão. Tente de novo.');
    } finally {
      setEnviando(false);
      // O token da verificação vale uma vez só.
      setToken('');
      setVolta((v) => v + 1);
    }
  }

  if (enviado)
    return (
      <div role="status" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <p style={{ margin: 0 }}>Se <strong>{enviado}</strong> tiver conta, o link para criar a senha chega em alguns minutos. Confira também o spam.</p>
        <button type="button" className="btn2" onClick={() => { setEnviado(''); setModo('entrar'); }}>Voltar para o login</button>
      </div>
    );

  return (
    <form onSubmit={enviar} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <label className="f">
        E-mail
        <input type="email" name="email" autoComplete="username" required />
      </label>
      {modo === 'entrar' && (
        <label className="f">
          Senha
          <input type="password" name="senha" autoComplete="current-password" required />
        </label>
      )}
      <Turnstile key={volta} aoMudar={aoMudar} />
      <button type="submit" className="btn" style={{ minHeight: 46 }} disabled={enviando || !token}>
        {enviando && <span className="spin" />}
        {modo === 'entrar' ? (enviando ? 'Entrando…' : 'Entrar') : enviando ? 'Enviando…' : 'Mandar link por e-mail'}
      </button>
      {erro && <p role="alert" className="small" style={{ margin: 0, color: 'var(--bad)', fontWeight: 500 }}>{erro}</p>}
      <button type="button" className="btn2" onClick={() => { setErro(''); setModo(modo === 'entrar' ? 'esqueci' : 'entrar'); }}>
        {modo === 'entrar' ? 'Esqueci a senha' : 'Voltar para o login'}
      </button>
    </form>
  );
}
