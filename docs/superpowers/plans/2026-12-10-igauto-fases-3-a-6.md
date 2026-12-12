# postAI — Fases 3 a 6 (geração, aprovação, publicação, vídeo, insights) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar o postAI funcionando de ponta a ponta: agenda/“Gerar agora” → geração com Gemini → aprovação (painel ou WhatsApp) → publicação no Instagram com rótulo de IA → insights e renovação do token, dentro do teto de R$ 59,80/mês.

**Architecture:** O container da VM (`kinamidia-processador`, Node 24 executando TypeScript por type stripping, `firebase-admin`) roda todas as tarefas em segundo plano, num laço com 1 job por vez. O Cloudflare Worker `kinamidia-worker` fica só com o que precisa ser público: webhook da Evolution (grava a mensagem crua no Firestore por REST) e o R2 (upload autenticado da VM, download por link assinado para a Meta e para as prévias do painel). A Vercel continua só com o painel (Server Actions leves). Regras puras ficam em `lib/` e são importadas pelo painel, pela VM e pelo Worker.

**Tech Stack:** Next.js 16 / React 19 / TS / Tailwind 4 (painel, Vercel `gru1`); Node 24 + firebase-admin 14 + FFmpeg + whisper.cpp (VM); Cloudflare Workers + R2 (JS, wrangler 4); Firestore (`kinamidia1`, plano grátis); Gemini API por `fetch`; Instagram Graph API v27.0 (Instagram Login); Evolution API v2.3.x; testes `node:test`.

**Spec:** `Plano consolidado — Automação de Instagram (n8n + Gemini + Painel).md` (raiz) + decisões em `docs/SPRINT.md` §1 e na memória: Vercel só painel; VM processa; Worker na borda; R2 para arquivos; só produção; testes locais contra produção.

## Global Constraints

- Nada em segundo plano na Vercel. Nada de `app/api/cron`. Server Actions só leem/gravam Firestore ou chamam uma API rápida (Evolution, Graph `/me`).
- Nunca tocar nos containers, redes ou compose do cotemais na VM; o postAI usa só o projeto compose `kinamidia` em `/opt/kinamidia`.
- Pure modules em `lib/` importam com extensão `.ts` relativa (sem `@/`, sem `server-only`), para rodar no Node da VM e nos testes.
- Teto R$ 59,80/mês; recusa reserva acima de R$ 56,81; alertas em 50/80/100% (já em `lib/orcamento.ts`).
- Modelos: texto `gemini-3.8-flash`; imagem `gemini-nano-banana-2.1` (`imageSize:"2K"`, `aspectRatio:"4:5"`); TTS `gemini-3.8-flash-tts` (vozes Kore/Puck, saída WAV 24 kHz mono 16-bit); vídeo `gemini-omni-1.2-flash` pela Interactions API (`POST /v1beta/interactions`, `background:true`, `response_format:{type:"video",aspect_ratio:"9:16",resolution:"720p",duration:"<n>s"}`), clipes de 3 a 15 s.
- Roteiro ≈ 2,7 palavras/s; `atempo` só até 1,15. Prompts do Omni em inglês, personagem sempre igual, só som ambiente, sempre terminar com "No text, no subtitles, no logos, no watermarks on screen".
- Reel: 1080x1920, 30 fps, H.264 CRF 19, AAC 160k, `+faststart`; Omni 720x1280 escalado com lanczos; Ken Burns 6–7% alternando; legenda ASS Inter Display Black 78, contorno 7, MarginV 420, blocos de até 3 palavras, palavra falada amarela, pop na 1ª; narração 1.0, ambiente 0.25, fade-out 0,3 s. Híbrido: 20 s alvo, abertura = últimos 6 s de um clipe Omni de 6 s; cenas restantes = quadros extraídos do próprio clipe com Ken Burns (custo zero de imagem). Omni puro: 15 s, 1 clipe.
- Instagram: `graph.instagram.com/v27.0`; imagem só JPEG; `is_ai_generated=true` (no carrossel só no pai); `share_to_feed=true` nos Reels; consultar `content_publishing_limit` antes; container criado só na hora de publicar, descartado se passar de 23 h.
- WhatsApp: `A 123` aprova, `R 123 motivo` pede refação; só o número de `config/perfil.numeroWhatsapp` é aceito.
- Token da Meta cifrado AES-256-GCM em `config/perfil.tokenCifrado`, chave `POSTAI_CHAVE_CRIPTO` (Vercel + VM). Renovar quando faltar < 20 dias; alerta se < 10 dias e a renovação falhar.
- Testes manuais: local contra produção (`npm run dev` na porta 3001; processador com `node processador/index.ts --uma-vez <tarefa>`), desligar o que subir.

## Review Focus

1. Item travado em `GERANDO` se a VM reiniciar no meio de uma etapa → a etapa é idempotente: rodar de novo a mesma `etapa` refaz só ela (teste em Task 9: `proximaEtapa` + etapa repetida não cobra reserva duas vezes).
2. Duas cópias do laço (restart rápido do container) publicando o mesmo item → trava por transação `APROVADO→PUBLICANDO` com `travaPublicacaoAte`, e `igMediaId` checado antes de criar container (teste em Task 11).
3. Mensagem do WhatsApp de outro número, ou `A 999` de item inexistente/não pendente → ignorada e registrada como recusada, com resposta só para o número permitido (teste em Task 2 e Task 10).
4. Orçamento estourado no meio de um Reel (Omni falha e reprocessa) → cada tentativa registra custo real; reserva nunca negativa; item vira `ERRO` após 3 falhas da mesma etapa (teste em Task 9).
5. Link de mídia vencido ou adulterado chegando ao Worker → 403, nunca serve o objeto (teste em Task 4).

