'use server';

import { acaoPublica } from '@/lib/aprovacaoPublica';
import { decidirItem } from '@/lib/aprovacao';
import { notificar } from '@/lib/notificacoes';

export type Resposta = { ok: true; msg: string } | { ok: false; erro: string };

export async function responder(token: string, acao: 'aprovar' | 'refazer', nomeBruto: string, pedidoBruto: string): Promise<Resposta> {
  const a = await acaoPublica(token);
  if (!a) return { ok: false, erro: 'Este link venceu ou não vale mais. Peça um novo a quem mandou.' };
  const nome = String(nomeBruto ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const pedido = String(pedidoBruto ?? '').trim().slice(0, 500);
  if (nome.length < 2) return { ok: false, erro: 'Escreva o seu nome.' };
  if (acao !== 'aprovar' && acao !== 'refazer') return { ok: false, erro: 'Pedido inválido.' };
  if (acao === 'refazer' && pedido.length < 3) return { ok: false, erro: 'Escreva o que precisa mudar.' };
  const d = await decidirItem(a.db, a.item.codigo, acao, acao === 'refazer' ? pedido : '', nome, 'link');
  if (!d.aceita) return { ok: false, erro: d.erro ?? 'Este post já foi respondido.' };
  await notificar(a.db, {
    tipo: 'sistema',
    titulo: acao === 'aprovar' ? `${nome} aprovou o post #${a.item.codigo} pelo link` : `${nome} pediu ajuste no post #${a.item.codigo}`,
    texto: acao === 'refazer' ? pedido : '',
    link: `/aprovacoes?item=${a.item.codigo}`,
    chave: `link_${a.item.codigo}_${Date.now()}`,
  });
  return { ok: true, msg: acao === 'aprovar' ? 'Post aprovado. Obrigado!' : 'Pedido enviado. A nova versão chega em outro aviso.' };
}
