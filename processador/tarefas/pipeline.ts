/**
 * Avança um item por vez: RASCUNHO/REFAZER → reserva → GERANDO; GERANDO → executa a etapa atual.
 * Falha soma tentativas; na 3ª o item vai para ERRO e a reserva volta para o mês.
 */
import { aprovarSozinho } from '../../lib/autoaprovacao.ts';
import { notificar } from '../../lib/notificacoes.ts';
import { SIMILARIDADE_MAX, melhorVersao, similaridade } from '../../lib/versoes.ts';
import { copiaDoOriginal } from '../../lib/remix.ts';
import { historicoDoTema } from '../../lib/pauta.ts';
import { economico, esperaLote, parado } from '../../lib/lote.ts';
import { limitarHashtags, textoAprendizado, type Experimento } from '../../lib/experimentos.ts';
import { decidirItem } from '../../lib/aprovacao.ts';
import { escolherVersao } from '../../lib/gastos.ts';
import { lerFerias } from '../ferias.ts';
import { lerAutonomia, registrarAcaoAuto } from '../autonomia.ts';
import { escolherCandidato } from '../../lib/orcamento.ts';
import { garantirAssinatura } from '../../lib/roteiro.ts';
import { MAX_REESCRITAS, MAX_TENTATIVAS, DURACAO_ALVO, decidirRubrica, proximaEtapa, type Etapa } from '../../lib/pipeline.ts';
import type { Arquivo, Item, Perfil, Versao, Visual } from '../../lib/tipos.ts';
import { alertar, avisar } from '../alerta.ts';
import { lerMesEOrcamento, lerOrcamento, liberarReserva, registrarCusto, registrarPausas, reservarItem } from '../custos.ts';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { paraJpeg } from '../ffmpeg.ts';
import { agoraIso, db } from '../firestore.ts';
import { MODELOS, exigir, gerarImagem, gerarJson } from '../gemini.ts';
import { baixarArquivo, enviarArquivo, linkPublico } from '../midia.ts';
import { lerPrints, logoEmArquivo, logoPara, printEmArquivo } from '../marca.ts';
import { completarTelas, completarTopicos, primeiroPrint, printsValidos } from '../../lib/prints.ts';
import { lerPerfil } from '../perfil.ts';
import { fotosFaltando, laminasDoItem, outroVisual } from '../../lib/visual.ts';
import { montarArte } from '../visual.ts';
import { SCHEMA_RUBRICA, SCHEMA_RUBRICA_AB, ajustesDeTexto, promptFoto, promptImagem, promptRoteiro, promptRubrica, resumoInsights, schemaRoteiro, usaPrints, type Roteiro, type SnapshotInsight } from '../prompts.ts';
import { ETAPAS_VIDEO } from './video.ts';

export interface Contexto {
  item: Item;
  perfil: Perfil;
}
/** O que uma etapa devolve: campos a gravar; `voltarPara` desvia o fluxo; `aguardar` não avança. */
export type Resultado = { campos: Partial<Item>; voltarPara?: Etapa } | 'aguardar';
export type Executor = (c: Contexto) => Promise<Resultado>;

const col = () => db().collection('itens');
const atualizar = (id: string, campos: Partial<Item>) => col().doc(id).update({ ...campos, atualizadoEm: agoraIso() });

/** O que mais funcionou no perfil (insights dos últimos 35 dias), para o roteiro e a rubrica. */
async function topInsights(): Promise<string[]> {
  const desde = new Date(Date.now() - 35 * 86_400_000).toISOString();
  const [s, exps] = await Promise.all([db().collection('insights').where('coletadoEm', '>=', desde).get(), db().collection('experimentos').where('estado', '==', 'concluido').get()]);
  // Experimentos conclusivos entram como aprendizado ("Gancho com número: +22% de salvamentos, 6 × 6 posts").
  const licoes = exps.docs.map((d) => textoAprendizado({ ...(d.data() as Experimento), id: d.id })).filter((x): x is string => !!x);
  return [...resumoInsights(s.docs.map((d) => d.data() as SnapshotInsight)), ...licoes.slice(0, 3)];
}