---

## File Structure

```
lib/                      (puro, compartilhado)
  whatsappComando.ts      lerComando, numeroDoJid
  assinatura.ts           assinarChave, urlAssinada, conferirAssinatura (WebCrypto)
  cripto.ts               cifrar, decifrar (AES-256-GCM, node:crypto)
  agenda.ts               vagasNaJanela
  roteiro.ts              orcamentoDePalavras, fatorAtempo
  legendas.ts             tempoAss, blocos, gerarAss
  pipeline.ts             ETAPAS, proximaEtapa, decidirRubrica, MAX_TENTATIVAS
  tipos.ts                (ampliar Item, Perfil)
processador/              (VM)
  index.ts  ambiente.ts  firestore.ts  gemini.ts  instagram.ts  evolution.ts
  midia.ts  ffmpeg.ts  whisper.ts  custos.ts  alerta.ts  prompts.ts
  tarefas/{saude,despacho,pipeline,publicar,whatsapp,insights,token,backup}.ts
  Dockerfile  package.json  docker-compose.yml
infra/cloudflare/worker/  worker.js  firestoreRest.js  worker.test.mjs  wrangler.toml
app/(painel)/             configuracoes/, whatsapp/, temas (Gerar agora), Início (prévias)
scripts/*.test.mjs        testes das regras puras
infra/scripts/deploy-processador.sh
```

`infra/render/` é substituído por `processador/` (Task 13).

---

### Task 1: Segredos, variáveis e chave de criptografia

**Files:** Modify: `.env.local.example`, `docs/SPRINT.md`

**Interfaces:**
- Produces (variáveis): Vercel Production + `.env.local`: `POSTAI_CHAVE_CRIPTO`, `MIDIA_SEGREDO`, `WORKER_URL`, `EVOLUTION_URL`, `EVOLUTION_APIKEY`, `EVOLUTION_INSTANCIA=kinamidia`, `WHATSAPP_WEBHOOK_SEGREDO`. VM `/opt/kinamidia/.env` (chmod 600): os mesmos + `GEMINI_API_KEY`, `ARQUIVOS_SEGREDO`. Worker secrets: `ARQUIVOS_SEGREDO`, `MIDIA_SEGREDO`, `WHATSAPP_WEBHOOK_SEGREDO`, `FIREBASE_SA_JSON` (conta `kinamidia-worker`, `roles/datastore.user`). Remover do Worker `POSTAI_CHAVE_CRIPTO` e `GEMINI_API_KEY` (não são mais usados lá).

- [ ] **Step 1:** Gerar cada segredo com `crypto.randomBytes(32).toString('base64url')` sem imprimir; Evolution URL/apikey copiados de `../kina/.env.local` (`EVOLUTION_URL`, `EVOLUTION_APIKEY`); Gemini de `../kina/.env.local` `GEMINI_API_KEY`.
- [ ] **Step 2:** Cadastrar na Vercel (`vercel env add … production --sensitive`), no `.env.local`, no Worker (`wrangler secret put`) e gravar `processador/.env.vm` só no scratchpad até o deploy (Task 13 copia para a VM e apaga).
- [ ] **Step 3:** Verificar: `vercel env ls production` lista os 7 nomes; `wrangler secret list` lista os 4 nomes.

### Task 2: Comando do WhatsApp

**Files:** Create `lib/whatsappComando.ts`; Test `scripts/whatsapp.test.mjs`

**Interfaces:**
- Produces: `type Comando = { acao: 'aprovar' | 'refazer'; codigo: number; motivo: string }`; `lerComando(texto: string): Comando | null`; `numeroDoJid(jid: string): string` (só dígitos de `…@s.whatsapp.net`; `''` para outros sufixos).

- [ ] **Step 1: Testes**
```js
assert.deepEqual(lerComando('A 123'), { acao: 'aprovar', codigo: 123, motivo: '' });
assert.deepEqual(lerComando('  a   7 '), { acao: 'aprovar', codigo: 7, motivo: '' });
assert.deepEqual(lerComando('A12'), { acao: 'aprovar', codigo: 12, motivo: '' });
assert.deepEqual(lerComando('R 12 legenda fraca'), { acao: 'refazer', codigo: 12, motivo: 'legenda fraca' });
assert.equal(lerComando('R 12'), null);        // refazer exige motivo
assert.equal(lerComando('ok'), null);
assert.equal(lerComando('A abc'), null);
assert.equal(lerComando('A 0'), null);
assert.equal(numeroDoJid('5521999998888@s.whatsapp.net'), '5521999998888');
assert.equal(numeroDoJid('123@lid'), '');
assert.equal(numeroDoJid('1203630@g.us'), '');
```
- [ ] **Step 2:** `npm test` → falha (módulo não existe). **Step 3:** implementar com `/^\s*([ar])\s*(\d+)\s*(.*?)\s*$/i`. **Step 4:** `npm test` passa.

