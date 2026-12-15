/**
 * Leituras e gravações do painel no Firestore (Admin SDK), sempre na marca da sessão: `banco()` confere a sessão e
 * devolve o banco dela (lib/contexto.ts).
 */

import 'server-only';

import { cache } from 'react';
import type { DocumentSnapshot } from 'firebase-admin/firestore';
import { banco } from '@/lib/contexto';
import { escondeValores, limitesDe } from '@/lib/bancoMarca';
import { USO_VAZIO, ocuparVaga, type UsoMes } from '@/lib/limites';
import { CATALOGO_PADRAO, custoDoUso, precoVigente, type PrecoModelo, type Uso } from '@/lib/catalogo';
import { decidirItem as decidirNoBanco, excluirItem as excluirNoBanco, reagendarItem, voltarParaFila } from '@/lib/aprovacao';
import type { AcaoAprovacao, ModoAprovacao } from '@/lib/fluxo';
import { MES_VAZIO, ORCAMENTO_PADRAO, competencia, mediaPorFormato, type ConfigOrcamento, type MesDeCusto } from '@/lib/orcamento';
import { normalizarAutonomia, type Autonomia } from '@/lib/autonomia';
import type { Comentario } from '@/lib/comentarios';
import type { Ferias } from '@/lib/ferias';
import { campeoes, itemRemix, podeRemixar, type Campeao } from '@/lib/remix';
import { normalizarConfig, type ConfigNotificacoes } from '@/lib/notificacoes';
import { PERFIL_PADRAO } from '@/lib/perfil';
import type { Conta, PostMetrica } from '@/lib/metricas';
import { DURACAO_ALVO } from '@/lib/pipeline';
import type { montarAgendamento } from '@/lib/agendador';
import { baixarAvulso, liberarAvulso, reservarAvulso, tentarDeNovo as tentarDeNovoNoBanco } from '@/lib/gastos';
import { notificar } from '@/lib/notificacoes';
import { briefingDoItem, corteTravaPauta, temaDaVez, tirarDaPauta } from '@/lib/pauta';
import { FORMATOS_DA_FILA, itemNovo, type Agenda, type Fila, type Formato, type Ideia, type IdeiaPauta, type Item, type Perfil, type Print, type Tema } from '@/lib/tipos';

type Colecao = 'temas' | 'agendas' | 'catalogoModelos' | 'ideias' | 'prints';

const agora = () => new Date().toISOString();

async function listar<T>(colecao: Colecao | 'itens'): Promise<T[]> {
  const snap = await (await banco()).collection(colecao).get();
  return snap.docs.map((d) => ({ ...(d.data() as T), id: d.id }));
}

export const listarTemas = () => listar<Tema>('temas');
export const listarAgendas = () => listar<Agenda>('agendas');
export const listarCatalogo = async () =>
  (await listar<PrecoModelo & { id: string }>('catalogoModelos')).sort(
    (a, b) => a.modelo.localeCompare(b.modelo) || a.etapa.localeCompare(b.etapa) || a.validoDe.localeCompare(b.validoDe),
  );

/** Item como a tela recebe: cliente do SaaS não recebe o custo da IA, nem escondido na página. */
async function itemDaTela(d: DocumentSnapshot): Promise<Item> {
  // Itens antigos ou ainda sem mídia podem vir sem `arquivos`.
  const i: Item = { ...(d.data() as Item), arquivos: (d.get('arquivos') as Item['arquivos'] | undefined) ?? [], id: d.id };
  if (escondeValores(await banco())) {
    i.reservaRestante = 0;
    delete i.custoTotal;
    delete i.custoPorEtapa;
    delete (i as { custoRespostas?: number }).custoRespostas;
  }
  return i;
}

