/**
 * E-mails pela Resend (fetch, sem SDK) e os modelos em HTML simples. `montarResumo` é puro e testável.
 * A Resend exige `User-Agent` (sem ele, 403) e guarda o `Idempotency-Key` por 24 h: a mesma chave não reenvia.
 */
import type { Notificacao } from './notificacoes.ts';

export const PAINEL_URL_PADRAO = 'https://usepostai.vercel.app';
const ACAO = '#2559e6'; // cor "action" do manual: contraste com texto branco

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const reais = (n: number) => `R$ ${n.toFixed(2).replace('.', ',')}`;

/** Moldura: tabela de 600 px, fonte Inter com reserva, botão para o painel. */
function moldura(titulo: string, corpo: string, botao: { texto: string; url: string }): string {
  return `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f5f6fa;font-family:Inter,Segoe UI,Arial,sans-serif;color:#0e1024">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#fff;border-radius:14px">
<tr><td style="padding:22px 28px;border-bottom:1px solid #e3e6ef;font-weight:700;font-size:18px">postAI</td></tr>
<tr><td style="padding:24px 28px"><h1 style="margin:0 0 14px;font-size:20px">${esc(titulo)}</h1>${corpo}
<p style="margin:24px 0 0"><a href="${esc(botao.url)}" style="display:inline-block;background:${ACAO};color:#fff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px">${esc(botao.texto)}</a></p></td></tr>
<tr><td style="padding:16px 28px;border-top:1px solid #e3e6ef;font-size:12px;color:#5a607a">Você recebe este e-mail porque ele está em Configurações › Notificações do painel postAI.</td></tr>
</table></td></tr></table></body></html>`;
}

const link = (base: string, l: string | null) => (l ? `${base}${l}` : base);

/** E-mail de uma ou mais notificações (as "esperando você" vão juntas). */
export function montarEmail(ns: Notificacao[], painelUrl: string): { assunto: string; html: string; texto: string } {
  const unica = ns.length === 1 ? ns[0]! : null;
  if (unica?.html) return { assunto: unica.titulo, html: unica.html, texto: `${unica.titulo}\n\n${unica.texto}` };
  const assunto = unica ? unica.titulo : `${ns.length} itens esperando você`;
  const corpo = ns
    .map((n) => `<p style="margin:0 0 12px;line-height:1.5"><a href="${esc(link(painelUrl, n.link))}" style="color:#0e1024;font-weight:600">${esc(n.titulo)}</a>${n.texto ? `<br><span style="color:#5a607a">${esc(n.texto)}</span>` : ''}</p>`)
    .join('');
  const texto = ns.map((n) => `- ${n.titulo}${n.texto ? `: ${n.texto}` : ''}\n  ${link(painelUrl, n.link)}`).join('\n');
  return { assunto, html: moldura(assunto, corpo, { texto: 'Abrir no painel', url: link(painelUrl, unica?.link ?? (ns[0]?.tipo === 'esperando' ? '/aprovacoes' : null)) }), texto };
}

export interface DadosResumo {
  semana: string;
  publicados: number;
  alcance: number;
  salvamentos: number;
  /** `null` = cliente do SaaS: o resumo sai sem as linhas de custo. */
  custo: number | null;
  agendados: number;
  acoesAuto: number;
  experimentos: string[];
}

/** Resumo semanal: publicados, alcance, salvamentos, custo e custo por resultado, o que vem na semana. */
export function montarResumo(d: DadosResumo, painelUrl: string): { assunto: string; html: string; texto: string } {
  const { custo } = d;
  const linhas: [string, string][] = [
    ['Publicados', String(d.publicados)],
    ['Contas alcançadas', d.alcance.toLocaleString('pt-BR')],
    ['Salvamentos', d.salvamentos.toLocaleString('pt-BR')],
    ...(custo === null
      ? []
      : ([
          ['Custo de IA da semana', reais(custo)],
          ['Custo por mil alcançados', d.alcance > 0 ? reais((custo / d.alcance) * 1000) : '—'],
          ['Custo por salvamento', d.salvamentos > 0 ? reais(custo / d.salvamentos) : '—'],
        ] as [string, string][])),
    ['Agendados para a próxima semana', String(d.agendados)],
    ['Ações automáticas', String(d.acoesAuto)],
    ...(d.experimentos.length ? [['Experimentos em andamento', d.experimentos.join(', ')] as [string, string]] : []),
  ];
  const assunto = `Resumo da semana ${d.semana.slice(-3)}: ${d.publicados} publicados, ${d.alcance.toLocaleString('pt-BR')} alcançados`;
  const corpo = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:15px">${linhas
    .map(([k, v]) => `<tr><td style="padding:8px 0;border-bottom:1px solid #e3e6ef;color:#5a607a">${esc(k)}</td><td align="right" style="padding:8px 0;border-bottom:1px solid #e3e6ef;font-weight:600">${esc(v)}</td></tr>`)
    .join('')}</table>`;
  return { assunto, html: moldura(assunto, corpo, { texto: 'Ver resultados', url: `${painelUrl}/resultados` }), texto: linhas.map(([k, v]) => `${k}: ${v}`).join('\n') };
}

export type ResultadoResend = { ok: true; id: string | null } | { ok: false; status: number; temporario: boolean; erro: string };

/** POST /emails. 409 (mesma chave, outro corpo) conta como já enviado. 429 e 5xx: tentar de novo depois. */
export async function enviarResend(
  o: { chaveApi: string; de: string; para: string; assunto: string; html: string; texto: string; chave: string },
  f: typeof fetch = fetch,
): Promise<ResultadoResend> {
  let r: Response;
  try {
    r = await f('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${o.chaveApi}`, 'content-type': 'application/json', 'user-agent': 'postai-processador/1.0', 'idempotency-key': o.chave },
      body: JSON.stringify({ from: o.de, to: [o.para], subject: o.assunto, html: o.html, text: o.texto }),
    });
  } catch (e) {
    return { ok: false, status: 0, temporario: true, erro: String(e).slice(0, 200) };
  }
  const corpo = (await r.json().catch(() => ({}))) as { id?: string; message?: string; name?: string };
  if (r.ok) return { ok: true, id: corpo.id ?? null };
  if (r.status === 409) return { ok: true, id: null };
  return { ok: false, status: r.status, temporario: r.status === 429 || r.status >= 500, erro: `${r.status} ${corpo.name ?? ''} ${corpo.message ?? ''}`.trim().slice(0, 300) };
}
