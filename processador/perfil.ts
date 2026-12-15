import { PERFIL_PADRAO } from '../lib/perfil.ts';
import type { Perfil } from '../lib/tipos.ts';
import { db, marcaAtual } from './firestore.ts';

// shortcut: cache de 60 s por marca (cota de leituras do Firestore); mudança feita no painel leva até 1 min para valer aqui.
const guardados = new Map<string, { em: number; perfil: Perfil }>();

export async function lerPerfil(): Promise<Perfil> {
  const marca = marcaAtual();
  const g = guardados.get(marca);
  if (g && Date.now() - g.em < 60_000) return g.perfil;
  const d = await db().doc('config/perfil').get();
  const perfil = { ...PERFIL_PADRAO, ...(d.data() as Partial<Perfil> | undefined) };
  guardados.set(marca, { em: Date.now(), perfil });
  return perfil;
}

/** Depois de gravar `config/perfil` (token renovado), a próxima leitura da marca busca de novo. */
export const esquecerPerfil = () => void guardados.delete(marcaAtual());
