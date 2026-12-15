/**
 * Gastos que nascem no painel: "Gerar ideias", "Melhorar com IA" e "Tentar de novo". Cada um reserva numa transação
 * antes de gastar, como o processador. Recebe o Firestore (painel na Vercel; testes com o banco falso).
 */
// Só tipos: este módulo também roda fora do Next (testes), onde lib/ não enxerga o firebase-admin.
import type { Firestore } from 'firebase-admin/firestore';
import { ESTIMATIVA_RENARRAR, MES_VAZIO, baixar, competencia, estimativaItem, reservar, type MesDeCusto } from './orcamento.ts';
import { escondeValores, limitesDe } from './bancoMarca.ts';
import { semValores } from './clientes.ts';
import { ocuparVaga } from './limites.ts';
import type { Fila, Formato, Letra, Versao } from './tipos.ts';

type R = { ok: true } | { ok: false; erro: string };

const refMes = (db: Firestore) => db.doc(`custosMes/${competencia(new Date())}`);
const mesDe = (d: { data(): unknown }): MesDeCusto => ({ ...MES_VAZIO, ...(d.data() as Partial<MesDeCusto> | undefined) });

/** Motivo da recusa; o cliente do SaaS não vê os valores da IA. */
const semOrcamento = (db: Firestore, texto: string) => (escondeValores(db) ? semValores(texto, 'O limite de uso da IA deste mês foi atingido. Volta na virada do mês.') : texto);

/** Reserva `valor` no mês; recusa se passar de 95% do teto. */
export async function reservarAvulso(db: Firestore, valor: number, teto: number, sublimite: number | null = null): Promise<R> {
  return db.runTransaction(async (t) => {
    const ref = refMes(db);
    const r = reservar(mesDe(await t.get(ref)), valor, teto, sublimite);
    if (!r.ok) return { ok: false as const, erro: semOrcamento(db, `Sem orçamento no mês: ${r.motivo}`) };
    t.set(ref, { reservado: r.mes.reservado }, { merge: true });
    return { ok: true as const };
  });
}

/**
 * Troca a reserva pelo custo real e grava em `custos`. Os alertas de percentual saem pelo processador (despacho).
 * `categoria` soma em `custosMes.categorias` (respostas a comentários, painel); com `respostas` e um item de verdade,
 * soma também em `itens.custoRespostas`.
 */
export async function baixarAvulso(db: Firestore, reserva: number, custo: number, registro: { item: string; etapa: string; modelo: string; uso: object }, categoria?: 'respostas' | 'painel'): Promise<void> {
  await db.runTransaction(async (t) => {
    const ref = refMes(db);
    const itemRef = categoria === 'respostas' && registro.item ? db.collection('itens').doc(registro.item) : null;
    const [m, it] = await Promise.all([t.get(ref), itemRef ? t.get(itemRef) : null]);
    const mes = mesDe(m);
    const novo = baixar(mes, reserva, custo);
    const cats = { ...((m.data() as { categorias?: Record<string, number> } | undefined)?.categorias ?? {}) };
    if (categoria) cats[categoria] = (cats[categoria] ?? 0) + custo;
    t.set(ref, { real: novo.real, reservado: novo.reservado, ...(categoria ? { categorias: cats } : {}) }, { merge: true });
    if (itemRef && it?.exists) t.update(itemRef, { custoRespostas: Number(it.get('custoRespostas') ?? 0) + custo });
    t.create(db.collection('custos').doc(), { ...registro, custo, competencia: ref.id, em: new Date().toISOString() });
  });
}

/** A chamada falhou: devolve a reserva. */
export async function liberarAvulso(db: Firestore, reserva: number): Promise<void> {
  await db.runTransaction(async (t) => {
    const ref = refMes(db);
    const mes = mesDe(await t.get(ref));
    t.set(ref, { reservado: Math.max(0, mes.reservado - reserva) }, { merge: true });
  });
}

/**
 * ERRO na geração volta para a mesma etapa **com reserva nova** (estimativa do formato; a sobra volta no fim);
 * ERRO na publicação volta para APROVADO; erro no YouTube ou no TikTok volta a pendente.
 */
