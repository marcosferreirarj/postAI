import Link from 'next/link';
import { despachadas, lerPerfilCache, listarAgendas, listarCampeoes, listarIdeias, listarItens, listarPrintsCache, listarTemasCache } from '@/lib/dados';
import { linkPrevia } from '@/lib/midiaPainel';
import { pautaGerando, preverFila, vagasFuturas } from '@/lib/pauta';
import { Cabecalho } from '../ui';
import { Fila, JaSaiu } from './Fila';
import { Ideias } from './Ideias';
import { Remix } from './Remix';
import { Temas } from './Temas';

const ABAS = [
  ['ideias', 'Ideias'],
  ['temas', 'Temas'],
  ['fila', 'Fila'],
  ['remix', 'Remix'],
] as const;
type Aba = (typeof ABAS)[number][0];

function Abas({ aba }: { aba: Aba }) {
  return (
    <nav className="tabs" aria-label="Ideias e remix">
      {ABAS.map(([k, l]) => (
        <Link key={k} href={`/ideias?aba=${k}`} className={aba === k ? 'on' : ''} aria-current={aba === k ? 'page' : undefined}>
          {l}
        </Link>
      ))}
    </nav>
  );
}

const SUB: Record<Aba, string> = {
  ideias: 'A IA sugere, você escolhe o que vira item, tema ou entra na pauta',
  temas: 'Cada tema tem uma pauta em ordem: a agenda tira a próxima ideia',
  fila: 'O que a agenda vai gerar nos próximos 7 dias e o que já saiu',
  remix: 'Campeões dos últimos 90 dias, prontos para virar um post novo',
};

export default async function PaginaIdeias({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const pedida = (await searchParams).aba;
  const aba: Aba = ABAS.some(([k]) => k === pedida) ? (pedida as Aba) : 'ideias';
  const cab = (
    <Cabecalho titulo="Ideias e remix" sub={SUB[aba]}>
      <Abas aba={aba} />
    </Cabecalho>
  );
  const temas = (await listarTemasCache()).sort((a, b) => b.prioridade - a.prioridade || a.tema.localeCompare(b.tema));

  if (aba === 'remix') {
    const r = await listarCampeoes();
    const lista = r.campeoes.map((c) => ({ id: c.item.id, codigo: c.item.codigo, formato: c.item.formato, legenda: c.item.legenda, publicadoEm: c.item.publicadoEm, pontos: c.pontos, pode: c.pode }));
    return (
      <main>
        {cab}
        <Remix base={r.base} criterio={r.criterio} lista={lista} />
      </main>
    );
  }

  if (aba === 'fila') {
    const [agendas, perfil, itens] = await Promise.all([listarAgendas(), lerPerfilCache(), listarItens(100)]);
    const vagas = vagasFuturas(agendas, new Date());
    const fila = preverFila(vagas, temas, await despachadas(vagas.map((v) => v.chave)), perfil.filasPausadas);
    const nomes = Object.fromEntries(temas.map((t) => [t.id, t.tema]));
    return (
      <main>
        {cab}
        <Fila vagas={fila} />
        <JaSaiu itens={itens.filter((i) => i.temaId).slice(0, 30)} nomes={nomes} />
      </main>
    );
  }

  if (aba === 'temas') {
    const [perfil, galeria] = await Promise.all([lerPerfilCache(), listarPrintsCache()]);
    const prints = await Promise.all(galeria.map(async (p) => ({ id: p.id, rotulo: p.rotulo, url: await linkPrevia(p.chave) })));
    return (
      <main>
        {cab}
        <Temas temas={temas} gerando={temas.filter((t) => pautaGerando(t, new Date())).map((t) => t.id)} conectado={{ youtube: !!perfil.ytRefreshCifrado, tiktok: !!perfil.tkRefreshCifrado }} prints={prints} />
      </main>
    );
  }

  return (
    <main>
      {cab}
      <Ideias ideias={await listarIdeias()} temas={temas.map((t) => ({ id: t.id, tema: t.tema, fila: t.fila }))} />
    </main>
  );
}
