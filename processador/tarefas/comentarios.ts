/**
 * Comentários do Instagram (a cada 2 min; leitura na Meta a cada 15 min). Estado em `sistema/comentarios`
 * (mídias dos últimos 14 dias com o cursor de cada uma, pedidos do painel, contagem do dia): rodada vazia = 1 leitura.
 * Ordem por comentário: classificar → responder (se a regra deixar) → ocultar spam. A resposta tem trava por comentário
 * e, depois de uma queda, confere as respostas já publicadas antes de reenviar.
 * Marca com regra "comente QUERO" ligada (`regras` no estado): leitura a cada 5 min, e a mensagem no Direct vem antes de tudo.
 */
import { podeResponderSozinho, conferirResposta, CONFIANCA_MIN, type Comentario } from '../../lib/comentarios.ts';
import { decifrar } from '../../lib/cripto.ts';
import { baixarAvulso, liberarAvulso, reservarAvulso } from '../../lib/gastos.ts';
import { diaSp, notificar } from '../../lib/notificacoes.ts';
import { MES_VAZIO, competencia } from '../../lib/orcamento.ts';
import type { Autonomia, CategoriaComentario } from '../../lib/autonomia.ts';
import type { Item, Perfil } from '../../lib/tipos.ts';
import { acharRegra, type RegraDm } from '../../lib/regrasDm.ts';
import { amb } from '../ambiente.ts';
import { lerAutonomia } from '../autonomia.ts';
import { custoAvulso, lerOrcamento } from '../custos.ts';
import { agoraIso, db, marcaAtual } from '../firestore.ts';
import { MODELOS, gerarJson } from '../gemini.ts';
import { apagarComentario, comentariosDaMidia, enviarMensagem, ocultarComentario, respostasDoComentario, responderComentario } from '../instagram.ts';
import { linkDoPost } from '../marcas.ts';
import { lerPerfil } from '../perfil.ts';
import { SCHEMA_CLASSIFICAR, SCHEMA_RESPOSTA, promptClassificar, promptResposta } from '../prompts.ts';

const LER_A_CADA_MS = 15 * 60_000;
const LER_COM_REGRA_MS = 5 * 60_000;
const LISTA_A_CADA_MS = 6 * 3_600_000;
const TRAVA_MS = 10 * 60_000;
const ESTIMATIVA_CLASSIFICAR = 0.03;
const ESTIMATIVA_RESPOSTA = 0.02;

interface Estado {
  midias: { item: string; mediaId: string; ate: string | null; legenda: string }[];
  listaEm: string | null;
  lidoEm: string | null;
  pedidos: boolean;
  respostasDia: { dia: string; n: number };
  /** Há regra de DM ligada. Quem grava é o painel; aqui só se lê. */
  regras?: boolean;
}

const refEstado = () => db().doc('sistema/comentarios');
const refCom = (id: string) => db().collection('comentarios').doc(id);

/** Lista as mídias publicadas nos últimos 14 dias, mantendo o cursor das que já estavam. */
async function atualizarLista(e: Estado, agora: Date): Promise<void> {
  const desde = new Date(agora.getTime() - 14 * 86_400_000).toISOString();
  const s = await db().collection('itens').where('publicadoEm', '>=', desde).get();
  const antes = new Map(e.midias.map((m) => [m.mediaId, m.ate]));
  e.midias = s.docs
    .map((d) => ({ ...(d.data() as Item), id: d.id }))
    .filter((i) => i.status === 'PUBLICADO' && i.igMediaId)
    .map((i) => ({ item: i.id, mediaId: i.igMediaId!, ate: antes.get(i.igMediaId!) ?? null, legenda: i.legenda.slice(0, 1500) }));
  e.listaEm = agora.toISOString();
}

