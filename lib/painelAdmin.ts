/** Leituras do /admin: a lista com o uso do mês e o detalhe do cliente. Quem chama já passou por `exigirAdmin`. */
import 'server-only';

import type { Firestore } from 'firebase-admin/firestore';
import { bancoDaMarca } from '@/lib/bancoMarca';
import { CLIENTE_PRINCIPAL, LEITURAS_DIA, MARCA_PRINCIPAL, PRINCIPAL, type Cliente, type Marca } from '@/lib/clientes';
import { MES_VAZIO, competencia, type MesDeCusto } from '@/lib/orcamento';
import { USO_VAZIO, type UsoMes } from '@/lib/limites';
import type { Perfil } from '@/lib/tipos';

export interface MarcaAdmin extends Marca {
  uso: UsoMes;
  /** Custo real da IA no mês, em R$. */
  ia: number;
  instagram: string;
  /** Dias até o token vencer; `null` = sem conta conectada. */
  diasToken: number | null;
}

async function comUso(db: Firestore, m: Marca, agora: Date): Promise<MarcaAdmin> {
  const b = bancoDaMarca(db, { id: m.id, limites: null });
  const mes = competencia(agora);
  const [uso, custo, perfil] = await db.getAll(b.doc(`usoMes/${mes}`), b.doc(`custosMes/${mes}`), b.doc('config/perfil'));
  const p = perfil!.data() as Partial<Perfil> | undefined;
  return {
    ...m,
    uso: { ...USO_VAZIO, ...(uso!.data() as Partial<UsoMes> | undefined) },
    ia: { ...MES_VAZIO, ...(custo!.data() as Partial<MesDeCusto> | undefined) }.real,
    instagram: p?.tokenCifrado ? (p.username ?? '') : '',
    diasToken: p?.tokenCifrado && p.tokenExpiraEm ? Math.floor((Date.parse(p.tokenExpiraEm) - agora.getTime()) / 86_400_000) : null,
  };
}

const porCriacao = (a: Marca, b: Marca) => (a.criadaEm ?? '').localeCompare(b.criadaEm ?? '');

/** Todos os clientes, com o do dono primeiro. `leiturasDia`: estimativa com tudo parado. */
// shortcut: 3 leituras por marca a cada abertura da lista; com centenas de marcas, guardar um resumo diário.
export async function listarClientes(db: Firestore): Promise<{ clientes: { cliente: Cliente; marcas: MarcaAdmin[] }[]; leiturasDia: number }> {
  const agora = new Date();
  const [c, m, regras] = await Promise.all([db.collection('clientes').get(), db.collection('marcas').get(), db.collectionGroup('sistema').where('regras', '==', true).count().get().then((r) => r.data().count, () => 0)]);
  const marcas = await Promise.all([MARCA_PRINCIPAL, ...m.docs.map((d) => ({ ...(d.data() as Marca), id: d.id }))].map((x) => comUso(db, x, agora)));
  const principal = { ...CLIENTE_PRINCIPAL, ...(c.docs.find((d) => d.id === PRINCIPAL)?.data() as Partial<Cliente> | undefined), id: PRINCIPAL, tipo: CLIENTE_PRINCIPAL.tipo, limites: null };
  const outros = c.docs.filter((d) => d.id !== PRINCIPAL).map((d) => ({ ...(d.data() as Cliente), id: d.id }));
  outros.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const clientes = [principal, ...outros].map((cliente) => ({ cliente, marcas: marcas.filter((x) => x.clienteId === cliente.id).sort(porCriacao) }));
  const ativas = clientes.filter((x) => x.cliente.id !== PRINCIPAL && x.cliente.status !== 'bloqueado').reduce((n, x) => n + x.marcas.length, 0);
  return { clientes, leiturasDia: LEITURAS_DIA.dono + ativas * LEITURAS_DIA.porMarca + regras * LEITURAS_DIA.porRegraDm };
}

export interface ErroMarca {
  marca: string;
  titulo: string;
  texto: string;
  em: string;
}

export async function detalheCliente(db: Firestore, id: string) {
  const doc = await db.collection('clientes').doc(id).get();
  if (!doc.exists || id === PRINCIPAL) return null;
  const cliente = { ...(doc.data() as Cliente), id };
  const agora = new Date();
  const [m, historico] = await Promise.all([db.collection('marcas').where('clienteId', '==', id).get(), doc.ref.collection('historico').orderBy('em', 'desc').limit(30).get()]);
  const marcas = (await Promise.all(m.docs.map((d) => comUso(db, { ...(d.data() as Marca), id: d.id }, agora)))).sort(porCriacao);
  // As 30 notificações mais recentes de cada marca: filtrar por tipo na consulta exigiria um índice novo.
  const avisos = await Promise.all(
    marcas.map(async (x) =>
      (await db.collection(`marcas/${x.id}/notificacoes`).orderBy('criadaEm', 'desc').limit(30).get()).docs
        .filter((n) => n.get('tipo') === 'erro' || n.get('tipo') === 'orcamento')
        .map((n): ErroMarca => ({ marca: x.nome, titulo: String(n.get('titulo')), texto: String(n.get('texto') ?? ''), em: String(n.get('criadaEm')) })),
    ),
  );
  return {
    cliente,
    marcas,
    historico: historico.docs.map((h) => h.data() as { texto: string; por: string; em: string }),
    erros: avisos.flat().sort((a, b) => b.em.localeCompare(a.em)).slice(0, 10),
  };
}
