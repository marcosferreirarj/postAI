/** Página pública do link de aprovação (agência): prévia, legenda e a resposta do cliente dela. Sem login. */
import type { ReactNode } from 'react';
import { Previa } from '../../(painel)/Previa';
import { FMT } from '../../(painel)/ui';
import { acaoPublica } from '@/lib/aprovacaoPublica';
import { refacaoBloqueada } from '@/lib/limites';
import { linksDoItem } from '@/lib/midiaPainel';
import { Decidir } from './Decidir';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Aprovar post', referrer: 'same-origin' as const };

const Quadro = ({ titulo, children }: { titulo: string; children: ReactNode }) => (
  <main style={{ margin: '0 auto', maxWidth: 780, width: '100%' }}>
    <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <h1 style={{ fontSize: 20 }}>{titulo}</h1>
      {children}
    </section>
  </main>
);

export default async function Aprovar({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const a = await acaoPublica(token);
  if (!a)
    return (
      <Quadro titulo="Link vencido">
        <p style={{ margin: 0 }}>Este link venceu ou não vale mais. Peça um novo a quem mandou.</p>
      </Quadro>
    );
  const { item } = a;
  const esperando = item.status === 'PENDENTE_APROVACAO' && (!item.versoes?.length || !!item.versaoEscolhida);
  // Só o que a página mostra vai para o navegador: o item inteiro leva notas e textos internos.
  const previa = { codigo: item.codigo, formato: item.formato, status: item.status, etapa: null, agendadoPara: item.agendadoPara, textoAlt: item.textoAlt, tema: '', legenda: item.legenda, midias: await linksDoItem(item.arquivos) };
  return (
    <Quadro titulo={`${a.marca}: ${FMT[item.formato].n.toLowerCase()} para aprovar`}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24 }}>
        <div className="pv">
          <Previa it={previa} />
        </div>
        <div style={{ flex: '1 1 300px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <b className="small">Legenda</b>
            <p style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{item.legenda}</p>
          </div>
          {esperando ? (
            <Decidir token={token} semAjuste={!!refacaoBloqueada(a.cliente.limites, item.refacoes ?? 0)} />
          ) : (
            <p role="status" style={{ margin: 0, padding: 14, borderRadius: 12, background: 'var(--sf2)' }}>
              {['APROVADO', 'AGENDADO', 'PUBLICANDO', 'PUBLICADO'].includes(item.status) ? 'Este post já foi aprovado.' : 'Este post está sendo ajustado. Use o mesmo link mais tarde para ver a nova versão.'}
            </p>
          )}
        </div>
      </div>
    </Quadro>
  );
}
