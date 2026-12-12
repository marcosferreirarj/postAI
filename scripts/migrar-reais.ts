/**
 * Converte de US$ para R$ (× COTACAO) o que já está gravado: catálogo, custos, meses, reservas e teto.
 * Roda uma vez só: marca `config/orcamento.moeda = 'BRL'` no mesmo lote e se recusa a rodar de novo.
 *   node --env-file=.env.local scripts/migrar-reais.ts           (só mostra)
 *   node --env-file=.env.local scripts/migrar-reais.ts --gravar  (grava)
 */
import { COTACAO, brl } from '../lib/catalogo.ts';
import { db } from '../processador/firestore.ts';

const gravar = process.argv.includes('--gravar');
const reais = (usd: unknown) => Math.round(Number(usd ?? 0) * COTACAO * 1e6) / 1e6;
const orcRef = db().doc('config/orcamento');
const orc = await orcRef.get();
if (orc.get('moeda') === 'BRL') throw new Error('Já migrado: config/orcamento.moeda = BRL.');

const mudancas: [FirebaseFirestore.DocumentReference, Record<string, unknown>][] = [];
for (const d of (await db().collection('catalogoModelos').get()).docs)
  mudancas.push([d.ref, { entradaPorMilhao: brl(d.get('entradaPorMilhao') ?? 0), saidaPorMilhao: brl(d.get('saidaPorMilhao') ?? 0), porUnidade: brl(d.get('porUnidade') ?? 0) }]);
for (const d of (await db().collection('custos').get()).docs) mudancas.push([d.ref, { custo: reais(d.get('custo')) }]);
for (const d of (await db().collection('custosMes').get()).docs) mudancas.push([d.ref, { real: reais(d.get('real')), reservado: reais(d.get('reservado')) }]);
for (const d of (await db().collection('itens').where('reservaRestante', '>', 0).get()).docs) mudancas.push([d.ref, { reservaRestante: reais(d.get('reservaRestante')) }]);
// Sem teto gravado, vale o padrão do código, que já está em R$.
mudancas.push([orcRef, { ...(orc.get('teto') != null && { teto: Math.round(Number(orc.get('teto')) * COTACAO * 100) / 100 }), moeda: 'BRL' }]);

// Um lote só (até 500 escritas): ou converte tudo, ou nada, e nunca converte duas vezes.
if (mudancas.length > 500) throw new Error(`${mudancas.length} documentos: passa de um lote; dividir antes de rodar.`);
for (const [ref, campos] of mudancas) console.log(ref.path, JSON.stringify(campos));
console.log(`${mudancas.length} documentos, cotação ${COTACAO}.`);
if (!gravar) console.log('Simulação. Rode com --gravar para gravar.');
else {
  const lote = db().batch();
  for (const [ref, campos] of mudancas) lote.set(ref, campos, { merge: true });
  await lote.commit();
  console.log('Gravado.');
}
