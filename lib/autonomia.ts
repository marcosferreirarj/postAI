/**
 * Nível de autonomia (`config/autonomia`): presets e validação, funções puras. Sem documento vale `conferir`
 * (o comportamento de antes da v2): ninguém ganha automação sem escolher.
 */
import type { Fila } from './tipos.ts';

export type NomePreset = 'conferir' | 'equilibrado' | 'piloto';
export type Preset = NomePreset | 'personalizado';
export type CategoriaComentario = 'elogio' | 'pergunta' | 'preco' | 'reclamacao' | 'sensivel' | 'spam';

export interface RegraAprovacao {
  ligada: boolean;
  notaMinima: number;
  acao: 'agendar' | 'publicar';
}

export interface Autonomia {
  versao: number;
  preset: Preset;
  atualizadoEm?: string;
  atualizadoPor?: string;
  duasVersoes: { modo: 'desligado' | 'escolher' | 'ia' };
  aprovacaoAuto: { post: RegraAprovacao; video: RegraAprovacao; janelaVetoH: number; limiteDiario: Record<Fila, number> };
  respostas: {
    modo: 'desligado' | 'sugerir' | 'auto';
    categoriasAuto: CategoriaComentario[];
    categoriasNunca: CategoriaComentario[];
    limiteDia: number;
    silencio: { ligado: boolean; de: string; ate: string };
    maxCaracteres: number;
    proibidas: string[];
    spam: 'ocultar' | 'ignorar' | 'avisar';
    /** R$ por mês só para respostas; `null` = sem sublimite (vale só o teto geral). */
    sublimiteMes: number | null;
  };
  lote: { ligado: boolean; hora: string; margemH: number };
  remix: { ligado: boolean; aCada: number; intervaloMinDias: number; criterio: 'salvamentos' | 'alcance' | 'engajamento' | 'custo'; idadeMinDias: number };
}

export const NOMES_PRESET: Record<NomePreset, { nome: string; descricao: string }> = {
  conferir: { nome: 'Conferir tudo', descricao: 'Nada sai sem você ver. Você escolhe a versão do texto, aprova cada item e a IA só sugere respostas quando você pede.' },
  equilibrado: { nome: 'Equilibrado', descricao: 'A IA escolhe a melhor versão, agenda sozinha os posts com nota alta e responde elogios e perguntas simples. O resto espera você.' },
  piloto: { nome: 'Piloto automático', descricao: 'Posts e vídeos acima da nota mínima saem sozinhos e a IA responde pelos critérios. Você acompanha pelos resumos e alertas.' },
};

const BASE: Omit<Autonomia, 'versao' | 'preset' | 'duasVersoes' | 'aprovacaoAuto'> & { aprovacaoAuto: Pick<Autonomia['aprovacaoAuto'], 'janelaVetoH' | 'limiteDiario'> } = {
  aprovacaoAuto: { janelaVetoH: 0, limiteDiario: { post: 2, video: 1 } },
  respostas: {
    modo: 'sugerir',
    categoriasAuto: ['elogio', 'pergunta'],
    categoriasNunca: ['preco', 'reclamacao', 'sensivel'],
    limiteDia: 30,
    silencio: { ligado: true, de: '22:00', ate: '08:00' },
    maxCaracteres: 300,
    proibidas: ['desconto', 'cura', 'garantia'],
    spam: 'ocultar',
    sublimiteMes: null,
  },
  lote: { ligado: false, hora: '02:00', margemH: 3 },
  remix: { ligado: false, aCada: 5, intervaloMinDias: 21, criterio: 'salvamentos', idadeMinDias: 7 },
};