### Task 3: Assinatura de links e criptografia do token

**Files:** Create `lib/assinatura.ts`, `lib/cripto.ts`; Test `scripts/seguranca.test.mjs`

**Interfaces:**
- Produces: `assinarChave(segredo: string, chave: string, expiraEm: number): Promise<string>` (HMAC-SHA256 de `` `${chave}\n${expiraEm}` `` em base64url, `crypto.subtle`); `urlAssinada(base: string, segredo: string, chave: string, validadeS: number, agoraS?: number): Promise<string>` → `${base}/m/${chave}?e=<expira>&s=<assinatura>`; `conferirAssinatura(segredo, chave, e: string | null, s: string | null, agoraS?: number): Promise<boolean>` (comparação em tempo constante).
- Produces: `cifrar(texto: string, chaveB64: string): string` → `v1.<iv>.<tag>.<dados>` (base64url); `decifrar(cifrado: string, chaveB64: string): string` (lança se adulterado, chave errada ou chave ≠ 32 bytes).

- [ ] **Step 1: Testes**
```js
const url = await urlAssinada('https://w', 'seg', 'publicacao/1/a.jpg', 3600, 1000);
const u = new URL(url);
assert.equal(u.pathname, '/m/publicacao/1/a.jpg');
assert.ok(await conferirAssinatura('seg', 'publicacao/1/a.jpg', u.searchParams.get('e'), u.searchParams.get('s'), 2000));
assert.ok(!(await conferirAssinatura('seg', 'publicacao/1/b.jpg', u.searchParams.get('e'), u.searchParams.get('s'), 2000)));
assert.ok(!(await conferirAssinatura('seg', 'publicacao/1/a.jpg', u.searchParams.get('e'), u.searchParams.get('s'), 4601))); // vencido
assert.ok(!(await conferirAssinatura('outro', 'publicacao/1/a.jpg', u.searchParams.get('e'), u.searchParams.get('s'), 2000)));
assert.ok(!(await conferirAssinatura('seg', 'x', null, null, 0)));
const k = randomBytes(32).toString('base64url');
assert.equal(decifrar(cifrar('token-123', k), k), 'token-123');
assert.throws(() => decifrar(cifrar('t', k).slice(0, -2) + 'AA', k));
assert.throws(() => decifrar(cifrar('t', k), randomBytes(32).toString('base64url')));
assert.throws(() => cifrar('t', 'curta'));
```
- [ ] **Step 2–4:** falha → implementar → passa.

### Task 4: Worker de borda (R2 + webhook)

**Files:** Modify `infra/cloudflare/worker/worker.js`, `wrangler.toml`; Create `infra/cloudflare/worker/firestoreRest.js`, `worker.test.mjs`; Delete `tarefas.js`, `tarefas.test.mjs`

**Interfaces:**
- Consumes: `conferirAssinatura` (Task 3), `lerComando` não (o Worker não interpreta).
- Produces (HTTP):
  - `PUT /arquivos/<chave>` com `Authorization: Bearer <ARQUIVOS_SEGREDO>` e `Content-Type` → `env.MIDIA.put(chave, body, {httpMetadata:{contentType}})` → 201. `DELETE` idem → 204.
  - `GET /m/<chave>?e=&s=` → confere assinatura com `MIDIA_SEGREDO` → 200 com o objeto e `Content-Type` guardado; 403 se inválido; 404 se não existe.
  - `POST /whatsapp/<segredo>` → 404 se o hash do segredo ≠ `WHATSAPP_WEBHOOK_SEGREDO`; se `event==='messages.upsert'` e `!data.key.fromMe`, cria em `entradaWhatsapp` `{ jid: data.key.remoteJid, texto: data.message.conversation ?? data.message.extendedTextMessage.text ?? '', recebidoEm: ISO }` e responde 200; qualquer outra coisa → 200 sem gravar.
  - Resto → 404. Sem `scheduled`.
- `firestoreRest.js`: `tokenGoogle(saJson: string, agoraS?: number): Promise<string>` (JWT RS256 por `crypto.subtle`, escopo `https://www.googleapis.com/auth/datastore`, cache em variável de módulo até 5 min antes de vencer); `criarDocumento(projeto, colecao, campos: Record<string,string>, token, fetchFn = fetch): Promise<void>`.
- `wrangler.toml`: `workers_dev = true`, sem `[triggers]`, `[[r2_buckets]] binding = "MIDIA", bucket_name = "kinamidia-midia"`, `[vars] FIREBASE_PROJECT_ID = "kinamidia1"`.