/** Resposta com trava: nunca sai duas vezes, mesmo se o processo cair entre o envio e a gravação. */
export async function enviarResposta(id: string, texto: string, origem: 'auto' | 'sugestao' | 'manual', token: string, igUserId: string, acaoAutoId: string | null = null): Promise<{ ok: true; replyId: string } | { ok: false; erro: string }> {
  const agora = Date.now();
  const t = await db().runTransaction(async (tx) => {
    const d = (await tx.get(refCom(id))).data() as Comentario | undefined;
    if (!d) return { pode: false, motivo: 'comentário sumiu', conferir: false };
    const r = d.resposta;
    if (r?.estado === 'enviada' && r.replyId) return { pode: false, motivo: 'já respondido', conferir: false, replyId: r.replyId };
    if (r?.estado === 'enviando' && r.travaAte && Date.parse(r.travaAte) > agora) return { pode: false, motivo: 'envio em andamento', conferir: false };
    tx.update(refCom(id), { resposta: { texto, origem, estado: 'enviando', replyId: null, travaAte: new Date(agora + TRAVA_MS).toISOString(), acaoAutoId, erro: null } });
    return { pode: true, motivo: '', conferir: r?.estado === 'enviando' };
  });
  if (!t.pode) return 'replyId' in t && t.replyId ? { ok: true, replyId: t.replyId } : { ok: false, erro: t.motivo };
  let replyId: string | null = null;
  if (t.conferir) {
    // Caiu no meio da última tentativa: a resposta pode ter saído. Procura a nossa com o mesmo texto antes de reenviar.
    const ja = await respostasDoComentario(id, token);
    if (ja.ok) replyId = ja.respostas.find((x) => x.autorId === igUserId && x.texto.trim() === texto.trim())?.id ?? null;
  }
  if (!replyId) {
    const r = await responderComentario(id, texto, token);
    if (!r.ok) {
      await refCom(id).update({ resposta: { texto, origem, estado: 'erro', replyId: null, travaAte: null, acaoAutoId, erro: r.erro }, estado: 'precisa_voce' });
      return r;
    }
    replyId = r.id;
  }
  await refCom(id).update({ resposta: { texto, origem, estado: 'enviada', replyId, travaAte: null, acaoAutoId, erro: null }, estado: 'respondido', respondidoEm: agoraIso() });
  return { ok: true, replyId };
}

/** Gera a resposta (reserva antes; custo vai para a categoria "respostas" e para o item). */
async function gerarResposta(c: Comentario, legenda: string, perfil: Perfil, cfg: Autonomia, teto: number): Promise<{ ok: true; texto: string } | { ok: false; erro: string }> {
  const res = await reservarAvulso(db(), ESTIMATIVA_RESPOSTA, teto);
  if (!res.ok) return res;
  const r = await gerarJson<{ resposta: string }>(promptResposta({ comentario: c.texto, autor: c.autor, legendaPost: legenda, maxCaracteres: cfg.respostas.maxCaracteres, proibidas: cfg.respostas.proibidas }, perfil), SCHEMA_RESPOSTA);
  if (!r.ok) {
    await liberarAvulso(db(), ESTIMATIVA_RESPOSTA);
    return r;
  }
  await baixarAvulso(db(), ESTIMATIVA_RESPOSTA, await custoAvulso('resposta', MODELOS.texto, r.uso), { item: c.item, etapa: 'resposta', modelo: MODELOS.texto, uso: r.uso }, 'respostas');
  return { ok: true, texto: String(r.dados.resposta ?? '').trim() };
}

/** Pedidos do painel: publicar resposta (sugestão editada ou manual), apagar resposta, mostrar comentário de novo. */
async function pedidosDoPainel(token: string, perfil: Perfil): Promise<string> {
  const [publicar, desfazer] = await Promise.all([
    db().collection('comentarios').where('resposta.estado', '==', 'publicar').limit(20).get(),
    db().collection('comentarios').where('desfazer', 'in', ['resposta', 'ocultarComentario']).limit(20).get(),
  ]);
  const feitos: string[] = [];
  for (const d of publicar.docs) {
    const c = d.data() as Comentario;
    const r = await enviarResposta(d.id, c.resposta!.texto, c.resposta!.origem, token, perfil.igUserId);
    feitos.push(r.ok ? `respondido ${d.id}` : `erro ${d.id}: ${r.erro}`);
  }
  for (const d of desfazer.docs) {
    const c = d.data() as Comentario;
    if (c.desfazer === 'resposta' && c.resposta?.replyId) {
      const r = await apagarComentario(c.resposta.replyId, token);
      if (r.ok) await d.ref.update({ desfazer: null, estado: 'precisa_voce', resposta: { ...c.resposta, estado: 'apagada' } });
      feitos.push(r.ok ? `resposta apagada ${d.id}` : `erro ao apagar ${d.id}: ${r.erro}`);
    } else if (c.desfazer === 'ocultarComentario') {
      const r = await ocultarComentario(d.id, false, token);
      if (r.ok) await d.ref.update({ desfazer: null, oculto: false, estado: 'precisa_voce' });
      feitos.push(r.ok ? `mostrado ${d.id}` : `erro ao mostrar ${d.id}: ${r.erro}`);
    } else await d.ref.update({ desfazer: null });
  }
  return feitos.length ? feitos.join(', ') : 'sem pedidos';
}

