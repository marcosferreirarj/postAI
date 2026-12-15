/**
 * Quem pode usar, pelas datas do cadastro: `pagoAte` (assinatura ou Pix manual) e `testeAte`. Puro. `pagoAte` vazio =
 * sem cobrança, e nunca bloqueia. Bloqueio feito à mão pelo admin só ele desfaz.
 */
import type { Cliente, StatusCliente } from './clientes.ts';

/** Dias de atraso antes de bloquear. */
export const TOLERANCIA_DIAS = 7;

export const hojeSp = (agora = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(agora);
export const somarDias = (dia: string, n: number) => new Date(Date.parse(`${dia}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export interface Mudanca {
  status: StatusCliente;
  motivoBloqueio: 'cobranca' | 'teste' | null;
}

type Datas = Pick<Cliente, 'status' | 'motivoBloqueio' | 'pagoAte' | 'testeAte'>;

/** Situação que as datas pedem hoje; `null` = fica como está. */
export function situacaoDevida(c: Datas, hoje: string): Mudanca | null {
  if (c.status === 'bloqueado' && (c.motivoBloqueio ?? 'admin') === 'admin') return null;
  let devida: Mudanca;
  if (c.pagoAte) devida = hoje <= somarDias(c.pagoAte, TOLERANCIA_DIAS) ? { status: 'ativo', motivoBloqueio: null } : { status: 'bloqueado', motivoBloqueio: 'cobranca' };
  else if (c.status === 'ativo') return null;
  else devida = !c.testeAte || hoje <= c.testeAte ? { status: 'teste', motivoBloqueio: null } : { status: 'bloqueado', motivoBloqueio: 'teste' };
  return devida.status === c.status && devida.motivoBloqueio === (c.motivoBloqueio ?? null) ? null : devida;
}

/** Aviso a mandar ao cliente hoje: pagamento vencido ou teste no fim. A chave impede repetir. */
export function avisoDeCobranca(c: Datas, hoje: string): { titulo: string; texto: string; chave: string } | null {
  if (c.status === 'bloqueado') return null;
  const br = (d: string) => d.split('-').reverse().join('/');
  if (c.pagoAte && hoje > c.pagoAte)
    return { titulo: 'Pagamento em atraso', texto: `A mensalidade venceu em ${br(c.pagoAte)}. Sem o pagamento, o acesso é pausado depois de ${br(somarDias(c.pagoAte, TOLERANCIA_DIAS))}.`, chave: `cobranca_${c.pagoAte}` };
  if (!c.pagoAte && c.status === 'teste' && c.testeAte && hoje >= somarDias(c.testeAte, -2) && hoje <= c.testeAte)
    return { titulo: `O teste grátis termina em ${br(c.testeAte)}`, texto: 'Assine um plano para não parar. Seus posts e configurações continuam guardados.', chave: `teste_${c.testeAte}` };
  return null;
}