/** Mesma leitura no layout e na página de uma requisição: `cache` faz uma ida só ao Firestore. */
export const listarItens = cache(async (limite = 50): Promise<Item[]> => {
  const snap = await (await banco()).collection('itens').orderBy('codigo', 'desc').limit(limite).get();
  return Promise.all(snap.docs.map(itemDaTela));
});
/** Assinatura dos itens em geração (código, status, etapa): muda a cada passo; '' quando nada gera. Lê só esses itens. */
export const assinaturaGeracao = cache(async (): Promise<string> => {
  const [snap, pautas] = await Promise.all([
    (await banco()).collection('itens').where('status', 'in', ['RASCUNHO', 'GERANDO', 'REFAZER']).get(),
    (await banco()).collection('temas').where('pautaGerandoEm', '>=', corteTravaPauta(new Date())).get(),
  ]);
  return [...snap.docs.map((d) => `${d.get('codigo')}:${d.get('status')}:${d.get('etapa') ?? ''}`), ...pautas.docs.map((d) => `pauta:${d.id}`)].sort().join(',');
});
export const lerPerfilCache = cache(() => lerPerfil());
export const lerAutonomiaCache = cache(async (): Promise<Autonomia> => normalizarAutonomia((await (await banco()).doc('config/autonomia').get()).data() as Partial<Autonomia> | undefined));

export interface AcaoAuto {
  id: string;
  tipo: string;
  alvo: string;
  regra: string;
  detalhe: string;
  nota: number | null;
  em: string;
  desfazivel: boolean;
  desfeitaEm: string | null;
}

/** Histórico das ações automáticas, mais recentes primeiro. */
/** Últimos comentários (uma consulta só, ordenada por data; as abas filtram em memória e não pedem índice composto). */
export async function listarComentarios(limite = 150): Promise<Comentario[]> {
  const s = await (await banco()).collection('comentarios').orderBy('em', 'desc').limit(limite).get();
  return s.docs.map((d) => ({ ...(d.data() as Comentario), id: d.id }));
}

/** Comentários esperando você (Início e menu). */
export async function contarComentariosPendentes(): Promise<number> {
  return (await (await banco()).collection('comentarios').where('estado', '==', 'precisa_voce').count().get()).data().count;
}

export async function listarAcoesAuto(limite = 30): Promise<AcaoAuto[]> {
  const s = await (await banco()).collection('acoesAuto').orderBy('em', 'desc').limit(limite).get();
  return s.docs.map((d) => ({ ...(d.data() as Omit<AcaoAuto, 'id'>), id: d.id }));
}

export async function lerConfigNotificacoes(): Promise<ConfigNotificacoes> {
  return normalizarConfig((await (await banco()).doc('config/notificacoes').get()).data());
}
/** Não lidas do sino: uma agregação `count()` (custa 1 leitura a cada 1.000 documentos). */
export const contarNaoLidas = cache(async () => (await (await banco()).collection('notificacoes').where('lida', '==', false).count().get()).data().count);
/** Posts e Reels contados no mês; sem limite do plano, nem lê. */
export const lerUsoCache = cache(async (): Promise<UsoMes> => {
  const db = await banco();
  if (!limitesDe(db)) return USO_VAZIO;
  return { ...USO_VAZIO, ...((await db.doc(`usoMes/${competencia(new Date())}`).get()).data() as Partial<UsoMes> | undefined) };
});
export const lerMesCache = cache(() => lerMesDeCusto());
/** `config/ferias` (1 leitura por página, para a faixa da casca). */
export const lerFeriasCache = cache(async (): Promise<Ferias | null> => {
  const d = await (await banco()).doc('config/ferias').get();
  return d.exists ? (d.data() as Ferias) : null;
});
export async function listarItensDasFerias(id: string): Promise<Item[]> {
  const s = await (await banco()).collection('itens').where('ferias', '==', id).get();
  return (await Promise.all(s.docs.map(itemDaTela))).sort((a, b) => (a.feriasQuando ?? '').localeCompare(b.feriasQuando ?? ''));
}
export const lerOrcamentoCache = cache(() => lerOrcamento());
export const listarTemasCache = cache(() => listarTemas());
/** Galeria de prints do sistema, por rótulo. */
export const listarPrintsCache = cache(async () => (await listar<Print>('prints')).sort((a, b) => a.rotulo.localeCompare(b.rotulo)));

export async function criar(colecao: Colecao, dados: object): Promise<void> {
  await (await banco()).collection(colecao).add(dados);
}

export async function excluir(colecao: Colecao, id: string): Promise<void> {
  await (await banco()).collection(colecao).doc(id).delete();
}

export async function alternarAtivo(colecao: 'temas' | 'agendas', id: string): Promise<void> {
  const ref = (await banco()).collection(colecao).doc(id);
  await (await banco()).runTransaction(async (t) => {
    const doc = await t.get(ref);
    if (doc.exists) t.update(ref, { ativo: !(doc.get('ativo') as boolean) });
  });
}

