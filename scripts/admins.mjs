/**
 * Quem entra no /admin, e o cadastro do dono. Só por aqui: nenhuma tela inclui admin.
 *   node --env-file=.env.local scripts/admins.mjs                      lista, sem gravar
 *   node --env-file=.env.local scripts/admins.mjs incluir <e-mail>
 *   node --env-file=.env.local scripts/admins.mjs remover <e-mail>
 *   node --env-file=.env.local scripts/admins.mjs dono <e-mail>        cadastro do canal dark (clientes/principal) e o e-mail que entra nele
 * Com FIRESTORE_EMULATOR_HOST, age no emulador.
 */
import { CLIENTE_PRINCIPAL, PRINCIPAL, emailId } from '../lib/clientes.ts';
import { comDono, dbGlobal } from '../processador/firestore.ts';

const [comando, bruto] = process.argv.slice(2);
const email = emailId(bruto);
const g = dbGlobal();
const em = new Date().toISOString();

await comDono(async () => {
  if (comando && !email) throw new Error('Informe um e-mail válido.');
  if (comando === 'incluir') await g.collection('admins').doc(email).set({ em });
  else if (comando === 'remover') await g.collection('admins').doc(email).delete();
  else if (comando === 'dono') {
    const { id: _, ...cliente } = CLIENTE_PRINCIPAL;
    await g.collection('clientes').doc(PRINCIPAL).set({ ...cliente, email }, { merge: true });
    await g.collection('usuarios').doc(email).set({ clienteId: PRINCIPAL, papel: 'dono', criadoEm: em }, { merge: true });
  } else if (comando) throw new Error(`Comando desconhecido: ${comando}`);
  const lista = (await g.collection('admins').get()).docs.map((d) => d.id);
  console.log(`${process.env.FIRESTORE_EMULATOR_HOST ? 'EMULADOR' : process.env.FIREBASE_PROJECT_ID} · admins: ${lista.join(', ') || 'nenhum'}`);
});
process.exit(0);
