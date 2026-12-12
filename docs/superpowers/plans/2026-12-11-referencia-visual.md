# Referência visual para tema e ideias — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o dono anexa uma imagem ou um vídeo no "Novo tema" (a IA preenche tema, briefing e formato) ou no "Gerar 5 ideias" (as ideias partem da referência).

**Architecture:** a imagem vira JPEG no navegador e vai no `FormData` da Server Action. O vídeo sobe pelo Worker para `envios/ref-<uuid>.<ext>`; a ação baixa o arquivo pelo link assinado, manda ao Gemini como `inlineData` e apaga do R2 num `finally`. O `gerarJson` ganha anexos opcionais. Nada fica guardado no tema.

**Tech Stack:** Next.js 16 Server Actions, React 19, Gemini REST (`processador/gemini.ts`), Worker/R2 já existentes, `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-11-referencia-visual-design.md`

## Global Constraints

- Limite do vídeo: **14 MB** (`14 * 1024 * 1024`), tipos `video/mp4`, `video/quicktime`, `video/webm`. Imagem: `image/jpeg` até `MAX_PRINT_BYTES` (1,5 MB) depois da conversão no navegador.
- Chave do vídeo: `/^envios\/ref-[0-9a-f-]{36}\.(mp4|mov|webm)$/`. **Sem mudança no Worker** (ele já aceita `envios/` com esses tipos).
- Estimativas (reserva no `comGastoPainel`, etapa `'roteiro'`, modelo `MODELOS.texto`): imagem **0,05**, vídeo **0,15**, ideias com referência = **0,06 + a do anexo**.
- O prompt extrai o padrão (gancho, estrutura, ritmo, enquadramento, paleta, tom) e adapta ao kit; **nunca** transcreve texto, marca ou bordão da referência.
- Nenhuma chamada paga ao Gemini durante a implementação; o teste real só com o OK do dono (≈ R$ 0,20).
- Sem `git commit`/`push` (regra do dono). Ao fim, atualizar `docs/SPRINT.md` com comando + saída.
- Antes de escrever a Server Action com `FormData` como 2º argumento, ler `node_modules/next/dist/docs/` sobre Server Actions.

## Review Focus

1. Vídeo acima de 14 MB ou de outro tipo → erro antes de subir; nada vai ao R2 nem ao Gemini. (Task 1)
2. Gemini falha ou estoura o tempo → o arquivo some do R2 do mesmo jeito, a reserva é devolvida e o formulário fica como estava. (Task 3)
3. Chave forjada (fora de `envios/ref-`) → recusada **sem apagar nada**. (Tasks 1 e 3)
4. O dono já digitou tema ou briefing e depois analisa → o tema só é preenchido se estiver vazio; a análise entra **depois** do briefing já escrito, cortada em 2000 caracteres. (Task 4, `juntarBriefing`)
5. Imagem que o navegador não abre (HEIC) → mensagem clara e nenhuma chamada. (Task 4, reaproveita o erro de `printParaJpeg`)

---

### Task 1: Regras puras da referência

**Files:**
- Create: `lib/referencia.ts`
- Test: `scripts/referencia.test.mjs`

**Interfaces:**
- Produces:
  - `MAX_REF_VIDEO_BYTES = 14 * 1024 * 1024`
  - `REF_VIDEO_TIPOS: Record<string, string>` (`video/mp4→mp4`, `video/quicktime→mov`, `video/webm→webm`)
  - `CHAVE_REF: RegExp` (a do Global Constraints)
  - `ESTIMATIVA_REF = { imagem: 0.05, video: 0.15 }`
  - `validarReferencia(mime: string, bytes: number): string | null`: aceita `image/jpeg` ≤ `MAX_PRINT_BYTES` ou vídeo de `REF_VIDEO_TIPOS` ≤ 14 MB
  - `chaveReferencia(mime: string, uuid: string): string` → `envios/ref-<uuid>.<ext>`
  - `juntarBriefing(atual: string, analise: string): string`: o atual primeiro, uma linha em branco, a análise; tudo cortado em 2000

- [ ] **Step 1: Escrever os testes**

```js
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
  assert.ok(!CHAVE_REF.test(`envios/${u}.mp4`));          // envio de post pronto não é referência
  assert.ok(!CHAVE_REF.test(`envios/ref-${u}.mp4/../x`));
});
test('juntarBriefing: não perde o que o dono escreveu', () => {
  assert.equal(juntarBriefing('', 'B'), 'B');
  assert.equal(juntarBriefing('A', 'B'), 'A\n\nB');
  assert.equal(juntarBriefing('A'.repeat(1990), 'B'.repeat(50)).length, 2000);
});
```

