/**
 * Central de notificações (`notificacoes/{chave}`): o sino do painel e a fila do e-mail. `notificar` serve ao
 * processador e ao painel (recebe o banco, como `lib/aprovacao.ts`). `planejarEnvio` decide, sem efeitos, o que vai por
 * e-mail agora: imediatos (gasto, erro, resumo) um por e-mail; "esperando você" agrupados numa janela, com limite por
 * dia e horário silencioso.
 */
import type { Firestore } from 'firebase-admin/firestore';
import { escondeValores } from './bancoMarca.ts';
import { semValores } from './clientes.ts';

export type TipoNotificacao = 'resumo' | 'orcamento' | 'esperando' | 'erro' | 'auto' | 'sistema';
export type EventoEmail = 'resumo' | 'orcamento' | 'esperando' | 'erro';
export type EstadoEmail = 'nao' | 'pendente' | 'enviado' | 'falhou';

export interface Notificacao {
  id: string;
  tipo: TipoNotificacao;
  titulo: string;
  texto: string;
  link: string | null;
  lida: boolean;
  criadaEm: string;
  email: { estado: EstadoEmail; envioId: string | null };
  /** Corpo pronto do e-mail (só o resumo semanal). */
  html?: string;
}

export interface ConfigNotificacoes {
  email: string;
  eventos: Record<EventoEmail, boolean>;
  /** `dia`: 0 = domingo … 6 = sábado (horário de São Paulo). */
  resumo: { dia: number; hora: string };
  agrupamento: { janelaMin: number; maxPorDia: number };
}

export const NOTIFICACOES_PADRAO: ConfigNotificacoes = {
  email: '',
  eventos: { resumo: true, orcamento: true, esperando: true, erro: true },
  resumo: { dia: 1, hora: '08:00' },
  agrupamento: { janelaMin: 120, maxPorDia: 4 },
};

/** Documento gravado (ou ausente) completado com o padrão. */
export const normalizarConfig = (d: Partial<ConfigNotificacoes> | undefined): ConfigNotificacoes => ({
  ...NOTIFICACOES_PADRAO,
  ...d,
  eventos: { ...NOTIFICACOES_PADRAO.eventos, ...d?.eventos },
  resumo: { ...NOTIFICACOES_PADRAO.resumo, ...d?.resumo },
  agrupamento: { ...NOTIFICACOES_PADRAO.agrupamento, ...d?.agrupamento },
});

const VAI_POR_EMAIL: TipoNotificacao[] = ['resumo', 'orcamento', 'esperando', 'erro'];

/** Chave vira id do documento: só letras, números, `_` e `-`. */
export const chaveSegura = (s: string) => s.replace(/[^\w-]+/g, '_').slice(0, 140);

/**
 * Cria a notificação com `create`: a mesma chave não duplica (devolve `false`). Nunca lança: notificar não pode
 * derrubar quem notifica.
 */
export async function notificar(
  db: Firestore,
  n: { tipo: TipoNotificacao; titulo: string; texto?: string; link?: string | null; chave: string; html?: string },
  agora = new Date(),
): Promise<boolean> {
  // Cliente do SaaS não vê quanto a IA custa.
  const limpo = (t: string) => (escondeValores(db) ? semValores(t) : t);
  try {
    await db.collection('notificacoes').doc(chaveSegura(n.chave)).create({
      tipo: n.tipo,
      titulo: limpo(n.titulo).slice(0, 200),
      texto: limpo(n.texto ?? '').slice(0, 2000),
      link: n.link ?? null,
      lida: false,
      criadaEm: agora.toISOString(),
      email: { estado: VAI_POR_EMAIL.includes(n.tipo) ? 'pendente' : 'nao', envioId: null },
      ...(n.html ? { html: n.html } : {}),
    });
    return true;
  } catch (e) {
    if (!/ALREADY_EXISTS|already exists/i.test(String(e))) console.error(`notificar: ${String(e)}`);
    return false;
  }
}

const sp = (d: Date) => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  return { dia: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}`, semana: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday!) };
};
export const diaSp = (d: Date) => sp(d).dia;

/** Entre 22:00 e 07:00 de São Paulo os e-mails de "esperando você" esperam. */
export const emSilencio = (d: Date) => {
  const h = sp(d).hora;
  return h >= '22:00' || h < '07:00';
};

/** Semana ISO (`2026-W51`) do dia de São Paulo: chave do resumo semanal. */
export function semanaIso(d: Date): string {
  const [a, m, dd] = sp(d).dia.split('-').map(Number);
  const t = new Date(Date.UTC(a!, m! - 1, dd!));
  const dow = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dow);
  const ini = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return `${t.getUTCFullYear()}-W${String(Math.ceil(((t.getTime() - ini.getTime()) / 86_400_000 + 1) / 7)).padStart(2, '0')}`;
}

/** Hora do resumo semanal chegou (dia e hora configurados, horário de São Paulo)? */
export function horaDoResumo(cfg: ConfigNotificacoes, agora: Date): boolean {
  const s = sp(agora);
  return s.semana === cfg.resumo.dia && s.hora >= cfg.resumo.hora;
}

export interface Envio {
  /** Vai no `Idempotency-Key` da Resend e é o id de `emails/{chave}`. */
  chave: string;
  tipo: EventoEmail;
  ids: string[];
}

/**
 * Decide o que sai agora. `gruposHoje` = e-mails de "esperando você" já enviados hoje (dia de SP).
 * `descartar` = notificações que não vão por e-mail (evento desligado, sem destinatário, mais de 24 h, limite do dia).
 */
export function planejarEnvio(pendentes: Notificacao[], cfg: ConfigNotificacoes, gruposHoje: number, agora: Date): { envios: Envio[]; descartar: string[] } {
  const descartar: string[] = [];
  const envios: Envio[] = [];
  const validas = pendentes
    .filter((n) => {
      const ok = cfg.email && VAI_POR_EMAIL.includes(n.tipo) && cfg.eventos[n.tipo as EventoEmail] && agora.getTime() - Date.parse(n.criadaEm) < 86_400_000;
      if (!ok) descartar.push(n.id);
      return ok;
    })
    .sort((a, b) => a.criadaEm.localeCompare(b.criadaEm));
  for (const n of validas.filter((x) => x.tipo !== 'esperando')) envios.push({ chave: `n_${n.id}`, tipo: n.tipo as EventoEmail, ids: [n.id] });
  const esperando = validas.filter((x) => x.tipo === 'esperando');
  if (esperando.length) {
    const fimJanela = Date.parse(esperando[0]!.criadaEm) + cfg.agrupamento.janelaMin * 60_000;
    if (gruposHoje >= cfg.agrupamento.maxPorDia) descartar.push(...esperando.map((x) => x.id));
    else if (agora.getTime() >= fimJanela && !emSilencio(agora)) envios.push({ chave: `esperando_${esperando[0]!.id}`, tipo: 'esperando', ids: esperando.map((x) => x.id) });
  }
  return { envios, descartar };
}
