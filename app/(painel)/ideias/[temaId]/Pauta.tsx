'use client';

/** "Próximas": a pauta do tema em ordem (↑ ↓ ×), "Gerar agora" de uma ideia e "Gerar mais 10 ideias". */

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { ESTIMATIVA_PAUTA, IDEIAS_POR_PAUTA } from '@/lib/pauta';
import type { Destino, Formato, IdeiaPauta } from '@/lib/tipos';
import { editarIdeiaPauta, gerarAgora, gerarPauta } from '../../acoes';
import { avisar } from '../../Avisos';
import { usePlano } from '../../Plano';
import { Icone, dinheiro } from '../../ui';

export function Pauta({ temaId, formato, destinos, pauta, gerandoNoServidor }: { temaId: string; formato: Formato; destinos: Destino[]; pauta: IdeiaPauta[]; gerandoNoServidor: boolean }) {
  const router = useRouter();
  const custos = usePlano().tem('custos');
  const [emTransicao, iniciar] = useTransition();
  const [gerandoAqui, setGerando] = useState(false);
  // Página recarregada no meio: o servidor diz que segue gerando, e a Casca atualiza a tela quando acabar.
  const gerando = gerandoAqui || gerandoNoServidor;
  const pendente = emTransicao || gerando;
  const [antigas, setAntigas] = useState<string[] | null>(gerandoNoServidor ? pauta.map((i) => i.titulo) : null);
  const nova = (titulo: string) => !!antigas && !antigas.includes(titulo);
  const primeiraNova = pauta.find((i) => nova(i.titulo))?.titulo;
  const refNova = useRef<HTMLLIElement>(null);
  const editar = (titulo: string, acao: 'subir' | 'descer' | 'descartar') => iniciar(async () => void avisar(await editarIdeiaPauta(temaId, titulo, acao)));

  // As ideias novas entram no fim da lista, fora da tela: sem rolar até elas, parece que nada aconteceu.
  useEffect(() => {
    if (primeiraNova) refNova.current?.scrollIntoView({ block: 'center' });
  }, [primeiraNova]);

  // Fora da transição, como em Temas.tsx: os links do painel seguem livres durante a geração.
  const gerar = async () => {
    setAntigas(pauta.map((i) => i.titulo));
    setGerando(true);
    try {
      avisar(await gerarPauta(temaId));
    } catch (e) {
      avisar({ ok: false, erro: e instanceof Error ? e.message : String(e) });
    } finally {
      setGerando(false);
    }
  };

  return (
    <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <h2 style={{ flex: 1 }}>Próximas ({pauta.length})</h2>
        <button type="button" className="btn sm" disabled={pendente} onClick={gerar}>
          {gerando ? <span className="spin" /> : <Icone n="spark" s={15} />}
          {gerando ? `Gerando ${IDEIAS_POR_PAUTA} ideias… leva cerca de 1 min` : `${pauta.length ? `Gerar mais ${IDEIAS_POR_PAUTA} ideias` : `Gerar pauta (${IDEIAS_POR_PAUTA} ideias)`}${custos ? ` · ≈ ${dinheiro(ESTIMATIVA_PAUTA)}` : ''}`}
        </button>
      </div>
      {pauta.length ? (
        <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {pauta.map((i, k) => (
            <li key={i.titulo} ref={i.titulo === primeiraNova ? refNova : undefined} className="it" style={{ padding: 10, flexWrap: 'wrap', alignItems: 'flex-start' }}>
              <span className="small mu" style={{ minWidth: 24, fontWeight: 700 }}>
                {k + 1}.
              </span>
              <div style={{ flex: '1 1 220px', display: 'flex', flexDirection: 'column', gap: 2 }}>
                <b className="small">
                  {i.titulo} {nova(i.titulo) && <span className="chip c-ok">Nova</span>}
                </b>
                {i.descricao && <span className="xs mu">{i.descricao}</span>}
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="btn2 sm"
                  disabled={pendente}
                  onClick={() =>
                    iniciar(async () => {
                      const r = await gerarAgora({ formato, temaId, assunto: '', ideia: i.titulo, destinos });
                      avisar(r, r.ok ? { label: 'Ver', fn: () => router.push(`/aprovacoes?item=${r.codigo}`) } : {});
                    })
                  }
                >
                  Gerar agora
                </button>
                <button type="button" className="btn2 sm ico" style={{ width: 34 }} aria-label={`Subir: ${i.titulo}`} disabled={pendente || k === 0} onClick={() => editar(i.titulo, 'subir')}>
                  ↑
                </button>
                <button type="button" className="btn2 sm ico" style={{ width: 34 }} aria-label={`Descer: ${i.titulo}`} disabled={pendente || k === pauta.length - 1} onClick={() => editar(i.titulo, 'descer')}>
                  ↓
                </button>
                <button type="button" className="btn2 sm ico" style={{ width: 34 }} aria-label={`Descartar: ${i.titulo}`} disabled={pendente} onClick={() => editar(i.titulo, 'descartar')}>
                  <Icone n="x" s={15} />
                </button>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="small mu" style={{ margin: 0 }}>
          Pauta vazia: a agenda gera este tema no modo livre, sem repetir o que já saiu. Gere uma pauta para escolher a ordem dos assuntos.
        </p>
      )}
    </section>
  );
}