// shortcut: reserva a estimativa do formato inteiro, não só das etapas que faltam; a sobra é devolvida ao concluir.
export async function tentarDeNovo(db: Firestore, codigo: number, teto: number, sublimite: number | null = null): Promise<R> {
  const ref = db.collection('itens').doc(String(codigo));
  const mesRef = refMes(db);
  return db.runTransaction(async (t) => {
    const [d, m] = await Promise.all([t.get(ref), t.get(mesRef)]);
    const erro = d.get('status') === 'ERRO';
    const erroYt = d.get('ytEstado') === 'erro';
    const erroTk = d.get('tkEstado') === 'erro';
    if (!d.exists || (!erro && !erroYt && !erroTk)) return { ok: false as const, erro: 'Só item com erro pode tentar de novo.' };
    const gerando = erro && !!d.get('etapa');
    let reserva = {};
    if (gerando) {
      const estimativa = estimativaItem({ formato: d.get('formato') as Formato, capaIa: d.get('capaIa') === true });
      const r = reservar(mesDe(m), estimativa, teto, sublimite);
      if (!r.ok) return { ok: false as const, erro: semOrcamento(db, `Sem orçamento para tentar de novo: ${r.motivo}`) };
      const vaga = limitesDe(db) && !d.get('vagaMes') ? await ocuparVaga(db, t, d.get('fila') as Fila) : null;
      if (vaga && !vaga.ok) return { ok: false as const, erro: vaga.erro };
      t.set(mesRef, { reservado: r.mes.reservado }, { merge: true });
      vaga?.gravar();
      reserva = { ...vaga?.campos, reservaRestante: Number(d.get('reservaRestante') ?? 0) + estimativa };
    }
    // Tentar de novo é decisão humana: libera outros pedidos ao Omni.
    t.update(ref, {
      ...(erro ? { status: gerando ? 'GERANDO' : 'APROVADO', tentativas: 0, omniPedidos: 0, erro: null, ...reserva } : {}),
      ...(erroYt ? { ytEstado: 'pendente', ytTentativas: 0, ytErro: null } : {}),
      ...(erroTk ? { tkEstado: 'pendente', tkTentativas: 0, tkErro: null, tkTravaAte: null } : {}),
      atualizadoEm: new Date().toISOString(),
    });
    return { ok: true as const };
  });
}

/**
 * Escolhe a versão A ou B de um item em PENDENTE_APROVACAO: troca a legenda e a nota. No Reel narrado com a outra
 * versão, volta a GERANDO na etapa `tts` com `renarrar` (sem novo clipe do Omni) e reserva a renarração.
 */
export async function escolherVersao(db: Firestore, codigo: number, letra: Letra, por: 'usuario' | 'ia', teto: number, sublimite: number | null = null): Promise<{ ok: true; renarrar: boolean } | { ok: false; erro: string }> {
  const ref = db.collection('itens').doc(String(codigo));
  const mesRef = refMes(db);
  return db.runTransaction(async (t) => {
    const [d, m] = await Promise.all([t.get(ref), t.get(mesRef)]);
    if (!d.exists || d.get('status') !== 'PENDENTE_APROVACAO') return { ok: false as const, erro: `O item ${codigo} não está esperando aprovação.` };
    const v = ((d.get('versoes') as Versao[] | undefined) ?? []).find((x) => x.letra === letra);
    if (!v) return { ok: false as const, erro: `O item ${codigo} não tem a versão ${letra}.` };
    const em = new Date().toISOString();
    const base = { legenda: v.legenda, nota: v.nota, versaoEscolhida: { letra, por, em }, atualizadoEm: em };
    const narrada = d.get('versaoNarrada') as Letra | null | undefined;
    if (!narrada || narrada === letra) {
      t.update(ref, base);
      return { ok: true as const, renarrar: false };
    }
    const r = reservar(mesDe(m), ESTIMATIVA_RENARRAR, teto, sublimite);
    if (!r.ok) return { ok: false as const, erro: semOrcamento(db, `Sem orçamento para narrar a versão ${letra}: ${r.motivo}`) };
    t.set(mesRef, { reservado: r.mes.reservado }, { merge: true });
    t.update(ref, { ...base, status: 'GERANDO', etapa: 'tts', renarrar: true, tentativas: 0, erro: null, reservaRestante: Number(d.get('reservaRestante') ?? 0) + ESTIMATIVA_RENARRAR });
    return { ok: true as const, renarrar: true };
  });
}