/** O que o tema já produziu, para o roteiro não repetir. */
// shortcut: lê todos os itens do tema (igualdade, sem índice composto); acima de alguns milhares, criar o índice temaId + criadoEm.
async function jaSaiuNoTema(item: Item): Promise<string[]> {
  if (!item.temaId) return [];
  const s = await col().where('temaId', '==', item.temaId).get();
  return historicoDoTema(s.docs.map((d) => ({ ...(d.data() as Item), id: d.id })), item.id);
}

/** Férias no modo B sobem a nota mínima do item (a rubrica reescreve até ela). */
async function notaDasFerias(item: Item): Promise<number | undefined> {
  if (!item.ferias) return undefined;
  const f = await lerFerias();
  return f?.ativo && f.id === item.ferias && f.modo === 'B' ? f.notaMinima : undefined;
}

/** Visual do próximo carrossel: o contrário do último. Só o processador escreve, um item por vez. */
async function proximoVisual(): Promise<Visual> {
  const ref = db().doc('sistema/visual');
  const ultimo = outroVisual((await ref.get()).get('ultimo') as Visual | undefined);
  await ref.set({ ultimo });
  return ultimo;
}

const roteiro: Executor = async ({ item, perfil }) => {
  // Marcados são obrigatórios e os únicos oferecidos; sem marcados, a galeria inteira (o roteiro escolhe até 3).
  const galeria = usaPrints(item.formato) ? await lerPrints() : [];
  const marcados = printsValidos(item.prints, galeria);
  const oferta = marcados.length ? galeria.filter((p) => marcados.includes(p.id)) : galeria;
  const auto = await lerAutonomia();
  // Experimento de gancho: uma versão só (a variável é o gancho).
  const duas = auto.duasVersoes.modo !== 'desligado' && item.experimento?.variavel !== 'gancho';
  const r = exigir(
    await gerarJson<Roteiro>(
      promptRoteiro(item, perfil, await topInsights(), { galeria: oferta, obrigatorios: marcados.length > 0 }, duas, await jaSaiuNoTema(item)),
      schemaRoteiro(item.formato, oferta.map((p) => p.id), duas),
      { flex: economico(item, auto) },
    ),
  );
  await registrarCusto(item.id, 'roteiro', MODELOS.texto, r.uso, r.flex ? { economico: 'flex' } : {});
  const d = r.dados;
  let versoes: Versao[] = [];
  if (duas) {
    if ((d.versoes?.length ?? 0) < 2 || d.versoes!.some((v) => !v.legenda?.trim() || !v.gancho?.trim())) throw new Error('Roteiro veio sem as duas versões completas.');
    versoes = d.versoes!.slice(0, 2).map((v, i) => ({ letra: i ? 'B' : 'A', gancho: v.gancho.trim(), legenda: v.legenda, angulo: (v.angulo ?? '').trim().slice(0, 40), nota: null }));
    d.legenda = versoes[0]!.legenda;
  }
  if (!d.roteiro || !d.legenda) throw new Error('Roteiro veio sem roteiro ou legenda.');
  // Hashtags com número exato (experimento ou vencedor aplicado): corta o excesso.
  const { hashtags } = ajustesDeTexto(item, perfil);
  if (hashtags !== null) {
    d.legenda = limitarHashtags(d.legenda, hashtags);
    versoes = versoes.map((v) => ({ ...v, legenda: limitarHashtags(v.legenda, hashtags) }));
  }
  if (item.fila === 'post' && !d.capa?.titulo?.trim()) throw new Error('Post veio sem o título da imagem.');
  if (item.formato === 'carrossel' && ((d.laminas?.length ?? 0) < 2 || d.laminas!.some((l) => !l.titulo?.trim()))) throw new Error('Carrossel veio sem lâminas completas.');
  const prints: Partial<Item> = {
    imagem: { printCapa: printsValidos([d.printCapa], oferta)[0] ?? marcados[0] ?? '' },
    carrossel: { printsTopicos: completarTopicos(d.printsTopicos, d.laminas?.length ?? 0, oferta, marcados), visual: item.visual ?? (await proximoVisual()) },
    reel_hibrido: { telas: completarTelas(d.telas, oferta, marcados) },
    reel_omni: {},
  }[item.formato];
  return { campos: { roteiro: item.fila === 'video' ? garantirAssinatura(d.roteiro, perfil.assinatura) : d.roteiro, legenda: d.legenda, versoes, versaoEscolhida: null, versaoNarrada: null, promptImagem: d.promptImagem, textoAlt: d.textoAlt, capa: d.capa, laminas: d.laminas, promptVideo: d.promptVideo, ...prints, ...(d.titulo ? { tituloYoutube: d.titulo.slice(0, 100) } : {}) } };
};