- [ ] **Step 1: Testes** (`worker.test.mjs`, env falso com `MIDIA` em memória `{put,get,delete}` e `fetch` global trocado por um espião):
```js
// PUT sem token → 401; com token → 201 e objeto gravado com contentType
// GET /m com link de urlAssinada válido → 200, mesmo corpo e content-type; adulterado → 403; vencido → 403; inexistente válido → 404
// POST /whatsapp/errado → 404; /whatsapp/<certo> com fromMe:true → 200 sem chamar fetch do Firestore
// /whatsapp/<certo> com mensagem 'A 1' de 5521…@s.whatsapp.net → 200 e 1 chamada POST para …/documents/entradaWhatsapp com fields.texto.stringValue==='A 1'
// tokenGoogle com chave RSA gerada no teste: JWT de 3 partes, header {alg:'RS256'}, payload.scope correto, assinatura confere com a chave pública
```
- [ ] **Step 2–4:** falha → implementar → `npm test` passa.
- [ ] **Step 5:** Criar bucket e ciclo de vida, publicar e conferir:
```bash
npx wrangler@4 r2 bucket create kinamidia-midia
npx wrangler@4 r2 bucket lifecycle add kinamidia-midia publicacao-3d publicacao/ --expire-days 3
npx wrangler@4 r2 bucket lifecycle add kinamidia-midia backup-14d backup/ --expire-days 14
npx wrangler@4 deploy   # anota a URL *.workers.dev → WORKER_URL
curl -s -o /dev/null -w '%{http_code}' $WORKER_URL/qualquer   # 404
```

### Task 5: Tipos, perfil e configurações no painel

**Files:** Modify `lib/tipos.ts`, `lib/dados.ts`, `app/(painel)/acoes.ts`, `app/(painel)/layout.tsx`; Create `app/(painel)/configuracoes/page.tsx`

**Interfaces:**
- Produces em `lib/tipos.ts`:
```ts
interface Arquivo { chave: string; mime: string; tipo: 'imagem' | 'video' | 'audio' }
interface Item { /* atuais + */ temaId: string | null; tema: string; comentarioRefazer: string; reescritas: number;
  nota: number | null; arquivos: Arquivo[]; omniId: string | null; reservaRestante: number; tentativas: number;
  erro: string | null; igContainerId: string | null; igMediaId: string | null; publicadoEm: string | null;
  travaPublicacaoAte: string | null; duracaoAlvo: number | null }
interface Perfil { username: string; igUserId: string; numeroWhatsapp: string; voz: 'Kore' | 'Puck';
  tom: string; cta: string; paleta: string; clichesProibidos: string; tokenCifrado: string;
  tokenExpiraEm: string | null; tokenRenovadoEm: string | null; filasPausadas: Fila[] }
```
- Produces em `lib/dados.ts`: `lerPerfil(): Promise<Perfil>` (com padrões), `salvarPerfil(parcial: Partial<Perfil>): Promise<void>`.
- Server Actions: `salvarConfiguracoes(f)` (número só dígitos 12–13; voz ∈ Kore/Puck; textos ≤ 500); `salvarTokenMeta(f)` → `GET https://graph.instagram.com/v27.0/me?fields=user_id,username&access_token=…` (aceita resposta plana ou `{data:[…]}`) → grava `tokenCifrado=cifrar(token, POSTAI_CHAVE_CRIPTO)`, `igUserId`, `username`, `tokenExpiraEm = agora + 60 dias`; token nunca volta para a tela.
- Menu ganha "Configurações" e "WhatsApp".

- [ ] **Step 1:** Implementar; `npx tsc --noEmit` e `npm run build` passam.
- [ ] **Step 2:** Teste local (porta 3001): salvar número e kit; conferir `config/perfil` por REST; token inválido mostra erro legível.

### Task 6: Conexão do WhatsApp pelo painel

**Files:** Create `app/(painel)/whatsapp/page.tsx`, `lib/evolutionPainel.ts` (server-only)

**Interfaces:**
- Produces: `estadoInstancia(): Promise<{ existe: boolean; estado: string }>` (`GET /instance/connectionState/kinamidia`); `conectarInstancia(): Promise<{ ok: true; qrBase64: string | null; estado: string } | { ok: false; erro: string }>` — cria com `POST /instance/create {instanceName:'kinamidia', integration:'WHATSAPP-BAILEYS', qrcode:true, webhook:{url:`${WORKER_URL}/whatsapp/${WHATSAPP_WEBHOOK_SEGREDO}`, byEvents:false, base64:false, events:['MESSAGES_UPSERT']}}` se não existir, senão `GET /instance/connect/kinamidia`. Header `apikey: EVOLUTION_APIKEY`. Nunca lança; só toca a instância `kinamidia`.
- Página: estado atual, botão "Conectar / gerar QR", `<img src={qrBase64}>` com texto alternativo, botão "Atualizar".

- [ ] **Step 1:** Implementar; build passa.
- [ ] **Step 2:** Teste local: gerar o QR (instância criada); conferir `GET /instance/fetchInstances` mostra `kinamidia` com o webhook do Worker; nenhuma outra instância alterada.

### Task 7: Agenda, roteiro e legendas (regras puras)

**Files:** Create `lib/agenda.ts`, `lib/roteiro.ts`, `lib/legendas.ts`; Test `scripts/midia.test.mjs`

**Interfaces:**
- `vagasNaJanela(agendas: Agenda[], agora: Date, janelaMin: number): { agendaId: string; fila: Fila; chave: string; quando: string }[]` — horário em America/Sao_Paulo; vaga se `agora - janela < horário ≤ agora`; `chave = ${agendaId}_${AAAA-MM-DD}_${HH:MM}` (data de SP).
- `orcamentoDePalavras(duracaoS: number): number` (`Math.round(2.7 * d)`); `fatorAtempo(duracaoAudioS: number, alvoS: number): number | null` (≤ alvo → 1; ≤ 1,15× → razão; acima → `null`).
- `interface Palavra { texto: string; inicio: number; fim: number }`; `tempoAss(s: number): string`; `blocos(p: Palavra[], max = 3): Palavra[][]` (quebra também depois de `.`, `!`, `?`); `gerarAss(p: Palavra[]): string`.

