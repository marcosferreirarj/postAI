/** Etapas da fila de vídeos: narração (TTS), clipe (Omni), montagem (whisper.cpp + FFmpeg). */
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { comRoteiro, gerarAss } from '../../lib/legendas.ts';
import { DURACAO_ALVO, MAX_REESCRITAS, MAX_TENTATIVAS, decidirOmni, type Etapa } from '../../lib/pipeline.ts';
import { fatorAtempo, orcamentoDePalavras } from '../../lib/roteiro.ts';
import { textoNarracao } from '../../lib/versoes.ts';
import { economico } from '../../lib/lote.ts';
import type { Arquivo, Item } from '../../lib/tipos.ts';
import { alertar } from '../alerta.ts';
import { lerAutonomia } from '../autonomia.ts';
import { capaFixa, gerarCapa } from '../capa.ts';
import { proximoSelo } from '../../lib/capa.ts';
import { registrarCusto } from '../custos.ts';
import { cenasComPrint } from '../../lib/prints.ts';
import { ABERTURA_S, argsAnimacao, cenaComPrint, sondarVideo, cenasDoReel, hexFfmpeg, duracaoWav, extrairQuadro, montarReel, rodarFfmpeg } from '../ffmpeg.ts';
import { agoraIso, db } from '../firestore.ts';
import { MODELOS, exigir, gerarFala, omniConsultar, omniIniciar } from '../gemini.ts';
import { lerPrints, logoEmArquivo, logoPara, printEmArquivo, referenciasPara } from '../marca.ts';
import { baixarArquivo, enviarArquivo } from '../midia.ts';
import { promptOmni } from '../prompts.ts';
import { alinhar } from '../whisper.ts';
import type { Executor } from './pipeline.ts';

const alvoDe = (item: Item) => item.duracaoAlvo ?? DURACAO_ALVO[item.formato] ?? 20;
const ESPERA_MAX_OMNI_MS = 30 * 60_000;
const chaveNarracao = (id: string) => `audios/${id}/narracao.wav`;
const chaveOmni = (id: string) => `videos/${id}/omni.mp4`;
const segundosOmni = (item: Item) => (item.formato === 'reel_omni' ? 15 : ABERTURA_S);

const tts: Executor = async ({ item, perfil }) => {
  const alvo = alvoDe(item);
  const fala = textoNarracao(item);
  const r = exigir(await gerarFala(fala.texto, perfil.voz, perfil.tom ? `Tom: ${perfil.tom}` : '', { flex: economico(item, await lerAutonomia()) }));
  await registrarCusto(item.id, 'tts', MODELOS.fala, r.uso, r.flex ? { economico: 'flex' } : {});
  const dur = duracaoWav(r.wav);
  // shortcut: na renarração não volta ao roteiro (pediria outro clipe ao Omni); a versão longa demais vira erro e o dono escolhe a outra ou refaz.
  if (item.renarrar && fatorAtempo(dur, alvo) === null) throw new Error(`A versão ${fala.letra} narrada ficou com ${dur.toFixed(1)} s e não cabe no vídeo de ${alvo} s. Escolha a outra versão ou peça refação.`);
  if (fatorAtempo(dur, alvo) === null) {
    if (item.reescritas >= MAX_REESCRITAS) throw new Error(`Narração de ${dur.toFixed(1)} s passa do alvo de ${alvo} s mesmo depois de ${item.reescritas} reescritas.`);
    const problema = `A narração ficou com ${dur.toFixed(1)} s; o alvo é ${alvo} s. Use no máximo ${orcamentoDePalavras(alvo * 0.9)} palavras.`;
    return { campos: { reescritas: item.reescritas + 1, problemasRubrica: [problema] }, voltarPara: 'roteiro' };
  }
  await enviarArquivo(chaveNarracao(item.id), r.wav, 'audio/wav');
  const audio: Arquivo = { chave: chaveNarracao(item.id), mime: 'audio/wav', tipo: 'audio' };
  // Na renarração o vídeo e a capa continuam na lista até a montagem nova.
  return { campos: { arquivos: item.renarrar ? [...item.arquivos.filter((a) => a.tipo !== 'audio'), audio] : [audio], versaoNarrada: fala.letra } };
};

