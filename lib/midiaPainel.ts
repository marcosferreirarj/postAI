/** Arquivos do R2 no painel, pelo Worker: prévia por link assinado (1 h), envio da logo e dos posts prontos. */
import 'server-only';

import { urlAssinada, urlEnvio } from '@/lib/assinatura';
import { chaveFixa } from '@/lib/bancoMarca';
import { LOGO_CHAVE } from '@/lib/perfil';

export async function linkPrevia(chave: string): Promise<string | null> {
  const { WORKER_URL: base, MIDIA_SEGREDO: segredo } = process.env;
  return base && segredo ? urlAssinada(base.replace(/\/+$/, ''), segredo, chave, 3600) : null;
}

/** Grava a logo da marca. */
export const enviarLogo = (marca: string, bytes: ArrayBuffer, mime: string) => enviarAoR2(chaveFixa(marca, LOGO_CHAVE), bytes, mime);

/** PUT /arquivos com Bearer, como o processador (logo, prints do sistema). */
export async function enviarAoR2(chave: string, bytes: ArrayBuffer, mime: string): Promise<void> {
  const { WORKER_URL: base, ARQUIVOS_SEGREDO: segredo } = process.env;
  if (!base || !segredo) throw new Error('WORKER_URL ou ARQUIVOS_SEGREDO não configurados no servidor.');
  const r = await fetch(`${base.replace(/\/+$/, '')}/arquivos/${chave}`, {
    method: 'PUT',
    headers: { authorization: `Bearer ${segredo}`, 'content-type': mime },
    body: bytes,
    signal: AbortSignal.timeout(30_000),
  });
  if (r.status !== 201) throw new Error(`Envio de ${chave} falhou: HTTP ${r.status}`);
}

const base = () => process.env.WORKER_URL?.replace(/\/+$/, '');

/** Links para o navegador mandar cada arquivo direto ao Worker (1 h). */
export async function linksDeEnvio(chaves: string[]): Promise<string[]> {
  const b = base();
  const segredo = process.env.MIDIA_SEGREDO;
  if (!b || !segredo) throw new Error('WORKER_URL ou MIDIA_SEGREDO não configurados no servidor.');
  return Promise.all(chaves.map((c) => urlEnvio(b, segredo, c, 3600)));
}

/** O arquivo chegou ao R2? (HEAD no link assinado de download.) */
export async function existeNoR2(chave: string): Promise<boolean> {
  const url = await linkPrevia(chave);
  if (!url) return false;
  const r = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(15_000) }).catch(() => null);
  return r?.status === 200;
}

/** Apaga do R2 (melhor esforço: `false` = o arquivo ficou órfão). Chave que não existe conta como apagada. */
export async function apagarDoR2(chave: string): Promise<boolean> {
  const b = base();
  const segredo = process.env.ARQUIVOS_SEGREDO;
  if (!b || !segredo) return false;
  const r = await fetch(`${b}/arquivos/${chave}`, { method: 'DELETE', headers: { authorization: `Bearer ${segredo}` }, signal: AbortSignal.timeout(15_000) }).catch(() => null);
  return !!r?.ok;
}

/** Mídias do item (sem o áudio), com link assinado de 1 h. */
export async function linksDoItem(arquivos: { chave: string; tipo: string }[]): Promise<{ url: string; video: boolean }[]> {
  const lista = await Promise.all(arquivos.filter((a) => a.tipo !== 'audio').map(async (a) => ({ url: await linkPrevia(a.chave), video: a.tipo === 'video' })));
  return lista.filter((x): x is { url: string; video: boolean } => !!x.url);
}
