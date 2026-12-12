'use client';

/** "Próximas": a pauta do tema em ordem (↑ ↓ ×), "Gerar agora" de uma ideia e "Gerar mais 10 ideias". */

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { ESTIMATIVA_PAUTA, IDEIAS_POR_PAUTA } from '@/lib/pauta';
import type { Destino, Formato, IdeiaPauta } from '@/lib/tipos';
import { editarIdeiaPauta, gerarAgora, gerarPauta } from '../../acoes';
import { avisar } from '../../Avisos';
import { Icone, dinheiro } from '../../ui';

export function Pauta({ temaId, formato, destinos, pauta }: { temaId: string; formato: Formato; destinos: Destino[]; pauta: IdeiaPauta[] }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const editar = (titulo: string, acao: 'subir' | 'descer' | 'descartar') => iniciar(async () => void avisar(await editarIdeiaPauta(temaId, titulo, acao)));

  return (
    <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <h2 style={{ flex: 1 }}>Próximas ({pauta.length})</h2>
        <button type="button" className="btn sm" disabled={pendente} onClick={() => iniciar(async () => void avisar(await gerarPauta(temaId)))}>
          {pendente ? <span className="spin" /> : <Icone n="spark" s={15} />}
          {pauta.length ? `Gerar mais ${IDEIAS_POR_PAUTA} ideias` : `Gerar pauta (${IDEIAS_POR_PAUTA} ideias)`} · ≈ {dinheiro(ESTIMATIVA_PAUTA)}
        </button>
      </div>
      {pauta.length ? (
        <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {pauta.map((i, k) => (
            <li key={i.titulo} className="it" style={{ padding: 10, flexWrap: 'wrap', alignItems: 'flex-start' }}>
              <span className="small mu" style={{ minWidth: 24, fontWeight: 700 }}>
                {k + 1}.
              </span>
              <div style={{ flex: '1 1 220px', display: 'flex', flexDirection: 'column', gap: 2 }}>
                <b className="small">{i.titulo}</b>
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
