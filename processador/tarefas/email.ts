/**
 * E-mail das notificações pela Resend (a cada 5 min). Trava em `emails/{chave}` antes de enviar; a mesma chave vai no
 * `Idempotency-Key`, então cair entre o envio e a gravação não duplica. Também cria o resumo semanal na hora marcada.
 */
import { PAINEL_URL_PADRAO, enviarResend, montarEmail, montarResumo, type DadosResumo } from '../../lib/emails.ts';
import { diaSp, normalizarConfig, horaDoResumo, notificar, planejarEnvio, semanaIso, type ConfigNotificacoes, type Envio, type Notificacao } from '../../lib/notificacoes.ts';
import type { Item } from '../../lib/tipos.ts';
import { agoraIso, db } from '../firestore.ts';

const MAX_TENTATIVAS = 3;
let avisouSemChave = '';
let resumoFeito = '';

async function lerConfig(): Promise<ConfigNotificacoes> {
  return normalizarConfig((await db().doc('config/notificacoes').get()).data());
}

/** Números da semana que terminou agora (7 dias), para o resumo. */
export async function dadosDaSemana(agora: Date): Promise<DadosResumo> {
  const ini = new Date(agora.getTime() - 7 * 86_400_000).toISOString();
  const fim = new Date(agora.getTime() + 7 * 86_400_000).toISOString();
  const [pub, custos, agendados, acoes, exps] = await Promise.all([
    db().collection('itens').where('publicadoEm', '>=', ini).get(),
    db().collection('custos').where('em', '>=', ini).get(),
    db().collection('itens').where('status', '==', 'AGENDADO').get(),
    db().collection('acoesAuto').where('em', '>=', ini).get(),
    db().collection('experimentos').where('estado', '==', 'rodando').get(),
  ]);
  const publicados = pub.docs.map((d) => d.data() as Item).filter((i) => i.status === 'PUBLICADO');
  const soma = (m: string) => publicados.reduce((s, i) => s + (i.metricas?.[m] ?? 0), 0);
  return {
    semana: semanaIso(agora),
    publicados: publicados.length,
    alcance: soma('reach'),
    salvamentos: soma('saved'),
    custo: custos.docs.reduce((s, d) => s + Number(d.get('custo') ?? 0), 0),
    agendados: agendados.docs.filter((d) => !d.get('agendadoPara') || String(d.get('agendadoPara')) <= fim).length,
    acoesAuto: acoes.size,
    experimentos: exps.docs.map((d) => `${d.get('variavel')} (${d.get('A')} × ${d.get('B')})`),
  };
}

async function marcar(ids: string[], email: Notificacao['email']): Promise<void> {
  const b = db().batch();
  for (const id of ids) b.update(db().collection('notificacoes').doc(id), { email });
  await b.commit();
}

