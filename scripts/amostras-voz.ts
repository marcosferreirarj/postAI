/**
 * Grava uma amostra curta de cada voz em public/vozes/<Voz>.wav (o "▶ Ouvir" das Configurações).
 * Custa 1 chamada de TTS por voz (centavos): rode só quando a lista VOZES mudar.
 *   node --env-file=.env.local scripts/amostras-voz.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { FieldValue } from 'firebase-admin/firestore';
import { custoDoUso, precoVigente, type PrecoModelo } from '../lib/catalogo.ts';
import { competencia } from '../lib/orcamento.ts';
import { VOZES } from '../lib/tipos.ts';
import { MODELOS, gerarFala } from '../processador/gemini.ts';
import { db } from '../processador/firestore.ts';

const FRASE = 'Oi! Esta é a voz que vai narrar os seus Reels. Salve este vídeo para testar amanhã.';
const dia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const catalogo = (await db().collection('catalogoModelos').get()).docs.map((d) => d.data() as PrecoModelo);
const preco = precoVigente(catalogo, MODELOS.fala, 'tts', dia);
mkdirSync('public/vozes', { recursive: true });
let total = 0;
for (const voz of VOZES) {
  const r = await gerarFala(FRASE, voz);
  if (!r.ok) throw new Error(`${voz}: ${r.erro}`);
  writeFileSync(`public/vozes/${voz}.wav`, r.wav);
  const custo = preco ? custoDoUso(preco, r.uso) : 0;
  total += custo;
  const comp = competencia(new Date());
  await db().collection('custos').add({ item: 'painel', etapa: 'tts', modelo: MODELOS.fala, uso: r.uso, custo, competencia: comp, em: new Date().toISOString() });
  await db().doc(`custosMes/${comp}`).set({ real: FieldValue.increment(custo) }, { merge: true });
  console.log(`${voz}: ${r.wav.length} bytes, R$ ${custo.toFixed(5)}`);
}
console.log(`total R$ ${total.toFixed(5)}`);