/** Grava o catálogo padrão só se a coleção estiver vazia (não sobrescreve preço editado). */
export async function semearCatalogo(): Promise<number> {
  const col = (await banco()).collection('catalogoModelos');
  if (!(await col.limit(1).get()).empty) return 0;
  const lote = (await banco()).batch();
  for (const p of CATALOGO_PADRAO) lote.set(col.doc(), p);
  await lote.commit();
  return CATALOGO_PADRAO.length;
}

type Agendamento = Extract<ReturnType<typeof montarAgendamento>, { ok: true }>;

/** Post pronto: nasce AGENDADO, já aprovado; o processador publica quando `agendadoPara` vencer. */
export async function agendarItem(a: Agendamento, feitoComIa: boolean): Promise<number> {
  const db = await banco();
  const contador = db.doc('sistema/contadores');
  return db.runTransaction(async (t) => {
    const codigo = ((await t.get(contador)).get('item') as number | undefined ?? 0) + 1;
    const fila = a.formato === 'reel_hibrido' ? 'video' : 'post';
    const item = itemNovo({ codigo, fila, formato: a.formato, status: 'AGENDADO', origem: 'manual', instante: agora(), legenda: a.legenda });
    t.set(contador, { item: codigo }, { merge: true });
    const yt = a.destinos.includes('youtube') ? { tituloYoutube: a.tituloYoutube, ytEstado: 'pendente' as const } : {};
    const tk = a.destinos.includes('tiktok') ? { tkEstado: 'pendente' as const } : {};
    // A tarefa `capa` da VM gera a capa; o `publicar` segura o Instagram até ela sair.
    const capa = a.capaIa ? { capaIa: true, tituloCapa: a.tituloCapa, capaEstado: 'pendente' as const } : {};
    t.set(db.collection('itens').doc(String(codigo)), { ...item, destinos: a.destinos, ...yt, ...tk, ...capa, arquivos: a.arquivos, agendadoPara: a.agendadoPara, feitoComIa });
    return codigo;
  });
}

/**
 * Chamada de IA feita pelo painel (ideias, melhorar legenda): reserva antes, chama, troca a reserva pelo custo real.
 * Falha da chamada devolve a reserva. Os alertas de percentual saem pelo processador.
 */
// shortcut: se a função da Vercel cair entre a reserva e a baixa, a reserva (centavos) fica aberta até a virada do mês.
export async function comGastoPainel<T>(
  reserva: number,
  etapa: string,
  modelo: string,
  chamar: () => Promise<{ ok: true; uso: Uso; dados: T } | { ok: false; erro: string }>,
  o: { item?: string; categoria?: 'respostas' | 'painel' } = {},
): Promise<{ ok: true; dados: T } | { ok: false; erro: string }> {
  const db = await banco();
  // Respostas são o próprio sublimite; o resto do painel não pode comer a parte guardada para elas.
  const sub = o.categoria === 'respostas' ? null : (await lerAutonomiaCache()).respostas.sublimiteMes;
  const r = await reservarAvulso(db, reserva, (await lerOrcamento()).teto, sub);
  if (!r.ok) return r;
  const c = await chamar();
  if (!c.ok) {
    await liberarAvulso(db, reserva);
    return c;
  }
  const dia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const catalogo = await listarCatalogo();
  // Etapas novas (resposta a comentário) usam o preço de texto do modelo quando o catálogo não tem a etapa.
  const preco = precoVigente(catalogo, modelo, etapa, dia) ?? precoVigente(catalogo, modelo, 'legenda', dia);
  await baixarAvulso(db, reserva, preco ? custoDoUso(preco, c.uso) : 0, { item: o.item ?? 'painel', etapa, modelo, uso: c.uso }, o.categoria ?? 'painel');
  return { ok: true, dados: c.dados };
}

/** Decisão pelo painel (a regra está em lib/aprovacao.ts, compartilhada com o WhatsApp). */
export const decidirItem = async (codigo: number, acao: AcaoAprovacao, comentario: string, email: string, modo?: ModoAprovacao, quando?: string | null) =>
  decidirNoBanco((await banco()), codigo, acao, comentario, email, 'painel', modo, quando ?? null);