- [ ] **Step 1: Testes**
```js
const seg = { id: 'a1', fila: 'post', dias: [1], horarios: ['09:00'], ativo: true };
assert.deepEqual(vagasNaJanela([seg], new Date('2026-12-14T12:05:00Z'), 15).map(v => v.chave), ['a1_2026-12-14_09:00']);
assert.equal(vagasNaJanela([seg], new Date('2026-12-14T12:20:00Z'), 15).length, 0);
assert.equal(vagasNaJanela([{ ...seg, ativo: false }], new Date('2026-12-14T12:05:00Z'), 15).length, 0);
assert.equal(vagasNaJanela([seg], new Date('2026-12-15T12:05:00Z'), 15).length, 0);
const noite = { ...seg, dias: [1], horarios: ['23:55'] };
assert.deepEqual(vagasNaJanela([noite], new Date('2026-12-15T03:05:00Z'), 15).map(v => v.chave), ['a1_2026-12-14_23:55']);
assert.equal(orcamentoDePalavras(20), 54);
assert.equal(fatorAtempo(20, 20), 1); assert.equal(fatorAtempo(18, 20), 1);
assert.ok(Math.abs(fatorAtempo(22, 20) - 1.1) < 1e-9); assert.equal(fatorAtempo(23.5, 20), null);
assert.equal(tempoAss(1.234), '0:00:01.23'); assert.equal(tempoAss(65.5), '0:01:05.50');
const p = 'Um dois três quatro. Cinco seis sete'.split(' ').map((t, i) => ({ texto: t, inicio: i, fim: i + 0.9 }));
assert.deepEqual(blocos(p).map(b => b.length), [3, 1, 3]);
const ass = gerarAss(p);
assert.match(ass, /PlayResX: 1080/); assert.match(ass, /PlayResY: 1920/);
assert.match(ass, /Inter Display Black,78/); assert.match(ass, /,7,0,2,\d+,\d+,420,/);
assert.equal((ass.match(/^Dialogue:/gm) || []).length, 7);
assert.match(ass, /\\c&H00FFFF&/);
```
- [ ] **Step 2–4:** falha → implementar → passa.

### Task 8: Pipeline (regras puras)

**Files:** Create `lib/pipeline.ts`; Test `scripts/pipeline.test.mjs`

**Interfaces:**
- `type Etapa = 'roteiro' | 'rubrica' | 'imagem' | 'laminas' | 'tts' | 'omni_iniciar' | 'omni_aguardar' | 'render' | 'pronto'`
- `ETAPAS: Record<Formato, Etapa[]>` = imagem `[roteiro, rubrica, imagem, pronto]`; carrossel `[roteiro, rubrica, imagem, laminas, pronto]`; reel_hibrido e reel_omni `[roteiro, rubrica, tts, omni_iniciar, omni_aguardar, render, pronto]`.
- `proximaEtapa(formato: Formato, atual: Etapa | null): Etapa`; `NOTA_MINIMA = 7`; `MAX_REESCRITAS = 2`; `MAX_TENTATIVAS = 3`; `decidirRubrica(nota: number, reescritas: number): 'seguir' | 'reescrever'`; `DURACAO_ALVO: Record<Formato, number | null>` = imagem/carrossel `null`, reel_hibrido `20`, reel_omni `15`.

- [ ] **Step 1: Testes**
```js
assert.equal(proximaEtapa('imagem', null), 'roteiro');
assert.equal(proximaEtapa('imagem', 'rubrica'), 'imagem');
assert.equal(proximaEtapa('carrossel', 'imagem'), 'laminas');
assert.equal(proximaEtapa('reel_hibrido', 'omni_aguardar'), 'render');
assert.equal(proximaEtapa('reel_omni', 'render'), 'pronto');
assert.equal(proximaEtapa('imagem', 'pronto'), 'pronto');
assert.equal(decidirRubrica(6.9, 0), 'reescrever');
assert.equal(decidirRubrica(7, 0), 'seguir');
assert.equal(decidirRubrica(3, 2), 'seguir');
```
- [ ] **Step 2–4:** falha → implementar → passa.

### Task 9: Processador — base, adaptadores e geração de posts

**Files:** Create `processador/{package.json,ambiente.ts,firestore.ts,gemini.ts,midia.ts,ffmpeg.ts,custos.ts,alerta.ts,evolution.ts,prompts.ts,index.ts}`, `processador/tarefas/{saude,despacho,pipeline}.ts`; Test `scripts/processador.test.mjs`

