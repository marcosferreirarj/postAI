'use server';

/**
 * Server Actions do painel. Toda ação começa por `exigirAcao()`: o Admin SDK ignora as rules.
 * As chamadas dos Client Components devolvem `{ ok, msg | erro }` (vira toast); as de `<form action>` redirecionam com `?erro=`/`?msg=`.
 */

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { banco, enderecoDoPainel, exigirAcao, exigirContexto, type Contexto } from '@/lib/contexto';
import { chaveFixa, envioDaMarca, envioParaMarca } from '@/lib/bancoMarca';
import { pode } from '@/lib/clientes';
import { COOKIE_ESTADO_IG, urlAutorizacaoInstagram } from '@/lib/instagramOauth';
import { gravarInstagram, soltarInstagram, usuarioDoToken } from '@/lib/instagramPainel';
import {
  agendarItem,
  alternarAtivo,
  apagarItem,
  assinaturaGeracao,
  criar,
  decidirItem,
  devolverParaFila,
  excluir,
  gerarItem,
  gravarIdeias,
  lerMesDeCusto,
  lerOrcamento,
  lerPerfil,
  lerTema,
  listarItensDoTema,
  listarPrintsCache,
  mudarPauta,
  reagendar,
  comGastoPainel,
  criarRemix,
  lerAutonomiaCache,
  salvarLegendaItem,
  salvarOrcamento,
  salvarPerfil,
  semearCatalogo,
  tentarDeNovo,
} from '@/lib/dados';
import { ehFormatoAgendador, montarAgendamento, novaChave, validarEnvio } from '@/lib/agendador';
import { MODOS_APROVACAO, type ModoAprovacao } from '@/lib/fluxo';
import { MAX_LEGENDA_IG } from '@/lib/hashtags';
import { ESTIMATIVA_CAPA, ESTIMATIVA_POR_FORMATO, reais, reservar, validarOrcamento } from '@/lib/orcamento';
import { MODELOS, gerarImagem, gerarJson, usarChaveGemini } from '@/processador/gemini';
import { SCHEMA_ANALISE, SCHEMA_IDEIAS, SCHEMA_LEGENDA, SCHEMA_PAUTA, promptAnalise, promptReferencia, promptIdeias, promptMelhorarLegenda, promptPauta, resumoInsights, type SnapshotInsight } from '@/processador/prompts';
import { ESTIMATIVA_PAUTA, IDEIAS_POR_PAUTA, editarPauta, juntarPauta, soltarPauta, tituloDoItem, travarPauta } from '@/lib/pauta';
import { cifrar } from '@/lib/cripto';
import { ANIMACAO_TIPOS, CHAVE_ANIMACAO, validarAnimacao, validarConfiguracoes, validarLogo, validarMarca, validarMolde } from '@/lib/perfil';
import { MAX_SERIE } from '@/lib/capa';
import { apagarDoR2, enviarAoR2, enviarLogo, existeNoR2, linkPrevia, linksDeEnvio } from '@/lib/midiaPainel';
import { CHAVE_REF, ESTIMATIVA_REF, MAX_REF_VIDEO_BYTES, REF_VIDEO_TIPOS, chaveReferencia, mimeParaGemini, validarReferencia } from '@/lib/referencia';
import { printsValidos, validarPrint } from '@/lib/prints';
import { conectarInstancia, desconectarInstancia } from '@/lib/evolutionPainel';
import { urlAutorizacao, validarDestinos } from '@/lib/youtube';
import { COOKIE_ESTADO_YT, apagarDoYoutubePainel, credenciaisYoutube, urlRetornoYoutube } from '@/lib/youtubePainel';
import { urlAutorizacao as urlAutorizacaoTiktok } from '@/lib/tiktok';
import { COOKIE_ESTADO_TK, credenciaisTiktok, urlRetornoTiktok } from '@/lib/tiktokPainel';
import { lerChaves } from '@/lib/chavesPainel';
import { formatoTiktokOk, segredoParaSalvar, testarChaveGemini, testarClienteGoogle } from '@/lib/chaves';
import { FORMATOS, FORMATOS_DA_FILA, type Destino, type Fila, type Formato, type Ideia, type IdeiaPauta, type Item, type Tema } from '@/lib/tipos';

type R<T = object> = ({ ok: true; msg?: string } & T) | { ok: false; erro: string };

usarChaveGemini(async () => (await lerChaves()).gemini?.chave);

const texto = (f: FormData, nome: string) => String(f.get(nome) ?? '').trim();
const numero = (f: FormData, nome: string) => Number(texto(f, nome).replace(',', '.'));
const dia = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
const codigoOk = (c: unknown) => Number.isInteger(c) && (c as number) > 0;
const filaDe = (f: Formato): Fila => (FORMATOS_DA_FILA.post.includes(f) ? 'post' : 'video');
/** Prints marcados que existem na galeria (no máximo 4: um por lâmina do carrossel). */
const marcados = async (ids: unknown) => printsValidos(Array.isArray(ids) ? ids.map(String) : [], await listarPrintsCache()).slice(0, 4);
const quandoSp = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** Formato que o tipo do cliente pode gerar (o Reel só com vídeo da IA é do canal dark). */
const formatoLiberado = (c: Contexto, f: Formato) => f !== 'reel_omni' || pode(c.cliente, 'omni');
const SEM_OMNI = 'O seu plano não inclui este formato.';
/** Destinos que o cliente tem: YouTube e TikTok só no canal dark, mesmo que o pedido peça. */
const destinosDoCliente = (c: Contexto, ds: unknown): string[] => (Array.isArray(ds) ? ds.map(String) : ['instagram']).filter((d) => (d !== 'youtube' && d !== 'tiktok') || pode(c.cliente, d));
/** " · reserva de ≈ R$ x", só para quem vê os custos. */
const reserva = (c: Contexto, valor: number) => (pode(c.cliente, 'custos') ? ` · reserva de ≈ R$ ${reais(valor)}` : '');

function falhar(caminho: string, mensagem: string): never {
  redirect(`${caminho}${caminho.includes('?') ? '&' : '?'}erro=${encodeURIComponent(mensagem)}`);
}

function revalidarTudo() {
  revalidatePath('/', 'layout');
}

/** Vídeo agendado no YouTube que precisa sair de lá (reagendado ou de volta para a fila). */
const apagarNoYoutube = (codigo: number, ytVideoId: string | null) => apagarDoYoutubePainel(ytVideoId, codigo);

/** Destino marcado sem conta conectada: o erro para o formulário, ou null. */
async function faltaConexao(destinos: Destino[]): Promise<string | null> {
  if (!destinos.includes('youtube') && !destinos.includes('tiktok')) return null;
  const p = await lerPerfil();
  if (destinos.includes('youtube') && !p.ytRefreshCifrado) return 'Conecte o canal do YouTube em Configurações antes.';
  if (destinos.includes('tiktok') && !p.tkRefreshCifrado) return 'Conecte a conta do TikTok em Configurações antes.';
  return null;
}

const AVISO_TK = ' O rascunho do TikTok já foi entregue no app: descarte lá se não for usar.';

/* ---------- Temas e ideias ---------- */

