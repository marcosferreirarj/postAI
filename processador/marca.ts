/** Logo da marca (`marca/logo` no R2) e prints do sistema, para as etapas que os usam. */
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { LOGO_CHAVE } from '../lib/perfil.ts';
import type { LogoEm, Perfil, Print } from '../lib/tipos.ts';
import type { PrintArquivo } from './ffmpeg.ts';
import { chaveFixa } from '../lib/bancoMarca.ts';
import { db, marcaAtual } from './firestore.ts';
import { baixarArquivo } from './midia.ts';

/** A logo, se existe e o perfil a quer em algum de `onde`; senão null. Pequena: baixa a cada uso. */
export async function logoPara(perfil: Perfil, ...onde: LogoEm[]): Promise<{ bytes: Buffer; mime: string } | null> {
  if (!perfil.logoMime || !onde.some((o) => perfil.logoEm.includes(o))) return null;
  return { bytes: await baixarArquivo(chaveFixa(marcaAtual(), LOGO_CHAVE)), mime: perfil.logoMime };
}

export async function logoEmArquivo(bytes: Buffer, dir: string): Promise<string> {
  const arq = join(dir, 'logo');
  await writeFile(arq, bytes);
  return arq;
}

/** Galeria de prints do sistema (coleção `prints`). */
export async function lerPrints(): Promise<Print[]> {
  return (await db().collection('prints').get()).docs.map((d) => ({ ...(d.data() as Print), id: d.id }));
}

/** Baixa o print para `dir`; null se não está mais na galeria. */
export async function printEmArquivo(id: string, galeria: Print[], dir: string): Promise<PrintArquivo | null> {
  const p = galeria.find((x) => x.id === id);
  if (!p) return null;
  const arquivo = join(dir, `print-${id}.jpg`);
  await writeFile(arquivo, await baixarArquivo(p.chave));
  return { arquivo, deitado: p.largura > p.altura };
}

/** Referências do personagem/cenário da casa, só depois de aprovadas no painel; senão lista vazia. */
export async function referenciasPara(perfil: Perfil): Promise<{ bytes: Buffer; mime: string }[]> {
  if (!perfil.refsAprovadas || !perfil.referencias?.length) return [];
  return Promise.all(perfil.referencias.map(async (r) => ({ bytes: await baixarArquivo(r.chave), mime: r.mime })));
}