export const reagendar = async (codigo: number, quando: string | null) => reagendarItem((await banco()), codigo, quando);
export const devolverParaFila = async (codigo: number) => voltarParaFila((await banco()), codigo);
export const apagarItem = async (codigo: number) => excluirNoBanco((await banco()), codigo);

/** Legenda editada na aprovação: só enquanto o item espera a decisão. */
export async function salvarLegendaItem(codigo: number, legenda: string): Promise<boolean> {
  const ref = (await banco()).collection('itens').doc(String(codigo));
  return (await banco()).runTransaction(async (t) => {
    const d = await t.get(ref);
    if (d.get('status') !== 'PENDENTE_APROVACAO') return false;
    t.update(ref, { legenda, atualizadoEm: agora() });
    return true;
  });
}

export async function lerOrcamento(): Promise<ConfigOrcamento> {
  const doc = await (await banco()).doc('config/orcamento').get();
  return { ...ORCAMENTO_PADRAO, ...(doc.data() as Partial<ConfigOrcamento> | undefined) };
}

export async function salvarOrcamento(c: ConfigOrcamento): Promise<void> {
  await (await banco()).doc('config/orcamento').set(c);
}

export const listarIdeias = async () => (await listar<Ideia>('ideias')).sort((a, b) => b.criadaEm.localeCompare(a.criadaEm) || a.id.localeCompare(b.id));

export async function gravarIdeias(ideias: Omit<Ideia, 'id'>[]): Promise<void> {
  const lote = (await banco()).batch();
  for (const i of ideias) lote.set((await banco()).collection('ideias').doc(), i);
  await lote.commit();
}

/** Tema da vez da fila (mesma regra do despacho). */
async function escolherTema(fila: Fila): Promise<Tema | null> {
  const snap = await (await banco()).collection('temas').where('fila', '==', fila).where('ativo', '==', true).get();
  return temaDaVez(snap.docs.map((d) => ({ ...(d.data() as Tema), id: d.id }))) ?? null;
}

export async function lerTema(id: string): Promise<Tema | null> {
  const d = await (await banco()).collection('temas').doc(id).get();
  return d.exists ? { ...(d.data() as Tema), id: d.id } : null;
}

/** Itens de um tema, do mais novo para o mais velho. */
// shortcut: só igualdade (sem índice composto), ordena em memória; acima de alguns milhares de itens, criar o índice temaId + criadoEm.
export async function listarItensDoTema(id: string): Promise<Item[]> {
  const s = await (await banco()).collection('itens').where('temaId', '==', id).get();
  return (await Promise.all(s.docs.map(itemDaTela))).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
}

/** Chaves de vagas que já viraram item (`despachos/{chave}`). */
export async function despachadas(chaves: string[]): Promise<Set<string>> {
  if (!chaves.length) return new Set();
  const db = await banco();
  const docs = await db.getAll(...chaves.map((c) => db.doc(`despachos/${c}`)));
  return new Set(docs.filter((d) => d.exists).map((d) => d.id));
}

/**
 * Troca a pauta do tema numa transação: `mudar` recebe a pauta atual e devolve a nova (ou um erro). Avisa no sino se a
 * última ideia saiu (só na transição).
 */
export async function mudarPauta(id: string, mudar: (p: IdeiaPauta[]) => IdeiaPauta[] | { erro: string }): Promise<{ pauta: IdeiaPauta[] } | { erro: string }> {
  const ref = (await banco()).collection('temas').doc(id);
  const r = await (await banco()).runTransaction(async (t) => {
    const d = await t.get(ref);
    if (!d.exists) return { erro: 'Esse tema não existe mais.' };
    const antes = (d.get('pauta') as IdeiaPauta[] | undefined) ?? [];
    const pauta = mudar(antes);
    if (!Array.isArray(pauta)) return pauta;
    t.update(ref, { pauta });
    return { pauta, acabou: antes.length > 0 && !pauta.length, tema: String(d.get('tema')) };
  });
  if ('acabou' in r && r.acabou) await avisarPautaVazia(id, r.tema);
  return r;
}

async function avisarPautaVazia(id: string, tema: string) {
  await notificar((await banco()), { tipo: 'sistema', titulo: `A pauta do tema "${tema}" acabou`, texto: 'As próximas vagas dele saem no modo livre até você gerar mais ideias.', link: `/ideias/${id}`, chave: `pauta_${id}_${Date.now()}` });
}

