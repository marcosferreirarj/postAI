// Referência visual (imagem ou vídeo) para "Novo tema" e "Gerar 5 ideias": regras puras, anexos no gerarJson e prompts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHAVE_REF, chaveReferencia, juntarBriefing, mimeParaGemini, validarReferencia } from '../lib/referencia.ts';

test('validarReferencia: tipos e limites', () => {
  assert.equal(validarReferencia('image/jpeg', 1000), null);
  assert.equal(validarReferencia('video/mp4', 14 * 1024 * 1024), null);
  assert.match(validarReferencia('video/mp4', 14 * 1024 * 1024 + 1), /14 MB/);
  assert.match(validarReferencia('image/jpeg', 1_600_000), /1,5 MB/);
  assert.match(validarReferencia('image/heic', 1000), /imagem|vídeo/i);
  assert.match(validarReferencia('video/mp4', 0), /14 MB|vazio/i);
});

test('chaveReferencia e CHAVE_REF', () => {
  const u = '123e4567-e89b-12d3-a456-426614174000';
  assert.equal(chaveReferencia('video/quicktime', u), `envios/ref-${u}.mov`);
  assert.ok(CHAVE_REF.test(chaveReferencia('video/mp4', u)));
  assert.ok(!CHAVE_REF.test(`envios/${u}.mp4`)); // envio de post pronto não é referência
  assert.ok(!CHAVE_REF.test(`envios/ref-${u}.mp4/../x`));
});

test('mimeParaGemini: .mov do iPhone vai como video/mov (o Gemini não lista video/quicktime)', () => {
  const u = '123e4567-e89b-12d3-a456-426614174000';
  assert.equal(mimeParaGemini(`envios/ref-${u}.mov`), 'video/mov');
  assert.equal(mimeParaGemini(`envios/ref-${u}.mp4`), 'video/mp4');
  assert.equal(mimeParaGemini(`envios/ref-${u}.webm`), 'video/webm');
});

test('juntarBriefing: não perde o que o dono escreveu', () => {
  assert.equal(juntarBriefing('', 'B'), 'B');
  assert.equal(juntarBriefing('A', 'B'), 'A\n\nB');
  assert.equal(juntarBriefing('A'.repeat(1990), 'B'.repeat(50)).length, 2000);
});

// ---------- gerarJson com anexos e prompts ----------

import { gerarJson, usarChaveGemini } from '../processador/gemini.ts';
import { promptAnalise, promptIdeias } from '../processador/prompts.ts';

usarChaveGemini(async () => 'chave-teste');
const KIT = { sobreNegocio: 'Clínica de fisioterapia', corPrincipal: '#123456', corTexto: '#ffffff', corDestaque: '#ff0000', paleta: '', tom: 'próximo', cta: 'Agende', clichesProibidos: '' };

test('gerarJson manda os anexos antes do texto', async () => {
  const original = globalThis.fetch;
  const corpos = [];
  globalThis.fetch = async (_u, init) => {
    corpos.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"a":1}' }] } }] }), { status: 200 });
  };
  try {
    const r = await gerarJson('oi', {}, { anexos: [{ bytes: Buffer.from('xyz'), mime: 'video/mp4' }] });
    assert.equal(r.ok, true);
    assert.deepEqual(corpos[0].contents[0].parts, [{ inlineData: { mimeType: 'video/mp4', data: Buffer.from('xyz').toString('base64') } }, { text: 'oi' }]);
  } finally {
    globalThis.fetch = original;
  }
});

test('promptAnalise e promptIdeias com referência proíbem copiar', () => {
  assert.match(promptAnalise({ kit: KIT, video: true }), /não copie|nunca transcreva/i);
  assert.match(promptAnalise({ kit: KIT, video: true }), /ritmo/i);
  assert.doesNotMatch(promptAnalise({ kit: KIT, video: false }), /ritmo/i);
  assert.match(promptIdeias({ pedido: '', hoje: '11/12/2026', kit: null, insights: [], datas: false, referencia: 'imagem' }), /referência anexada/i);
  assert.doesNotMatch(promptIdeias({ pedido: '', hoje: '11/12/2026', kit: null, insights: [], datas: false }), /referência anexada/i);
});

test('gerarJson respeita timeoutMs: o painel desiste antes do teto da Vercel', { timeout: 5_000 }, async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (_u, init) => new Promise((_ok, falha) => init.signal.addEventListener('abort', () => falha(init.signal.reason)));
  try {
    const r = await gerarJson('oi', {}, { timeoutMs: 50 });
    assert.equal(r.ok, false);
    assert.match(r.erro, /sem resposta/i);
  } finally {
    globalThis.fetch = original;
  }
});

test('referência: o assunto vem dela; o negócio só no ângulo e na chamada para ação', () => {
  const tema = promptAnalise({ kit: KIT, video: true });
  const ideias = promptIdeias({ pedido: '', hoje: '11/12/2026', kit: null, insights: [], datas: false, referencia: 'video' });
  for (const p of [tema, ideias]) {
    assert.match(p, /mantenha o assunto da referência/i);
    assert.doesNotMatch(p, /adapte ao negócio|adaptado ao negócio/i);
  }
});