export async function criarTema(t: { tema: string; briefing: string; formato: string; prioridade: number; destinos: string[]; prints?: string[]; serie?: string }): Promise<R<{ id?: string }>> {
  const ctx = await exigirAcao();
  const tema = String(t?.tema ?? '').trim();
  const formato = String(t?.formato) as Formato;
  const prioridade = Number(t?.prioridade);
  if (!tema) return { ok: false, erro: 'Escreva o tema.' };
  if (tema.length > 200) return { ok: false, erro: 'Tema acima de 200 caracteres.' };
  if (!FORMATOS.includes(formato)) return { ok: false, erro: 'Formato inválido.' };
  if (!formatoLiberado(ctx, formato)) return { ok: false, erro: SEM_OMNI };
  if (!Number.isInteger(prioridade) || prioridade < 1 || prioridade > 5) return { ok: false, erro: 'Prioridade de 1 a 5.' };
  const d = validarDestinos(destinosDoCliente(ctx, t.destinos), formato);
  if (!d.ok) return d;
  const ref = await (await banco()).collection('temas').add({ tema, briefing: String(t.briefing ?? '').trim().slice(0, 2000), fila: filaDe(formato), formatoPadrao: formato, destinos: d.destinos, prints: await marcados(t.prints), prioridade, ativo: true, pauta: [], ...(filaDe(formato) === 'video' && limparSerie(t.serie) ? { serie: limparSerie(t.serie) } : {}) });
  revalidarTudo();
  return { ok: true, id: ref.id, msg: 'Tema adicionado.' };
}

/** Apaga e devolve o tema inteiro (com a pauta) para o "Desfazer". */
export async function excluirTema(id: string): Promise<R<{ tema: Tema | null }>> {
  await exigirAcao();
  const tema = await lerTema(String(id));
  await excluir('temas', String(id));
  revalidarTudo();
  return { ok: true, tema };
}

/** "Desfazer" do apagar: recria com o mesmo id, para o histórico (ligado por `temaId`) continuar valendo. */
export async function restaurarTema(t: Tema): Promise<R> {
  const ctx = await exigirAcao();
  const formato = String(t?.formatoPadrao) as Formato;
  if (!t?.id || !/^[\w-]{1,64}$/.test(String(t.id)) || !FORMATOS.includes(formato) || !formatoLiberado(ctx, formato)) return { ok: false, erro: 'Tema inválido.' };
  const d = validarDestinos(destinosDoCliente(ctx, t.destinos), formato);
  if (!d.ok) return d;
  await (await banco()).collection('temas').doc(String(t.id)).set({
    tema: String(t.tema ?? '').slice(0, 200),
    briefing: String(t.briefing ?? '').slice(0, 2000),
    fila: filaDe(formato),
    formatoPadrao: formato,
    destinos: d.destinos,
    prints: await marcados(t.prints),
    prioridade: Math.min(5, Math.max(1, Math.round(Number(t.prioridade) || 3))),
    ativo: t.ativo !== false,
    pauta: juntarPauta([], Array.isArray(t.pauta) ? t.pauta : []),
    ...(t.usadoEm ? { usadoEm: String(t.usadoEm) } : {}),
    ...(limparSerie(t.serie) ? { serie: limparSerie(t.serie) } : {}),
    ...(Number.isInteger(t.serieEp) && t.serieEp! > 0 ? { serieEp: t.serieEp } : {}),
  });
  revalidarTudo();
  return { ok: true, msg: 'Tema de volta.' };
}

const limparSerie = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_SERIE);

/** Nome da série no selo dos Reels do tema; vazio tira o selo. A numeração continua de onde parou. */
export async function definirSerie(p: { id: string; serie: string }): Promise<R> {
  await exigirAcao();
  const tema = await lerTema(String(p?.id));
  if (!tema) return { ok: false, erro: 'Esse tema não existe mais.' };
  if (tema.fila !== 'video') return { ok: false, erro: 'Selo de série só em tema de vídeo.' };
  const serie = limparSerie(p.serie);
  await (await banco()).collection('temas').doc(tema.id).update({ serie });
  revalidarTudo();
  return { ok: true, msg: serie ? `Série "${serie}": o próximo Reel sai com o #${(tema.serieEp ?? 0) + 1}.` : 'Selo tirado.' };
}

/** "Gerar pauta" (Gemini, ≈ R$ 0,10): 10 ideias no fim da pauta, sem repetir o que o tema já fez nem o que já está nela. */
export async function gerarPauta(id: string): Promise<R> {
  await exigirAcao();
  const erro = await travarPauta((await banco()), String(id), new Date());
  if (erro) {
    revalidarTudo(); // a tela que pediu de novo passa a mostrar a geração em andamento
    return { ok: false, erro };
  }
  try {
    return await gerarPautaTravada(String(id));
  } finally {
    // Tema apagado no meio ou Firestore fora: não esconde o resultado; a trava vence sozinha.
    await soltarPauta((await banco()), String(id)).catch(() => {});
  }
}

async function gerarPautaTravada(id: string): Promise<R> {
  const tema = await lerTema(id);
  if (!tema) return { ok: false, erro: 'Esse tema não existe mais.' };
  const [perfil, feitos] = await Promise.all([lerPerfil(), listarItensDoTema(tema.id)]);
  const jaSaiu = feitos.filter((i) => i.status !== 'ERRO').slice(0, 60).map(tituloDoItem).filter(Boolean);
  const r = await comGastoPainel(ESTIMATIVA_PAUTA, 'roteiro', MODELOS.texto, () =>
    gerarJson<{ ideias: IdeiaPauta[] }>(promptPauta({ tema: tema.tema, briefing: tema.briefing ?? '', formato: tema.formatoPadrao, kit: perfil, jaSaiu, pauta: (tema.pauta ?? []).map((i) => i.titulo) }), SCHEMA_PAUTA),
  );
  if (!r.ok) return { ok: false, erro: r.erro };
  let novas = 0;
  const m = await mudarPauta(tema.id, (p) => {
    const fim = juntarPauta(p, (r.dados.ideias ?? []).slice(0, IDEIAS_POR_PAUTA));
    novas = fim.length - p.length;
    return fim;
  });
  if ('erro' in m) return { ok: false, erro: m.erro };
  revalidarTudo();
  return novas ? { ok: true, msg: `${novas} ideias novas no fim da pauta.` } : { ok: false, erro: 'A IA só repetiu ideias que já estavam na pauta. Tente de novo.' };
}

/** ↑ ↓ × numa ideia da pauta (achada pelo título: um clique atrasado não mexe na ideia errada). */
export async function editarIdeiaPauta(id: string, titulo: string, acao: string): Promise<R> {
  await exigirAcao();
  if (acao !== 'subir' && acao !== 'descer' && acao !== 'descartar') return { ok: false, erro: 'Pedido inválido.' };
  const m = await mudarPauta(String(id), (p) => editarPauta(p, String(titulo), acao) ?? { erro: 'Essa ideia já saiu da pauta.' });
  if ('erro' in m) return { ok: false, erro: m.erro };
  revalidarTudo();
  return { ok: true, ...(acao === 'descartar' ? { msg: 'Ideia descartada da pauta.' } : {}) };
}

