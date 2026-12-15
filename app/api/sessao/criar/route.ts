/** Cadastro aberto (/criar-conta). Desligado em /admin/planos, recusa. A resposta não conta se o e-mail já tinha conta. */
import { NextResponse } from 'next/server';
import { abrirConta } from '@/lib/contaPainel';
import { convidar, mandarLinkDeSenha } from '@/lib/firebase/senha';
import { cliqueHumano } from '@/lib/turnstile';

export async function POST(req: Request) {
  const c = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const recusa = (erro: string, status = 400) => NextResponse.json({ erro }, { status });
  if (!(await cliqueHumano(c.turnstile))) return recusa('A verificação expirou. Tente de novo.');
  const t = (k: string) => (typeof c[k] === 'string' ? (c[k] as string).slice(0, 200) : '');
  const r = await abrirConta({ nome: t('nome'), email: t('email'), whatsapp: t('whatsapp') });
  if (!r.ok) return recusa(r.erro);
  const saiu = r.novo ? await convidar(r.email) : await mandarLinkDeSenha(r.email);
  return saiu ? NextResponse.json({ ok: true }) : recusa('A conta foi criada, mas o e-mail não saiu. Em alguns minutos, use "Esqueci a senha" na tela de login.', 502);
}
