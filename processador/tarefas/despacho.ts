/**
 * A agenda marca a hora de PUBLICAR: a vaga vira item RASCUNHO 6 h antes (uma vez por vaga). Aprovado, ele ocupa o
 * próximo horário livre. Vaga que não cabe no orçamento é pulada (e avisada): não vira rascunho para gerar no mês seguinte.
 */
import { ANTECEDENCIA_MIN, janelaDespacho, vagasNaJanela } from '../../lib/agenda.ts';
import { ESTIMATIVA_POR_FORMATO, competencia, reais, reservar } from '../../lib/orcamento.ts';
import { campeoes, itemRemix, podeRemixar } from '../../lib/remix.ts';
import { prazoLote } from '../../lib/lote.ts';
import { feriasTerminaram, vagasDaLista } from '../../lib/ferias.ts';
import { escolherVariante, formatoDoExperimento, noItem, type Experimento } from '../../lib/experimentos.ts';
import { dataSp } from '../../lib/agenda.ts';
import { ocuparVaga } from '../../lib/limites.ts';
import { briefingDoItem, temaDaVez, tirarDaPauta } from '../../lib/pauta.ts';
import { itemNovo, type Agenda, type Fila, type IdeiaPauta, type Item, type Tema } from '../../lib/tipos.ts';
import { alertar } from '../alerta.ts';
import { lerAutonomia, registrarAcaoAuto } from '../autonomia.ts';
import { conferirAlertas, lerMesEOrcamento } from '../custos.ts';
import { experimentoRodando } from '../experimentos.ts';
import { encerrarFerias, lerFerias } from '../ferias.ts';
import { agoraIso, db } from '../firestore.ts';
import { lerPerfil } from '../perfil.ts';

/**
 * `pre` (modo econômico, na hora do lote): cria já os RASCUNHO das vagas de posts das próximas 30 h, com `lotePrazo`,
 * para a imagem ir no lote noturno. O despacho normal pula essas vagas depois (`despachos/{chave}` já existe).
 */
