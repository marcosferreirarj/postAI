'use client';

/** Lista de comentários: sugerir resposta (IA), editar e publicar, ignorar, apagar a resposta, mostrar de novo. */

import { useState, useTransition } from 'react';
import type { Comentario } from '@/lib/comentarios';
import { desfazerNoComentario, ignorarComentario, publicarResposta, sugerirResposta } from '../acoesComentarios';
import { avisar } from '../Avisos';
import { SoCusto } from '../Plano';
import { fdata } from '../ui';

const CATEGORIA: Record<string, string> = { elogio: 'Elogio', pergunta: 'Pergunta', preco: 'Preço/compra', reclamacao: 'Reclamação', sensivel: 'Sensível', spam: 'Spam' };
const ESTADO: Record<string, string> = { novo: 'Novo', classificado: 'Classificado', precisa_voce: 'Precisa de você', respondido: 'Respondido', ignorado: 'Ignorado', oculto: 'Oculto' };

function Cartao({ c }: { c: Comentario }) {
  const [texto, setTexto] = useState(c.resposta && c.resposta.estado === 'rascunho' ? c.resposta.texto : '');
  const [pendente, iniciar] = useTransition();
  const r = c.resposta;
  const publicada = r && ['enviando', 'enviada', 'publicar'].includes(r.estado);
  return (
    <article className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <header style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <b>@{c.autor}</b>
        <span className="xs mu">{fdata(c.em)}</span>
        {c.categoria && <span className="chip">{CATEGORIA[c.categoria] ?? c.categoria}</span>}
        <span className="chip c-brand">{ESTADO[c.estado] ?? c.estado}</span>
        {c.oculto && <span className="chip">Oculto no Instagram</span>}
        <span className="xs mu" style={{ marginLeft: 'auto' }}>
          Post #{c.item}
        </span>
      </header>
      <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{c.texto}</p>

      {c.dm && (
        <p className="small" style={{ margin: 0, color: c.dm.estado === 'erro' ? 'var(--bad)' : undefined }}>
          <b>{c.dm.estado === 'enviada' ? 'Recebeu a mensagem no Direct' : c.dm.estado === 'enviando' ? 'Mensagem no Direct saindo…' : 'A mensagem no Direct não saiu'}</b>
          {c.dm.erro && `: ${c.dm.erro}`}
        </p>
      )}

      {publicada && r && (
        <div className="small" style={{ padding: '8px 12px', borderRadius: 8, background: 'var(--vis)' }}>
          <b>{r.origem === 'auto' ? 'Resposta da IA' : 'Sua resposta'}</b>
          {r.estado !== 'enviada' && <span className="mu"> (saindo…)</span>}: {r.texto}
        </div>
      )}
      {r?.estado === 'apagada' && <p className="xs mu" style={{ margin: 0 }}>Resposta apagada: “{r.texto}”</p>}
      {r?.erro && !publicada && <p className="xs" style={{ margin: 0, color: 'var(--bad)' }}>Não saiu: {r.erro}</p>}

      {!publicada && !c.oculto && c.estado !== 'ignorado' && (
        <>
          <label className="f" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span className="xs mu">Resposta</span>
            <textarea rows={3} value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={2200} placeholder="Escreva ou peça uma sugestão" />
          </label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn2"
              disabled={pendente}
              onClick={() =>
                iniciar(async () => {
                  const s = await sugerirResposta(c.id);
                  if (s.ok) setTexto(s.texto);
                  else avisar(s);
                })
              }
            >
              Sugerir resposta<SoCusto> (≈ R$ 0,02)</SoCusto>
            </button>
            <button type="button" className="btn" disabled={pendente || !texto.trim()} onClick={() => iniciar(async () => void avisar(await publicarResposta(c.id, texto)))}>
              Publicar
            </button>
            <button type="button" className="btn2" disabled={pendente} onClick={() => iniciar(async () => void avisar(await ignorarComentario(c.id)))}>
              Ignorar
            </button>
          </div>
        </>
      )}
      {(r?.estado === 'enviada' || c.oculto) && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {r?.estado === 'enviada' && (
            <button type="button" className="btn2" disabled={pendente} onClick={() => iniciar(async () => void avisar(await desfazerNoComentario(c.id, 'resposta')))}>
              Apagar resposta
            </button>
          )}
          {c.oculto && (
            <button type="button" className="btn2" disabled={pendente} onClick={() => iniciar(async () => void avisar(await desfazerNoComentario(c.id, 'ocultarComentario')))}>
              Mostrar de novo
            </button>
          )}
        </div>
      )}
    </article>
  );
}

export function Comentarios({ lista, vazio }: { lista: Comentario[]; vazio: string }) {
  if (!lista.length) return <p className="mu">{vazio}</p>;
  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }} aria-label="Comentários">
      {lista.map((c) => (
        <Cartao key={`${c.id}-${c.estado}-${c.resposta?.estado ?? ''}`} c={c} />
      ))}
    </section>
  );
}
