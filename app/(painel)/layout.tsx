import { Suspense, type ReactNode } from 'react';
import { exigirSessao } from '@/lib/firebase/sessao';
import { assinaturaGeracao, contarComentariosPendentes, contarNaoLidas, lerFeriasCache, lerMesCache, lerOrcamentoCache, lerPerfilCache, listarItens, listarPrintsCache, listarTemasCache } from '@/lib/dados';
import { linkPrevia } from '@/lib/midiaPainel';
import { PAUSA } from '@/lib/orcamento';
import { Toasts } from './Avisos';
import { Casca } from './Casca';
import { MES, titulo } from './ui';

export const dynamic = 'force-dynamic';

export default async function LayoutPainel({ children }: { children: ReactNode }) {
  const claims = await exigirSessao();
  const [itens, perfil, { competencia, mes }, orc, temas, prints, geracao, naoLidas, comentarios, ferias] = await Promise.all([listarItens(100), lerPerfilCache(), lerMesCache(), lerOrcamentoCache(), listarTemasCache(), listarPrintsCache(), assinaturaGeracao(), contarNaoLidas(), contarComentariosPendentes(), lerFeriasCache()]);
  return (
    <Casca
      d={{
        pendentes: itens.filter((i) => i.status === 'PENDENTE_APROVACAO').length,
        pendenciaConfig: !perfil.tokenCifrado || !perfil.numeroWhatsapp,
        gasto: mes.real,
        teto: orc.teto,
        mesNome: MES[Number(competencia.slice(5)) - 1]!,
        disponivel: Math.max(0, orc.teto * PAUSA - mes.real - mes.reservado),
        email: claims.email ?? '',
        itens: itens.map((i) => ({ codigo: i.codigo, titulo: titulo(i) })),
        temas: temas.filter((t) => t.ativo).map((t) => ({ id: t.id, tema: t.tema, fila: t.fila, pauta: (t.pauta ?? []).map((i) => i.titulo) })),
        youtube: !!perfil.ytRefreshCifrado,
        tiktok: !!perfil.tkRefreshCifrado,
        geracao,
        naoLidas,
        comentarios,
        ferias: ferias?.ativo ? { inicio: ferias.inicio, fim: ferias.fim, encerrando: !!ferias.encerrarEm } : null,
        prints: await Promise.all(prints.map(async (p) => ({ id: p.id, rotulo: p.rotulo, url: await linkPrevia(p.chave) }))),
      }}
    >
      {children}
      <Suspense>
        <Toasts />
      </Suspense>
    </Casca>
  );
}
