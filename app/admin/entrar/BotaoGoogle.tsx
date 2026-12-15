'use client';

import { useState } from 'react';
import { GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import { authCliente, configuracaoCompleta } from '@/lib/firebase/client';

export function BotaoGoogle() {
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function entrar() {
    setErro('');
    if (!configuracaoCompleta()) return setErro('Firebase do navegador não configurado (NEXT_PUBLIC_FIREBASE_*).');
    setEnviando(true);
    try {
      const provedor = new GoogleAuthProvider();
      provedor.setCustomParameters({ prompt: 'select_account' });
      const { user } = await signInWithPopup(authCliente(), provedor);
      const resposta = await fetch('/api/sessao', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: await user.getIdToken() }),
      });
      // O cookie é o que vale; o login do SDK no navegador não precisa ficar.
      await signOut(authCliente());
      if (!resposta.ok) {
        const { erro: msg } = (await resposta.json().catch(() => ({}))) as { erro?: string };
        return setErro(msg ?? 'Não foi possível entrar.');
      }
      window.location.assign('/admin');
    } catch {
      setErro('Login cancelado ou bloqueado pelo navegador.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        onClick={entrar}
        disabled={enviando}
        className="btn"
        style={{ minHeight: 46 }}
      >
        {enviando && <span className="spin" />}
        {enviando ? 'Entrando…' : 'Entrar com Google'}
      </button>
      {erro && (
        <p role="alert" className="small" style={{ margin: 0, color: 'var(--bad)', fontWeight: 500 }}>
          {erro}
        </p>
      )}
    </div>
  );
}