/** Ideia solta → fim da pauta de um tema da mesma fila; sai da coleção `ideias`. */
export async function ideiaParaPauta(ideiaId: string, temaId: string): Promise<R> {
  await exigirAcao();
  const [i, tema] = await Promise.all([lerIdeia(ideiaId), lerTema(String(temaId))]);
  if (!i) return { ok: false, erro: 'Essa ideia já saiu da lista.' };
  if (!tema) return { ok: false, erro: 'Esse tema não existe mais.' };
  if (tema.fila !== filaDe(i.formato)) return { ok: false, erro: `Essa ideia é de ${filaDe(i.formato) === 'post' ? 'post' : 'Reel'}: escolha um tema da mesma fila.` };
  const m = await mudarPauta(tema.id, (p) => juntarPauta(p, [{ titulo: i.titulo, descricao: i.descricao }]));
  if ('erro' in m) return { ok: false, erro: m.erro };
  await excluir('ideias', i.id);
  revalidarTudo();
  return { ok: true, msg: `Entrou no fim da pauta de "${tema.tema}" (sai no formato do tema).` };
}

/* ---------- Referência visual (imagem ou vídeo) para tema e ideias ---------- */

type Anexo = { bytes: Buffer; mime: string; video: boolean };
/** Download (20 s) + Gemini (150 s) cabem nos ~300 s da Vercel: o `finally` que apaga o vídeo e devolve a reserva sempre roda. */
const TETO_PAINEL_MS = 150_000;

/** Vídeo da referência, passo 1: link para o navegador mandar direto ao Worker (`envios/ref-*`). */
export async function prepararReferencia(a: { mime: string; tamanho: number }): Promise<R<{ chave: string; url: string }>> {
  const ctx = await exigirAcao();
  const mime = String(a?.mime ?? '');
  if (!REF_VIDEO_TIPOS[mime]) return { ok: false, erro: 'Só vídeo sobe por aqui (MP4, MOV ou WebM).' };
  const erro = validarReferencia(mime, Number(a?.tamanho));
  if (erro) return { ok: false, erro };
  const chave = envioParaMarca(ctx.marca.id, chaveReferencia(mime, crypto.randomUUID()));
  const [url] = await linksDeEnvio([chave]);
  return { ok: true, chave, url: url! };
}

/** Chave de vídeo válida no FormData (a que o `finally` apaga), ou null. */
const chaveDoAnexo = (ctx: Contexto, f: FormData | undefined) => {
  const c = f ? texto(f, 'chave') : '';
  return CHAVE_REF.test(envioDaMarca(ctx.marca.id, c) ?? '') ? c : null;
};

/** `arquivo` (JPEG do navegador) ou `chave` (vídeo já no R2). Não apaga nada: quem chama apaga a chave no `finally`. */
async function lerAnexo(ctx: Contexto, f: FormData): Promise<R<{ anexo: Anexo }>> {
  const arq = f.get('arquivo');
  if (arq instanceof File) {
    const erro = validarReferencia(arq.type, arq.size);
    if (erro) return { ok: false, erro };
    return { ok: true, anexo: { bytes: Buffer.from(await arq.arrayBuffer()), mime: 'image/jpeg', video: false } };
  }
  const chave = chaveDoAnexo(ctx, f);
  if (!chave) return { ok: false, erro: 'Referência inválida. Escolha o arquivo de novo.' };
  const url = await linkPrevia(chave);
  const r = url ? await fetch(url, { signal: AbortSignal.timeout(20_000) }).catch(() => null) : null;
  if (!r?.ok) return { ok: false, erro: 'A referência não terminou de subir. Envie de novo.' };
  const bytes = Buffer.from(await r.arrayBuffer());
  if (!bytes.length || bytes.length > MAX_REF_VIDEO_BYTES) return { ok: false, erro: 'O vídeo está vazio ou passa de 14 MB.' };
  return { ok: true, anexo: { bytes, mime: mimeParaGemini(chave), video: true } };
}

/** "Analisar referência" no Novo tema (Gemini, ≈ R$ 0,05 imagem / 0,15 vídeo): devolve tema, briefing e formato para o formulário. */
export async function analisarReferencia(f: FormData): Promise<R<{ tema: string; briefing: string; formato: Formato }>> {
  const ctx = await exigirAcao();
  const chave = chaveDoAnexo(ctx, f);
  try {
    const a = await lerAnexo(ctx, f);
    if (!a.ok) return a;
    const { anexo } = a;
    const perfil = await lerPerfil();
    const r = await comGastoPainel(ESTIMATIVA_REF[anexo.video ? 'video' : 'imagem'], 'roteiro', MODELOS.texto, () =>
      gerarJson<{ tema: string; briefing: string; formato: Formato }>(promptAnalise({ kit: perfil, video: anexo.video }), SCHEMA_ANALISE, { anexos: [anexo], timeoutMs: TETO_PAINEL_MS }),
    );
    if (!r.ok) return { ok: false, erro: r.erro };
    const tema = String(r.dados.tema ?? '').trim().slice(0, 200);
    if (!tema) return { ok: false, erro: 'A IA não entendeu a referência. Tente outra.' };
    const formato = FORMATOS.includes(r.dados.formato) && r.dados.formato !== 'reel_omni' ? r.dados.formato : anexo.video ? 'reel_hibrido' : 'imagem';
    return { ok: true, tema, briefing: String(r.dados.briefing ?? '').trim().slice(0, 2000), formato, msg: 'Referência analisada: revise e salve o tema.' };
  } finally {
    if (chave) await apagarDoR2(chave);
  }
}

/** "Gerar 5 ideias" (Gemini, ≈ R$ 0,06, + a análise da referência se houver): pedido do dono + o que ele marcou para considerar. */
export async function gerarIdeias(p: { pedido: string; metricas: boolean; datas: boolean; negocio: boolean }, ref?: FormData): Promise<R> {
  const ctx = await exigirAcao();
  const chave = chaveDoAnexo(ctx, ref);
  try {
    return await gerarIdeiasCom(ctx, p, ref);
  } finally {
    if (chave) await apagarDoR2(chave);
  }
}

async function gerarIdeiasCom(ctx: Contexto, p: { pedido: string; metricas: boolean; datas: boolean; negocio: boolean }, ref?: FormData): Promise<R> {
  let anexo: Anexo | null = null;
  if (ref) {
    const a = await lerAnexo(ctx, ref);
    if (!a.ok) return a;
    anexo = a.anexo;
  }
  const pedido = String(p?.pedido ?? '').trim().slice(0, 500);
  const perfil = await lerPerfil();
  let insights: string[] = [];
  if (p.metricas) {
    const desde = new Date(Date.now() - 35 * 86_400_000).toISOString();
    insights = resumoInsights((await (await banco()).collection('insights').where('coletadoEm', '>=', desde).get()).docs.map((d) => d.data() as SnapshotInsight));
  }
  const hoje = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  const tipoRef = anexo ? (anexo.video ? 'video' : 'imagem') : undefined;
  const r = await comGastoPainel(0.06 + (tipoRef ? ESTIMATIVA_REF[tipoRef] : 0), 'roteiro', MODELOS.texto, () =>
    gerarJson<{ ideias: Omit<Ideia, 'id' | 'criadaEm'>[] }>(promptIdeias({ pedido, hoje, kit: p.negocio ? perfil : null, insights, datas: !!p.datas, referencia: tipoRef }), SCHEMA_IDEIAS, { anexos: anexo ? [anexo] : [], timeoutMs: TETO_PAINEL_MS }),
  );
  if (!r.ok) return { ok: false, erro: r.erro };
  const em = new Date().toISOString();
  const ideias = (r.dados.ideias ?? [])
    .filter((i) => i?.titulo && FORMATOS.includes(i.formato))
    .slice(0, 5)
    .map((i, k) => ({ titulo: String(i.titulo).slice(0, 120), formato: formatoLiberado(ctx, i.formato) ? i.formato : ('reel_hibrido' as const), etiqueta: String(i.etiqueta ?? '').slice(0, 40), descricao: String(i.descricao ?? '').slice(0, 400), criadaEm: `${em}#${k}` }));
  if (!ideias.length) return { ok: false, erro: 'A IA não devolveu ideias. Tente de novo.' };
  await gravarIdeias(ideias);
  revalidarTudo();
  return { ok: true, msg: `${ideias.length} ideias novas no topo.` };
}