/** "Gerar agora" do modal: formato escolhido; tema da lista, sorteado pela prioridade (`''`) ou um assunto livre. */
/** Campeões para a aba Remix, com a elegibilidade de cada um. 1 leitura dos publicados (90 dias) + 1 dos remixes. */
export async function listarCampeoes(): Promise<{ base: number; criterio: Autonomia['remix']['criterio']; campeoes: (Campeao & { pode: { ok: true } | { ok: false; motivo: string } })[] }> {
  const agoraD = new Date();
  const [auto, s] = await Promise.all([lerAutonomiaCache(), (await banco()).collection('itens').where('publicadoEm', '>=', new Date(agoraD.getTime() - 90 * 86_400_000).toISOString()).get()]);
  const r = campeoes(await Promise.all(s.docs.map(itemDaTela)), auto.remix, agoraD);
  const ids = r.campeoes.map((c) => c.item.id).slice(0, 30);
  const remixes = ids.length ? (await (await banco()).collection('itens').where('remixDe', 'in', ids).get()).docs.map((d) => d.data() as Item) : [];
  return {
    base: r.base,
    criterio: auto.remix.criterio,
    campeoes: r.campeoes.map((c) => ({ ...c, pode: podeRemixar(remixes.filter((x) => x.remixDe === c.item.id), auto.remix.intervaloMinDias, agoraD) })),
  };
}

/** Remix manual (painel): RASCUNHO novo do original, que o processador gera como um "Gerar agora". */
export async function criarRemix(id: string, formato?: Formato): Promise<number | { erro: string }> {
  const db = await banco();
  const auto = await lerAutonomiaCache();
  const ref = db.collection('itens').doc(id);
  const remixes = (await db.collection('itens').where('remixDe', '==', id).get()).docs.map((d) => d.data() as Item);
  const pode = podeRemixar(remixes, auto.remix.intervaloMinDias, new Date());
  if (!pode.ok) return { erro: `Esse post não pode ser remixado agora: ${pode.motivo}.` };
  const contador = db.doc('sistema/contadores');
  return db.runTransaction(async (t) => {
    const d = await t.get(ref);
    if (!d.exists || d.get('status') !== 'PUBLICADO') return { erro: 'Só post publicado pode ser remixado.' };
    const codigo = (((await t.get(contador)).get('item') as number | undefined) ?? 0) + 1;
    const novo = itemRemix({ ...(d.data() as Item), id: d.id }, { codigo, formato, origem: 'manual', instante: agora() });
    const vaga = await ocuparVaga(db, t, novo.fila);
    if (!vaga.ok) return { erro: vaga.erro };
    vaga.gravar();
    t.set(contador, { item: codigo }, { merge: true });
    t.set(db.collection('itens').doc(String(codigo)), { ...novo, ...vaga.campos });
    return codigo;
  });
}

/**
 * `ideia`: título da ideia da pauta escolhida; sem ele, a primeira da pauta. A ideia sai da pauta na mesma transação que
 * cria o item.
 */