export async function despacho(agora = new Date(), pre?: { margemH: number }): Promise<string> {
  const banco = db();
  const agendas = (await banco.collection('agendas').get()).docs.map((d) => ({ ...(d.data() as Agenda), id: d.id }));
  const { filasPausadas } = await lerPerfil();
  // Olha desde a última janela: laço ocupado (render, publicação) ou processador parado não perde vaga.
  const marcaJanela = banco.doc('sistema/despacho');
  const estado = await marcaJanela.get();
  const janela = janelaDespacho((estado.get('ultimaJanela') as string | undefined) ?? null, agora);
  // Vagas desde o último remix: na `aCada`-ésima, um campeão elegível ocupa a vaga no lugar do tema.
  let desdeRemix = Number(estado.get('desdeRemix') ?? 0);
  // Férias: no período, as agendas param (e as filas pausadas não valem); no modo B, as vagas das férias geram os itens.
  let ferias = await lerFerias();
  const fimFerias = ferias && feriasTerminaram(ferias, agora) ? await encerrarFerias(ferias, agora) : '';
  if (fimFerias) ferias = null;
  const emFerias = !!ferias?.ativo && dataSp(agora) >= ferias.inicio;
  const deAgenda = emFerias
    ? []
    : (pre ? vagasNaJanela(agendas, new Date(agora.getTime() + 30 * 3_600_000), 24 * 60).filter((v) => v.fila === 'post') : vagasNaJanela(agendas, new Date(agora.getTime() + ANTECEDENCIA_MIN * 60_000), janela)).filter(
        (v) => !filasPausadas.includes(v.fila),
      );
  const vagas: { fila: Fila; chave: string; quando: string; ferias?: string }[] = [
    ...deAgenda,
    ...(ferias?.ativo && ferias.modo === 'B' && !pre ? vagasDaLista(ferias.vagas, new Date(agora.getTime() + ANTECEDENCIA_MIN * 60_000), janela).map((v) => ({ ...v, ferias: ferias!.id })) : []),
  ];
  const experimento: Experimento | null = await experimentoRodando();
  await conferirAlertas();
  const [{ mes, cfg }, auto] = await Promise.all([lerMesEOrcamento(agora), lerAutonomia()]);
  const sublimite = auto.respostas.sublimiteMes;
  const criados: number[] = [];
  const pulados: string[] = [];
  const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
  let base: Item[] | null = null;
  /** Campeão elegível da fila (sorteado entre os elegíveis), ou null. Lê os publicados só quando é a vez do remix. */
  const campeaoDa = async (fila: Fila): Promise<Item | null> => {
    base ??= (await banco.collection('itens').where('publicadoEm', '>=', new Date(agora.getTime() - 90 * 86_400_000).toISOString()).get()).docs.map((d) => ({ ...(d.data() as Item), id: d.id }));
    const elegiveis: Item[] = [];
    for (const c of campeoes(base, auto.remix, agora).campeoes.filter((c) => c.item.fila === fila)) {
      const remixes = (await banco.collection('itens').where('remixDe', '==', c.item.id).get()).docs.map((d) => d.data() as Item);
      if (podeRemixar(remixes, auto.remix.intervaloMinDias, agora).ok) elegiveis.push(c.item);
    }
    return elegiveis[Math.floor(Math.random() * elegiveis.length)] ?? null;
  };
  for (const vaga of vagas) {
    // Remix e férias ficam fora de experimento; férias não viram remix.
    const original = !vaga.ferias && auto.remix.ligado && desdeRemix + 1 >= auto.remix.aCada ? await campeaoDa(vaga.fila) : null;
    const exp = !vaga.ferias && !original && experimento?.fila === vaga.fila ? experimento : null;
    const temas = original ? [] : (await banco.collection('temas').where('fila', '==', vaga.fila).where('ativo', '==', true).get()).docs.map((d) => ({ ...(d.data() as Tema), id: d.id }));
    const tema = temaDaVez(temas);
    if (!tema && !original) {
      await alertar(`A vaga de ${vaga.fila} das ${hora(vaga.quando)} precisa de um tema ativo nessa fila.`);
      continue;
    }
    // Conta as vagas já criadas nesta rodada como reservadas (o pipeline reserva de verdade ao começar).
    const r = reservar(mes, ESTIMATIVA_POR_FORMATO[original?.formato ?? tema!.formatoPadrao], cfg.teto, sublimite);
    if (!r.ok) {
      pulados.push(`${vaga.fila} das ${hora(vaga.quando)}`);
      continue;
    }
    mes.reservado = r.mes.reservado;
    const r2 = await banco.runTransaction(async (t) => {
      const marca = banco.doc(`despachos/${vaga.chave}`);
      if ((await t.get(marca)).exists) return null;
      const contador = banco.doc('sistema/contadores');
      const n = (((await t.get(contador)).get('item') as number | undefined) ?? 0) + 1;
      // Experimento: a variante com menos itens vai primeiro (contagem na mesma transação).
      const expRef = exp ? banco.collection('experimentos').doc(exp.id) : null;
      const contagem = expRef ? ((await t.get(expRef)).get('contagem') as Experimento['contagem'] | undefined) ?? { A: 0, B: 0 } : null;
      const marcaExp = exp && contagem ? noItem(exp, escolherVariante(contagem)) : null;
      // Pauta: a primeira ideia sai na mesma transação que cria o item (duas vagas nunca pegam a mesma).
      const temaRef = original ? null : banco.collection('temas').doc(tema!.id);
      const tirada = temaRef ? tirarDaPauta((await t.get(temaRef)).get('pauta') as IdeiaPauta[] | undefined) : null;
      const ideia = tirada?.ideia ?? null;
      const doPlano = await ocuparVaga(banco, t, vaga.fila, 1, agora);
      if (!doPlano.ok) return { plano: doPlano.erro };
      doPlano.gravar();
      const item = original
        ? itemRemix(original, { codigo: n, origem: 'agenda', instante: agoraIso() })
        : itemNovo({ codigo: n, fila: vaga.fila, formato: formatoDoExperimento(marcaExp, tema!.formatoPadrao), status: 'RASCUNHO', origem: 'agenda', instante: agoraIso(), temaId: tema!.id, tema: tema!.tema, ideia: ideia?.titulo, briefing: briefingDoItem(tema!.briefing, ideia?.descricao), destinos: tema!.destinos, prints: tema!.prints });
      if (expRef && contagem && marcaExp) t.update(expRef, { contagem: marcaExp.variante ? { ...contagem, [marcaExp.variante]: contagem[marcaExp.variante] + 1 } : contagem, ultimoItemEm: agoraIso() });
      t.create(marca, { item: n, em: agoraIso() });
      t.set(contador, { item: n }, { merge: true });
      t.set(banco.collection('itens').doc(String(n)), {
        ...item,
        ...doPlano.campos,
        chaveIdempotencia: vaga.chave,
        ...(pre ? { lotePrazo: prazoLote(vaga.quando, pre.margemH) } : {}),
        ...(marcaExp ? { experimento: marcaExp } : {}),
        ...(vaga.ferias ? { ferias: vaga.ferias, feriasQuando: vaga.quando } : {}),
      });
      if (temaRef) t.update(temaRef, { usadoEm: agoraIso(), ...(ideia ? { pauta: tirada!.resto } : {}) });
      return { n, acabou: !!tirada?.acabou };
    });
    if (!r2) continue;
    if ('plano' in r2) {
      mes.reservado = Math.max(0, mes.reservado - ESTIMATIVA_POR_FORMATO[original?.formato ?? tema!.formatoPadrao]);
      await alertar(`A agenda de ${vaga.fila === 'post' ? 'posts' : 'Reels'} parou: ${r2.plano}`, undefined, { link: '/uso', chave: `limite_plano_${vaga.fila}_${competencia(agora)}` });
      continue;
    }
    const codigo = r2.n;
    criados.push(codigo);
    // Só na transição (a última ideia saiu): tema que nunca teve pauta não avisa.
    if (r2.acabou) await alertar(`A pauta do tema "${tema!.tema}" acabou: as próximas vagas dele saem no modo livre até você gerar mais ideias.`, undefined, { link: `/ideias/${tema!.id}`, chave: `pauta_${tema!.id}_${codigo}` });
    if (original) {
      desdeRemix = 0;
      await registrarAcaoAuto(auto, { tipo: 'remix', alvo: `itens/${codigo}`, regra: `remix.aCada ${auto.remix.aCada}`, detalhe: `vaga de ${vaga.fila} das ${hora(vaga.quando)} virou remix do #${original.codigo} (${auto.remix.criterio})` });
    } else desdeRemix++;
  }
  if (pulados.length) {
    await alertar(`Vaga(s) da agenda pulada(s), sem orçamento: ${pulados.join('; ')} (R$ ${reais(mes.real + mes.reservado)} comprometidos de R$ ${reais(cfg.teto)}).`, undefined, { tipo: 'orcamento', link: '/custos' });
  }
  await marcaJanela.set(pre ? { desdeRemix } : { ultimaJanela: agora.toISOString(), desdeRemix }, { merge: true });
  return `${fimFerias ? `${fimFerias}; ` : ''}${vagas.length} vaga(s), ${criados.length} item(ns) criados ${criados.join(',')}${pulados.length ? `; ${pulados.length} pulada(s) sem orçamento` : ''}`;
}
