import 'server-only';

import { dbAdmin, initializationError } from '@/lib/firebase/admin';

/** Situação das peças, para /api/health e /api/cron/health. Nunca lança. */
export async function conferirSaude() {
  const firestore = initializationError
    ? { ok: false, erro: initializationError }
    : await dbAdmin()
        .doc('sistema/processador')
        .get()
        .then((d) => ({ ok: true, processador: d.exists ? d.data() : null }))
        .catch((e: unknown) => ({ ok: false, erro: String(e) }));
  return { app: 'ok', regiao: process.env.VERCEL_REGION ?? 'local', firestore };
}