async function lerIdeia(id: string): Promise<Ideia | null> {
  const d = await (await banco()).collection('ideias').doc(String(id)).get();
  return d.exists ? ({ ...(d.data() as Ideia), id: d.id }) : null;
}

export async function ideiaParaTema(id: string): Promise<R> {
  const ctx = await exigirAcao();
  const i = await lerIdeia(id);
  if (!i) return { ok: false, erro: 'Essa ideia já saiu da lista.' };
  if (!formatoLiberado(ctx, i.formato)) return { ok: false, erro: SEM_OMNI };
  await criar('temas', { tema: i.titulo, briefing: i.descricao, fila: filaDe(i.formato), formatoPadrao: i.formato, destinos: ['instagram'], prioridade: 3, ativo: true });
  await excluir('ideias', i.id);
  revalidarTudo();
  return { ok: true, msg: 'Virou tema. As agendas passam a sortear ele.' };
}

export async function gerarDaIdeia(id: string): Promise<R<{ codigo: number }>> {
  const ctx = await exigirAcao();
  const i = await lerIdeia(id);
  if (!i) return { ok: false, erro: 'Essa ideia já saiu da lista.' };
  if (!formatoLiberado(ctx, i.formato)) return { ok: false, erro: SEM_OMNI };
  const r = await gerarItem({ formato: i.formato, temaId: '', assunto: i.titulo, briefing: i.descricao });
  if ('erro' in r) return { ok: false, erro: r.erro };
  const c = r.codigo;
  await excluir('ideias', i.id);
  revalidarTudo();
  return { ok: true, codigo: c, msg: `#${c} entrou na geração${reserva(ctx, ESTIMATIVA_POR_FORMATO[i.formato])}.` };
}

export async function descartarIdeia(id: string): Promise<R<{ ideia: Ideia | null }>> {
  await exigirAcao();
  const i = await lerIdeia(id);
  if (i) await excluir('ideias', i.id);
  revalidarTudo();
  return { ok: true, ideia: i };
}

/** "Desfazer" do descarte. */
export async function restaurarIdeia(i: Ideia): Promise<R> {
  await exigirAcao();
  if (!i?.id || !FORMATOS.includes(i.formato)) return { ok: false, erro: 'Ideia inválida.' };
  const { id, ...dados } = i;
  await (await banco()).collection('ideias').doc(String(id)).set({ titulo: String(dados.titulo), formato: dados.formato, etiqueta: String(dados.etiqueta), descricao: String(dados.descricao), criadaEm: String(dados.criadaEm) });
  revalidarTudo();
  return { ok: true };
}

/* ---------- Agendas, orçamento e catálogo ---------- */

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

