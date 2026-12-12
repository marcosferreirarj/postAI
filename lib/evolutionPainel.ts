/** Conexão da instância do WhatsApp pelo painel. Só toca a instância EVOLUTION_INSTANCIA; nunca lança. */

import 'server-only';

import { corpoCriarInstancia, estadoDaResposta, qrDaResposta } from '@/lib/evolution';

function config() {
  const { EVOLUTION_URL: url, EVOLUTION_APIKEY: apikey, EVOLUTION_INSTANCIA: instancia = 'kinamidia' } = process.env;
  const { WORKER_URL: worker, WHATSAPP_WEBHOOK_SEGREDO: segredo } = process.env;
  if (!url || !apikey || !worker || !segredo) return null;
  return { url: url.replace(/\/+$/, ''), apikey, instancia, worker: worker.replace(/\/+$/, ''), segredo };
}

async function chamar(c: NonNullable<ReturnType<typeof config>>, caminho: string, init?: { method: string; body: object }) {
  const r = await fetch(`${c.url}${caminho}`, {
    method: init?.method ?? 'GET',
    headers: { apikey: c.apikey, 'content-type': 'application/json' },
    body: init ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(20_000),
    cache: 'no-store',
  });
  return { status: r.status, json: (await r.json().catch(() => null)) as unknown };
}

export async function estadoInstancia(): Promise<{ existe: boolean; estado: string }> {
  const c = config();
  if (!c) return { existe: false, estado: 'sem configuração' };
  try {
    const r = await chamar(c, `/instance/connectionState/${c.instancia}`);
    return estadoDaResposta(r.status, r.json);
  } catch {
    return { existe: false, estado: 'Evolution fora do ar' };
  }
}

export async function conectarInstancia(): Promise<{ ok: true; qrBase64: string | null; estado: string } | { ok: false; erro: string }> {
  const c = config();
  if (!c) return { ok: false, erro: 'Faltam EVOLUTION_URL, EVOLUTION_APIKEY, WORKER_URL ou WHATSAPP_WEBHOOK_SEGREDO no servidor.' };
  try {
    const atual = await estadoInstancia();
    const r = atual.existe
      ? await chamar(c, `/instance/connect/${c.instancia}`)
      : await chamar(c, '/instance/create', { method: 'POST', body: corpoCriarInstancia(c.instancia, c.worker, c.segredo) });
    if (r.status >= 400) return { ok: false, erro: `Evolution respondeu HTTP ${r.status}.` };
    return { ok: true, qrBase64: qrDaResposta(r.json), estado: (await estadoInstancia()).estado };
  } catch {
    return { ok: false, erro: 'Sem resposta da Evolution.' };
  }
}

/** Desconecta o aparelho da instância (logout); a instância continua, pronta para um QR novo. */
export async function desconectarInstancia(): Promise<{ ok: true } | { ok: false; erro: string }> {
  const c = config();
  if (!c) return { ok: false, erro: 'Evolution não configurada no servidor.' };
  try {
    const r = await chamar(c, `/instance/logout/${c.instancia}`, { method: 'DELETE', body: {} });
    return r.status < 400 ? { ok: true } : { ok: false, erro: `Evolution respondeu HTTP ${r.status}.` };
  } catch {
    return { ok: false, erro: 'Sem resposta da Evolution.' };
  }
}
