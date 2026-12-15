/** Aprovação por link, sem login: o token assinado é a autorização, e só para aquele post daquela marca. */
import 'server-only';

import { bancoDaMarca, type BancoMarca } from '@/lib/bancoMarca';
import { PRINCIPAL, pode, type Cliente } from '@/lib/clientes';
import { enderecoDoPainel, lerCliente, type Contexto } from '@/lib/contexto';
import { dbAdmin } from '@/lib/firebase/admin';
import { criarTokenAprovacao, lerTokenAprovacao } from '@/lib/linkAprovacao';
import type { Item } from '@/lib/tipos';

export interface AcessoLink {
  db: BancoMarca;
  cliente: Cliente;
  marca: string;
  item: Item;
}

/** Primeira linha da página e das ações do link. `null` = link inválido, vencido, post apagado ou cliente sem o recurso. */
export async function acaoPublica(token: string): Promise<AcessoLink | null> {
  const t = await lerTokenAprovacao(process.env.MIDIA_SEGREDO ?? '', String(token));
  if (!t || t.marca === PRINCIPAL) return null;
  const clienteId = (await dbAdmin().collection('marcas').doc(t.marca).get()).get('clienteId') as string | undefined;
  const c = clienteId ? await lerCliente(clienteId) : null;
  const marca = c?.marcas.find((m) => m.id === t.marca);
  if (!c || !marca || c.cliente.status === 'bloqueado' || !pode(c.cliente, 'link_aprovacao')) return null;
  const db = bancoDaMarca(dbAdmin(), { id: marca.id, limites: c.cliente.limites });
  const d = await db.collection('itens').doc(String(t.codigo)).get();
  return d.exists ? { db, cliente: c.cliente, marca: marca.nome, item: { ...(d.data() as Item), id: d.id } } : null;
}

/** Endereço do link para o post da marca aberta. */
export async function linkDeAprovacao(c: Contexto, codigo: number): Promise<string | null> {
  const segredo = process.env.MIDIA_SEGREDO;
  if (!segredo) return null;
  return enderecoDoPainel(`/aprovar/${await criarTokenAprovacao(segredo, c.marca.id, codigo)}`);
}