async function registrarAcao(cfg: Autonomia, tipo: string, alvo: string, detalhe: string): Promise<string> {
  const ref = db().collection('acoesAuto').doc();
  await ref.set({ tipo, alvo, regra: `respostas.${tipo === 'resposta' ? 'auto' : 'spam'}`, detalhe, nota: null, preset: cfg.preset, versaoConfig: cfg.versao, em: agoraIso(), desfazivel: true, desfeitaEm: null, desfeitaPor: null });
  return ref.id;
}

const DM_PRAZO_MS = 7 * 86_400_000;

/**
 * Manda as mensagens em `enviando`: as desta rodada e as que ficaram de uma queda. Reenviar é seguro: a Meta recusa a
 * segunda mensagem para o mesmo comentário.
 */
async function enviarDms(token: string, igUserId: string, agora: Date): Promise<string> {
  const s = await db().collection('comentarios').where('dm.estado', '==', 'enviando').limit(50).get();
  if (s.empty) return '';
  let enviadas = 0;
  let link: string | null | undefined;
  for (const d of s.docs) {
    const c = d.data() as Comentario;
    const dm = c.dm!;
    const falhou = async (erro: string) => void (await d.ref.update({ dm: { ...dm, estado: 'erro', erro }, estado: 'precisa_voce' }));
    if (agora.getTime() - Date.parse(c.em) > DM_PRAZO_MS) {
      await falhou('Passou do prazo de 7 dias da Meta.');
      continue;
    }
    if (dm.link && link === undefined) link = await linkDoPost(marcaAtual(), '');
    if (dm.link && !link) {
      await falhou('Crie o link do WhatsApp em Configurações.');
      continue;
    }
    const r = await enviarMensagem(igUserId, token, { comment_id: d.id }, dm.link ? `${dm.texto}\n${link}${c.item}` : dm.texto);
    if (r.ok) {
      await d.ref.update({ dm: { ...dm, estado: 'enviada', erro: null }, estado: 'respondido', respondidoEm: agoraIso() });
      enviadas++;
    } else if (/sem resposta|HTTP 5\d\d|\((4|17|32|613)\)/.test(r.erro)) {
      // Meta fora do ar ou no limite de chamadas: fica para a próxima rodada.
      return `${enviadas} DM(s); parou: ${r.erro}`;
    } else {
      await falhou(r.erro);
      if (/\((10|200|190)\)|permission/i.test(r.erro))
        await notificar(db(), { tipo: 'erro', titulo: 'Reconecte o Instagram com a permissão de mensagens', texto: `A Meta recusou o envio no Direct: ${r.erro}. Gere o token de novo com instagram_business_manage_messages (Configurações › Instagram).`, link: '/ajuda/instagram', chave: `sistema_dm_permissao_${diaSp(agora)}` }, agora);
    }
  }
  return `${enviadas} DM(s)`;
}