/** O remix nunca sai com legenda parecida com a do original (> 0,5): sem reescrita sobrando, vira erro. */
function travaRemix(copia: boolean, reescritas: number): void {
  if (copia && reescritas >= MAX_REESCRITAS) throw new Error(`O remix continuou parecido demais com o original depois de ${reescritas} reescritas. Tente de novo ou mude o briefing.`);
}

/** Rubrica das duas versões: nota de cada uma, trava contra cópia, e no modo "a IA escolhe" a de maior nota vira a legenda. */
const rubricaAB = async (item: Item, perfil: Perfil): Promise<Resultado> => {
  const vs = item.versoes!;
  const r = exigir(await gerarJson<{ versoes: { letra: string; nota: number; problemas: string[] }[] }>(promptRubrica(item, perfil, await topInsights(), vs), SCHEMA_RUBRICA_AB, { flex: economico(item, await lerAutonomia()) }));
  await registrarCusto(item.id, 'rubrica', MODELOS.texto, r.uso, r.flex ? { economico: 'flex' } : {});
  const notas = new Map(r.dados.versoes.map((v) => [v.letra, Number(v.nota)]));
  const versoes = vs.map((v) => ({ ...v, nota: notas.get(v.letra) ?? null }));
  if (versoes.some((v) => !Number.isFinite(v.nota))) throw new Error('Rubrica sem a nota de uma das versões.');
  const problemas = r.dados.versoes.flatMap((v) => (v.problemas ?? []).map((p) => `Versão ${v.letra}: ${p}`));
  const copia = similaridade(versoes[0]!.legenda, versoes[1]!.legenda) > SIMILARIDADE_MAX;
  if (copia) problemas.push('As versões A e B ficaram parecidas demais: use ângulos realmente diferentes.');
  const remixCopia = versoes.filter((v) => copiaDoOriginal(v.legenda, item.remixBase)).map((v) => v.letra);
  if (remixCopia.length) problemas.push(`Remix: a versão ${remixCopia.join(' e ')} repete a legenda do original; escreva frases novas.`);
  travaRemix(remixCopia.length > 0, item.reescritas);
  const melhor = melhorVersao(versoes);
  if (decidirRubrica(melhor.nota!, item.reescritas, await notaDasFerias(item)) === 'reescrever' || ((copia || remixCopia.length > 0) && item.reescritas < MAX_REESCRITAS))
    return { campos: { versoes, nota: melhor.nota, problemasRubrica: problemas, reescritas: item.reescritas + 1 }, voltarPara: 'roteiro' };
  const cfg = await lerAutonomia();
  if (cfg.duasVersoes.modo !== 'ia') return { campos: { versoes, nota: versoes[0]!.nota, legenda: versoes[0]!.legenda, problemasRubrica: problemas } };
  const outra = versoes.find((v) => v !== melhor)!;
  await registrarAcaoAuto(cfg, { tipo: 'escolhaVersao', alvo: `itens/${item.id}`, regra: 'duasVersoes.ia', detalhe: `versão ${melhor.letra} (${melhor.angulo}, nota ${melhor.nota}) × ${outra.letra} (${outra.angulo}, nota ${outra.nota})`, nota: melhor.nota });
  return { campos: { versoes, nota: melhor.nota, legenda: melhor.legenda, problemasRubrica: problemas, versaoEscolhida: { letra: melhor.letra, por: 'ia', em: agoraIso() } } };
};