export async function gerarItem(o: { formato: Formato; temaId: string; assunto: string; ideia?: string; briefing?: string; destinos?: Item['destinos']; prints?: string[]; capaIa?: boolean }): Promise<{ codigo: number; tema: string; ideia: string | null } | { erro: string }> {
  const fila: Fila = FORMATOS_DA_FILA.post.includes(o.formato) ? 'post' : 'video';
  let tema: Tema | null = null;
  if (!o.assunto) {
    tema = o.temaId ? await lerTema(o.temaId) : await escolherTema(fila);
    if (!tema) return { erro: o.temaId ? 'Tema não encontrado.' : `Não há tema ativo de ${fila === 'post' ? 'posts' : 'Reels'}: crie um em Ideias › Temas ou escreva um assunto.` };
  }
  const db = await banco();
  const contador = db.doc('sistema/contadores');
  // YouTube e TikTok só valem para vídeo: tema de vídeo gerado como post sai só no Instagram.
  const destinos = fila === 'video' ? (o.destinos ?? tema?.destinos ?? ['instagram']) : ['instagram' as const];
  const r = await db.runTransaction(async (t) => {
    const codigo = ((await t.get(contador)).get('item') as number | undefined ?? 0) + 1;
    const temaRef = tema ? db.collection('temas').doc(tema.id) : null;
    const tirada = temaRef ? tirarDaPauta((await t.get(temaRef)).get('pauta') as IdeiaPauta[] | undefined, o.ideia) : null;
    if (temaRef && !tirada) return { erro: 'Essa ideia já saiu da pauta. Abra o Gerar agora de novo.' };
    const ideia = tirada?.ideia ?? null;
    const vaga = await ocuparVaga(db, t, fila);
    if (!vaga.ok) return { erro: vaga.erro };
    vaga.gravar();
    const item = itemNovo({ codigo, fila, formato: o.formato, status: 'RASCUNHO', origem: 'manual', instante: agora(), temaId: tema?.id ?? null, tema: tema?.tema ?? o.assunto, ideia: ideia?.titulo, briefing: briefingDoItem(tema?.briefing, ideia?.descricao, o.briefing), destinos, prints: o.prints?.length ? o.prints : (tema?.prints ?? []) });
    t.set(contador, { item: codigo }, { merge: true });
    t.set(db.collection('itens').doc(String(codigo)), { ...item, ...vaga.campos, duracaoAlvo: DURACAO_ALVO[o.formato], ...(o.capaIa && fila === 'video' ? { capaIa: true } : {}) });
    if (temaRef) t.update(temaRef, { usadoEm: agora(), ...(ideia ? { pauta: tirada!.resto } : {}) });
    return { codigo, tema: tema?.tema ?? '', ideia: ideia?.titulo ?? null, acabou: !!tirada?.acabou };
  });
  if ('acabou' in r && r.acabou) await avisarPautaVazia(tema!.id, tema!.tema);
  return r;
}

export interface Evento {
  em: string;
  texto: string;
}

const hojeSp = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const diaSp = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(iso));

/** "Atividade de hoje": tirada dos itens, de `aprovacoes` e dos alertas em `logs` (nada é gravado para isso). */
export async function atividadeDeHoje(itens: Item[]): Promise<Evento[]> {
  const db = await banco();
  const desde = new Date(Date.now() - 36 * 3600_000).toISOString();
  const [aprov, logs] = await Promise.all([
    db.collection('aprovacoes').where('em', '>=', desde).get(),
    db.collection('logs').where('em', '>=', desde).get(),
  ]);
  const nome = (i: Item) => (i.fila === 'video' ? 'Reel' : 'Post');
  const ev: Evento[] = [];
  for (const i of itens) {
    if (i.publicadoEm) ev.push({ em: i.publicadoEm, texto: `${nome(i)} #${i.codigo} publicado` });
    if (i.status === 'PENDENTE_APROVACAO' && i.nota !== null) ev.push({ em: i.atualizadoEm, texto: `${nome(i)} #${i.codigo} gerado e avaliado com ${String(i.nota).replace('.', ',')}` });
    if (i.status === 'ERRO') ev.push({ em: i.atualizadoEm, texto: `${nome(i)} #${i.codigo} com erro` });
    ev.push({ em: i.criadoEm, texto: `${nome(i)} #${i.codigo} ${i.origem === 'agenda' ? 'criado pela agenda' : 'criado'}` });
  }
  for (const d of aprov.docs) {
    if (!d.get('aceita')) continue;
    ev.push({ em: String(d.get('em')), texto: `#${d.get('item')} ${d.get('acao') === 'aprovar' ? 'aprovado' : 'voltou para refação'}${d.get('canal') === 'whatsapp' ? ' pelo WhatsApp' : ''}` });
  }
  for (const d of logs.docs) ev.push({ em: String(d.get('em')), texto: String(d.get('texto') ?? '') });
  const hoje = hojeSp();
  return ev.filter((e) => e.em && diaSp(e.em) === hoje).sort((a, b) => b.em.localeCompare(a.em));
}

export async function lerMesDeCusto(instante = new Date()): Promise<{ competencia: string; mes: MesDeCusto }> {
  const comp = competencia(instante);
  const doc = await (await banco()).doc(`custosMes/${comp}`).get();
  // `real` e `reservado` ficam: o limite de uso é conferido por eles; quem desenha a tela decide se mostra.
  return { competencia: comp, mes: { ...MES_VAZIO, ...(doc.data() as Partial<MesDeCusto> | undefined) } };
}