/** Lê os novos na Meta, classifica numa chamada e decide cada um. */
async function lerEDecidir(e: Estado, token: string, perfil: Perfil, cfg: Autonomia, agora: Date): Promise<string> {
  if (!e.listaEm || agora.getTime() - Date.parse(e.listaEm) > LISTA_A_CADA_MS) await atualizarLista(e, agora);
  const novos: (Comentario & { legenda: string })[] = [];
  const regras = e.regras ? (((await db().doc('config/regrasDm').get()).get('lista') as RegraDm[] | undefined) ?? []) : [];
  for (const m of e.midias) {
    const r = await comentariosDaMidia(m.mediaId, token, m.ate);
    if (!r.ok) {
      if (/\((10|200|190)\)|permission/i.test(r.erro))
        await notificar(db(), { tipo: 'erro', titulo: 'Reconecte o Instagram com a permissão de comentários', texto: `A Meta recusou a leitura dos comentários: ${r.erro}. Gere o token de novo com instagram_business_manage_comments (Configurações › Instagram).`, link: '/ajuda/instagram', chave: `sistema_comentarios_permissao_${diaSp(agora)}` }, agora);
      return `leitura parou: ${r.erro}`;
    }
    for (const c of r.comentarios.filter((x) => x.autorId !== perfil.igUserId)) {
      const doc: Comentario = { id: c.id, item: m.item, mediaId: m.mediaId, texto: c.texto, autor: c.autor, em: c.em, categoria: null, confianca: null, estado: 'novo', resposta: null, oculto: c.oculto, desfazer: null };
      const regra = acharRegra(regras, doc);
      if (regra) doc.dm = { regra: regra.id, texto: regra.texto, link: regra.link, estado: 'enviando', erro: null };
      try {
        await refCom(c.id).create(doc);
        // Quem pediu a mensagem já está atendido: não passa pela IA.
        if (!regra) novos.push({ ...doc, legenda: m.legenda });
      } catch {
        // Já gravado numa rodada anterior.
      }
    }
    if (r.comentarios[0]) m.ate = r.comentarios[0].em;
  }
  const dms = e.regras ? await enviarDms(token, perfil.igUserId, agora) : '';
  if (!novos.length) return [`${e.midias.length} mídia(s), nada novo`, dms].filter(Boolean).join('; ');

  const { teto } = await lerOrcamento();
  const res = await reservarAvulso(db(), ESTIMATIVA_CLASSIFICAR, teto);
  if (!res.ok) return `${novos.length} novo(s) sem classificar: ${res.erro}`;
  const cl = await gerarJson<{ comentarios: { id: string; categoria: CategoriaComentario; confianca: number }[] }>(promptClassificar(novos.map((n) => ({ id: n.id, texto: n.texto, legendaPost: n.legenda }))), SCHEMA_CLASSIFICAR, { pensarPouco: true });
  if (!cl.ok) {
    await liberarAvulso(db(), ESTIMATIVA_CLASSIFICAR);
    return `${novos.length} novo(s); classificação falhou: ${cl.erro}`;
  }
  await baixarAvulso(db(), ESTIMATIVA_CLASSIFICAR, await custoAvulso('comentarios', MODELOS.texto, cl.uso), { item: '', etapa: 'comentarios', modelo: MODELOS.texto, uso: cl.uso }, 'respostas');
  const porId = new Map(cl.dados.comentarios.map((x) => [x.id, x]));

  const mes = { ...MES_VAZIO, ...((await db().doc(`custosMes/${competencia(agora)}`).get()).data() as object) } as { categorias?: Record<string, number> };
  let gastoRespostas = mes.categorias?.respostas ?? 0;
  const dia = diaSp(agora);
  if (e.respostasDia.dia !== dia) e.respostasDia = { dia, n: 0 };
  let precisam = 0;
  let respondidos = 0;
  let sublimiteAvisado = false;
  for (const n of novos) {
    const c = porId.get(n.id);
    const base = { categoria: c?.categoria ?? null, confianca: c ? Number(c.confianca) : null, classificadoEm: agoraIso() };
    const com = { ...n, ...base };
    // Spam: no automático, segue a regra (ocultar, ignorar ou avisar); no sugerir, vai para você.
    if (cfg.respostas.modo === 'auto' && com.categoria === 'spam' && (com.confianca ?? 0) >= CONFIANCA_MIN && cfg.respostas.spam !== 'avisar') {
      if (cfg.respostas.spam === 'ignorar') {
        await refCom(n.id).update({ ...base, estado: 'ignorado' });
        continue;
      }
      const o = await ocultarComentario(n.id, true, token);
      if (o.ok) {
        const acao = await registrarAcao(cfg, 'ocultarComentario', `comentarios/${n.id}`, `comentário de @${n.autor} ocultado (spam ou ofensa): "${n.texto.slice(0, 80)}"`);
        await refCom(n.id).update({ ...base, estado: 'oculto', oculto: true, acaoAutoId: acao });
        continue;
      }
    }
    const pode = podeResponderSozinho(com, cfg, { respondidasHoje: e.respostasDia.n, gastoRespostasMes: gastoRespostas, estimativa: ESTIMATIVA_RESPOSTA, agora });
    if (pode.ok) {
      const g = await gerarResposta(com, n.legenda, perfil, cfg, teto);
      const conf = g.ok ? conferirResposta(g.texto, cfg) : { ok: false as const, motivo: g.erro };
      gastoRespostas += ESTIMATIVA_RESPOSTA;
      if (g.ok && conf.ok) {
        const acao = await registrarAcao(cfg, 'resposta', `comentarios/${n.id}`, `respondeu @${n.autor} (${com.categoria}): "${g.texto.slice(0, 100)}"`);
        await refCom(n.id).update(base);
        const env = await enviarResposta(n.id, g.texto, 'auto', token, perfil.igUserId, acao);
        if (env.ok) {
          e.respostasDia.n++;
          respondidos++;
          continue;
        }
      }
      if (g.ok && !conf.ok) await refCom(n.id).update({ ...base, estado: 'precisa_voce', resposta: { texto: g.texto, origem: 'sugestao', estado: 'rascunho', replyId: null, travaAte: null, acaoAutoId: null, erro: conf.motivo } });
      else await refCom(n.id).update({ ...base, estado: 'precisa_voce' });
    } else {
      if (pode.motivo.startsWith('sublimite') && !sublimiteAvisado) {
        sublimiteAvisado = true;
        await notificar(db(), { tipo: 'orcamento', titulo: 'Sublimite de respostas do mês esgotado', texto: 'As respostas automáticas ficam suspensas até a virada do mês. O "Sugerir resposta" continua enquanto houver saldo geral.', link: '/piloto', chave: `sublimite_respostas_${competencia(agora)}` }, agora);
      }
      await refCom(n.id).update({ ...base, estado: 'precisa_voce' });
    }
    precisam++;
  }
  if (precisam) await notificar(db(), { tipo: 'esperando', titulo: `${precisam} comentário(s) precisam de você`, texto: novos.slice(0, 3).map((n) => `@${n.autor}: ${n.texto.slice(0, 60)}`).join(' · '), link: '/comentarios?aba=voce', chave: `comentarios_${agora.toISOString().slice(0, 16)}` }, agora);
  return [`${novos.length} novo(s); ${respondidos} respondido(s) pela IA; ${precisam} para você`, dms].filter(Boolean).join('; ');
}

