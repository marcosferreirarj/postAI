'use client';

/** Sino das notificações: a contagem vem da casca (1 `count()` por página); a lista só carrega ao abrir. */

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { abrirNotificacoes, marcarLidas, type NotificacaoResumo } from './acoesNotificacoes';
import { Modal } from './Modal';
import { Icone, fdata } from './ui';

const COR: Record<string, string> = { erro: 'var(--bad)', orcamento: 'var(--wa)', esperando: 'var(--bi)', auto: 'var(--vi)', resumo: 'var(--ok)', sistema: 'var(--mu)' };

/** Botão do sino (menu lateral); o modal fica na raiz da casca e abre pelo evento `kina:sino`. */
export function BotaoSino({ naoLidas }: { naoLidas: number }) {
  return (
    <button type="button" className="btn2 ico" onClick={() => window.dispatchEvent(new Event('kina:sino'))} aria-label={`Notificações${naoLidas ? `: ${naoLidas} não lidas` : ''}`} style={{ position: 'relative', marginLeft: 'auto' }}>
      <Icone n="bell" />
      {naoLidas > 0 && (
        <span className="bdg" style={{ position: 'absolute', top: -6, right: -6 }}>
          {naoLidas > 99 ? '99+' : naoLidas}
        </span>
      )}
    </button>
  );
}

export function Sino() {
  const [aberto, setAberto] = useState(false);
  const [lista, setLista] = useState<NotificacaoResumo[] | null>(null);
  const [pendente, iniciar] = useTransition();
  const router = useRouter();
  useEffect(() => {
    const abrir = () => {
      setAberto(true);
      setLista(null);
      iniciar(async () => setLista(await abrirNotificacoes()));
    };
    window.addEventListener('kina:sino', abrir);
    return () => window.removeEventListener('kina:sino', abrir);
  }, []);
  const ir = (n: NotificacaoResumo) =>
    iniciar(async () => {
      if (!n.lida) await marcarLidas([n.id]);
      setAberto(false);
      if (n.link) router.push(n.link);
      else router.refresh();
    });
  return (
    <>
      <Modal aberto={aberto} onFechar={() => setAberto(false)} rotulo="Notificações">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <h2>Notificações</h2>
          <button
            type="button"
            className="btn2 sm"
            style={{ marginLeft: 'auto' }}
            disabled={pendente || !lista?.some((n) => !n.lida)}
            onClick={() =>
              iniciar(async () => {
                await marcarLidas();
                setLista((l) => l?.map((n) => ({ ...n, lida: true })) ?? null);
                router.refresh();
              })
            }
          >
            Marcar lidas
          </button>
          <button type="button" className="btn2 ico" onClick={() => setAberto(false)} aria-label="Fechar">
            <Icone n="x" />
          </button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: '60vh', overflowY: 'auto' }}>
          {lista === null ? (
            <span className="small mu" style={{ padding: 8 }}>
              Carregando…
            </span>
          ) : lista.length ? (
            lista.map((n) => (
              <button key={n.id} type="button" className="nv" onClick={() => ir(n)} disabled={pendente} style={{ flex: 'none', padding: '8px 10px', alignItems: 'flex-start', textAlign: 'left', fontWeight: n.lida ? 400 : 600, opacity: n.lida ? 0.75 : 1 }}>
                <i aria-hidden style={{ flex: 'none', width: 8, height: 8, marginTop: 7, borderRadius: 4, background: n.lida ? 'transparent' : (COR[n.tipo] ?? 'var(--mu)') }} />
                <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                  <span>{n.titulo}</span>
                  {n.texto && (
                    <span className="small mu" style={{ fontWeight: 400, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                      {n.texto}
                    </span>
                  )}
                  <span className="xs mu" style={{ fontWeight: 400 }}>
                    {fdata(n.criadaEm)}
                  </span>
                </span>
              </button>
            ))
          ) : (
            <span className="small mu" style={{ padding: 8 }}>
              Nenhuma notificação ainda.
            </span>
          )}
        </div>
      </Modal>
    </>
  );
}
