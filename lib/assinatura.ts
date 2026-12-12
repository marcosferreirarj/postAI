/**
 * Links assinados para o R2 servido pelo Worker (`GET /m/<chave>?e=&s=`).
 * Só WebCrypto: roda igual no Worker, no Node da VM e no painel.
 */

const codificador = new TextEncoder();

function base64url(bytes: ArrayBuffer): string {
  let bin = '';
  for (const b of new Uint8Array(bytes)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** HMAC-SHA256 de "<chave>\n<expiraEm>" em base64url. */
export async function assinarChave(segredo: string, chave: string, expiraEm: number): Promise<string> {
  const k = await crypto.subtle.importKey('raw', codificador.encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return base64url(await crypto.subtle.sign('HMAC', k, codificador.encode(`${chave}\n${expiraEm}`)));
}

export async function urlAssinada(base: string, segredo: string, chave: string, validadeS: number, agoraS = Math.floor(Date.now() / 1000)): Promise<string> {
  const e = agoraS + validadeS;
  const caminho = chave.split('/').map(encodeURIComponent).join('/');
  return `${base}/m/${caminho}?e=${e}&s=${await assinarChave(segredo, chave, e)}`;
}

/** O que a assinatura de envio cobre: nunca coincide com a de download (`/m/<chave>`). */
export const alvoDeEnvio = (chave: string) => `PUT ${chave}`;

/** Link de envio direto do navegador ao R2 (`PUT /up/<chave>?e=&s=`), assinado só para essa chave. */
export async function urlEnvio(base: string, segredo: string, chave: string, validadeS: number, agoraS = Math.floor(Date.now() / 1000)): Promise<string> {
  const e = agoraS + validadeS;
  const caminho = chave.split('/').map(encodeURIComponent).join('/');
  return `${base}/up/${caminho}?e=${e}&s=${await assinarChave(segredo, alvoDeEnvio(chave), e)}`;
}

/** Confere validade e assinatura, em tempo constante. */
export async function conferirAssinatura(
  segredo: string,
  chave: string,
  e: string | null,
  s: string | null,
  agoraS = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  if (!segredo || !e || !s || !/^\d+$/.test(e) || Number(e) < agoraS) return false;
  const esperado = await assinarChave(segredo, chave, Number(e));
  if (esperado.length !== s.length) return false;
  let dif = 0;
  for (let i = 0; i < s.length; i++) dif |= esperado.charCodeAt(i) ^ s.charCodeAt(i);
  return dif === 0;
}
