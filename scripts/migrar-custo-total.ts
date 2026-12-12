/**
 * Preenche `itens.custoTotal` e `itens.custoPorEtapa` somando a coleção `custos` (os itens de antes da v2).
 * Recalcula do zero, então pode rodar de novo. Rode com o processador parado ou sem geração em andamento.
 *   node --env-file=.env.local scripts/migrar-custo-total.ts           (só mostra)
 *   node --env-file=.env.local scripts/migrar-custo-total.ts --gravar  (grava)
 */
import { somarCustos } from '../lib/metricas.ts';
import { db } from '../processador/firestore.ts';

const gravar = process.argv.includes('--gravar');
const custos = (await db().collection('custos').get()).docs.map((d) => ({ item: String(d.get('item') ?? ''), etapa: String(d.get('etapa') ?? ''), custo: Number(d.get('custo') ?? 0) }));
const porItem = somarCustos(custos);
const refs = [...porItem.keys()].filter(Boolean).map((id) => db().collection('itens').doc(id));
const itens = refs.length ? await db().getAll(...refs) : [];
const mudancas = itens
  .filter((d) => d.exists)
  .map((d) => ({ ref: d.ref, antes: Number(d.get('custoTotal') ?? 0), ...porItem.get(d.id)! }))
  .filter((m) => Math.abs(m.antes - m.total) > 1e-9);

for (const m of mudancas) console.log(m.ref.path, `${m.antes.toFixed(4)} → ${m.total.toFixed(4)}`, JSON.stringify(m.porEtapa));
console.log(`${custos.length} custos, ${itens.length} itens com custo, ${mudancas.length} a atualizar.`);
if (!gravar) console.log('Simulação. Rode com --gravar para gravar.');
else {
  for (let i = 0; i < mudancas.length; i += 400) {
    const lote = db().batch();
    for (const m of mudancas.slice(i, i + 400)) lote.set(m.ref, { custoTotal: m.total, custoPorEtapa: m.porEtapa }, { merge: true });
    await lote.commit();
  }
  console.log('Gravado.');
}
