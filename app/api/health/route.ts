import { conferirSaude } from '@/lib/saude';

export const dynamic = 'force-dynamic';

/** 200 enquanto o app estiver de pé; o corpo diz como estão Firestore e o processador da VM. */
export async function GET() {
  return Response.json(await conferirSaude());
}
