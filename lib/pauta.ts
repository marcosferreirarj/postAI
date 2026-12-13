/** Pauta do tema: ideias em ordem que a agenda e o "Gerar agora" consomem, histórico do tema e a previsão da fila. Puro. */

import type { Firestore } from 'firebase-admin/firestore';
import { dataSp, diaDaSemana, instanteSp, somarDias } from './agenda.ts';
import type { Agenda, Fila, IdeiaPauta, Item, Tema } from './tipos.ts';

/** Ideias geradas por vez no "Gerar pauta". */
export const IDEIAS_POR_PAUTA = 10;
/** Reserva do "Gerar pauta" (medido em 12/12/2026: R$ 0,07 imagem, R$ 0,081 carrossel). */
export const ESTIMATIVA_PAUTA = 0.1;

/** A função da Vercel morre em ~300 s: depois disso, quem travou não volta para soltar. */
const TRAVA_PAUTA_MS = 5 * 60_000;
/** Travas iniciadas antes deste instante já venceram. */
export const corteTravaPauta = (agora: Date) => new Date(agora.getTime() - TRAVA_PAUTA_MS).toISOString();
export const pautaGerando = (t: Pick<Tema, 'pautaGerandoEm'>, agora: Date) => (t.pautaGerandoEm ?? '') >= corteTravaPauta(agora);

/** Uma geração paga por vez em cada tema, mesmo com a página recarregada ou em duas abas. Devolve o erro, ou null se travou. */
export async function travarPauta(db: Firestore, id: string, agora: Date): Promise<string | null> {
  const ref = db.collection('temas').doc(id);
  return db.runTransaction(async (t) => {
    const d = await t.get(ref);
    if (!d.exists) return 'Esse tema não existe mais.';
    if (pautaGerando(d.data() as Tema, agora)) return 'A pauta deste tema já está sendo gerada. As ideias aparecem aqui quando ficarem prontas.';
    t.update(ref, { pautaGerandoEm: agora.toISOString() });
    return null;
  });
}

export const soltarPauta = (db: Firestore, id: string) => db.collection('temas').doc(id).update({ pautaGerandoEm: '' });

/** Maior prioridade; empate: o usado há mais tempo (nunca usado primeiro). Despacho, "Gerar agora" e previsão. */
export const temaDaVez = <T extends Pick<Tema, 'prioridade' | 'usadoEm'>>(temas: T[]): T | undefined =>
  [...temas].sort((a, b) => b.prioridade - a.prioridade || (a.usadoEm ?? '').localeCompare(b.usadoEm ?? ''))[0];

/**
 * Tira da pauta a ideia `titulo` (ou a primeira). `null`: a ideia pedida já saiu. Pauta vazia sem título pedido:
 * `ideia` null (o tema segue no modo livre). `acabou`: a ideia tirada era a última.
 */
export function tirarDaPauta(pauta: IdeiaPauta[] | undefined, titulo?: string): { ideia: IdeiaPauta | null; resto: IdeiaPauta[]; acabou: boolean } | null {
  const lista = pauta ?? [];
  const k = titulo ? lista.findIndex((i) => i.titulo === titulo) : 0;
  if (k < 0) return null;
  const ideia = lista[k] ?? null;
  const resto = lista.filter((_, i) => i !== k);
  return { ideia, resto, acabou: !!ideia && !resto.length };
}

/** Briefing do item: o do tema, a descrição da ideia e o contexto só desta vez. */
export const briefingDoItem = (...partes: (string | undefined | null)[]) => partes.filter(Boolean).join('\n\n');

const chave = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\W+/g, ' ').trim();

/** Novas ideias no fim da pauta, sem repetir título (nem entre si). */
export function juntarPauta(pauta: IdeiaPauta[] | undefined, novas: IdeiaPauta[]): IdeiaPauta[] {
  const vistas = new Set((pauta ?? []).map((i) => chave(i.titulo)));
  const fim = [...(pauta ?? [])];
  for (const n of novas) {
    const titulo = String(n?.titulo ?? '').trim().slice(0, 120);
    if (!titulo || vistas.has(chave(titulo))) continue;
    vistas.add(chave(titulo));
    fim.push({ titulo, descricao: String(n.descricao ?? '').trim().slice(0, 600) });
  }
  return fim;
}