/** O que cada preset define. O resto (limites, silêncio, lote, remix) fica como estava ao trocar de preset. */
const PRESETS: Record<NomePreset, Pick<Autonomia, 'duasVersoes'> & { aprovacao: Record<Fila, RegraAprovacao>; respostas: Autonomia['respostas']['modo'] }> = {
  conferir: { duasVersoes: { modo: 'escolher' }, aprovacao: { post: { ligada: false, notaMinima: 8.5, acao: 'agendar' }, video: { ligada: false, notaMinima: 8.5, acao: 'agendar' } }, respostas: 'sugerir' },
  equilibrado: { duasVersoes: { modo: 'ia' }, aprovacao: { post: { ligada: true, notaMinima: 8.5, acao: 'agendar' }, video: { ligada: false, notaMinima: 8.5, acao: 'agendar' } }, respostas: 'auto' },
  piloto: { duasVersoes: { modo: 'ia' }, aprovacao: { post: { ligada: true, notaMinima: 7.5, acao: 'publicar' }, video: { ligada: true, notaMinima: 7.5, acao: 'agendar' } }, respostas: 'auto' },
};

/** Aplica um preset sobre a configuração atual (ou a padrão). Não mexe em `versao`: quem grava sobe. */
export function aplicarPreset(nome: NomePreset, atual: Autonomia = AUTONOMIA_PADRAO): Autonomia {
  const p = PRESETS[nome];
  return {
    ...atual,
    preset: nome,
    duasVersoes: { ...p.duasVersoes },
    aprovacaoAuto: { ...atual.aprovacaoAuto, post: { ...p.aprovacao.post }, video: { ...p.aprovacao.video } },
    respostas: { ...atual.respostas, modo: p.respostas },
  };
}

export const AUTONOMIA_PADRAO: Autonomia = {
  versao: 0,
  preset: 'conferir',
  duasVersoes: { ...PRESETS.conferir.duasVersoes },
  ...BASE,
  aprovacaoAuto: { ...BASE.aprovacaoAuto, ...PRESETS.conferir.aprovacao },
};

const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Qual preset a configuração reproduz; `personalizado` se nenhum. */
export function presetDe(c: Autonomia): Preset {
  for (const nome of Object.keys(PRESETS) as NomePreset[]) {
    const p = PRESETS[nome];
    if (igual(c.duasVersoes, p.duasVersoes) && igual(c.aprovacaoAuto.post, p.aprovacao.post) && igual(c.aprovacaoAuto.video, p.aprovacao.video) && c.respostas.modo === p.respostas) return nome;
  }
  return 'personalizado';
}

