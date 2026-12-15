'use client';

import Script from 'next/script';
import { useEffect, useRef, useState } from 'react';

interface Api {
  render: (alvo: HTMLElement, o: Record<string, unknown>) => string;
  remove: (id: string) => void;
}
declare global {
  interface Window {
    turnstile?: Api;
  }
}

// As duas pontas usam o par oficial de teste somente no `next dev` (lib/turnstile.ts).
const SITE_KEY = process.env.NODE_ENV === 'development' ? '1x00000000000000000000AA' : process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

/** Verificação da Cloudflare. O token vale uma vez: troque a `key` deste componente para pedir outro. */
export function Turnstile({ aoMudar }: { aoMudar: (token: string) => void }) {
  const alvo = useRef<HTMLDivElement>(null);
  const [pronto, setPronto] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    const api = window.turnstile;
    if (!pronto || !SITE_KEY || !alvo.current || !api) return;
    const id = api.render(alvo.current, {
      sitekey: SITE_KEY,
      language: 'pt-br',
      callback: (t: string) => {
        setErro('');
        aoMudar(t);
      },
      'expired-callback': () => aoMudar(''),
      'error-callback': () => {
        aoMudar('');
        setErro('Não foi possível verificar. Confira sua conexão e recarregue a página.');
        return true;
      },
    });
    return () => {
      aoMudar('');
      api.remove(id);
    };
  }, [pronto, aoMudar]);

  return (
    <div style={{ minHeight: 65 }}>
      <div ref={alvo} />
      {SITE_KEY ? (
        <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" onReady={() => setPronto(true)} onError={() => setErro('A verificação não carregou. Confira sua conexão e recarregue a página.')} />
      ) : (
        <p role="alert" className="small" style={{ margin: 0, color: 'var(--bad)' }}>Verificação indisponível. Avise o suporte.</p>
      )}
      {erro && <p role="alert" className="small" style={{ margin: 0, color: 'var(--bad)' }}>{erro}</p>}
    </div>
  );
}
