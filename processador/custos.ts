/** Budget Guard aplicado no Firestore: reserva por item, baixa por etapa, alertas do teto (config/orcamento). */

import { custoDoUso, precoVigente, type PrecoModelo, type Uso } from '../lib/catalogo.ts';
import { lerAutonomia } from './autonomia.ts';
import { DESCONTO } from '../lib/lote.ts';
import { MES_VAZIO, ORCAMENTO_PADRAO, PAUSA, alertasPendentes, baixar, competencia, estimativaItem, reais, reservar, textoAlerta, type ConfigOrcamento, type MesDeCusto } from '../lib/orcamento.ts';
import type { Item } from '../lib/tipos.ts';
import { alertar } from './alerta.ts';
import type { DocumentSnapshot } from 'firebase-admin/firestore';
import { agoraIso, comDono, db, dbGlobal } from './firestore.ts';

const refItem = (id: string) => db().collection('itens').doc(id);
const refMes = (instante = new Date()) => db().doc(`custosMes/${competencia(instante)}`);
const lerMes = (d: DocumentSnapshot): MesDeCusto & Record<string, unknown> => ({ ...MES_VAZIO, ...d.data() });
const hojeSp = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());

const alertarGasto = (p: number, real: number, teto: number) =>
  alertar(textoAlerta(p, real, teto), undefined, { tipo: 'orcamento', chave: `orcamento_${competencia(new Date())}_${p}`, link: '/custos' });

/** Teto e alertas editados no painel. */
export async function lerOrcamento(): Promise<ConfigOrcamento> {
  return { ...ORCAMENTO_PADRAO, ...((await db().doc('config/orcamento').get()).data() as Partial<ConfigOrcamento> | undefined) };
}

/** Mês corrente (ou o de `instante`) e o teto, numa leitura cada. */
export async function lerMesEOrcamento(instante = new Date()): Promise<{ mes: MesDeCusto; cfg: ConfigOrcamento }> {
  const [mes, cfg] = await Promise.all([refMes(instante).get(), lerOrcamento()]);
  return { mes: lerMes(mes), cfg };
}

/** Reserva `valor`, ou a estimativa do formato (+ capa da IA). `false` com motivo se o mês não comporta. */
export async function reservarItem(id: string, valor?: number): Promise<{ ok: true } | { ok: false; motivo: string }> {
  const [{ teto }, auto] = await Promise.all([lerOrcamento(), lerAutonomia()]);
  return db().runTransaction(async (t) => {
    const item = (await t.get(refItem(id))).data() as Item;
    const mesRef = refMes();
    const mes = lerMes(await t.get(mesRef));
    const estimativa = valor ?? estimativaItem(item);
    const d = reservar(mes, estimativa, teto, auto.respostas.sublimiteMes);
    if (!d.ok) return { ok: false as const, motivo: d.motivo };
    t.set(mesRef, { reservado: d.mes.reservado, real: d.mes.real, alertasEnviados: d.mes.alertasEnviados }, { merge: true });
    t.update(refItem(id), { reservaRestante: (item.reservaRestante ?? 0) + estimativa });
    return { ok: true as const };
  });
}

let catalogo: { lido: number; lista: PrecoModelo[] } | null = null;
async function lerCatalogo(): Promise<PrecoModelo[]> {
  if (!catalogo || Date.now() - catalogo.lido > 10 * 60_000) {
    const s = await dbGlobal().collection('catalogoModelos').get();
    catalogo = { lido: Date.now(), lista: s.docs.map((d) => d.data() as PrecoModelo) };
  }
  return catalogo.lista;
}

/**
 * Custo real de uma chamada: baixa da reserva do item e soma no mês. Devolve o custo em R$. `economico` (atendida em
 * Flex ou no lote): paga `DESCONTO` do preço normal, grava a etapa com sufixo e soma a diferença em `economiaLote`.
 */