const omni_iniciar: Executor = async ({ item, perfil }) => {
  if (!item.promptVideo) throw new Error('Roteiro sem promptVideo.');
  const pedidos = item.omniPedidos ?? 0;
  if (pedidos >= MAX_TENTATIVAS) throw new Error(`O Omni já foi pedido ${pedidos} vezes sem clipe aproveitável.`);
  // Conta o pedido antes de pagar: se o processo cair no meio, o limite continua valendo.
  await db().collection('itens').doc(item.id).update({ omniPedidos: pedidos + 1 });
  const refs = await referenciasPara(perfil);
  const r = exigir(await omniIniciar(promptOmni(item.promptVideo, perfil, refs.length), segundosOmni(item), refs));
  return { campos: { omniId: r.id, omniDesde: agoraIso(), omniPedidos: pedidos + 1 } };
};

const omni_aguardar: Executor = async ({ item }) => {
  if (!item.omniId) return { campos: {}, voltarPara: 'omni_iniciar' };
  const r = exigir(await omniConsultar(item.omniId, segundosOmni(item)));
  const demorou = !!item.omniDesde && Date.now() - Date.parse(item.omniDesde) > ESPERA_MAX_OMNI_MS;
  const acao = decidirOmni({ status: r.status, temVideo: !!r.video, demorou, pedidos: item.omniPedidos ?? 1 });
  if (acao === 'aguardar') return 'aguardar';
  // Envia antes de registrar: se o envio falhar e a etapa repetir, o custo não conta duas vezes.
  if (acao === 'concluir') await enviarArquivo(chaveOmni(item.id), r.video!, 'video/mp4');
  // Clipe completo é cobrado mesmo sem vídeo aproveitável.
  if (r.status === 'completed') await registrarCusto(item.id, 'video', MODELOS.video, r.uso);
  if (acao === 'concluir') return { campos: {} };
  // repedir: outro clipe; erro: omni_iniciar recusa (limite de pedidos) e o item vai para ERRO sem novo gasto.
  return { campos: { omniId: null, erro: `Omni: ${demorou ? 'tempo esgotado' : r.status}` }, voltarPara: 'omni_iniciar' };
};

/** Selo do item: o já gravado, ou o próximo número da série do tema (transação: dois renders não pegam o mesmo). */
async function seloDo(item: Item): Promise<string> {
  if (item.selo || !item.temaId) return item.selo ?? '';
  const temaRef = db().collection('temas').doc(item.temaId);
  const itemRef = db().collection('itens').doc(item.id);
  return db().runTransaction(async (t) => {
    const [tema, atual] = await Promise.all([t.get(temaRef), t.get(itemRef)]);
    const ja = atual.get('selo') as string | undefined;
    if (ja) return ja;
    const p = tema.exists ? proximoSelo(tema.get('serie'), tema.get('serieEp')) : null;
    if (!p) return '';
    t.update(temaRef, { serieEp: p.ep });
    t.update(itemRef, { selo: p.selo });
    return p.selo;
  });
}