**Interfaces:**
- `gemini.ts` (nada lança, devolve `{ ok: true; dados } | { ok: false; erro }`): `gerarJson<T>(prompt: string, schema: object): Promise<R<{ dados: T; uso: Uso }>>` (`generationConfig.responseMimeType:'application/json'` + `responseJsonSchema`; se a API recusar o campo, cair para `responseFormat.text:{mimeType:'APPLICATION_JSON',schema}`); `gerarImagem(prompt): Promise<R<{ bytes: Buffer; mime: string; uso: Uso }>>`; `gerarFala(texto, voz): Promise<R<{ wav: Buffer; uso: Uso }>>`; `omniIniciar(prompt, duracaoS): Promise<R<{ id: string }>>`; `omniConsultar(id): Promise<R<{ status: string; video: Buffer | null; uso: Uso }>>`. Funções puras exportadas e testadas: `usoDoGemini(json): Uso` (`tokensEntrada = promptTokenCount`, `tokensSaida = candidatesTokenCount + thoughtsTokenCount`), `extrairImagem(json)` (pula `thought:true`), `extrairVideoOmni(json)` (`steps[type=model_output].content[type=video].data`), `usoDoOmni(json): Uso` (`usage.total_output_tokens`).
- `midia.ts`: `enviarArquivo(chave, bytes, mime): Promise<void>` (PUT no Worker); `linkPublico(chave, validadeS): Promise<string>` (`urlAssinada` com `MIDIA_SEGREDO`).
- `custos.ts`: `reservarItem(id): Promise<boolean>` (transação em `custosMes/{competencia}` + item: `reservar(mes, ESTIMATIVA_POR_FORMATO[formato])`; grava `reservaRestante`); `registrarCusto(id, etapa, modelo, uso): Promise<number>` (preço por `precoVigente(catálogo, modelo, etapa, hoje SP)`, `baixar`, doc em `custos`, alertas de `alertasPendentes` → `alerta`); `liberarReserva(id)`.
- `alerta.ts`: `alertar(texto: string, itemId?: string): Promise<void>` (doc em `logs` + `enviarTexto(perfil.numeroWhatsapp)` se houver número; nunca lança).
- `index.ts`: laço de 30 s; tarefas com intervalo (`saude` 60 s, `whatsapp` 30 s, `pipeline` 30 s, `despacho` 5 min, `publicar` 5 min, `insights` 24 h, `token` 24 h, `backup` 24 h), uma de cada vez; `--uma-vez <tarefa>` roda só ela e sai.
- `tarefas/despacho.ts`: `vagasNaJanela(agendas, agora, 6)` (janela > intervalo); para cada vaga sem item com `chaveIdempotencia == vaga.chave`, escolhe o tema ativo da fila com maior prioridade usado há mais tempo e cria `RASCUNHO` (`origem:'agenda'`, `id` pelo contador).
- `tarefas/pipeline.ts`: pega 1 item (`RASCUNHO` ou `REFAZER` → `reservarItem`; se recusado: alerta uma vez por mês por fila e pausa; senão `GERANDO`/`roteiro`); `GERANDO` → executa a etapa atual; sucesso avança `proximaEtapa` e zera `tentativas`; falha soma `tentativas`; `tentativas ≥ MAX_TENTATIVAS` → `ERRO` + `liberarReserva` + `alertar`. Etapas desta task: `roteiro` (JSON `{roteiro, legenda, promptImagem}` com kit de marca, tema, comentário de refação, top insights), `rubrica` (`{nota, problemas}` → `decidirRubrica`; reescrever volta a `roteiro` com `reescritas+1`), `imagem` (JPEG 1080x1350 por `ffmpeg.paraJpeg`, chave `itens/<id>/capa.jpg`), `laminas` (4 lâminas de texto 1080x1350 por FFmpeg `drawtext` com a paleta, a partir dos tópicos do roteiro), `pronto` → `PENDENTE_APROVACAO` + `liberarReserva` + WhatsApp `Item <id> pronto (<formato>): <legenda 200 chars>\n<link 7 dias>\nResponda A <id> para aprovar ou R <id> motivo`.

- [ ] **Step 1:** Testes das funções puras de `gemini.ts` com respostas de exemplo (texto JSON, imagem com parte `thought`, interação Omni concluída, uso).
- [ ] **Step 2–4:** falha → implementar → `npm test` passa.
- [ ] **Step 5:** Teste real local contra produção: tema de teste → "Gerar agora" (Task 12) ou doc criado por REST → `node processador/index.ts --uma-vez pipeline` repetido até `PENDENTE_APROVACAO`; conferir capa no R2 por `linkPublico`, `custos` com custo real ≈ R$ 0,36–0,72 e `custosMes` sem reserva pendente.

### Task 10: Aprovação pelo WhatsApp (processador)

**Files:** Create `processador/tarefas/whatsapp.ts`; Test `scripts/processador.test.mjs` (função pura)

**Interfaces:**
- Consumes: `lerComando`, `numeroDoJid`, `decidir` (lib/fluxo), `entradaWhatsapp` gravada pelo Worker.
- Produces: `interpretarEntrada(entrada: { jid: string; texto: string }, numeroPermitido: string): { tipo: 'ignorar' } | { tipo: 'invalido' } | { tipo: 'comando'; comando: Comando }` (pura); tarefa lê até 20 docs de `entradaWhatsapp`, aplica `decidirItem` (mesma transação do painel, `canal:'whatsapp'`), responde ao número permitido ("Item 12 aprovado." / "Item 12 não está pendente." / "Não entendi. Use A 12 ou R 12 motivo.") e apaga o doc. Refazer guarda `comentarioRefazer`.

