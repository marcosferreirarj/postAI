/**
 * Modo econômico, parte noturna (a cada 10 min; quase sempre 2 leituras e nada a fazer). Plano §4.5:
 * 1. Na hora do lote (1× por dia): pré-despacho das vagas de posts das próximas 30 h, com prazo de segurança.
 * 2. Prazo vencido (ou modo desligado) sem a imagem → o item volta ao modo normal e fica registrado (`loteFallback`).
 * 3. Jobs abertos: consulta; pronto → grava cada imagem e cobra o preço do lote; falhou/expirou → modo normal.
 * 4. Itens esperando → um job novo a cada 30 min. O documento `lotes/{chave}` é gravado ANTES de criar o job (criar
 *    não é idempotente): depois de uma queda, procura o job pelo nome antes de criar outro. O mesmo item nunca entra em
 *    dois jobs (a transação só leva os que ainda estão `esperando`).
 */
import { DESCONTO, MAX_POR_JOB, estadoDoLote, respostasDoLote } from '../../lib/lote.ts';
import { diaSp } from '../../lib/notificacoes.ts';
import type { Item } from '../../lib/tipos.ts';
import { fotosFaltando } from '../../lib/visual.ts';
import { lerAutonomia, registrarAcaoAuto } from '../autonomia.ts';
import { custoAvulso, registrarCusto } from '../custos.ts';
import { agoraIso, db } from '../firestore.ts';
import { MODELOS, acharLote, corpoImagem, criarLoteImagens, extrairImagem, lerLote } from '../gemini.ts';
import { lerPerfil } from '../perfil.ts';
import { despacho } from './despacho.ts';
import { gravar, pedidoFoto, pedidoImagem } from './pipeline.ts';

const NOVO_JOB_A_CADA_MS = 30 * 60_000;

/** Fotos que o item ainda precisa: só o carrossel tem lâminas. */
const faltando = (i: Item) => (i.formato === 'carrossel' ? fotosFaltando(i) : []);
const horaSp = (d: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);

interface Lote {
  estado: 'criando' | 'rodando' | 'pronto' | 'falhou';
  job: string | null;
  itens: string[];
  criadoEm: string;
  erro?: string | null;
}

const refItem = (id: string) => db().collection('itens').doc(id);
const marcar = (id: string, campos: Partial<Item>) => refItem(id).update({ ...campos, atualizadoEm: agoraIso() });

/** Volta ao modo normal: o resultado tardio do lote é ignorado (não grava arquivo nem cobra de novo). */
async function cair(ids: string[], motivo: string): Promise<void> {
  if (!ids.length) return;
  const cfg = await lerAutonomia();
  const [capa, foto] = await Promise.all((['imagem_2k', 'imagem_1k'] as const).map((e) => custoAvulso(e, MODELOS.imagem, { unidades: 1 })));
  for (const id of ids) {
    const diferenca = (capa! + foto! * faltando((await refItem(id).get()).data() as Item).length) * (1 - DESCONTO);
    await marcar(id, { loteEstado: 'cancelado', loteJob: null });
    await registrarAcaoAuto(cfg, { tipo: 'loteFallback', alvo: `itens/${id}`, regra: 'lote.prazo', detalhe: `${motivo}: imagem gerada no modo normal (≈ R$ ${diferenca.toFixed(2).replace('.', ',')} a mais)` });
  }
}

/** Grava as imagens que voltaram; quem não veio cai no modo normal. */
async function receber(chave: string, l: Lote, json: unknown): Promise<string> {
  const respostas = respostasDoLote(json);
  const perfil = await lerPerfil();
  let ok = 0;
  const falharam: string[] = [];
  for (const id of l.itens) {
    const item = { ...((await refItem(id).get()).data() as Item), id };
    if (item.loteEstado !== 'enviado' || item.loteJob !== chave) continue; // caiu no modo normal antes: ignora
    const voltou = (chaveImg: string) => {
      const r = respostas.get(chaveImg);
      return r?.resposta ? extrairImagem(r.resposta) : null;
    };
    // Fotos antes da capa: se a capa faltar, as fotos já pagas valem no modo normal. Foto que faltar sai na etapa `laminas`.
    const fotos = [...(item.fotos ?? [])];
    for (const n of faltando(item)) {
      const f = voltou(`item-${id}-f${n}`);
      if (!f) continue;
      while (fotos.length < n) fotos.push('');
      fotos[n] = await gravar.foto(item, n, f.bytes);
      await registrarCusto(id, 'imagem_1k', MODELOS.imagem, { unidades: 1 }, { economico: 'lote' });
      await marcar(id, { fotos });
    }
    const img = voltou(`item-${id}`);
    if (!img) {
      falharam.push(id);
      continue;
    }
    const capa = await gravar.imagem(item, perfil, img.bytes);
    await registrarCusto(id, 'imagem_2k', MODELOS.imagem, { unidades: 1 }, { economico: 'lote' });
    await marcar(id, { arquivos: [capa], loteEstado: 'pronto', loteJob: null });
    ok++;
  }
  await cair(falharam, 'o lote voltou sem a imagem');
  return `${chave}: ${ok} imagem(ns)${falharam.length ? `, ${falharam.length} no modo normal` : ''}`;
}