async function enviarUm(envio: Envio, notifs: Map<string, Notificacao>, cfg: ConfigNotificacoes, chaveApi: string, de: string, agora: Date): Promise<string> {
  const ns = envio.ids.map((id) => notifs.get(id)!);
  const { assunto, html, texto } = montarEmail(ns, process.env.PAINEL_URL || PAINEL_URL_PADRAO);
  const ref = db().doc(`emails/${envio.chave}`);
  const trava = await db().runTransaction(async (t) => {
    const d = (await t.get(ref)).data() as { estado?: string; tentativas?: number; resendId?: string | null } | undefined;
    if (d?.estado === 'enviado' || d?.estado === 'falhou') return { ja: d.estado, resendId: d.resendId ?? null, tentativas: d.tentativas ?? 0 };
    const tentativas = (d?.tentativas ?? 0) + 1;
    t.set(ref, { tipo: envio.tipo, notificacoes: envio.ids, assunto, estado: 'enviando', tentativas, dia: diaSp(agora), em: agoraIso() }, { merge: true });
    return { ja: null, resendId: null, tentativas };
  });
  if (trava.ja === 'enviado') {
    await marcar(envio.ids, { estado: 'enviado', envioId: trava.resendId });
    return `${envio.chave} já enviado`;
  }
  if (trava.ja === 'falhou') {
    await marcar(envio.ids, { estado: 'falhou', envioId: null });
    return `${envio.chave} falhou antes`;
  }
  const r = await enviarResend({ chaveApi, de, para: cfg.email, assunto, html, texto, chave: envio.chave });
  if (r.ok) {
    await ref.set({ estado: 'enviado', resendId: r.id }, { merge: true });
    await marcar(envio.ids, { estado: 'enviado', envioId: r.id });
    return `${envio.chave} enviado`;
  }
  const desiste = !r.temporario || trava.tentativas >= MAX_TENTATIVAS;
  await ref.set({ estado: desiste ? 'falhou' : 'erro', erro: r.erro }, { merge: true });
  if (!desiste) return `${envio.chave} erro temporário (${r.erro}); tenta de novo`;
  await marcar(envio.ids, { estado: 'falhou', envioId: null });
  await notificar(db(), { tipo: 'sistema', titulo: 'E-mail não enviado', texto: `${assunto}: ${r.erro}`, link: '/configuracoes?aba=email', chave: `sistema_email_falhou_${envio.chave}` });
  return `${envio.chave} falhou: ${r.erro}`;
}

export async function email(agora = new Date()): Promise<string> {
  const chaveApi = process.env.RESEND_API_KEY ?? '';
  const de = process.env.RESEND_FROM || 'postAI <onboarding@resend.dev>';
  const dia = diaSp(agora);
  if (!chaveApi) {
    if (avisouSemChave !== dia) {
      await notificar(db(), { tipo: 'sistema', titulo: 'E-mail não enviado: RESEND_API_KEY ausente', texto: 'As notificações continuam no sino do painel. Para receber por e-mail, configure a chave da Resend no processador.', link: '/configuracoes?aba=email', chave: `sistema_resend_${dia}` }, agora);
      avisouSemChave = dia;
    }
    return 'sem RESEND_API_KEY';
  }
  const cfg = await lerConfig();
  const semana = semanaIso(agora);
  if (resumoFeito !== semana && cfg.eventos.resumo && horaDoResumo(cfg, agora)) {
    const { assunto, html, texto } = montarResumo(await dadosDaSemana(agora), process.env.PAINEL_URL || PAINEL_URL_PADRAO);
    await notificar(db(), { tipo: 'resumo', titulo: assunto, texto, link: '/resultados', chave: `resumo_${semana}`, html }, agora);
    resumoFeito = semana;
  }
  const snap = await db().collection('notificacoes').where('email.estado', '==', 'pendente').limit(100).get();
  if (snap.empty) return 'nada a enviar';
  if (!cfg.email) await notificar(db(), { tipo: 'sistema', titulo: 'Defina o e-mail que recebe as notificações', texto: 'Sem destinatário, os avisos ficam só no sino.', link: '/configuracoes?aba=email', chave: `sistema_sem_destinatario_${dia}` }, agora);
  const notifs = new Map(snap.docs.map((d) => [d.id, { ...(d.data() as Notificacao), id: d.id }]));
  const hoje = await db().collection('emails').where('dia', '==', dia).get();
  const grupos = hoje.docs.filter((d) => d.get('tipo') === 'esperando' && d.get('estado') === 'enviado').length;
  const { envios, descartar } = planejarEnvio([...notifs.values()], cfg, grupos, agora);
  if (descartar.length) await marcar(descartar, { estado: 'nao', envioId: null });
  const feitos: string[] = [];
  for (const e of envios) feitos.push(await enviarUm(e, notifs, cfg, chaveApi, de, agora));
  return `${notifs.size} pendente(s); ${descartar.length} fora do e-mail; ${feitos.join('; ') || 'esperando a janela'}`;
}
