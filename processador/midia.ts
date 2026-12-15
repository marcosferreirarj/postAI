/** Arquivos no R2, sempre pelo Worker (o processador não tem credencial do R2). */
import { urlAssinada } from '../lib/assinatura.ts';
import type { Item } from '../lib/tipos.ts';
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

/** Apaga do R2. Chave que não existe conta como apagada; qualquer outra falha lança. */
export async function apagarArquivo(chave: string): Promise<void> {
  const r = await fetch(`${amb('WORKER_URL')}/arquivos/${caminho(chave)}`, { method: 'DELETE', headers: { authorization: `Bearer ${amb('ARQUIVOS_SEGREDO')}` }, signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`Exclusão de ${chave} falhou: HTTP ${r.status}`);
}

const SETE_DIAS = 7 * 86_400;

/** Link do aviso de "pronto", por 7 dias: o vídeo, a imagem ou, no carrossel, uma página com todas as lâminas. */
export async function linkDoPronto(item: Pick<Item, 'id' | 'arquivos'>): Promise<string> {
  const principal = item.arquivos.find((a) => a.tipo === 'video') ?? item.arquivos[0];
  if (!principal) return '(sem arquivo)';
  if (principal.tipo !== 'video' && item.arquivos.length > 1) {
    try {
      const urls = await Promise.all(item.arquivos.map((a) => linkPublico(a.chave, SETE_DIAS)));
      const imgs = urls.map((u, n) => `<img src="${u}" alt="Imagem ${n + 1} de ${urls.length}">`).join('\n');
      const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Item ${item.id}</title>
<style>body{margin:0;background:#111}img{display:block;width:100%;max-width:540px;margin:0 auto 12px}</style></head>
<body>
${imgs}
</body></html>`;
      const chave = `imagens/${item.id}/previa.html`;
      await enviarArquivo(chave, Buffer.from(html), 'text/html; charset=utf-8');
      return await linkPublico(chave, SETE_DIAS);
    } catch (e) {
      // O item já está pronto: sem a página, o aviso sai com a capa.
      console.error(`prévia do item ${item.id}: ${String(e)}`);
    }
  }
  return linkPublico(principal.chave, SETE_DIAS);
}
