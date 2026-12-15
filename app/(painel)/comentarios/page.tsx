import Link from 'next/link';
import { pode } from '@/lib/clientes';
import { exigirContexto } from '@/lib/contexto';
import { lerAutonomiaCache, listarComentarios } from '@/lib/dados';
import type { Comentario } from '@/lib/comentarios';
import { Cabecalho } from '../ui';
import { Comentarios } from './Comentarios';

const ABAS = [
  ['todos', 'Todos'],
  ['voce', 'Precisa de você'],
  ['ia', 'Respondidos pela IA'],
  ['ocultos', 'Ocultos'],
] as const;
type Aba = (typeof ABAS)[number][0];

const FILTRO: Record<Aba, (c: Comentario) => boolean> = {
  todos: () => true,
  voce: (c) => c.estado === 'precisa_voce' || c.estado === 'novo',
  ia: (c) => c.resposta?.origem === 'auto' && ['enviada', 'enviando', 'apagada'].includes(c.resposta.estado),
  ocultos: (c) => c.oculto,
};

export default async function PaginaComentarios({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const { cliente } = await exigirContexto();
  const piloto = pode(cliente, 'piloto');
  const [{ aba: pedida }, lista, cfg] = await Promise.all([searchParams, listarComentarios(150), lerAutonomiaCache()]);
  const aba: Aba = ABAS.some(([k]) => k === pedida) ? (pedida as Aba) : 'voce';
  const contagem = Object.fromEntries(ABAS.map(([k]) => [k, lista.filter(FILTRO[k]).length])) as Record<Aba, number>;
  return (
    <main>
      <Cabecalho
        titulo="Comentários"
        sub={
          <>
            Lidos no Instagram a cada 15 minutos.
            {pode(cliente, 'conversas') && (
              <>
                {' '}
                <Link href="/conversas?aba=regras">Comentário vira mensagem no Direct</Link>
              </>
            )}
            {piloto && (
              <>
                {' '}
                Respostas automáticas: <b>{cfg.respostas.modo === 'auto' ? 'ligadas' : cfg.respostas.modo === 'sugerir' ? 'só sugestão' : 'desligadas'}</b> (
                <Link href="/piloto">Piloto automático</Link>).
              </>
            )}
          </>
        }
      />
      <nav className="tabs" aria-label="Filtro dos comentários">
        {ABAS.map(([k, l]) => (
          <Link key={k} href={`/comentarios?aba=${k}`} className={aba === k ? 'on' : ''} aria-current={aba === k ? 'page' : undefined}>
            {l} <span className="mu">({contagem[k]})</span>
          </Link>
        ))}
      </nav>
      <Comentarios lista={lista.filter(FILTRO[aba])} vazio={aba === 'voce' ? 'Nenhum comentário esperando você.' : 'Nada por aqui ainda.'} />
    </main>
  );
}
