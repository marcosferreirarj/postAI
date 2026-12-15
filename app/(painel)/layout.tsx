import { Suspense, type ReactNode } from 'react';
import { exigirContexto } from '@/lib/contexto';
import { assinaturaGeracao, contarComentariosPendentes, contarNaoLidas, lerFeriasCache, lerUsoCache, lerMesCache, lerOrcamentoCache, lerPerfilCache, listarItens, listarPrintsCache, listarTemasCache } from '@/lib/dados';
import { linkPrevia } from '@/lib/midiaPainel';
import { PRINCIPAL, recursosDe } from '@/lib/clientes';
import { PAUSA } from '@/lib/orcamento';
import { Toasts } from './Avisos';
import { Plano } from './Plano';
import { Casca } from './Casca';
import { MES, titulo } from './ui';

export const dynamic = 'force-dynamic';

export default async function LayoutPainel({ children }: { children: ReactNode }) {
  const ctx = await exigirContexto();
  const [itens, perfil, { competencia, mes }, orc, temas, prints, geracao, naoLidas, comentarios, ferias, uso] = await Promise.all([listarItens(100), lerPerfilCache(), lerMesCache(), lerOrcamentoCache(), listarTemasCache(), listarPrintsCache(), assinaturaGeracao(), contarNaoLidas(), contarComentariosPendentes(), lerFeriasCache(), lerUsoCache()]);
  const { limites } = ctx.cliente;
  return (
    <Plano recursos={recursosDe(ctx.cliente)} refacoes={limites?.refacoes ?? null}>
    <Casca
      d={{
        pendentes: itens.filter((i) => i.status === 'PENDENTE_APROVACAO').length,
        pendenciaConfig: !perfil.tokenCifrado || !perfil.numeroWhatsapp,
        // Cliente com limite não recebe os valores da IA, nem escondidos na página.
        gasto: limites ? 0 : mes.real,
        teto: limites ? 0 : orc.teto,
        mesNome: MES[Number(competencia.slice(5)) - 1]!,
        disponivel: limites ? 0 : Math.max(0, orc.teto * PAUSA - mes.real - mes.reservado),
        email: ctx.email,
        uso: limites && { ...uso, posts: limites.posts, reels: limites.reels },
        marcas: ctx.marcas.map((m) => ({ id: m.id, nome: m.nome })),
        marca: ctx.marca.id,
        verComo: ctx.leitura ? ctx.cliente.nome : null,
        admin: ctx.cliente.id === PRINCIPAL,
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
    </Plano>
  );
}
