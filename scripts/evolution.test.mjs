import assert from 'node:assert/strict';
import { test } from 'node:test';
import { corpoCriarInstancia, estadoDaResposta, qrDaResposta } from '../lib/evolution.ts';

test('qrDaResposta lê o QR do create e do connect, e devolve null quando já conectado', () => {
  assert.equal(qrDaResposta({ qrcode: { base64: 'data:image/png;base64,AAA' } }), 'data:image/png;base64,AAA');
  assert.equal(qrDaResposta({ base64: 'data:image/png;base64,BBB', code: 'x' }), 'data:image/png;base64,BBB');
  assert.equal(qrDaResposta({ base64: 'CCC' }), 'data:image/png;base64,CCC', 'acrescenta o prefixo se vier cru');
  assert.equal(qrDaResposta({ instance: { state: 'open' } }), null);
});

test('estadoDaResposta: 404 = não existe; senão lê instance.state', () => {
  assert.deepEqual(estadoDaResposta(404, null), { existe: false, estado: 'inexistente' });
  assert.deepEqual(estadoDaResposta(200, { instance: { instanceName: 'kinamidia', state: 'open' } }), { existe: true, estado: 'open' });
  assert.deepEqual(estadoDaResposta(200, {}), { existe: true, estado: 'desconhecido' });
});

test('corpoCriarInstancia aponta o webhook para o Worker só com MESSAGES_UPSERT', () => {
  const c = corpoCriarInstancia('kinamidia', 'https://w.dev', 'seg');
  assert.equal(c.instanceName, 'kinamidia');
  assert.equal(c.integration, 'WHATSAPP-BAILEYS');
  assert.equal(c.qrcode, true);
  assert.deepEqual(c.webhook, { url: 'https://w.dev/whatsapp/seg', byEvents: false, base64: false, events: ['MESSAGES_UPSERT'] });
});
