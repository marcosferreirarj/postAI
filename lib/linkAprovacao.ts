/**
 * Link de aprovação para o cliente da agência: um post por link, 7 dias, sem login. O token traz marca, post e validade,
 * assinados com um alvo próprio, que não coincide com o de download nem o de envio (lib/assinatura.ts).
 */
import { assinarChave, conferirAssinatura } from './assinatura.ts';

export const VALIDADE_APROVACAO_S = 7 * 86_400;
const alvo = (marca: string, codigo: number) => `APROVAR ${marca}/${codigo}`;

export async function criarTokenAprovacao(segredo: string, marca: string, codigo: number, agoraS = Math.floor(Date.now() / 1000)): Promise<string> {
  const e = agoraS + VALIDADE_APROVACAO_S;
  return `${marca}.${codigo}.${e}.${await assinarChave(segredo, alvo(marca, codigo), e)}`;
}

export async function lerTokenAprovacao(segredo: string, token: string, agoraS = Math.floor(Date.now() / 1000)): Promise<{ marca: string; codigo: number } | null> {
  const m = /^([a-z0-9-]{1,40})\.(\d{1,9})\.(\d{1,12})\.([\w-]{43})$/.exec(token);
  if (!m) return null;
  const codigo = Number(m[2]);
  return (await conferirAssinatura(segredo, alvo(m[1]!, codigo), m[3]!, m[4]!, agoraS)) ? { marca: m[1]!, codigo } : null;
}