const rubrica: Executor = async ({ item, perfil }) => {
  if (item.versoes?.length) return rubricaAB(item, perfil);
  const r = exigir(await gerarJson<{ nota: number; problemas: string[] }>(promptRubrica(item, perfil, await topInsights()), SCHEMA_RUBRICA, { flex: economico(item, await lerAutonomia()) }));
  await registrarCusto(item.id, 'rubrica', MODELOS.texto, r.uso, r.flex ? { economico: 'flex' } : {});
  const nota = Number(r.dados.nota);
  if (!Number.isFinite(nota)) throw new Error('Rubrica sem nota.');
  const remixCopia = copiaDoOriginal(item.legenda, item.remixBase);
  travaRemix(remixCopia, item.reescritas);
  const campos = { nota, problemasRubrica: [...(r.dados.problemas ?? []), ...(remixCopia ? ['Remix: a legenda repete a do original; escreva frases novas.'] : [])] };
  return decidirRubrica(nota, item.reescritas, await notaDasFerias(item)) === 'reescrever' || remixCopia
    ? { campos: { ...campos, reescritas: item.reescritas + 1 }, voltarPara: 'roteiro' }
    : { campos };
};

/** Pasta temporária com a logo em arquivo (null sem logo), apagada no fim. */
async function comLogo<T>(logo: { bytes: Buffer } | null, fn: (arquivo?: string) => Promise<T>): Promise<T> {
  if (!logo) return fn();
  const dir = await mkdtemp(join(tmpdir(), 'logo-'));
  try {
    return await fn(await logoEmArquivo(logo.bytes, dir));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Prompt e referências (logo, print) da imagem do post: o mesmo pedido no modo normal e no lote. Com o carimbo na capa, a IA não desenha a logo. */
export async function pedidoImagem(item: Item, perfil: Perfil): Promise<{ prompt: string; anexos: { bytes: Buffer; mime: string }[] }> {
  const idPrint = primeiroPrint(item);
  const [ref, galeria] = await Promise.all([perfil.logoEm.includes('capa') ? null : logoPara(perfil, 'iaCapa'), idPrint ? lerPrints() : []]);
  const p = galeria.find((x) => x.id === idPrint);
  const print = p ? { bytes: await baixarArquivo(p.chave), mime: 'image/jpeg' } : null;
  return { prompt: promptImagem(item.promptImagem ?? item.roteiro, perfil, !!ref, !!print), anexos: [ref, print].filter((x): x is { bytes: Buffer; mime: string } => !!x) };
}

/** Foto com o título e a logo, no R2. Devolve o arquivo da capa. */
async function gravarImagem(item: Pick<Item, 'id' | 'formato' | 'capa'>, perfil: Perfil, bytes: Buffer): Promise<Arquivo> {
  const chave = `imagens/${item.id}/capa.jpg`;
  const texto = item.capa ? { ...item.capa, arraste: item.formato === 'carrossel' } : null;
  await enviarArquivo(chave, await comLogo(await logoPara(perfil, 'capa'), (logo) => montarArte({ modo: 'cheia', foto: bytes, texto, cores: perfil, logo })), 'image/jpeg');
  return { chave, mime: 'image/jpeg', tipo: 'imagem' };
}

/** Prompt da foto da lâmina `n`: o mesmo pedido no modo normal e no lote. */
export const pedidoFoto = (item: Item, perfil: Perfil, n: number) => promptFoto(laminasDoItem(item)[n]!, item.promptImagem ?? '', item.visual ?? 'cheia', perfil);

/** Foto da lâmina `n` sem texto, no R2. Devolve a chave. */
async function gravarFoto(item: Pick<Item, 'id'>, n: number, bytes: Buffer): Promise<string> {
  const chave = `imagens/${item.id}/foto-${n + 1}.jpg`;
  await enviarArquivo(chave, await paraJpeg(bytes), 'image/jpeg');
  return chave;
}

/** Gravações com FFmpeg + R2, também usadas pelo lote; os testes trocam por falsas. */
export const gravar = { imagem: gravarImagem, foto: gravarFoto };

const imagem: Executor = async ({ item, perfil }) => {
  // Modo econômico: a imagem já voltou do lote; ou espera o job noturno (fora da seleção, sem travar a fila).
  if (item.loteEstado === 'pronto') return { campos: { loteEstado: null } };
  if (esperaLote(item, await lerAutonomia(), new Date())) {
    if (!item.loteEstado) await atualizar(item.id, { loteEstado: 'esperando' });
    return 'aguardar';
  }
  const { prompt, anexos } = await pedidoImagem(item, perfil);
  const r = exigir(await gerarImagem(prompt, anexos));
  await registrarCusto(item.id, 'imagem_2k', MODELOS.imagem, r.uso);
  return { campos: { arquivos: [await gravar.imagem(item, perfil, r.bytes)], loteEstado: null } };
};

/** Uma foto por rodada, gravada logo depois de paga: não segura as outras tarefas e a repetição só gera o que falta. */
const laminas: Executor = async ({ item, perfil }) => {
  const lista = laminasDoItem(item);
  const ids = item.printsTopicos ?? [];
  const galeria = ids.some(Boolean) ? await lerPrints() : [];
  // Print apagado da galeria depois do roteiro: a lâmina ganha foto.
  const printsTopicos = lista.map((_, n) => (galeria.some((p) => p.id === ids[n]) ? ids[n]! : ''));
  const [falta] = fotosFaltando({ ...item, printsTopicos });
  if (falta !== undefined) {
    const r = exigir(await gerarImagem(pedidoFoto(item, perfil, falta), [], '4:5', '1K'));
    await registrarCusto(item.id, 'imagem_1k', MODELOS.imagem, r.uso);
    const chave = await gravar.foto(item, falta, r.bytes);
    await atualizar(item.id, { fotos: lista.map((_, n) => (n === falta ? chave : (item.fotos?.[n] ?? ''))) });
    return 'aguardar';
  }
  const capa = item.arquivos.filter((a) => a.chave.endsWith('/capa.jpg'));
  const novas: Arquivo[] = [];
  const dir = await mkdtemp(join(tmpdir(), 'prints-'));
  try {
    await comLogo(await logoPara(perfil, 'laminas'), async (logo) => {
      for (const [n, l] of lista.entries()) {
        const chave = `imagens/${item.id}/lamina-${n + 1}.jpg`;
        const print = printsTopicos[n] ? await printEmArquivo(printsTopicos[n], galeria, dir) : null;
        const foto = print ?? (await baixarArquivo(item.fotos![n]!));
        await enviarArquivo(chave, await montarArte({ modo: print ? 'print' : (item.visual ?? 'cheia'), foto, texto: { ...l, numero: n + 1 }, cores: perfil, logo }), 'image/jpeg');
        novas.push({ chave, mime: 'image/jpeg', tipo: 'imagem' });
      }
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  return { campos: { arquivos: [...capa, ...novas] } };
};

const EXECUTORES: Partial<Record<Etapa, Executor>> = { roteiro, rubrica, imagem, laminas, ...ETAPAS_VIDEO };

const SETE_DIAS = 7 * 86_400;

/** Mensagem de "pronto" no WhatsApp: com duas versões, o começo de cada uma e como escolher. */
export function mensagemPronto(item: Item, link: string): string {
  const cab = `Item ${item.id} pronto (${item.formato}${item.nota !== null ? `, nota ${item.nota}` : ''})`;
  if (!item.versoes?.length) return `${cab}: ${item.legenda.slice(0, 200)}\n${link}\nResponda A ${item.id} para aprovar ou R ${item.id} motivo`;
  const linhas = item.versoes.map((v) => `${v.letra}${item.versaoEscolhida?.letra === v.letra ? ' (em uso)' : ''} · ${v.angulo} · nota ${v.nota ?? '—'}: ${v.legenda.split('\n').slice(0, 2).join(' ').slice(0, 160)}`);
  return `${cab}\n${linhas.join('\n')}\n${link}\nResponda A ${item.id} A ou A ${item.id} B para aprovar com essa versão, ou R ${item.id} motivo`;
}

/**
 * Férias no modo B: aprova sozinho com a nota das férias e publica na hora da vaga; abaixo dela (depois das reescritas),
 * DESCARTADO com aviso. Devolve true se tratou o item.
 */
export async function concluirFerias(final: Item): Promise<boolean> {
  const f = final.ferias ? await lerFerias() : null;
  if (!f?.ativo || f.id !== final.ferias || f.modo !== 'B') return false;
  const cfg = await lerAutonomia();
  if ((final.nota ?? 0) < f.notaMinima) {
    await atualizar(final.id, { status: 'DESCARTADO' });
    await registrarAcaoAuto(cfg, { tipo: 'feriasDescarte', alvo: `itens/${final.id}`, regra: `ferias.notaMinima ${f.notaMinima}`, detalhe: `nota ${final.nota ?? '—'} abaixo de ${f.notaMinima} depois de ${final.reescritas} reescrita(s); a reserva voltou`, nota: final.nota });
    await notificar(db(), { tipo: 'esperando', titulo: `#${final.id} descartado nas férias`, texto: `Nota ${final.nota ?? '—'} abaixo da mínima das férias (${f.notaMinima}).`, link: `/aprovacoes?item=${final.id}`, chave: `ferias_descarte_${final.id}` });
    return true;
  }
  // Duas versões sem escolha: a IA escolhe a de maior nota (num Reel com a outra narrada, renarra e volta aqui).
  if (final.versoes?.length && !final.versaoEscolhida) {
    const esc = await escolherVersao(db(), final.codigo, melhorVersao(final.versoes).letra, 'ia', (await lerOrcamento()).teto);
    if (esc.ok && esc.renarrar) return true;
  }
  const quando = final.feriasQuando && Date.parse(final.feriasQuando) > Date.now() ? final.feriasQuando : null;
  const d = await decidirItem(db(), final.codigo, 'aprovar', '', 'férias', 'auto', quando ? 'data' : 'agora', quando);
  if (!d.aceita) return false;
  await registrarAcaoAuto(cfg, { tipo: 'aprovacao', alvo: `itens/${final.id}`, regra: `ferias.notaMinima ${f.notaMinima}`, detalhe: `férias (modo B): nota ${final.nota} ≥ ${f.notaMinima}; ${quando ? `publica na vaga ${quando}` : 'publicando agora'}`, nota: final.nota });
  return true;
}

async function concluir(item: Item, campos: Partial<Item>): Promise<void> {
  const final = { ...item, ...campos, renarrar: false };
  await atualizar(item.id, { ...campos, renarrar: false, status: 'PENDENTE_APROVACAO', etapa: null, tentativas: 0, erro: null });
  await liberarReserva(item.id);
  if (await concluirFerias(final)) return;
  const [cfg, perfil] = await Promise.all([lerAutonomia(), lerPerfil()]);
  const auto = await aprovarSozinho(db(), final, cfg, perfil.filasPausadas);
  if (auto.ok) {
    await avisar(auto.texto);
    return;
  }
  const principal = final.arquivos.find((a) => a.tipo === 'video') ?? final.arquivos[0];
  const link = principal ? await linkPublico(principal.chave, SETE_DIAS) : '(sem arquivo)';
  const nota = final.nota !== null ? `Nota ${String(final.nota).replace('.', ',')} · ` : '';
  const escolha = final.versoes?.length && !final.versaoEscolhida ? 'Escolha a versão · ' : '';
  await notificar(db(), { tipo: 'esperando', titulo: `#${item.id} esperando você`, texto: `${escolha}${nota}${item.formato} · ${final.legenda.split('\n')[0]!.slice(0, 120)}`, link: `/aprovacoes?item=${item.id}`, chave: `esperando_item_${item.id}_${Date.now()}` });
  await avisar(mensagemPronto(final, link));
}

async function executar(item: Item, perfil: Perfil): Promise<string> {
  const etapa = item.etapa as Etapa;
  try {
    const fn = EXECUTORES[etapa];
    if (!fn) throw new Error(`Etapa ${etapa} sem executor.`);
    const r = await fn({ item, perfil });
    if (r === 'aguardar') {
      await atualizar(item.id, {});
      return `item ${item.id}: aguardando ${etapa}`;
    }
    if (r.voltarPara) {
      await atualizar(item.id, { tentativas: 0, erro: null, ...r.campos, etapa: r.voltarPara });
      return `item ${item.id}: ${etapa} → ${r.voltarPara}`;
    }
    const prox = proximaEtapa(item.formato, etapa, !!item.renarrar);
    if (prox === 'pronto') {
      await concluir(item, r.campos);
      return `item ${item.id}: pronto`;
    }
    await atualizar(item.id, { ...r.campos, etapa: prox, tentativas: 0, erro: null });
    return `item ${item.id}: ${etapa} → ${prox}`;
  } catch (e) {
    const erro = String(e instanceof Error ? e.message : e).slice(0, 500);
    const tentativas = item.tentativas + 1;
    if (tentativas >= MAX_TENTATIVAS) {
      await atualizar(item.id, { status: 'ERRO', erro, tentativas });
      await liberarReserva(item.id);
      await alertar(`Item ${item.id} parou na etapa ${etapa} depois de ${tentativas} tentativas: ${erro}`, item.id);
      return `item ${item.id}: ERRO em ${etapa}`;
    }
    await atualizar(item.id, { erro, tentativas });
    return `item ${item.id}: falha ${tentativas}/${MAX_TENTATIVAS} em ${etapa}: ${erro}`;
  }
}

const maisAntigo = (itens: Item[]) => itens.sort((a, b) => a.atualizadoEm.localeCompare(b.atualizadoEm))[0];

/** Começa um RASCUNHO/REFAZER que já se sabe que cabe no orçamento (a reserva confere de novo, na transação). */
async function comecar(item: Item, perfil: Perfil): Promise<string> {
  const r = await reservarItem(item.id);
  if (!r.ok) return `item ${item.id}: sem orçamento (${r.motivo})`;
  const campos: Partial<Item> = {
    status: 'GERANDO',
    etapa: 'roteiro',
    tentativas: 0,
    reescritas: 0,
    erro: null,
    nota: null,
    problemasRubrica: [],
    arquivos: [],
    fotos: [],
    omniId: null,
    omniPedidos: 0,
    capaEstado: null,
    duracaoAlvo: DURACAO_ALVO[item.formato],
    versoes: [],
    versaoEscolhida: null,
    versaoNarrada: null,
    renarrar: false,
    aprovadoPor: null,
    loteEstado: null,
    loteJob: null,
  };
  await atualizar(item.id, campos);
  return executar({ ...item, ...campos } as Item, perfil);
}

export async function pipeline(): Promise<string> {
  // Uma consulta por rodada (cota de leituras do Firestore). shortcut: limite de 50; com mais itens em espera, aumentar.
  const ativos = (await col().where('status', 'in', ['GERANDO', 'RASCUNHO', 'REFAZER']).limit(50).get()).docs.map((d) => ({ ...(d.data() as Item), id: d.id }));
  if (!ativos.length) return 'nada a fazer';
  const perfil = await lerPerfil();
  const gerando = maisAntigo(ativos.filter((i) => i.status === 'GERANDO' && !parado(i)));
  if (gerando) return executar(gerando, perfil);
  // Itens GERANDO parados no lote não entram: só RASCUNHO e REFAZER começam.
  const fila = ativos.filter((i) => i.status !== 'GERANDO' && !perfil.filasPausadas.includes(i.fila));
  if (!fila.length) return 'nada a fazer (filas pausadas)';
  // A pausa por orçamento é recalculada a cada rodada: teto maior ou reserva devolvida destravam na hora.
  const { mes, cfg } = await lerMesEOrcamento();
  const { proximo, pausadas } = escolherCandidato(fila, mes, cfg.teto);
  await registrarPausas(mes, cfg, pausadas);
  return proximo ? comecar(proximo, perfil) : `sem orçamento: ${pausadas.join(', ')} pausada(s)`;
}
