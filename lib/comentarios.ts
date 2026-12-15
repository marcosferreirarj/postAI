/** Regras puras das respostas a comentários: quem pode ser respondido sozinho e se a resposta gerada pode sair. */
import type { Autonomia, CategoriaComentario } from './autonomia.ts';

export type EstadoComentario = 'novo' | 'classificado' | 'precisa_voce' | 'respondido' | 'ignorado' | 'oculto';

export interface Comentario {
  id: string;
  item: string;
  mediaId: string;
  texto: string;
  autor: string;
  em: string;
  categoria: CategoriaComentario | null;
  confianca: number | null;
  estado: EstadoComentario;
  resposta: {
    texto: string;
    origem: 'auto' | 'sugestao' | 'manual';
    /** `publicar`: o painel pediu; o processador envia. */
    estado: 'rascunho' | 'publicar' | 'enviando' | 'enviada' | 'apagada' | 'erro';
    replyId: string | null;
    travaAte: string | null;
    acaoAutoId: string | null;
    erro?: string | null;
  } | null;
  /** Mensagem no Direct por causa de uma regra "comente QUERO" (lib/regrasDm.ts). `enviando`: tenta de novo na próxima rodada. */
  dm?: { regra: string; texto: string; link: boolean; estado: 'enviando' | 'enviada' | 'erro'; erro: string | null };
  oculto: boolean;
  classificadoEm?: string;
  respondidoEm?: string;
  /** Ação automática que ocultou o comentário (para o histórico do Piloto). */
  acaoAutoId?: string | null;
  /** Pedido de desfazer vindo do painel (apagar a resposta ou mostrar o comentário de novo). */
  desfazer?: 'resposta' | 'ocultarComentario' | null;
}

/** Abaixo disso a categoria é incerta: vai para você. */
export const CONFIANCA_MIN = 0.7;

const horaSp = (d: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);

/** Dentro do horário silencioso (aceita intervalo que atravessa a meia-noite, como 22:00–08:00)? */
export function noSilencio(s: Autonomia['respostas']['silencio'], agora: Date): boolean {
  if (!s.ligado) return false;
  const h = horaSp(agora);
  return s.de <= s.ate ? h >= s.de && h < s.ate : h >= s.de || h < s.ate;
}

export type DecisaoResposta = { ok: true } | { ok: false; motivo: string };

/**
 * Responde sozinho? Todas valem: modo automático; categoria em `categoriasAuto` e fora de `categoriasNunca` (o "nunca"
 * vence); confiança ≥ 0,7; fora do silêncio; abaixo do limite do dia; com saldo no sublimite (se houver).
 */
export function podeResponderSozinho(
  c: Pick<Comentario, 'categoria' | 'confianca'>,
  cfg: Autonomia,
  ctx: { respondidasHoje: number; gastoRespostasMes: number; estimativa: number; agora: Date },
): DecisaoResposta {
  const r = cfg.respostas;
  if (r.modo !== 'auto') return { ok: false, motivo: 'respostas automáticas desligadas' };
  if (!c.categoria) return { ok: false, motivo: 'sem categoria' };
  if (r.categoriasNunca.includes(c.categoria)) return { ok: false, motivo: `categoria ${c.categoria} nunca é respondida sozinha` };
  if (!r.categoriasAuto.includes(c.categoria)) return { ok: false, motivo: `categoria ${c.categoria} não está em "responde sozinha"` };
  if ((c.confianca ?? 0) < CONFIANCA_MIN) return { ok: false, motivo: 'categoria incerta' };
  if (noSilencio(r.silencio, ctx.agora)) return { ok: false, motivo: 'horário silencioso' };
  if (ctx.respondidasHoje >= r.limiteDia) return { ok: false, motivo: `limite de ${r.limiteDia} respostas por dia` };
  if (r.sublimiteMes !== null && ctx.gastoRespostasMes + ctx.estimativa > r.sublimiteMes) return { ok: false, motivo: 'sublimite de respostas do mês esgotado' };
  return { ok: true };
}

const semAcento = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

/** A resposta gerada pode sair? Tamanho e palavras proibidas (conferidas na resposta, não só no comentário). */
export function conferirResposta(texto: string, cfg: Autonomia): DecisaoResposta {
  const t = texto.trim();
  if (!t) return { ok: false, motivo: 'resposta vazia' };
  if (t.length > cfg.respostas.maxCaracteres) return { ok: false, motivo: `resposta com ${t.length} caracteres (máximo ${cfg.respostas.maxCaracteres})` };
  const achada = cfg.respostas.proibidas.find((p) => p && new RegExp(`\\b${semAcento(p).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u').test(semAcento(t)));
  return achada ? { ok: false, motivo: `resposta com a palavra proibida "${achada}"` } : { ok: true };
}
