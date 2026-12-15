/** Marcas dos clientes do SaaS, para o laço do processador. A do dono (`principal`) fica de fora: roda sempre. */
import type { InfoMarca } from '../lib/bancoMarca.ts';
import type { Cliente, Marca } from '../lib/clientes.ts';
import { amb } from './ambiente.ts';
import { dbGlobal } from './firestore.ts';

const VALE_MS = 15 * 60_000;
const NOVA_MS = 60_000;

let lista: { em: number; todas: Map<string, InfoMarca & { ativa: boolean }> } | null = null;

async function ler(agora: number) {
  const g = dbGlobal();
  const [marcas, clientes] = await Promise.all([g.collection('marcas').get(), g.collection('clientes').get()]);
  const porId = new Map(clientes.docs.map((d) => [d.id, d.data() as Cliente]));
  const todas = new Map(
    marcas.docs.flatMap((d) => {
      const c = porId.get((d.data() as Marca).clienteId);
      // Sem cliente ou sem limites gravados, a marca não roda: nunca sem teto.
      return [[d.id, { id: d.id, limites: c?.limites ?? null, ativa: !!c?.limites && c.status !== 'bloqueado' }] as const];
    }),
  );
  lista = { em: agora, todas };
  return lista;
}

// shortcut: a lista vale 15 min (cota de leituras): bloqueio e troca de plano levam até isso para valer no processador.
export async function marcasAtivas(agora = Date.now()): Promise<InfoMarca[]> {
  const l = lista && agora - lista.em < VALE_MS ? lista : await ler(agora);
  return [...l.todas.values()].filter((m) => m.ativa);
}

/** A marca, se ativa. Marca nova (fora da lista) força uma leitura, no máximo uma por minuto. */
export async function marcaAtiva(id: string, agora = Date.now()): Promise<InfoMarca | null> {
  let l = lista && agora - lista.em < VALE_MS ? lista : await ler(agora);
  if (!l.todas.has(id) && agora - l.em >= NOVA_MS) l = await ler(agora);
  const m = l.todas.get(id);
  return m?.ativa ? m : null;
}

/** Endereço do link do WhatsApp da marca com o código do post; `null` = a marca não criou o link. */
export async function linkDoPost(marca: string, item: string): Promise<string | null> {
  const d = (await dbGlobal().collection('links').where('marca', '==', marca).limit(1).get()).docs[0];
  return d ? `${amb('WORKER_URL').replace(/\/+$/, '')}/w/${d.id}/${item}` : null;
}

/** Testes. */
export const esquecerMarcas = () => void (lista = null);