- [ ] **Step 1: Testes**
```js
assert.deepEqual(interpretarEntrada({ jid: '5521999@s.whatsapp.net', texto: 'A 3' }, '5521999'), { tipo: 'comando', comando: { acao: 'aprovar', codigo: 3, motivo: '' } });
assert.deepEqual(interpretarEntrada({ jid: '5511000@s.whatsapp.net', texto: 'A 3' }, '5521999'), { tipo: 'ignorar' });
assert.deepEqual(interpretarEntrada({ jid: '5521999@s.whatsapp.net', texto: 'oi' }, '5521999'), { tipo: 'invalido' });
assert.deepEqual(interpretarEntrada({ jid: '5521999@s.whatsapp.net', texto: 'A 3' }, ''), { tipo: 'ignorar' });
```
- [ ] **Step 2–4:** falha → implementar → passa. Mover `decidirItem` para um módulo importável pelos dois lados: `lib/aprovacao.ts` recebendo o `Firestore` como parâmetro (`decidirItem(db, codigo, acao, comentario, origem, canal)`), e `lib/dados.ts` passa a chamá-lo.
- [ ] **Step 5:** Teste real: enviar `A <id>` do número permitido para o robô → item `APROVADO`, resposta recebida.

### Task 11: Publicação no Instagram

**Files:** Create `processador/instagram.ts`, `processador/tarefas/publicar.ts`; Test `scripts/processador.test.mjs`

**Interfaces:**
- `instagram.ts` (nada lança): `limite(igId, token): Promise<R<{ usado: number; total: number }>>`; `criarContainer(igId, token, params: Record<string,string>): Promise<R<string>>`; `statusContainer(id, token): Promise<R<string>>`; `publicar(igId, token, containerId): Promise<R<string>>`; `renovarToken(token): Promise<R<{ token: string; expiraEmS: number }>>`; `insightsDaMidia(mediaId, token, reels: boolean): Promise<R<Record<string, number>>>`. Pura e testada: `paramsDoItem(item: Item, urls: string[]): { filhos: Record<string,string>[]; pai: Record<string,string> }` — imagem: pai `{image_url, caption, is_ai_generated:'true'}`, sem filhos; carrossel: filhos `{image_url, is_carousel_item:'true'}` (sem `is_ai_generated`), pai `{media_type:'CAROUSEL', children:'<ids>', caption, is_ai_generated:'true'}` (children preenchido depois); reel: pai `{media_type:'REELS', video_url, caption, share_to_feed:'true', is_ai_generated:'true'}`.
- `tarefas/publicar.ts`: transação `APROVADO` (ou `PUBLICANDO` com `travaPublicacaoAte` vencida) → `PUBLICANDO` + trava 15 min; se `igMediaId` já existe → `PUBLICADO`; confere limite (`usado < total`); copia arquivos para `publicacao/<id>/…` (PUT) e gera links de 2 h; cria filhos, pai; consulta `status_code` a cada 20 s até `FINISHED` (máx. 5 min; `ERROR`/`EXPIRED` → falha); publica; grava `igMediaId`, `publicadoEm`, `PUBLICADO`; WhatsApp "Item N publicado". Falha → volta a `APROVADO` com `tentativas+1`; 3 falhas → `ERRO` + alerta.

- [ ] **Step 1: Testes** de `paramsDoItem` para os 3 casos (chaves exatas acima; filho de carrossel sem `is_ai_generated`).
- [ ] **Step 2–4:** falha → implementar → passa.
- [ ] **Step 5:** Teste real (precisa do token da Meta e do R2): aprovar o post da Task 9 → `--uma-vez publicar` → post no perfil com rótulo "Feito com IA"; rodar `--uma-vez publicar` de novo não duplica.

### Task 12: Painel — gerar agora, prévias e situação dos itens

**Files:** Modify `app/(painel)/temas/page.tsx`, `app/(painel)/page.tsx`, `app/(painel)/itens/page.tsx`, `app/(painel)/acoes.ts`, `lib/dados.ts`; Create `lib/midiaPainel.ts` (server-only: `linkPrevia(chave)` = `urlAssinada(WORKER_URL, MIDIA_SEGREDO, chave, 3600)`)

**Interfaces:**
- Action `gerarAgora(f)` (temaId + formato da fila do tema) → cria item `RASCUNHO` `origem:'manual'` com `temaId`, `tema`, `duracaoAlvo = DURACAO_ALVO[formato]`. O item manual de texto da Fase 2 continua.
- Início: cada pendente mostra roteiro, legenda e prévias (`<img>`/`<video controls>` com `linkPrevia`), nota da rubrica e custo real somado do item.
- Itens: coluna Etapa e Erro; botão "Tentar de novo" para `ERRO` (volta a `GERANDO` com `tentativas:0` na mesma etapa).

- [ ] **Step 1:** Implementar; build passa. **Step 2:** teste local no fluxo da Task 9.

### Task 13: Vídeo (TTS, Omni, alinhamento, FFmpeg) e deploy do processador na VM

**Files:** Create `processador/whisper.ts`, `processador/Dockerfile`, `processador/docker-compose.yml`, `infra/scripts/deploy-processador.sh`; Modify `processador/ffmpeg.ts`, `processador/tarefas/pipeline.ts`; Delete `infra/render/`, `infra/scripts/deploy-render.sh`