export async function criarAgenda(a: { fila: string; dias: number[]; horarios: string[] }): Promise<R> {
  await exigirAcao();
  const fila = String(a?.fila) as Fila;
  const dias = [...new Set((Array.isArray(a?.dias) ? a.dias : []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
  const horarios = [...new Set((Array.isArray(a?.horarios) ? a.horarios : []).map(String))].sort();
  if (fila !== 'post' && fila !== 'video') return { ok: false, erro: 'Fila inválida.' };
  if (!dias.length) return { ok: false, erro: 'Escolha pelo menos um dia.' };
  if (!horarios.length || !horarios.every((h) => HORA.test(h))) return { ok: false, erro: 'Horários no formato HH:MM.' };
  await criar('agendas', { fila, dias, horarios, ativo: true });
  revalidarTudo();
  return { ok: true, msg: 'Agenda criada. Os horários aparecem no calendário.' };
}

export async function alternarAgenda(id: string): Promise<R> {
  await exigirAcao();
  await alternarAtivo('agendas', String(id));
  revalidarTudo();
  return { ok: true };
}

export async function excluirAgenda(id: string): Promise<R> {
  await exigirAcao();
  await excluir('agendas', String(id));
  revalidarTudo();
  return { ok: true };
}

export async function salvarTetoEAlertas(c: { teto: number; alertas: number[] }): Promise<R> {
  await exigirAcao('custos');
  const v = validarOrcamento(Number(c?.teto), Array.isArray(c?.alertas) ? c.alertas.map(Number) : []);
  if (!v.ok) return v;
  await salvarOrcamento(v.config);
  revalidarTudo();
  return { ok: true };
}

export async function criarPreco(f: FormData) {
  await exigirAcao('chaves');
  const volta = '/custos';
  const modelo = texto(f, 'modelo');
  const etapa = texto(f, 'etapa');
  const entradaPorMilhao = numero(f, 'entrada') || 0;
  const saidaPorMilhao = numero(f, 'saida') || 0;
  const porUnidade = numero(f, 'unidade') || 0;
  const validoDe = texto(f, 'validoDe');
  const validoAte = texto(f, 'validoAte') || null;
  if (!modelo || !etapa) falhar(volta, 'Modelo e etapa são obrigatórios.');
  if (![entradaPorMilhao, saidaPorMilhao, porUnidade].every((v) => Number.isFinite(v) && v >= 0)) falhar(volta, 'Preços inválidos.');
  if (!dia(validoDe) || (validoAte !== null && (!dia(validoAte) || validoAte < validoDe))) falhar(volta, 'Vigência inválida (AAAA-MM-DD).');
  await criar('catalogoModelos', { modelo, etapa, entradaPorMilhao, saidaPorMilhao, porUnidade, validoDe, validoAte });
  revalidarTudo();
}

export async function semearCatalogoPadrao() {
  await exigirAcao('chaves');
  await semearCatalogo();
  revalidarTudo();
}

export async function excluirPreco(f: FormData) {
  await exigirAcao('chaves');
  await excluir('catalogoModelos', texto(f, 'id'));
  revalidarTudo();
}

/* ---------- Geração ---------- */

/** O painel pergunta isto a cada poucos segundos enquanto algo gera, e só recarrega a tela quando muda. */
export async function estadoGeracao(): Promise<string> {
  await exigirContexto();
  return assinaturaGeracao();
}

/** "Gerar agora": formato escolhido + tema da lista, sorteado pela prioridade (temaId vazio) ou assunto livre. */
export async function gerarAgora(p: { formato: string; temaId: string; assunto: string; ideia?: string; destinos: string[]; prints?: string[]; capaIa?: boolean }): Promise<R<{ codigo: number }>> {
  const ctx = await exigirAcao();
  const formato = String(p?.formato) as Formato;
  if (!FORMATOS.includes(formato)) return { ok: false, erro: 'Formato inválido.' };
  if (!formatoLiberado(ctx, formato)) return { ok: false, erro: SEM_OMNI };
  const assunto = String(p?.assunto ?? '').trim().slice(0, 200);
  let destinos: Destino[] | undefined;
  if (filaDe(formato) === 'video' && Array.isArray(p?.destinos)) {
    const d = validarDestinos(destinosDoCliente(ctx, p.destinos), formato);
    if (!d.ok) return d;
    const falta = await faltaConexao(d.destinos);
    if (falta) return { ok: false, erro: falta };
    destinos = d.destinos;
  }
  const capaIa = filaDe(formato) === 'video' && p?.capaIa === true;
  const r = await gerarItem({ formato, temaId: String(p?.temaId ?? ''), assunto, ideia: p?.ideia ? String(p.ideia).slice(0, 120) : undefined, destinos, prints: await marcados(p?.prints), capaIa });
  if ('erro' in r) return { ok: false, erro: r.erro };
  const c = r.codigo;
  revalidarTudo();
  const de = r.tema && !assunto ? ` (${r.tema}${r.ideia ? ` · ${r.ideia}` : ''})` : '';
  return { ok: true, codigo: c, msg: `#${c}${de} entrou na geração${reserva(ctx, ESTIMATIVA_POR_FORMATO[formato] + (capaIa ? ESTIMATIVA_CAPA : 0))}. O processador começa em até 30 s.` };
}

/** Remix de um campeão (manual): mesma reserva de um "Gerar agora"; `formato` troca o formato (ex.: carrossel → Reel). */
export async function remixar(id: string, formato?: string): Promise<R<{ codigo: number }>> {
  const ctx = await exigirAcao();
  if (!/^[0-9]{1,9}$/.test(String(id))) return { ok: false, erro: 'Post inválido.' };
  const f = formato ? (String(formato) as Formato) : undefined;
  if (f && (!FORMATOS.includes(f) || !formatoLiberado(ctx, f))) return { ok: false, erro: 'Formato inválido.' };
  const c = await criarRemix(String(id), f);
  if (typeof c !== 'number') return { ok: false, erro: c.erro };
  revalidarTudo();
  return { ok: true, codigo: c, msg: `Remix #${c} entrou na geração. Ele passa pela aprovação como qualquer item.` };
}

export async function tentarItemDeNovo(codigo: number): Promise<R> {
  await exigirAcao();
  if (!codigoOk(codigo)) return { ok: false, erro: 'Pedido inválido.' };
  const r = await tentarDeNovo(codigo);
  if (!r.ok) return r;
  revalidarTudo();
  return { ok: true, msg: `#${codigo} voltou para a fila.` };
}

/* ---------- Aprovação ---------- */

export async function aprovar(p: { codigo: number; modo: string; quando: string | null }): Promise<R> {
  const { email } = await exigirAcao();
  const modo = String(p?.modo) as ModoAprovacao;
  if (!codigoOk(p?.codigo) || !MODOS_APROVACAO.includes(modo)) return { ok: false, erro: 'Pedido inválido.' };
  const d = await decidirItem(p.codigo, 'aprovar', '', email, modo, p.quando ? String(p.quando) : null);
  revalidarTudo();
  if (!d.aceita) return { ok: false, erro: d.erro ?? `O item ${p.codigo} não está mais esperando aprovação.` };
  const semToken = !(await lerPerfil()).tokenCifrado;
  if (d.status === 'APROVADO') return { ok: true, msg: semToken ? `#${p.codigo} aprovado. Sem o token do Instagram, ele publica assim que você conectar.` : `#${p.codigo} aprovado. Publicando no Instagram…` };
  return { ok: true, msg: d.agendadoPara ? `#${p.codigo} aprovado para ${quandoSp(d.agendadoPara)}.` : `#${p.codigo} aprovado. Não há agenda livre: arraste no calendário para escolher a data.` };
}

export async function refazer(p: { codigo: number; motivo: string }): Promise<R> {
  const { email } = await exigirAcao();
  const motivo = String(p?.motivo ?? '').trim().slice(0, 500);
  if (!codigoOk(p?.codigo)) return { ok: false, erro: 'Pedido inválido.' };
  if (!motivo) return { ok: false, erro: 'Escolha um motivo ou escreva o que mudar.' };
  const d = await decidirItem(p.codigo, 'refazer', motivo, email);
  revalidarTudo();
  return d.aceita ? { ok: true, msg: `Refazendo #${p.codigo}: "${motivo}"` } : { ok: false, erro: d.erro ?? `O item ${p.codigo} não está mais esperando aprovação.` };
}

/** Reagenda um aprovado; `quando` null = "sem data". */
export async function reagendarItem(p: { codigo: number; quando: string | null }): Promise<R> {
  await exigirAcao();
  if (!codigoOk(p?.codigo)) return { ok: false, erro: 'Pedido inválido.' };
  const r = await reagendar(p.codigo, p.quando ? String(p.quando) : null);
  revalidarTudo();
  if (!r.ok) return r;
  const aviso = (await apagarNoYoutube(p.codigo, r.ytVideoId)) + (r.tkEntregue ? AVISO_TK : '');
  return { ok: true, msg: (p.quando ? `#${p.codigo} agendado para ${quandoSp(p.quando)}.` : `#${p.codigo} ficou sem data.`) + aviso };
}

export async function voltarParaFila(codigo: number): Promise<R> {
  await exigirAcao();
  if (!codigoOk(codigo)) return { ok: false, erro: 'Pedido inválido.' };
  const r = await devolverParaFila(codigo);
  revalidarTudo();
  if (!r.ok) return r;
  return { ok: true, msg: `#${codigo} voltou para a fila.` + (await apagarNoYoutube(codigo, r.ytVideoId)) + (r.tkEntregue ? AVISO_TK : '') };
}

export async function salvarLegenda(codigo: number, legenda: string): Promise<R> {
  await exigirAcao();
  const t = String(legenda ?? '');
  if (!codigoOk(codigo)) return { ok: false, erro: 'Pedido inválido.' };
  if (t.length > MAX_LEGENDA_IG) return { ok: false, erro: `A legenda passa de ${MAX_LEGENDA_IG.toLocaleString('pt-BR')} caracteres.` };
  if (!(await salvarLegendaItem(codigo, t))) return { ok: false, erro: 'Só dá para editar a legenda enquanto o item espera aprovação.' };
  revalidarTudo();
  return { ok: true };
}

/* ---------- Post pronto ---------- */

// shortcut: envio abandonado (formulário fechado no meio) deixa arquivo órfão em envios/ no R2; limpar se o bucket crescer.
/** Agendador, passo 1: valida o que o navegador vai mandar e devolve um link de envio por arquivo. */
export async function prepararEnvio(formato: string, arquivos: { mime: string; tamanho: number }[]): Promise<R<{ envios: { chave: string; url: string }[] }>> {
  const ctx = await exigirAcao();
  if (!Array.isArray(arquivos)) return { ok: false, erro: 'Arquivos inválidos.' };
  const lista = arquivos.map((a) => ({ mime: String(a?.mime ?? ''), tamanho: Number(a?.tamanho) }));
  const erro = validarEnvio(String(formato), lista);
  if (erro) return { ok: false, erro };
  const chaves = lista.map((a) => envioParaMarca(ctx.marca.id, novaChave(a.mime, crypto.randomUUID())));
  const urls = await linksDeEnvio(chaves);
  return { ok: true, envios: chaves.map((chave, i) => ({ chave, url: urls[i]! })) };
}

/** Agendador, passo 2: com os arquivos já no R2, cria o item AGENDADO. */
export async function agendarPost(p: { formato: string; chaves: string[]; legenda: string; agendadoPara: string; feitoComIa: boolean; destinos: string[]; tituloYoutube: string; capaIa?: boolean; tituloCapa?: string }): Promise<R<{ codigo: number }>> {
  const ctx = await exigirAcao();
  const a = montarAgendamento(
    {
      formato: String(p?.formato),
      // Chave de outra marca vira '' e `montarAgendamento` recusa.
      chaves: Array.isArray(p?.chaves) ? p.chaves.map((x) => envioDaMarca(ctx.marca.id, String(x)) ?? '') : [],
      legenda: String(p?.legenda ?? ''),
      agendadoPara: String(p?.agendadoPara ?? ''),
      destinos: Array.isArray(p?.destinos) ? destinosDoCliente(ctx, p.destinos) : [],
      tituloYoutube: String(p?.tituloYoutube ?? ''),
      capaIa: p?.capaIa === true,
      tituloCapa: String(p?.tituloCapa ?? ''),
    },
    new Date(),
  );
  if (!a.ok) return a;
  a.arquivos = a.arquivos.map((x) => ({ ...x, chave: envioParaMarca(ctx.marca.id, x.chave) }));
  const falta = await faltaConexao(a.destinos);
  if (falta) return { ok: false, erro: falta };
  if (a.capaIa) {
    const [{ mes }, orc, auto] = await Promise.all([lerMesDeCusto(), lerOrcamento(), lerAutonomiaCache()]);
    const r0 = reservar(mes, ESTIMATIVA_CAPA, orc.teto, auto.respostas.sublimiteMes);
    if (!r0.ok) return { ok: false, erro: pode(ctx.cliente, 'custos') ? `Sem orçamento no mês para a capa: ${r0.motivo}` : 'O limite de uso da IA deste mês não comporta a capa. Agende sem a capa da IA.' };
  }
  const chegaram = await Promise.all(a.arquivos.map((x) => existeNoR2(x.chave)));
  if (chegaram.includes(false)) return { ok: false, erro: 'Algum arquivo não terminou de subir. Envie de novo.' };
  const codigo = await agendarItem(a, p.feitoComIa !== false);
  revalidarTudo();
  return { ok: true, codigo };
}

/** "Melhorar com IA": reescreve a legenda no tom da marca (1 chamada ao Gemini, ~R$ 0,01). */
/** `codigo`: o post da legenda (Aprovações); sem ele, é um post avulso do agendador. */
export async function melhorarLegenda(texto: string, formato: string, codigo?: number): Promise<R<{ legenda: string }>> {
  await exigirAcao();
  const base = String(texto ?? '').trim();
  if (!base) return { ok: false, erro: 'Escreva uma legenda ou uma ideia primeiro.' };
  if (base.length > 4000) return { ok: false, erro: 'Texto acima de 4.000 caracteres.' };
  const f = String(formato) === 'reel_omni' ? 'reel_hibrido' : String(formato);
  if (!ehFormatoAgendador(f)) return { ok: false, erro: 'Formato inválido.' };
  if (codigo !== undefined && !codigoOk(codigo)) return { ok: false, erro: 'Pedido inválido.' };
  const item = codigo === undefined ? undefined : ((await (await banco()).doc(`itens/${codigo}`).get()).data() as Item | undefined);
  const r = await comGastoPainel(0.06, 'legenda', MODELOS.texto, async () => gerarJson<{ legenda: string }>(promptMelhorarLegenda(base, f, await lerPerfil(), item), SCHEMA_LEGENDA));
  if (!r.ok) return { ok: false, erro: r.erro };
  revalidarTudo();
  const legenda = String(r.dados.legenda ?? '').trim();
  return legenda ? { ok: true, legenda } : { ok: false, erro: 'A IA devolveu legenda vazia. Tente de novo.' };
}

/** "Reprovar e excluir": tira o item da lista e apaga a mídia dele do R2. Não tem volta; o custo já pago fica no mês. */
export async function excluirItem(codigo: number): Promise<R> {
  await exigirAcao();
  if (!codigoOk(codigo)) return { ok: false, erro: 'Pedido inválido.' };
  const r = await apagarItem(codigo);
  if (!r.ok) return r;
  const ficaram = (await Promise.all(r.chaves.map(apagarDoR2))).filter((ok) => !ok).length;
  revalidarTudo();
  const aviso =
    (ficaram ? ` Atenção: ${ficaram} arquivo(s) podem ter ficado no R2 (o Worker não confirmou).` : '') +
    (await apagarNoYoutube(codigo, r.ytVideoId)) +
    (r.ytNoAr ? ' O Short já enviado continua no YouTube: apague no Studio se não quiser.' : '') +
    (r.tkEntregue ? AVISO_TK : '');
  return { ok: true, msg: `#${codigo} excluído.${aviso}` };
}

/* ---------- Configurações ---------- */

/** "Conectar YouTube": estado anti-CSRF num cookie e ida para o consentimento do Google. */
export async function conectarYoutube() {
  await exigirAcao('youtube');
  const cred = await credenciaisYoutube();
  if (!cred) falhar('/configuracoes?aba=youtube', 'Faltam YOUTUBE_CLIENT_ID e YOUTUBE_CLIENT_SECRET no servidor (veja o passo a passo).');
  const estado = crypto.randomUUID();
  (await cookies()).set(COOKIE_ESTADO_YT, estado, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', maxAge: 600, path: '/configuracoes' });
  redirect(urlAutorizacao(cred.id, await urlRetornoYoutube(), estado));
}

/** "Conectar TikTok": estado anti-CSRF num cookie e ida para o login do TikTok. */
export async function conectarTiktok() {
  await exigirAcao('tiktok');
  const cred = await credenciaisTiktok();
  if (!cred) falhar('/configuracoes?aba=tiktok', 'Faltam TIKTOK_CLIENT_KEY e TIKTOK_CLIENT_SECRET no servidor (veja o passo a passo).');
  const estado = crypto.randomUUID();
  (await cookies()).set(COOKIE_ESTADO_TK, estado, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', maxAge: 600, path: '/configuracoes' });
  redirect(urlAutorizacaoTiktok(cred.chave, await urlRetornoTiktok(), estado));
}

/**
 * Aba "Chaves": testa e grava em `config/chaves` (segredos cifrados). Segredo vazio = mantém o atual.
 * Os segredos nunca voltam para a tela; o painel e o processador passam a ler daí sem deploy.
 */
export async function salvarChaves(f: FormData) {
  await exigirAcao('chaves');
  const volta = '/configuracoes?aba=chaves';
  const cripto = process.env.POSTAI_CHAVE_CRIPTO;
  if (!cripto) falhar(volta, 'POSTAI_CHAVE_CRIPTO não configurada no servidor.');
  const [atual, perfil] = await Promise.all([lerChaves(), lerPerfil()]);
  const grupo = texto(f, 'grupo');
  const segredo = texto(f, 'segredo');
  let gravar: Record<string, string>;
  let aviso = '';

  if (grupo === 'youtube') {
    const id = texto(f, 'id');
    if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(id)) falhar(volta, 'ID do cliente inválido: termina em .apps.googleusercontent.com.');
    const s = segredoParaSalvar(id, segredo, atual.youtube);
    if (!s.ok) falhar(volta, s.erro);
    const seg = s.segredo;
    const t = await testarClienteGoogle(id, seg);
    if (!t.ok) falhar(volta, t.erro);
    gravar = { youtubeId: id, youtubeSegredoCifrado: cifrar(seg, cripto) };
    if (perfil.ytRefreshCifrado && atual.youtube && atual.youtube.id !== id) aviso = ' Reconecte o canal na aba YouTube.';
  } else if (grupo === 'tiktok') {
    const chave = texto(f, 'id');
    const s = segredoParaSalvar(chave, segredo, atual.tiktok && { id: atual.tiktok.chave, segredo: atual.tiktok.segredo });
    if (!s.ok) falhar(volta, s.erro);
    const seg = s.segredo;
    if (!formatoTiktokOk(chave) || !formatoTiktokOk(seg)) falhar(volta, 'Client key ou client secret do TikTok inválidos.');
    gravar = { tiktokChave: chave, tiktokSegredoCifrado: cifrar(seg, cripto) };
    if (perfil.tkRefreshCifrado && atual.tiktok && atual.tiktok.chave !== chave) aviso = ' Reconecte a conta na aba TikTok.';
  } else if (grupo === 'gemini') {
    if (!segredo) falhar(volta, 'Cole a chave do Gemini.');
    const t = await testarChaveGemini(segredo);
    if (!t.ok) falhar(volta, t.erro);
    gravar = { geminiCifrado: cifrar(segredo, cripto) };
  } else {
    falhar(volta, 'Formulário desconhecido.');
  }

  await (await banco()).doc('config/chaves').set({ ...gravar, atualizadoEm: new Date().toISOString() }, { merge: true });
  revalidarTudo();
  redirect(volta + '&msg=' + encodeURIComponent('Chave salva. O painel já usa a nova; o processador, em até 1 minuto.' + aviso));
}

export async function salvarNumeroWhatsapp(f: FormData) {
  const ctx = await exigirAcao();
  const p = await lerPerfil();
  const r = validarConfiguracoes({ numeroWhatsapp: texto(f, 'numeroWhatsapp'), voz: p.voz, tom: p.tom, cta: p.cta, paleta: p.paleta, clichesProibidos: p.clichesProibidos });
  if (!r.ok) falhar('/configuracoes?aba=whatsapp', r.erro);
  await salvarPerfil({ numeroWhatsapp: r.perfil.numeroWhatsapp });
  revalidarTudo();
  redirect('/configuracoes?aba=whatsapp&msg=' + encodeURIComponent(pode(ctx.cliente, 'robo') ? 'Número salvo. Agora gere o QR para conectar.' : 'Número salvo. Os pedidos de aprovação vão para ele.'));
}

/** Aba "Aprovação e tom": voz, sobre o negócio, tom, CTA, estilo visual e clichês. */
export async function salvarTom(f: FormData) {
  await exigirAcao();
  const p = await lerPerfil();
  const volta = '/configuracoes?aba=tom';
  const r = validarConfiguracoes({ numeroWhatsapp: p.numeroWhatsapp, voz: texto(f, 'voz'), tom: texto(f, 'tom'), cta: texto(f, 'cta'), paleta: texto(f, 'paleta'), clichesProibidos: texto(f, 'clichesProibidos') });
  if (!r.ok) falhar(volta, r.erro);
  const m = validarMarca({ sobreNegocio: texto(f, 'sobreNegocio'), corPrincipal: p.corPrincipal, corTexto: p.corTexto, corDestaque: p.corDestaque, logoEm: p.logoEm });
  if (!m.ok) falhar(volta, m.erro);
  const { numeroWhatsapp: _n, ...tom } = r.perfil;
  void _n;
  await salvarPerfil({ ...tom, sobreNegocio: m.marca.sobreNegocio });
  revalidarTudo();
  redirect(volta + '&msg=' + encodeURIComponent('Tom e aprovação salvos.'));
}

/** Aba "Marca": cores, onde a logo entra e, se veio arquivo, a logo nova no R2. */
export async function salvarMarca(f: FormData) {
  const ctx = await exigirAcao();
  const volta = '/configuracoes?aba=marca';
  const p = await lerPerfil();
  const r = validarMarca({
    sobreNegocio: p.sobreNegocio,
    corPrincipal: texto(f, 'corPrincipal'),
    corTexto: texto(f, 'corTexto'),
    corDestaque: texto(f, 'corDestaque'),
    logoEm: f.getAll('logoEm').map(String),
  });
  if (!r.ok) falhar(volta, r.erro);
  const logo = f.get('logo');
  let logoMime: string | undefined;
  if (logo instanceof File && logo.size > 0) {
    const erro = validarLogo(logo.type, logo.size);
    if (erro) falhar(volta, erro);
    try {
      await enviarLogo(ctx.marca.id, await logo.arrayBuffer(), logo.type);
    } catch (e) {
      falhar(volta, String(e instanceof Error ? e.message : e));
    }
    logoMime = logo.type;
  }
  const { sobreNegocio: _s, ...marca } = r.marca;
  void _s;
  await salvarPerfil({ ...marca, ...(logoMime ? { logoMime } : {}) });
  revalidarTudo();
  redirect(volta + '&msg=' + encodeURIComponent('Marca salva.'));
}

/** Tira a logo do perfil. O arquivo fica no R2 (a próxima logo o sobrescreve): o processador guarda o perfil por 60 s e falharia ao baixá-lo. */
export async function removerLogo(): Promise<R> {
  await exigirAcao();
  await salvarPerfil({ logoMime: '' });
  revalidarTudo();
  return { ok: true, msg: 'Logo removida.' };
}

/** Aba "Molde do vídeo": personagem/cenário fixos e a frase que fecha toda narração. */
export async function salvarMolde(f: FormData) {
  await exigirAcao('molde');
  const volta = '/configuracoes?aba=molde';
  const r = validarMolde({ estiloVideo: texto(f, 'estiloVideo'), assinatura: texto(f, 'assinatura') });
  if (!r.ok) falhar(volta, r.erro);
  await salvarPerfil(r.molde);
  revalidarTudo();
  redirect(volta + '&msg=' + encodeURIComponent('Molde salvo. Vale a partir do próximo Reel.'));
}

const chaveRef = (marca: string, i: number) => chaveFixa(marca, `marca/ref-${i}`);

/** Duas imagens 2K (≈ R$ 0,60): o personagem e, com ele anexado, o personagem no cenário. Ficam esperando aprovação. */
export async function gerarReferencias(): Promise<R> {
  const ctx = await exigirAcao('molde');
  const perfil = await lerPerfil();
  if (!perfil.estiloVideo?.trim()) return { ok: false, erro: 'Descreva o personagem e o cenário e salve antes de gerar.' };
  const imagem = (tipo: 'personagem' | 'cena', anexo: { bytes: Buffer; mime: string }[]) =>
    comGastoPainel(ESTIMATIVA_CAPA, 'imagem_2k', MODELOS.imagem, async () => {
      const r = await gerarImagem(promptReferencia(perfil, tipo), anexo, '9:16');
      return r.ok ? { ok: true as const, uso: r.uso, dados: { bytes: r.bytes, mime: r.mime } } : r;
    });
  const personagem = await imagem('personagem', []);
  if (!personagem.ok) return personagem;
  const cena = await imagem('cena', [personagem.dados]);
  if (!cena.ok) return cena;
  const novas = [personagem.dados, cena.dados];
  try {
    await Promise.all(novas.map((d, i) => enviarAoR2(chaveRef(ctx.marca.id, i), Uint8Array.from(d.bytes).buffer, d.mime)));
  } catch (e) {
    return { ok: false, erro: String(e instanceof Error ? e.message : e) };
  }
  await salvarPerfil({ referencias: novas.map((d, i) => ({ chave: chaveRef(ctx.marca.id, i), mime: d.mime, tipo: 'imagem' as const })), refsAprovadas: false });
  revalidarTudo();
  return { ok: true, msg: 'Referências prontas. Confira e aprove para valerem nos próximos Reels.' };
}

/** Aprovar: as referências vão em todo pedido ao Omni. Remover: apaga e volta ao vídeo sem referência. */
export async function decidirReferencias(acao: 'aprovar' | 'remover'): Promise<R> {
  await exigirAcao('molde');
  const perfil = await lerPerfil();
  if (acao === 'aprovar') {
    if (!perfil.referencias?.length) return { ok: false, erro: 'Gere as referências antes.' };
    await salvarPerfil({ refsAprovadas: true });
  } else if (acao === 'remover') {
    await Promise.all((perfil.referencias ?? []).map((r) => apagarDoR2(r.chave)));
    await salvarPerfil({ referencias: [], refsAprovadas: false });
  } else return { ok: false, erro: 'Pedido inválido.' };
  revalidarTudo();
  return { ok: true, msg: acao === 'aprovar' ? 'Aprovadas: os próximos Reels usam este personagem e cenário.' : 'Referências removidas.' };
}

/** Valida o token na Meta (GET /me) e guarda só o texto cifrado. O token nunca volta para a tela. */
export async function salvarTokenMeta(f: FormData) {
  const ctx = await exigirAcao();
  const volta = '/configuracoes?aba=instagram';
  const token = texto(f, 'token');
  if (!/^[A-Za-z0-9_\-|.]{20,}$/.test(token)) falhar(volta, 'Token inválido: ele começa com IG e tem bem mais de 20 caracteres.');
  const u = await usuarioDoToken(token);
  if (!u.ok) falhar(volta, u.erro);
  const { usuario } = u;
  const erro = await gravarInstagram(ctx, usuario, token, 60 * 86_400_000);
  if (erro) falhar(volta, erro);
  revalidarTudo();
  redirect(volta + '&msg=' + encodeURIComponent(`Instagram conectado: @${usuario.username}. Os aprovados já podem ser publicados.`));
}

/** "Conectar com o Instagram": leva à tela da Meta. Só existe com o app único ligado em /admin/integracoes. */
export async function conectarInstagram() {
  const ctx = await exigirAcao('uso');
  const app = (await lerChaves()).instagram;
  if (!app) falhar('/configuracoes?aba=instagram', 'A conexão direta está desligada. Use o token.');
  const estado = `${crypto.randomUUID()}.${ctx.marca.id}`;
  (await cookies()).set(COOKIE_ESTADO_IG, estado, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', maxAge: 600, path: '/configuracoes' });
  redirect(urlAutorizacaoInstagram(app.id, await enderecoDoPainel('/configuracoes/instagram'), estado));
}

export async function desconectarInstagram() {
  const ctx = await exigirAcao();
  await soltarInstagram(ctx);
  revalidarTudo();
  redirect('/configuracoes?aba=instagram&msg=' + encodeURIComponent('Instagram desconectado.'));
}

export type ResultadoQr = Awaited<ReturnType<typeof conectarInstancia>> | null;

/** Cria a instância (se não existir) ou pede um QR novo. Para `useActionState`. */
export async function conectarWhatsapp(_anterior: ResultadoQr, _f: FormData): Promise<ResultadoQr> {
  await exigirAcao('robo');
  return conectarInstancia();
}

export async function desconectarWhatsapp() {
  await exigirAcao('robo');
  const r = await desconectarInstancia();
  revalidarTudo();
  if (!r.ok) falhar('/configuracoes?aba=whatsapp', r.erro);
  redirect('/configuracoes?aba=whatsapp&msg=' + encodeURIComponent('WhatsApp desconectado.'));
}

/* ---------- Prints do sistema e animação da logo ---------- */

/** Galeria: o navegador já converteu para JPEG (até 1920 px) e mandou largura/altura (só escolhem a moldura). */
export async function adicionarPrint(f: FormData): Promise<R> {
  await exigirAcao('prints');
  const arq = f.get('arquivo');
  const rotulo = texto(f, 'rotulo');
  const descricao = texto(f, 'descricao');
  if (!(arq instanceof File)) return { ok: false, erro: 'Escolha a imagem.' };
  const erro = validarPrint({ rotulo, descricao, mime: arq.type, bytes: arq.size });
  if (erro) return { ok: false, erro };
  const largura = Math.round(numero(f, 'largura'));
  const altura = Math.round(numero(f, 'altura'));
  if (!(largura > 0 && altura > 0)) return { ok: false, erro: 'Tamanho da imagem inválido.' };
  const chave = `prints/${crypto.randomUUID()}.jpg`;
  try {
    await enviarAoR2(chave, await arq.arrayBuffer(), 'image/jpeg');
  } catch (e) {
    return { ok: false, erro: String(e instanceof Error ? e.message : e) };
  }
  await criar('prints', { rotulo, descricao, chave, largura, altura, criadoEm: new Date().toISOString() });
  revalidarTudo();
  return { ok: true, msg: `Print "${rotulo}" adicionado.` };
}

/** Apaga o print da galeria e do R2. Itens e temas que o marcaram passam a ignorá-lo. */
export async function excluirPrint(id: string): Promise<R> {
  await exigirAcao('prints');
  const ref = (await banco()).collection('prints').doc(String(id));
  const chave = (await ref.get()).get('chave') as string | undefined;
  if (!chave) return { ok: false, erro: 'Print não encontrado.' };
  await ref.delete();
  await apagarDoR2(chave);
  revalidarTudo();
  return { ok: true, msg: 'Print excluído.' };
}

/** Animação da logo, passo 1: link para o navegador mandar o vídeo direto ao Worker. */
export async function prepararAnimacao(a: { mime: string; tamanho: number }): Promise<R<{ chave: string; url: string }>> {
  const ctx = await exigirAcao('molde');
  const mime = String(a?.mime ?? '');
  const erro = validarAnimacao(mime, Number(a?.tamanho));
  if (erro) return { ok: false, erro };
  const chave = envioParaMarca(ctx.marca.id, `envios/${crypto.randomUUID()}.${ANIMACAO_TIPOS[mime]}`);
  const [url] = await linksDeEnvio([chave]);
  return { ok: true, chave, url: url! };
}

/** Animação da logo, passo 2: com o vídeo no R2, troca a do perfil e apaga a antiga. */
export async function salvarAnimacao(chave: string): Promise<R> {
  const ctx = await exigirAcao('molde');
  chave = String(chave ?? '');
  if (!CHAVE_ANIMACAO.test(envioDaMarca(ctx.marca.id, chave) ?? '')) return { ok: false, erro: 'Envio inválido.' };
  if (!(await existeNoR2(chave))) return { ok: false, erro: 'A animação não terminou de subir. Envie de novo.' };
  const antiga = (await lerPerfil()).animacaoChave;
  await salvarPerfil({ animacaoChave: chave });
  if (antiga && antiga !== chave) await apagarDoR2(antiga);
  revalidarTudo();
  return { ok: true, msg: 'Animação salva. Marque onde ela entra em "Onde a logo aparece".' };
}

export async function removerAnimacao(): Promise<R> {
  await exigirAcao('molde');
  const antiga = (await lerPerfil()).animacaoChave;
  await salvarPerfil({ animacaoChave: '' });
  if (antiga) await apagarDoR2(antiga);
  revalidarTudo();
  return { ok: true, msg: 'Animação removida.' };
}
