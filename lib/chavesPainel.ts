/** Chaves de integração no painel: `config/chaves` (cadastradas em Configurações › Chaves) e, na falta, o ambiente. */

import 'server-only';

import { cache } from 'react';
import { dbAdmin } from '@/lib/firebase/admin';
import { resolverChaves, type ChavesDoc } from '@/lib/chaves';

export const lerChaves = cache(async () => {
  const d = await dbAdmin().doc('config/chaves').get();
  return resolverChaves(d.data() as ChavesDoc | undefined, process.env, process.env.POSTAI_CHAVE_CRIPTO);
});