**Interfaces:**
- Etapas: `tts` (roteiro com instrução de estilo no início; WAV → R2 `itens/<id>/narracao.wav`; `fatorAtempo` null → volta a `roteiro` pedindo texto mais curto, conta como reescrita); `omni_iniciar` (prompt em inglês do roteiro + regras; duração 6 s no híbrido, 15 s no Omni puro; grava `omniId`); `omni_aguardar` (consulta; `in_progress` → fica na etapa sem contar tentativa; `completed` → vídeo para `itens/<id>/omni.mp4` + custo; `failed` → tentativa); `render` (baixa entradas, `alinhar(wav)` → `Palavra[]`, `gerarAss`, `montarReel`, envia `itens/<id>/reel.mp4`).
- `whisper.ts`: `alinhar(caminhoWav: string): Promise<Palavra[]>` — `whisper-cli -m /modelos/ggml-base.bin -l pt -ml 1 -sow -oj` e lê o JSON (`transcription[].offsets` em ms).
- `ffmpeg.ts`: `paraJpeg(entrada: Buffer, largura, altura): Promise<Buffer>`; `laminaTexto(texto: string, paleta: {fundo: string; texto: string}): Promise<Buffer>`; `quadros(videoMp4: string, n: number): Promise<string[]>`; `montarReel(e: { omni: string; narracao: string; ass: string; atempo: number; hibrido: boolean; duracaoAlvo: number; saida: string }): Promise<void>` com os parâmetros de Global Constraints.
- `Dockerfile` (contexto = raiz do repo): estágio 1 compila whisper.cpp (tag estável) e baixa `ggml-base.bin`; estágio 2 `node:24-slim` + `ffmpeg` + `fonts`: Inter Display Black (`/usr/share/fonts/inter`); copia `lib/` e `processador/`; `CMD ["node","processador/index.ts"]`. Compose: `container_name: kinamidia-processador`, `env_file: .env`, credencial em `/run/kinamidia/credencial.json`, limites `cpus: '1.5'`, `memory: 2g`, rede `kinamidia_net`, sem portas.
- `deploy-processador.sh`: `tar` de `lib/ processador/ package.json` → `/opt/kinamidia`, `docker compose -p kinamidia up -d --build`, remove `kinamidia-render` antigo (`docker compose -p kinamidia rm -sf render` antes), mostra `docker ps` filtrado.

- [ ] **Step 1:** Teste unitário de `montarReel` só nos argumentos: função pura `argsReel(e)` testada para conter `scale=1080:1920:flags=lanczos`, `crf 19`, `-movflags +faststart`, `ass=`, `volume=0.25`, `afade=t=out`, `atempo=` quando `atempo > 1`.
- [ ] **Step 2–4:** falha → implementar → passa.
- [ ] **Step 5:** Deploy na VM; `docker logs kinamidia-processador` mostra a versão do FFmpeg, do whisper e "laço iniciado"; `sistema/render` → renomeado para `sistema/processador` com `vistoEm` < 2 min; n8n/Evolution 200.
- [ ] **Step 6:** Teste real de 1 Reel híbrido: ≤ R$ 3,29 em `custos`, legenda sincronizada (conferir assistindo pela prévia do painel).

### Task 14: Insights, token e backup

**Files:** Create `processador/tarefas/{insights,token,backup}.ts`; Modify `processador/prompts.ts`

**Interfaces:**
- `insights`: itens `PUBLICADO` dos últimos 30 dias; métricas FEED `views,reach,saved,shares,likes,comments,total_interactions,reposts`; REELS `views,reach,saved,shares,likes,comments,total_interactions,reposts,ig_reels_avg_watch_time,reels_skip_rate`; grava `insights/<id>_<AAAA-MM-DD>`. `prompts.ts` ganha `resumoInsights(docs): string` (top 3 por `saved+shares`, com legenda curta) usado no prompt do roteiro e da rubrica. Requer a permissão `instagram_business_manage_insights` (incluir em `docs/roteiro-meta.md`).
- `token`: se `tokenExpiraEm - agora < 20 dias` e token com > 24 h → `renovarToken` → grava cifrado e nova validade; falha com < 10 dias → `alertar`.
- `backup`: exporta `config, catalogoModelos, temas, agendas, itens, custos, custosMes, aprovacoes, insights` em JSON → `backup/<AAAA-MM-DD>.json` (R2 apaga em 14 dias).

- [ ] **Step 1:** Teste puro de `resumoInsights` (ordena por `saved+shares`, máx. 3, legenda cortada em 80).
- [ ] **Step 2–4:** falha → implementar → passa.
- [ ] **Step 5:** `--uma-vez backup` → objeto no R2; `--uma-vez token` com validade forçada para 15 dias → renovado (só se o token tiver > 24 h).

### Task 15: Documentação e fechamento

**Files:** Modify plano consolidado (arquitetura: VM processa, Worker na borda, painel), `CLAUDE.md`, `docs/SPRINT.md` (nova sprint com placar e evidências), `docs/roteiro-meta.md` (token colado em Configurações; permissão de insights), memória.

- [ ] **Step 1:** Atualizar documentos com as evidências reais de cada task.
- [ ] **Step 2:** `npm test`, `npx tsc --noEmit`, `npm run build` passam; `vercel deploy --prod`; `/api/health` 200 mostrando `sistema/processador`.