export async function registrarCusto(id: string, etapa: string, modelo: string, uso: Uso, o: { economico?: 'flex' | 'lote' } = {}): Promise<number> {
  const preco = precoVigente(await lerCatalogo(), modelo, etapa, hojeSp());
  if (!preco) await comDono(() => alertar(`Sem preço no catálogo para ${modelo}/${etapa}; custo registrado como 0.`, id));
  const normal = preco ? custoDoUso(preco, uso) : 0;
  const custo = o.economico ? normal * DESCONTO : normal;
  const economia = normal - custo;
  if (o.economico) etapa = `${etapa}_${o.economico}`;
  const cfg = await lerOrcamento();
  const novos = await db().runTransaction(async (t) => {
    const itemSnap = await t.get(refItem(id));
    const mesRef = refMes();
    const mes = lerMes(await t.get(mesRef));
    const restante = Number(itemSnap.get('reservaRestante') ?? 0);
    const baixa = Math.min(restante, custo);
    const novo = baixar(mes, baixa, custo);
    const pendentes = alertasPendentes(novo, cfg);
    t.set(mesRef, { real: novo.real, reservado: novo.reservado, alertasEnviados: [...novo.alertasEnviados, ...pendentes], ...(economia ? { economiaLote: (mes.economiaLote ?? 0) + economia } : {}) }, { merge: true });
    const porEtapa = (itemSnap.get('custoPorEtapa') ?? {}) as Record<string, number>;
    t.update(refItem(id), {
      reservaRestante: restante - baixa,
      custoTotal: Number(itemSnap.get('custoTotal') ?? 0) + custo,
      custoPorEtapa: { ...porEtapa, [etapa]: (porEtapa[etapa] ?? 0) + custo },
    });
    t.create(db().collection('custos').doc(), { item: id, etapa, modelo, uso, custo, competencia: mesRef.id, em: agoraIso() });
    return { pendentes, real: novo.real };
  });
  for (const p of novos.pendentes) await alertarGasto(p, novos.real, cfg.teto);
  return custo;
}

/** Alertas que o gasto do painel (que não avisa) fez cruzar: marca e avisa uma vez. Roda no despacho. */
export async function conferirAlertas(): Promise<number[]> {
  const cfg = await lerOrcamento();
  const r = await db().runTransaction(async (t) => {
    const mesRef = refMes();
    const mes = lerMes(await t.get(mesRef));
    const pendentes = alertasPendentes(mes, cfg);
    if (pendentes.length) t.set(mesRef, { alertasEnviados: [...mes.alertasEnviados, ...pendentes] }, { merge: true });
    return { pendentes, real: mes.real };
  });
  for (const p of r.pendentes) await alertarGasto(p, r.real, cfg.teto);
  return r.pendentes;
}

const NOME_FILA: Record<string, string> = { post: 'posts', video: 'Reels' };

/** Grava as filas pausadas por orçamento quando mudam e avisa as que acabaram de pausar. */
export async function registrarPausas(mes: MesDeCusto, cfg: ConfigOrcamento, pausadas: string[]): Promise<void> {
  const antes = mes.pausadas ?? [];
  if (antes.join() === pausadas.join()) return;
  await refMes().set({ pausadas }, { merge: true });
  const comprometido = mes.real + mes.reservado;
  for (const f of pausadas.filter((x) => !antes.includes(x))) {
    await alertar(
      `Geração de ${NOME_FILA[f] ?? f} pausada: o próximo item não cabe no orçamento (R$ ${reais(comprometido)} comprometidos, limite R$ ${reais(cfg.teto * PAUSA)}). Volta sozinha quando couber: aumente o teto em Custos ou espere a virada do mês.`,
      undefined,
      { tipo: 'orcamento', link: '/custos' },
    );
  }
}

// shortcut: devolve no mês corrente; reserva aberta na virada do mês sobra no mês anterior (centavos), ok para 1 perfil.
/** Devolve ao mês o que sobrou da reserva do item (fim da geração, erro ou cancelamento). */
export async function liberarReserva(id: string): Promise<void> {
  await db().runTransaction(async (t) => {
    const itemSnap = await t.get(refItem(id));
    const restante = Number(itemSnap.get('reservaRestante') ?? 0);
    if (restante <= 0) return;
    const mesRef = refMes();
    const mes = lerMes(await t.get(mesRef));
    t.set(mesRef, { reservado: Math.max(0, mes.reservado - restante) }, { merge: true });
    t.update(refItem(id), { reservaRestante: 0 });
  });
}

/** Custo de uma chamada fora dos itens (comentários): preço da etapa, ou o de texto do modelo se a etapa não estiver no catálogo. */
export async function custoAvulso(etapa: string, modelo: string, uso: Uso): Promise<number> {
  const cat = await lerCatalogo();
  const preco = precoVigente(cat, modelo, etapa, hojeSp()) ?? precoVigente(cat, modelo, 'legenda', hojeSp());
  return preco ? custoDoUso(preco, uso) : 0;
}
