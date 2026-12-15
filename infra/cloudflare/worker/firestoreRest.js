// Firestore pela REST, com JWT da conta de serviço assinado por WebCrypto (sem SDK no Worker).

const cod = new TextEncoder();
const b64url = (bytes) => {
  let bin = '';
  for (const b of new Uint8Array(bytes)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const b64urlTexto = (s) => b64url(cod.encode(s));

async function chavePrivada(pem) {
  const corpo = pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(corpo), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
}

/** JWT RS256 para trocar por access token (escopo datastore, 1 h). */
export async function assinarJwt(saJson, agoraS = Math.floor(Date.now() / 1000)) {
  const sa = JSON.parse(saJson);
  const cab = b64urlTexto(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const carga = b64urlTexto(JSON.stringify({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/datastore',
    aud: 'https://oauth2.googleapis.com/token',
    iat: agoraS,
    exp: agoraS + 3600,
  }));
  const ass = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', await chavePrivada(sa.private_key), cod.encode(`${cab}.${carga}`));
  return `${cab}.${carga}.${b64url(ass)}`;
}

const cache = new Map(); // client_email → { token, expiraEm }

/** Access token do Google, reaproveitado até 5 min antes de vencer. */
export async function tokenGoogle(saJson, agoraS = Math.floor(Date.now() / 1000)) {
  const email = JSON.parse(saJson).client_email;
  const c = cache.get(email);
  if (c && c.expiraEm - 300 > agoraS) return c.token;
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: await assinarJwt(saJson, agoraS) }),
  });
  if (!r.ok) throw new Error(`oauth2 ${r.status}`);
  const j = await r.json();
  cache.set(email, { token: j.access_token, expiraEm: agoraS + Number(j.expires_in ?? 3600) });
  return j.access_token;
}

/** Cria um documento com id automático; campos só texto. */
export async function criarDocumento(projeto, colecao, campos, token) {
  const fields = Object.fromEntries(Object.entries(campos).map(([k, v]) => [k, { stringValue: String(v) }]));
  const r = await fetch(`https://firestore.googleapis.com/v1/projects/${projeto}/databases/(default)/documents/${colecao}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ fields }),
  });
  if (!r.ok) throw new Error(`firestore ${r.status}`);
  return r.json();
}

/** Valor da REST → JS (texto, número, booleano, mapa, lista, data como ISO). */
export function deValor(v) {
  if (!v || 'nullValue' in v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, deValor(x)]));
  if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(deValor);
  return null;
}

/** Lê um documento (`colecao/id`); `null` se não existir. */
export async function lerDocumento(projeto, caminho, token) {
  const r = await fetch(`https://firestore.googleapis.com/v1/projects/${projeto}/databases/(default)/documents/${caminho}`, { headers: { authorization: `Bearer ${token}` } });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`firestore ${r.status}`);
  return deValor({ mapValue: { fields: (await r.json()).fields ?? {} } });
}

/** Soma 1 em cada campo de `contadores` e grava `fixos` (texto), criando o documento se preciso, numa gravação só. */
export async function somarCampos(projeto, caminho, fixos, contadores, token) {
  const nome = `projects/${projeto}/databases/(default)/documents/${caminho}`;
  const r = await fetch(`https://firestore.googleapis.com/v1/projects/${projeto}/databases/(default)/documents:commit`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      writes: [{
        update: { name: nome, fields: Object.fromEntries(Object.entries(fixos).map(([k, v]) => [k, { stringValue: String(v) }])) },
        updateMask: { fieldPaths: Object.keys(fixos) },
        updateTransforms: contadores.map((c) => ({ fieldPath: c, increment: { integerValue: '1' } })),
      }],
    }),
  });
  if (!r.ok) throw new Error(`firestore ${r.status}`);
}