/** Lê o documento gravado completando com o padrão (documento antigo ou ausente). */
export function normalizarAutonomia(d: Partial<Autonomia> | undefined): Autonomia {
  if (!d) return AUTONOMIA_PADRAO;
  const p = AUTONOMIA_PADRAO;
  return {
    ...p,
    ...d,
    duasVersoes: { ...p.duasVersoes, ...d.duasVersoes },
    aprovacaoAuto: {
      ...p.aprovacaoAuto,
      ...d.aprovacaoAuto,
      post: { ...p.aprovacaoAuto.post, ...d.aprovacaoAuto?.post },
      video: { ...p.aprovacaoAuto.video, ...d.aprovacaoAuto?.video },
      limiteDiario: { ...p.aprovacaoAuto.limiteDiario, ...d.aprovacaoAuto?.limiteDiario },
    },
    respostas: { ...p.respostas, ...d.respostas, silencio: { ...p.respostas.silencio, ...d.respostas?.silencio } },
    lote: { ...p.lote, ...d.lote },
    remix: { ...p.remix, ...d.remix },
  };
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const CATEGORIAS: CategoriaComentario[] = ['elogio', 'pergunta', 'preco', 'reclamacao', 'sensivel', 'spam'];

/** Erros de validação em português; lista vazia = válida. `teto` = teto do mês (R$), para o sublimite. */
export function validarAutonomia(c: Autonomia, teto: number): string[] {
  const e: string[] = [];
  const entre = (v: number, min: number, max: number) => Number.isFinite(v) && v >= min && v <= max;
  for (const f of ['post', 'video'] as const) {
    const r = c.aprovacaoAuto[f];
    if (!entre(r.notaMinima, 7, 10)) e.push(`Nota mínima de ${f === 'post' ? 'posts' : 'vídeos'}: de 7 a 10.`);
    if (!['agendar', 'publicar'].includes(r.acao)) e.push('Ação da aprovação automática inválida.');
    if (!Number.isInteger(c.aprovacaoAuto.limiteDiario[f]) || !entre(c.aprovacaoAuto.limiteDiario[f], 1, 200)) e.push(`Limite diário de ${f === 'post' ? 'posts' : 'vídeos'}: de 1 a 200.`);
  }
  if (![0, 2, 6, 12].includes(c.aprovacaoAuto.janelaVetoH)) e.push('Janela para vetar: 0, 2, 6 ou 12 horas.');
  if (!['desligado', 'escolher', 'ia'].includes(c.duasVersoes.modo)) e.push('Modo das duas versões inválido.');
  const r = c.respostas;
  if (!['desligado', 'sugerir', 'auto'].includes(r.modo)) e.push('Modo das respostas inválido.');
  if (![...r.categoriasAuto, ...r.categoriasNunca].every((x) => CATEGORIAS.includes(x))) e.push('Categoria de comentário desconhecida.');
  if (r.categoriasAuto.some((x) => r.categoriasNunca.includes(x))) e.push('Uma categoria não pode estar em "responder sozinha" e em "nunca" ao mesmo tempo.');
  if (!Number.isInteger(r.limiteDia) || !entre(r.limiteDia, 1, 200)) e.push('Limite de respostas por dia: de 1 a 200.');
  if (!entre(r.maxCaracteres, 50, 2200)) e.push('Tamanho máximo da resposta: de 50 a 2.200 caracteres.');
  if (!HHMM.test(r.silencio.de) || !HHMM.test(r.silencio.ate)) e.push('Horário silencioso no formato HH:MM.');
  if (r.sublimiteMes !== null && !(r.sublimiteMes > 0 && r.sublimiteMes <= teto)) e.push(`Sublimite de respostas: maior que zero e até o teto do mês (R$ ${teto.toFixed(2).replace('.', ',')}), ou vazio.`);
  if (!HHMM.test(c.lote.hora) || !entre(c.lote.margemH, 1, 12)) e.push('Lote: hora HH:MM e margem de 1 a 12 horas.');
  if (!entre(c.remix.aCada, 2, 50) || !entre(c.remix.intervaloMinDias, 1, 365) || !entre(c.remix.idadeMinDias, 1, 90)) e.push('Remix: "a cada" de 2 a 50, intervalo de 1 a 365 dias, idade de 1 a 90 dias.');
  return e;
}

export type DecisaoAuto = { ok: true; regra: string; acao: RegraAprovacao['acao']; nota: number } | { ok: false; motivo: string };

/**
 * Aprova sozinho? Todas valem: regra da fila ligada; nota (da versão em uso) ≥ mínima; versão escolhida quando há
 * duas; o item não voltou de uma refação pedida por você; a fila não está pausada.
 */
export function podeAprovarSozinho(
  item: { fila: Fila; nota: number | null; versoes?: unknown[]; versaoEscolhida?: unknown; comentarioRefazer?: string },
  cfg: Autonomia,
  filasPausadas: string[] = [],
): DecisaoAuto {
  const r = cfg.aprovacaoAuto[item.fila];
  const nome = item.fila === 'post' ? 'Posts' : 'Vídeos';
  if (!r.ligada) return { ok: false, motivo: `aprovação automática de ${nome.toLowerCase()} desligada` };
  if (item.nota === null || item.nota < r.notaMinima) return { ok: false, motivo: `nota ${item.nota ?? '—'} abaixo de ${r.notaMinima}` };
  if (item.versoes?.length && !item.versaoEscolhida) return { ok: false, motivo: 'esperando a sua escolha de versão' };
  if (item.comentarioRefazer) return { ok: false, motivo: 'refação pedida por você volta para a sua mão' };
  if (filasPausadas.includes(item.fila)) return { ok: false, motivo: 'fila pausada' };
  return { ok: true, regra: `${nome} ≥ ${String(r.notaMinima).replace('.', ',')}`, acao: r.acao, nota: item.nota };
}
