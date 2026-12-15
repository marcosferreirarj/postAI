import { resolverChaves, type Chaves, type ChavesDoc } from '../lib/chaves.ts';
import { dbGlobal } from './firestore.ts';

/** Uma leitura de `config/chaves` por minuto no máximo: o Gemini é chamado várias vezes por item. */
let guardado: { em: number; chaves: Chaves } | null = null;

export async function chaves(): Promise<Chaves> {
  if (guardado && Date.now() - guardado.em < 60_000) return guardado.chaves;
  const d = await dbGlobal().doc('config/chaves').get();
  guardado = { em: Date.now(), chaves: resolverChaves(d.data() as ChavesDoc | undefined, process.env, process.env.POSTAI_CHAVE_CRIPTO) };
  return guardado.chaves;
}

export async function chavesYoutube(): Promise<{ id: string; segredo: string }> {
  const c = (await chaves()).youtube;
  if (!c) throw new Error('Falta a chave do YouTube (Configurações › Chaves).');
  return c;
}

export async function chavesTiktok(): Promise<{ chave: string; segredo: string }> {
  const c = (await chaves()).tiktok;
  if (!c) throw new Error('Falta a chave do TikTok (Configurações › Chaves).');
  return c;
}