- [ ] **Step 2:** `node --test scripts/referencia.test.mjs` → FAIL (módulo inexistente).
- [ ] **Step 3:** implementar `lib/referencia.ts`, no estilo de `lib/perfil.ts` (`validarAnimacao`), importando `MAX_PRINT_BYTES` de `lib/prints.ts`.
- [ ] **Step 4:** `node --test scripts/referencia.test.mjs` → `pass 3 · fail 0`.

### Task 2: `gerarJson` com anexos e os prompts

**Files:**
- Modify: `processador/gemini.ts:79-115` (`conteudo`, `OpcoesJson`, `gerarJson`)
- Modify: `processador/prompts.ts:194-230` (junto de `SCHEMA_IDEIAS`/`promptIdeias`)
- Test: `scripts/referencia.test.mjs`

**Interfaces:**
- Produces:
  - `OpcoesJson.anexos?: { bytes: Buffer; mime: string }[]`. As três tentativas do `gerarJson` (normal, sem flex, formato antigo) mandam `parts: [...anexos como inlineData, { text }]`, na mesma forma de `corpoImagem`.
  - `SCHEMA_ANALISE = { tema: string, briefing: string, formato: enum FORMATOS }`, todos obrigatórios
  - `promptAnalise(o: { kit: Kit; video: boolean }): string`: tema ≤ 200 caracteres; briefing ≤ 1500 com assunto, gancho, estrutura, ritmo (só vídeo), enquadramento, paleta e tom; formato pela mesma regra de `promptIdeias` (`reel_hibrido` para vídeo, `reel_omni` nunca sugerido); a frase de não copiar
  - `promptIdeias` ganha `referencia?: 'imagem' | 'video'`. Com ela, uma linha manda as 5 ideias partirem do padrão da referência anexada, com a mesma proibição de copiar.

- [ ] **Step 1: Escrever os testes** (simular o `fetch`, como em `scripts/lote.test.mjs`, com `usarChaveGemini(async () => 'chave-teste')`)

```js
test('gerarJson manda os anexos antes do texto', async () => {
  const corpos = [];
  globalThis.fetch = async (_u, init) => { corpos.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"a":1}' }] } }] }), { status: 200 }); };
  const r = await gerarJson('oi', {}, { anexos: [{ bytes: Buffer.from('xyz'), mime: 'video/mp4' }] });
  assert.equal(r.ok, true);
  assert.deepEqual(corpos[0].contents[0].parts, [{ inlineData: { mimeType: 'video/mp4', data: Buffer.from('xyz').toString('base64') } }, { text: 'oi' }]);
});
test('promptAnalise e promptIdeias com referência proíbem copiar', () => {
  assert.match(promptAnalise({ kit: KIT, video: true }), /não copie|nunca transcreva/i);
  assert.match(promptAnalise({ kit: KIT, video: true }), /ritmo/i);
  assert.doesNotMatch(promptAnalise({ kit: KIT, video: false }), /ritmo/i);
  assert.match(promptIdeias({ pedido: '', hoje: '11/12/2026', kit: null, insights: [], datas: false, referencia: 'imagem' }), /referência anexada/i);
  assert.doesNotMatch(promptIdeias({ pedido: '', hoje: '11/12/2026', kit: null, insights: [], datas: false }), /referência anexada/i);
});
```

(`KIT` = um `Kit` mínimo montado no próprio teste, com os campos que `kitTexto` lê; restaurar o `fetch` original no fim do arquivo.)

- [ ] **Step 2:** `node --test scripts/referencia.test.mjs` → FAIL.
- [ ] **Step 3:** implementar; `conteudo(texto, anexos = [])` continua sendo o único lugar que monta `contents`.
- [ ] **Step 4:** `node --test scripts/referencia.test.mjs` → pass; `npm test` → nenhum teste antigo quebrado.

### Task 3: Server Actions

**Files:**
- Modify: `app/(painel)/acoes.ts`: perto de `gerarIdeias` (`:211`) e de `prepararAnimacao` (`:803`)

