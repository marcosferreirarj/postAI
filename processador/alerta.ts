/**
 * Alerta: grava em `logs` (a Atividade de hoje) e vira notificação (sino + e-mail). O WhatsApp fica para o fluxo de
 * aprovação; só recebe alertas enquanto o e-mail não estiver configurado (sem RESEND_API_KEY). Nunca lança.
 */
import { createHash } from 'node:crypto';
import { escondeValores } from '../lib/bancoMarca.ts';
import { semValores } from '../lib/clientes.ts';
import { diaSp, notificar, type TipoNotificacao } from '../lib/notificacoes.ts';
import { agoraIso, db } from './firestore.ts';
import { enviarTexto } from './evolution.ts';
import { lerPerfil } from './perfil.ts';

export interface OpcoesAlerta {
  tipo?: TipoNotificacao;
  /** Id da notificação: a mesma chave não repete. Padrão: o texto, uma vez por dia. */
  chave?: string;
  link?: string | null;
}

export async function alertar(texto: string, itemId?: string, o: OpcoesAlerta = {}): Promise<void> {
  console.error(`alerta${itemId ? ` [item ${itemId}]` : ''}: ${texto}`);
  try {
    if (escondeValores(db())) texto = semValores(texto);
    await db().collection('logs').add({ nivel: 'alerta', texto, item: itemId ?? null, em: agoraIso() });
    const chave = o.chave ?? `alerta_${diaSp(new Date())}_${createHash('sha1').update(texto).digest('hex').slice(0, 12)}`;
    const titulo = texto.split(/(?<=[.:])\s/)[0]!.slice(0, 120);
    const nova = await notificar(db(), { tipo: o.tipo ?? 'erro', titulo, texto: titulo === texto ? '' : texto, link: o.link ?? (itemId ? `/aprovacoes?item=${itemId}` : null), chave });
    if (!nova || process.env.RESEND_API_KEY) return;
    const { numeroWhatsapp } = await lerPerfil();
    if (numeroWhatsapp) await enviarTexto(numeroWhatsapp, `postAI: ${texto}`);
  } catch (e) {
    console.error(`alerta: falhou ao registrar/avisar: ${String(e)}`);
  }
}

/** Mensagem comum ao dono (item pronto, confirmação). Nunca lança. */
export async function avisar(texto: string): Promise<void> {
  try {
    const { numeroWhatsapp } = await lerPerfil();
    if (numeroWhatsapp) await enviarTexto(numeroWhatsapp, texto);
  } catch (e) {
    console.error(`avisar: ${String(e)}`);
  }
}
