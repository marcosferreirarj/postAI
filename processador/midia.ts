/** Arquivos no R2, sempre pelo Worker (o processador não tem credencial do R2). */
import { urlAssinada } from '../lib/assinatura.ts';
import { amb } from './ambiente.ts';

const caminho = (chave: string) => chave.split('/').map(encodeURIComponent).join('/');

export async function enviarArquivo(chave: string, bytes: Buffer, mime: string): Promise<void> {
  const r = await fetch(`${amb('WORKER_URL')}/arquivos/${caminho(chave)}`, {
    method: 'PUT',
    headers: { authorization: `Bearer ${amb('ARQUIVOS_SEGREDO')}`, 'content-type': mime },
    body: new Uint8Array(bytes),
    signal: AbortSignal.timeout(120_000),
  });
  if (r.status !== 201) throw new Error(`Upload de ${chave} falhou: HTTP ${r.status}`);
}

export const linkPublico = (chave: string, validadeS: number) => urlAssinada(amb('WORKER_URL'), amb('MIDIA_SEGREDO'), chave, validadeS);

export async function baixarArquivo(chave: string): Promise<Buffer> {
  const r = await fetch(await linkPublico(chave, 600), { signal: AbortSignal.timeout(120_000) });
  if (!r.ok) throw new Error(`Download de ${chave} falhou: HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}
