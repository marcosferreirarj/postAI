import { PERFIL_PADRAO } from '../lib/perfil.ts';
import type { Perfil } from '../lib/tipos.ts';
import { db } from './firestore.ts';

// shortcut: cache de 60 s (cota de leituras do Firestore); mudança feita no painel leva até 1 min para valer aqui.
let guardado: { em: number; perfil: Perfil } | null = null;

export async function lerPerfil(): Promise<Perfil> {
  if (guardado && Date.now() - guardado.em < 60_000) return guardado.perfil;
  const d = await db().doc('config/perfil').get();
  guardado = { em: Date.now(), perfil: { ...PERFIL_PADRAO, ...(d.data() as Partial<Perfil> | undefined) } };
  return guardado.perfil;
}

/** Depois de gravar `config/perfil` (token renovado), a próxima leitura busca de novo. */
export const esquecerPerfil = () => void (guardado = null);