**Interfaces:**
- Consumes: Task 1 (tudo), Task 2 (`OpcoesJson.anexos`, `SCHEMA_ANALISE`, `promptAnalise`, `promptIdeias.referencia`), `linksDeEnvio`, `linkPrevia`, `apagarDoR2` de `lib/midiaPainel.ts`
- Produces:
  - `prepararReferencia(a: { mime: string; tamanho: number }): Promise<R<{ chave: string; url: string }>>`
  - `analisarReferencia(f: FormData): Promise<R<{ tema: string; briefing: string; formato: Formato }>>`
  - `gerarIdeias(p, ref?: FormData)`: o `p` continua igual
  - `FormData` da referência: **ou** `arquivo` (File JPEG) **ou** `chave` (string), nunca os dois

- [ ] **Step 1:** função interna `lerAnexo(f: FormData): Promise<R<{ bytes: Buffer; mime: string; chave: string | null }>>`. Para `arquivo`: `validarReferencia`. Para `chave`: `CHAVE_REF.test`, senão erro **sem apagar**; baixa pelo `linkPrevia` (timeout 60 s); 404 → "A referência não terminou de subir. Envie de novo."; acima de 14 MB → erro; o `mime` sai da extensão (`REF_VIDEO_TIPOS` ao contrário).
- [ ] **Step 2:** `analisarReferencia`: `exigirSessao` → `lerAnexo` → `comGastoPainel(ESTIMATIVA_REF[video ? 'video' : 'imagem'], 'roteiro', MODELOS.texto, () => gerarJson(promptAnalise(...), SCHEMA_ANALISE, { anexos }))` → valida o formato contra `FORMATOS` (inválido → `'imagem'` para imagem, `'reel_hibrido'` para vídeo) e corta tema/briefing. O `finally` faz `apagarDoR2(chave)` sempre que havia chave válida.
- [ ] **Step 3:** `gerarIdeias(p, ref?)`: com `ref`, o mesmo `lerAnexo` e o mesmo `finally`; reserva `0.06 + ESTIMATIVA_REF[...]`; passa `referencia` ao `promptIdeias` e `anexos` ao `gerarJson`.
- [ ] **Step 4:** `npm run typecheck` → sem erros.

### Task 4: Interface (Novo tema e Gerar ideias)

**Files:**
- Create: `app/(painel)/ideias/AnexoReferencia.tsx`
- Modify: `app/(painel)/configuracoes/Prints.tsx:14` (exportar `printParaJpeg`)
- Modify: `app/(painel)/ideias/Temas.tsx:19-140`, `app/(painel)/ideias/Ideias.tsx:17-70`

**Interfaces:**
- Consumes: Task 3, `printParaJpeg`, `juntarBriefing`, `validarReferencia`
- Produces:
  - `<AnexoReferencia arquivo={File | null} onChange={(f: File | null) => void} />`: `<input type="file" accept="image/*,video/mp4,video/quicktime,video/webm">` com rótulo "Referência (imagem ou vídeo até 14 MB)", nome do arquivo e botão × para tirar
  - `montarReferencia(f: File): Promise<FormData>`: imagem → `printParaJpeg` → `arquivo`; vídeo → `validarReferencia` no navegador → `prepararReferencia` → `PUT` no link (como em `biblioteca/AgendarPost.tsx:119`) → `chave`. Lança `Error` com a mensagem para o `avisar`.

- [ ] **Step 1:** Temas: `AnexoReferencia` no formulário "Novo tema", e o botão "Analisar · ≈ R$ 0,05 (imagem) / 0,15 (vídeo)" aparece com arquivo escolhido. Com o resultado: `tema` só se `novo.tema` estiver vazio; `briefing = juntarBriefing(novo.briefing, r.briefing)`; `formato = r.formato`. Estado "Analisando…" com o botão desabilitado. O arquivo some do estado depois de analisar.
- [ ] **Step 2:** Ideias: `AnexoReferencia` ao lado do pedido; o botão mostra o custo somado quando há anexo; chama `gerarIdeias({ pedido, ...considerar }, arquivo ? await montarReferencia(arquivo) : undefined)`.
- [ ] **Step 3:** `npm run typecheck`, `npm test`, `npm run build` → tudo ok.
- [ ] **Step 4:** com `npm run dev` no ar, `node --env-file=.env.local scripts/painel-local.mjs /ideias <scratchpad>/ideias.png`: os dois campos aparecem, sem clicar em analisar (é pago).
- [ ] **Step 5:** pedir ao dono o teste real (≈ R$ 0,05 com uma imagem + ≈ R$ 0,15 com um vídeo de até 60 s). Com o OK: conferir os campos preenchidos e que `envios/ref-*` sumiu do R2 (`existeNoR2` → false).
- [ ] **Step 6:** registrar em `docs/SPRINT.md` com os comandos e as saídas.