export async function lerPerfil(): Promise<Perfil> {
  const doc = await (await banco()).doc('config/perfil').get();
  return { ...PERFIL_PADRAO, ...(doc.data() as Partial<Perfil> | undefined) };
}

export async function salvarPerfil(parcial: Partial<Perfil>): Promise<void> {
  await (await banco()).doc('config/perfil').set(parcial, { merge: true });
}

/** "Tentar de novo" (a regra, com a reserva nova, está em lib/gastos.ts). */
export const tentarDeNovo = async (codigo: number) => tentarDeNovoNoBanco((await banco()), codigo, (await lerOrcamento()).teto, (await lerAutonomiaCache()).respostas.sublimiteMes);

/** Custo real somado por item (R$), para os itens pedidos (em lotes de 30, o limite do `in`). */
export async function custosDosItens(ids: string[]): Promise<Record<string, number>> {
  if (escondeValores(await banco())) return {};
  const soma: Record<string, number> = {};
  const lotes = Array.from({ length: Math.ceil(ids.length / 30) }, (_, k) => ids.slice(k * 30, k * 30 + 30));
  const snaps = await Promise.all(lotes.map(async (l) => (await banco()).collection('custos').where('item', 'in', l).get()));
  for (const d of snaps.flatMap((s) => s.docs)) soma[d.get('item') as string] = (soma[d.get('item') as string] ?? 0) + Number(d.get('custo') ?? 0);
  return soma;
}

/** Tela de Métricas: posts do Instagram com métricas publicados nos últimos `dias` (com custo) e o documento da conta. */
export async function lerMetricas(dias: number): Promise<{ posts: PostMetrica[]; conta: Conta | null; pares: { original: PostMetrica; remix: PostMetrica }[] }> {
  const db = await banco();
  const desde = new Date(Date.now() - dias * 86_400_000).toISOString();
  const [itens, conta] = await Promise.all([db.collection('itens').where('status', '==', 'PUBLICADO').get(), db.doc('insightsConta/atual').get()]);
  const todos = (await Promise.all(itens.docs.map(itemDaTela))).filter((i) => i.igMediaId && i.metricas);
  const pub = todos.filter((i) => (i.publicadoEm ?? '') >= desde);
  // Original × remix: de qualquer data (o par é raro e a comparação usa a mesma janela de 72 h).
  const porId = new Map(todos.map((i) => [i.id, i]));
  const remixes = todos.filter((i) => i.remixDe && porId.has(i.remixDe));
  // Itens de antes do `custoTotal` (até rodar scripts/migrar-custo-total.ts) somam a coleção `custos`.
  const custos = await custosDosItens([...new Set([...pub, ...remixes, ...remixes.map((r) => porId.get(r.remixDe!)!)])].filter((i) => i.custoTotal === undefined).map((i) => i.id));
  const pm = (i: Item): PostMetrica => ({ id: i.id, codigo: i.codigo, formato: i.formato, legenda: i.legenda, publicadoEm: i.publicadoEm!, metricas: i.metricas!, custo: i.custoTotal ?? custos[i.id] ?? 0, tema: i.tema, remixDe: i.remixDe ?? null, metricas72h: i.metricas72h });
  return {
    posts: pub.map(pm),
    conta: conta.exists ? (conta.data() as Conta) : null,
    pares: remixes.map((r) => ({ original: pm(porId.get(r.remixDe!)!), remix: pm(r) })),
  };
}

// shortcut: só os últimos 90 dias de custos; se a média oscilar demais, guardar o total no próprio item.
/** Custo médio real por formato, a partir dos custos registrados e do formato/status de cada item. */
export async function custoMedioPorFormato() {
  const db = await banco();
  const desde = new Date(Date.now() - 90 * 86_400_000).toISOString();
  const custos = (await db.collection('custos').where('em', '>=', desde).get()).docs.map((d) => ({ item: String(d.get('item')), custo: Number(d.get('custo') ?? 0) }));
  const ids = [...new Set(custos.map((c) => c.item))];
  const itens = ids.length ? await db.getAll(...ids.map((id) => db.collection('itens').doc(id))) : [];
  return mediaPorFormato(custos, itens.filter((d) => d.exists).map((d) => ({ id: d.id, formato: d.get('formato') as Formato, status: String(d.get('status')) })));
}