const rodando = new Set<string>();

/** Uma rodada por marca de cada vez: três tarefas chamam esta, e duas juntas mandariam a mesma mensagem. */
export async function comentarios(agora = new Date()): Promise<string> {
  const marca = marcaAtual();
  if (rodando.has(marca)) return 'já em andamento';
  rodando.add(marca);
  try {
    return await rodada(agora);
  } finally {
    rodando.delete(marca);
  }
}

async function rodada(agora: Date): Promise<string> {
  const snap = await refEstado().get();
  const e: Estado = { midias: [], listaEm: null, lidoEm: null, pedidos: false, respostasDia: { dia: '', n: 0 }, ...(snap.data() as Partial<Estado> | undefined) };
  const listaAntes = e.listaEm;
  const ler = !e.lidoEm || agora.getTime() - Date.parse(e.lidoEm) >= (e.regras ? LER_COM_REGRA_MS : LER_A_CADA_MS);
  if (!e.pedidos && !ler) return 'nada a fazer';
  const [cfg, perfil] = await Promise.all([lerAutonomia(), lerPerfil()]);
  if (!perfil.tokenCifrado) return 'sem token da Meta';
  const token = decifrar(perfil.tokenCifrado, amb('POSTAI_CHAVE_CRIPTO'));
  const feitos: string[] = [];
  if (e.pedidos) {
    feitos.push(await pedidosDoPainel(token, perfil));
    e.pedidos = false;
  }
  if (ler && cfg.respostas.modo !== 'desligado') {
    feitos.push(await lerEDecidir(e, token, perfil, cfg, agora));
    e.lidoEm = agora.toISOString();
  } else if (ler) e.lidoEm = agora.toISOString();
  // `regras` é do painel, e o post recém-publicado zera `listaEm`: nenhum dos dois pode ser desfeito por esta gravação.
  const { regras: _, listaEm, ...resto } = e;
  await refEstado().set({ ...resto, ...(listaEm === listaAntes ? {} : { listaEm }) }, { merge: true });
  return feitos.join('; ') || 'respostas desligadas';
}
