/** Agenda = horários de PUBLICAR (America/Sao_Paulo). Vagas, próximo horário livre e a janela do despacho. Puro. */

import type { Agenda, Fila } from './tipos.ts';

const FUSO = 'America/Sao_Paulo';
const partes = new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** Data de SP ("AAAA-MM-DD") de um instante. */
export function dataSp(instante: Date): string {
  const p = Object.fromEntries(partes.formatToParts(instante).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

/** Instante UTC de "AAAA-MM-DD HH:MM" em SP (usa o deslocamento do próprio dia). */
export function instanteSp(data: string, hora: string): Date {
  const [a, m, d] = data.split('-').map(Number) as [number, number, number];
  const [h, mi] = hora.split(':').map(Number) as [number, number];
  const comoUtc = Date.UTC(a, m - 1, d, h, mi);
  const p = Object.fromEntries(partes.formatToParts(new Date(comoUtc)).map((x) => [x.type, x.value]));
  const deslocamento = Date.UTC(+p.year!, +p.month! - 1, +p.day!, +p.hour!, +p.minute!) - comoUtc;
  return new Date(comoUtc - deslocamento);
}

export function vagasNaJanela(
  agendas: Agenda[],
  agora: Date,
  janelaMin: number,
): { agendaId: string; fila: Fila; chave: string; quando: string }[] {
  const inicio = agora.getTime() - janelaMin * 60_000;
  const datas = [...new Set([dataSp(new Date(inicio)), dataSp(agora)])];
  const vagas = [];
  for (const ag of agendas) {
    if (!ag.ativo) continue;
    for (const data of datas) {
      const [a, m, d] = data.split('-').map(Number) as [number, number, number];
      if (!ag.dias.includes(new Date(Date.UTC(a, m - 1, d)).getUTCDay())) continue;
      for (const hora of ag.horarios) {
        const t = instanteSp(data, hora);
        if (t.getTime() > inicio && t.getTime() <= agora.getTime()) {
          vagas.push({ agendaId: ag.id, fila: ag.fila, chave: `${ag.id}_${data}_${hora}`, quando: t.toISOString() });
        }
      }
    }
  }
  return vagas;
}

const JANELA_MIN = 6;

/** A geração de uma vaga começa 6 h antes da hora de publicar: dá tempo de aprovar pelo WhatsApp. */
export const ANTECEDENCIA_MIN = 6 * 60;

export const diaDaSemana = (data: string) => {
  const [a, m, d] = data.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(a, m - 1, d)).getUTCDay();
};

/** "AAAA-MM-DD" + n dias. */
export function somarDias(data: string, n: number): string {
  const [a, m, d] = data.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Horários das agendas ativas num dia (SP), em ordem, sem repetir a mesma fila e hora. */
export function vagasDoDia(agendas: Agenda[], data: string): { fila: Fila; hora: string; quando: string }[] {
  const dia = diaDaSemana(data);
  const vistas = new Set<string>();
  const vagas = [];
  for (const ag of agendas) {
    if (!ag.ativo || !ag.dias.includes(dia)) continue;
    for (const hora of ag.horarios) {
      if (vistas.has(ag.fila + hora)) continue;
      vistas.add(ag.fila + hora);
      vagas.push({ fila: ag.fila, hora, quando: instanteSp(data, hora).toISOString() });
    }
  }
  return vagas.sort((a, b) => a.hora.localeCompare(b.hora));
}

/** Próximo horário de publicação da fila depois de `agora` que nenhum item ocupa (`ocupados` = ISO). Busca 60 dias. */
export function proximaVaga(agendas: Agenda[], fila: Fila, ocupados: Set<string>, agora: Date): string | null {
  const hoje = dataSp(agora);
  for (let n = 0; n < 60; n++) {
    for (const v of vagasDoDia(agendas, somarDias(hoje, n))) {
      if (v.fila === fila && Date.parse(v.quando) > agora.getTime() && !ocupados.has(v.quando)) return v.quando;
    }
  }
  return null;
}

/** Minutos a olhar para trás: desde a última janela (laço ocupado ou parado), no mínimo 6 e no máximo 24 h. */
export function janelaDespacho(ultimaIso: string | null, agora: Date): number {
  if (!ultimaIso) return JANELA_MIN;
  const desde = Math.ceil((agora.getTime() - Date.parse(ultimaIso)) / 60_000);
  return Math.min(24 * 60, Math.max(JANELA_MIN, Number.isFinite(desde) ? desde : JANELA_MIN));
}