async function jobsAbertos(): Promise<string> {
  const s = await db().collection('lotes').where('estado', 'in', ['criando', 'rodando']).get();
  const feitos: string[] = [];
  for (const d of s.docs) {
    const l = d.data() as Lote;
    if (l.estado === 'criando') {
      // Caiu entre gravar o documento e guardar o nome do job: procura antes de criar outro.
      const a = await acharLote(d.id);
      if (!a.ok) {
        feitos.push(`${d.id}: ${a.erro}`);
        continue;
      }
      if (a.job) {
        await d.ref.update({ estado: 'rodando', job: a.job });
        l.job = a.job;
      } else {
        await d.ref.update({ estado: 'falhou', erro: 'job não foi criado' });
        for (const id of l.itens) await marcar(id, { loteEstado: 'esperando', loteJob: null });
        feitos.push(`${d.id}: não criado, itens de volta à fila`);
        continue;
      }
    }
    const r = await lerLote(l.job!);
    if (!r.ok) {
      feitos.push(`${d.id}: ${r.erro}`);
      continue;
    }
    const e = estadoDoLote(r.json);
    if (e === 'rodando') continue;
    if (e === 'pronto') feitos.push(await receber(d.id, l, r.json));
    else {
      const ids: string[] = [];
      for (const id of l.itens) if (((await refItem(id).get()).data() as Item | undefined)?.loteJob === d.id) ids.push(id);
      await cair(ids, 'o job do lote falhou ou expirou');
      feitos.push(`${d.id}: falhou`);
    }
    await d.ref.update({ estado: e === 'pronto' ? 'pronto' : 'falhou', fimEm: agoraIso() });
  }
  return feitos.join('; ');
}

async function novoJob(esperando: Item[], agora: Date): Promise<string> {
  const chave = `lote_${agora.toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}`;
  const ref = db().collection('lotes').doc(chave);
  const ids = await db().runTransaction(async (t) => {
    const snaps = await Promise.all(esperando.slice(0, MAX_POR_JOB).map((i) => t.get(refItem(i.id))));
    const livres = snaps.filter((s) => s.get('loteEstado') === 'esperando').map((s) => s.id);
    if (!livres.length) return [];
    t.create(ref, { estado: 'criando', job: null, itens: livres, criadoEm: agora.toISOString(), erro: null });
    for (const id of livres) t.update(refItem(id), { loteEstado: 'enviado', loteJob: chave });
    return livres;
  });
  if (!ids.length) return '';
  const perfil = await lerPerfil();
  const pedidos = [];
  for (const i of esperando.filter((x) => ids.includes(x.id))) {
    const { prompt, anexos } = await pedidoImagem(i, perfil);
    pedidos.push({ chave: `item-${i.id}`, corpo: corpoImagem(prompt, anexos) });
    for (const n of faltando(i)) pedidos.push({ chave: `item-${i.id}-f${n}`, corpo: corpoImagem(pedidoFoto(i, perfil, n), [], '4:5', '1K') });
  }
  const r = await criarLoteImagens(chave, pedidos);
  if (!r.ok) {
    await ref.update({ estado: 'falhou', erro: r.erro });
    for (const id of ids) await marcar(id, { loteEstado: 'esperando', loteJob: null });
    return `job não criado: ${r.erro}`;
  }
  await ref.update({ estado: 'rodando', job: r.job });
  await db().doc('sistema/lote').set({ ultimoJob: agora.toISOString() }, { merge: true });
  return `${chave}: ${pedidos.length} imagem(ns) no lote`;
}

export async function lote(agora = new Date()): Promise<string> {
  const cfg = await lerAutonomia();
  const estado = ((await db().doc('sistema/lote').get()).data() ?? {}) as { preDia?: string; ultimoJob?: string };
  const feitos: string[] = [];
  if (cfg.lote.ligado && horaSp(agora) >= cfg.lote.hora && estado.preDia !== diaSp(agora)) {
    await db().doc('sistema/lote').set({ preDia: diaSp(agora) }, { merge: true });
    feitos.push(`pré-despacho: ${await despacho(agora, { margemH: cfg.lote.margemH })}`);
  }
  const parados = (await db().collection('itens').where('loteEstado', 'in', ['esperando', 'enviado']).get()).docs.map((d) => ({ ...(d.data() as Item), id: d.id }));
  // Prazo vencido, ou modo desligado com item ainda fora de job: modo normal.
  const vencidos = parados.filter((i) => (i.lotePrazo && Date.parse(i.lotePrazo) <= agora.getTime()) || (!cfg.lote.ligado && i.loteEstado === 'esperando'));
  await cair(
    vencidos.map((i) => i.id),
    cfg.lote.ligado ? 'prazo do lote vencido' : 'modo econômico desligado',
  );
  const jobs = await jobsAbertos();
  if (jobs) feitos.push(jobs);
  const esperando = parados.filter((i) => i.loteEstado === 'esperando' && !vencidos.includes(i));
  if (cfg.lote.ligado && esperando.length && (!estado.ultimoJob || agora.getTime() - Date.parse(estado.ultimoJob) >= NOVO_JOB_A_CADA_MS)) {
    const j = await novoJob(esperando, agora);
    if (j) feitos.push(j);
  }
  if (vencidos.length) feitos.push(`${vencidos.length} item(ns) no modo normal`);
  return feitos.join('; ') || 'nada a fazer';
}
