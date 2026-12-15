'use server';

import { redirect } from 'next/navigation';
import { aceitarTermos } from '@/lib/contaPainel';
import { exigirLogin } from '@/lib/contexto';

export async function aceitar(f: FormData): Promise<void> {
  const c = await exigirLogin();
  if (f.get('li') !== 'on') redirect('/aceite');
  await aceitarTermos(c);
  redirect('/');
}