const render: Executor = async ({ item, perfil }) => {
  const selo = await seloDo(item);
  const dir = await mkdtemp(join(tmpdir(), 'reel-'));
  try {
    const hibrido = item.formato === 'reel_hibrido';
    const [wav, mp4] = await Promise.all([baixarArquivo(chaveNarracao(item.id)), baixarArquivo(chaveOmni(item.id))]);
    const narracao = join(dir, 'narracao.wav');
    const omni = join(dir, 'omni.mp4');
    await Promise.all([writeFile(narracao, wav), writeFile(omni, mp4)]);
    const dur = duracaoWav(wav);
    const atempo = fatorAtempo(dur, alvoDe(item)) ?? 1.15;
    const duracao = Math.round((dur / atempo + 0.3) * 100) / 100;
    // Tempos das palavras já na velocidade final (mesmo atempo do Reel).
    const nar16 = join(dir, 'narracao16.wav');
    await rodarFfmpeg(['-i', narracao, ...(atempo > 1 ? ['-af', `atempo=${atempo}`] : []), '-ar', '16000', '-ac', '1', nar16]);
    // O texto é o da versão narrada, mesmo que o dono tenha escolhido a outra no meio da geração.
    const { texto } = textoNarracao({ ...item, versaoEscolhida: item.versaoNarrada ? { letra: item.versaoNarrada } : null });
    const palavras = comRoteiro(await alinhar(nar16), texto);
    const ass = join(dir, 'legenda.ass');
    await writeFile(ass, gerarAss(palavras, perfil.corDestaque));
    const cenas = hibrido ? cenasDoReel(palavras, ABERTURA_S, duracao) : [];
    // Cena com print do sistema troca o quadro do Omni pelo print emoldurado.
    const porCena = item.telas?.length ? cenasComPrint(item.telas, palavras, cenas) : [];
    const galeria = porCena.some(Boolean) ? await lerPrints() : [];
    const quadros = await Promise.all(
      cenas.map(async (c, i) => {
        const quadro = join(dir, `q${i}.jpg`);
        const print = porCena[i] ? await printEmArquivo(porCena[i]!, galeria, dir) : null;
        if (print) await cenaComPrint(print, hexFfmpeg(perfil.corPrincipal), quadro);
        else await extrairQuadro(omni, (ABERTURA_S * (i + 0.5)) / cenas.length, quadro);
        return { quadro, duracao: c.fim - c.inicio };
      }),
    );
    const saida = join(dir, 'reel.mp4');
    const anim = { abertura: perfil.logoEm.includes('animAbertura'), fim: perfil.logoEm.includes('animFim') };
    const comAnim = !!perfil.animacaoChave && (anim.abertura || anim.fim);
    const logo = await logoPara(perfil, 'reelTodo', 'reelFim');
    const marca = {
      logo: logo ? await logoEmArquivo(logo.bytes, dir) : undefined,
      logoTodo: perfil.logoEm.includes('reelTodo'),
      // Animação no fim substitui a tela final parada.
      telaFinal: logo && perfil.logoEm.includes('reelFim') && !(comAnim && anim.fim) ? hexFfmpeg(perfil.corPrincipal) : undefined,
    };
    const arqSelo = join(dir, 'selo.txt');
    if (selo) await writeFile(arqSelo, selo);
    const cores = { fundo: hexFfmpeg(perfil.corPrincipal), texto: hexFfmpeg(perfil.corTexto) };
    await montarReel({ omni, narracao, ass, atempo, hibrido, cenas: quadros, duracao, saida, ...marca, ...(selo ? { selo: { arquivo: arqSelo, ...cores } } : {}) });
    let final = saida;
    if (comAnim) {
      const arq = join(dir, `animacao.${perfil.animacaoChave.split('.').pop()}`);
      await writeFile(arq, await baixarArquivo(perfil.animacaoChave));
      final = join(dir, 'reel-anim.mp4');
      await rodarFfmpeg(argsAnimacao({ reel: saida, anim: arq, sonda: await sondarVideo(arq), ...anim, fundo: hexFfmpeg(perfil.corPrincipal), saida: final }));
    }
    const chave = `videos/${item.id}/reel.mp4`;
    await enviarArquivo(chave, await readFile(final), 'video/mp4');
    const arquivos: Arquivo[] = [
      { chave, mime: 'video/mp4', tipo: 'video' },
      { chave: chaveNarracao(item.id), mime: 'audio/wav', tipo: 'audio' },
      ...(item.renarrar ? item.arquivos.filter((a) => a.tipo === 'imagem') : []),
    ];
    return { campos: { arquivos, ...(selo ? { selo } : {}) } };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
};

/** Capa da IA (item com `capaIa`) ou a fixa, de um quadro. Na última tentativa segue sem capa, em vez de perder o Reel já pago. */
const capa: Executor = async ({ item, perfil }) => {
  try {
    const a = await (item.capaIa ? gerarCapa : capaFixa)(item, perfil);
    return { campos: { arquivos: [...item.arquivos.filter((x) => x.tipo !== 'imagem'), a], capaEstado: 'pronta' } };
  } catch (e) {
    if (item.tentativas + 1 < MAX_TENTATIVAS) throw e;
    await alertar(`Item ${item.id}: a capa${item.capaIa ? ' da IA' : ''} não saiu (${String(e instanceof Error ? e.message : e).slice(0, 200)}). O Reel segue com o primeiro quadro.`, item.id);
    return { campos: { capaEstado: 'erro' } };
  }
};

export const ETAPAS_VIDEO: Partial<Record<Etapa, Executor>> = { tts, omni_iniciar, omni_aguardar, render, capa };
