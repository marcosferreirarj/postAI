/** AES-256-GCM para o token da Meta. Chave: 32 bytes em base64url (POSTAI_CHAVE_CRIPTO). */

import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

function chave(chaveB64: string): Buffer {
  const k = Buffer.from(chaveB64, 'base64url');
  if (k.length !== 32) throw new Error('Chave de criptografia precisa de 32 bytes.');
  return k;
}

/** "v1.<iv>.<tag>.<dados>", tudo base64url. */
export function cifrar(texto: string, chaveB64: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', chave(chaveB64), iv);
  const dados = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
  return ['v1', iv, c.getAuthTag(), dados].map((p) => (typeof p === 'string' ? p : p.toString('base64url'))).join('.');
}

/** Lança se o texto foi adulterado ou a chave for outra. */
export function decifrar(cifrado: string, chaveB64: string): string {
  const [versao, iv, tag, dados] = cifrado.split('.');
  if (versao !== 'v1' || !iv || !tag || dados === undefined) throw new Error('Formato de texto cifrado desconhecido.');
  const d = createDecipheriv('aes-256-gcm', chave(chaveB64), Buffer.from(iv, 'base64url'));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(dados, 'base64url')), d.final()]).toString('utf8');
}
