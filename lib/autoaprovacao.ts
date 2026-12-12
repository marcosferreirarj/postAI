/**
 * Aprovação automática (piloto) e veto. Recebe o banco: roda no processador (item pronto) e no painel (escolha de
 * versão). A regra é `podeAprovarSozinho`; aqui ficam a ação (agendar/publicar, limite diário, janela de veto) e os
 * registros (`aprovacoes` com canal 'auto', `acoesAuto`, `aprovadoPor`, notificação).
 */
import type { Firestore } from 'firebase-admin/firestore';
import { podeAprovarSozinho, type Autonomia } from './autonomia.ts';
import { decidirItem, voltarParaFila } from './aprovacao.ts';
import type { ModoAprovacao } from './fluxo.ts';
import { diaSp, notificar } from './notificacoes.ts';
import type { Fila, Item } from './tipos.ts';

const nf = (n: number) => String(n).replace('.', ',');
const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** Publicados, publicando e agendados para hoje (dia de São Paulo) na fila: o que conta no limite diário. */
export async function usadosHoje(db: Firestore, fila: Fila, agora: Date): Promise<number> {
  const hoje = diaSp(agora);
  const desde = new Date(agora.getTime() - 36 * 3_600_000).toISOString();
  const [pub, fila2] = await Promise.all([db.collection('itens').where('publicadoEm', '>=', desde).get(), db.collection('itens').where('status', 'in', ['APROVADO', 'AGENDADO']).get()]);
  const publicados = pub.docs.filter((d) => d.get('fila') === fila && d.get('status') === 'PUBLICADO' && diaSp(new Date(String(d.get('publicadoEm')))) === hoje).length;
  const saindo = fila2.docs.filter((d) => d.get('fila') === fila && (d.get('status') === 'APROVADO' || (d.get('agendadoPara') && diaSp(new Date(String(d.get('agendadoPara')))) === hoje))).length;
  return publicados + saindo;
}

export type ResultadoAuto = { ok: true; texto: string; acaoId: string } | { ok: false; motivo: string };

export async function aprovarSozinho(db: Firestore, item: Item, cfg: Autonomia, filasPausadas: string[] = [], agora = new Date()): Promise<ResultadoAuto> {
  const dec = podeAprovarSozinho(item, cfg, filasPausadas);
  if (!dec.ok) return dec;
  let modo: ModoAprovacao = 'proximo';
  let em: string | null = null;
  let excedeu = false;
  if (dec.acao === 'publicar') {
    excedeu = (await usadosHoje(db, item.fila, agora)) >= cfg.aprovacaoAuto.limiteDiario[item.fila];
    if (!excedeu && cfg.aprovacaoAuto.janelaVetoH > 0) {
      modo = 'data';
      em = new Date(agora.getTime() + cfg.aprovacaoAuto.janelaVetoH * 3_600_000).toISOString();
    } else if (!excedeu) modo = 'agora';
  }
  // shortcut: com "agendar", a janela de veto é o tempo até a vaga (o veto vale até publicar); não empurra a vaga.
  const d = await decidirItem(db, item.codigo, 'aprovar', '', 'piloto automático', 'auto', modo, em);
  if (!d.aceita) return { ok: false, motivo: d.erro ?? 'o item não estava mais esperando aprovação' };
  const destino = d.status === 'APROVADO' ? 'publicando agora' : d.agendadoPara ? `publica ${quando(d.agendadoPara)}` : 'agendado sem data (sem vaga livre na agenda)';
  const detalhe = `nota ${nf(dec.nota)} ≥ ${nf(cfg.aprovacaoAuto[item.fila].notaMinima)}; ${excedeu ? 'limite do dia atingido, foi para a próxima vaga; ' : ''}${destino}`;
  const acao = db.collection('acoesAuto').doc();
  await acao.set({ tipo: 'aprovacao', alvo: `itens/${item.id}`, regra: `aprovacaoAuto.${item.fila}`, detalhe, nota: dec.nota, preset: cfg.preset, versaoConfig: cfg.versao, em: agora.toISOString(), desfazivel: true, desfeitaEm: null, desfeitaPor: null });
  await db.collection('itens').doc(item.id).update({ aprovadoPor: { regra: dec.regra, nota: dec.nota, versaoConfig: cfg.versao, acaoAutoId: acao.id } });
  const texto = `#${item.id} aprovado pela regra ${dec.regra} (${detalhe}).${d.status === 'APROVADO' ? '' : ` Para vetar: V ${item.id}`}`;
  await notificar(db, { tipo: 'auto', titulo: `#${item.id} aprovado pela regra ${dec.regra}`, texto: detalhe, link: `/aprovacoes?item=${item.id}`, chave: `auto_${acao.id}` }, agora);
  if (!d.agendadoPara && d.status === 'AGENDADO') await notificar(db, { tipo: 'esperando', titulo: `#${item.id} aprovado sem data`, texto: 'Não há vaga livre na agenda: escolha a data no Calendário.', link: '/calendario', chave: `sem_vaga_${item.id}_${acao.id}` }, agora);
  return { ok: true, texto, acaoId: acao.id };
}

/**
 * Veta (ou desfaz) uma aprovação automática: o item volta para a fila e a ação fica marcada como desfeita.
 * Devolve o vídeo do YouTube a apagar, como `voltarParaFila`.
 */
export async function vetar(db: Firestore, codigo: number, por: string): Promise<{ ok: true; ytVideoId: string | null; tkEntregue: boolean } | { ok: false; erro: string }> {
  const item = await db.collection('itens').doc(String(codigo)).get();
  const acaoId = (item.get('aprovadoPor') as Item['aprovadoPor'])?.acaoAutoId;
  if (!item.exists || !acaoId) return { ok: false, erro: `O item ${codigo} não foi aprovado pelo piloto automático.` };
  const r = await voltarParaFila(db, codigo);
  if (!r.ok) return r;
  const em = new Date().toISOString();
  await db.collection('itens').doc(String(codigo)).update({ aprovadoPor: null });
  await db.collection('acoesAuto').doc(acaoId).update({ desfeitaEm: em, desfeitaPor: por });
  await db.collection('aprovacoes').doc().create({ item: codigo, canal: 'auto', acao: 'vetar', comentario: '', origem: por, aceita: true, em });
  return r;
}