/** ↑ ↓ ×: move (`-1`/`+1`) ou descarta a ideia `titulo`. `null`: ela já saiu. */
export function editarPauta(pauta: IdeiaPauta[] | undefined, titulo: string, acao: 'subir' | 'descer' | 'descartar'): IdeiaPauta[] | null {
  const lista = [...(pauta ?? [])];
  const k = lista.findIndex((i) => i.titulo === titulo);
  if (k < 0) return null;
  if (acao === 'descartar') return lista.filter((_, i) => i !== k);
  const j = acao === 'subir' ? k - 1 : k + 1;
  if (j < 0 || j >= lista.length) return lista;
  [lista[k], lista[j]] = [lista[j]!, lista[k]!];
  return lista;
}

type ItemHistorico = Pick<Item, 'id' | 'status' | 'criadoEm' | 'legenda' | 'roteiro'> & Partial<Pick<Item, 'ideia'>>;

/** Título de um item no histórico: a ideia, ou a primeira linha da legenda. */
export const tituloDoItem = (i: Pick<Item, 'legenda'> & Partial<Pick<Item, 'ideia'>>) => i.ideia || (i.legenda ?? '').split('\n')[0]!.slice(0, 100);

/** "Já publicado neste tema": os `n` itens mais recentes (fora o próprio e os em ERRO), título + começo do roteiro. */
export function historicoDoTema(itens: ItemHistorico[], idAtual: string, n = 20): string[] {
  return itens
    .filter((i) => i.id !== idAtual && i.status !== 'ERRO')
    .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm))
    .slice(0, n)
    .map((i) => [tituloDoItem(i), (i.roteiro ?? '').slice(0, 200)].filter(Boolean).join(': '))
    .filter(Boolean);
}

export interface VagaPrevista {
  chave: string;
  fila: Fila;
  quando: string;
  tema: string | null;
  temaId: string | null;
  ideia: string | null;
}

/** Chaves das vagas das agendas ativas nos próximos `dias` (mesmo formato de `vagasNaJanela`: `agenda_data_hora`). */
export function vagasFuturas(agendas: Agenda[], agora: Date, dias = 7): Omit<VagaPrevista, 'tema' | 'temaId' | 'ideia'>[] {
  const hoje = dataSp(agora);
  const vagas = [];
  for (let n = 0; n < dias; n++) {
    const data = somarDias(hoje, n);
    for (const ag of agendas) {
      if (!ag.ativo || !ag.dias.includes(diaDaSemana(data))) continue;
      for (const hora of ag.horarios) {
        const quando = instanteSp(data, hora);
        if (quando > agora) vagas.push({ chave: `${ag.id}_${data}_${hora}`, fila: ag.fila, quando: quando.toISOString() });
      }
    }
  }
  return vagas.sort((a, b) => a.quando.localeCompare(b.quando));
}

/**
 * Fila geral: simula o despacho vaga a vaga (tema da vez + primeira ideia da pauta), pulando as já despachadas e as
 * filas pausadas.
 */
// shortcut: ignora remix, experimento e férias (podem trocar uma vaga); se confundir o dono, simular as regras deles aqui.
export function preverFila(vagas: Omit<VagaPrevista, 'tema' | 'temaId' | 'ideia'>[], temas: Tema[], despachadas: Set<string>, pausadas: Fila[]): VagaPrevista[] {
  const estado = temas.filter((t) => t.ativo).map((t) => ({ ...t, pauta: [...(t.pauta ?? [])] }));
  return vagas
    .filter((v) => !despachadas.has(v.chave) && !pausadas.includes(v.fila))
    .map((v) => {
      const t = temaDaVez(estado.filter((x) => x.fila === v.fila));
      if (!t) return { ...v, tema: null, temaId: null, ideia: null };
      t.usadoEm = v.quando;
      return { ...v, tema: t.tema, temaId: t.id, ideia: t.pauta.shift()?.titulo ?? null };
    });
}
