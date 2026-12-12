# Chaves no painel — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** cadastrar no painel as chaves do YouTube, do TikTok e do Gemini, gravadas cifradas em `config/chaves`
e lidas pelo painel e pelo processador sem deploy, com as variáveis de ambiente como reserva.

**Architecture:** um módulo puro `lib/chaves.ts` resolve Firestore → ambiente e testa as chaves; o painel lê por
`lib/chavesPainel.ts` (`server-only`, `cache` do React) e o processador por `processador/chaves.ts` (cache de 60 s).
As funções `credenciaisYoutube`/`credenciaisTiktok` viram assíncronas e passam a ler daí.

**Tech Stack:** Next.js 16 (Server Actions), firebase-admin, `node:test`, AES-GCM de `lib/cripto.ts`.

**Spec:** `docs/superpowers/specs/2026-12-11-chaves-no-painel-design.md`

## Global Constraints

- Sem commit e sem deploy (memória do usuário): deploy da VM e do painel só depois de perguntar.
- Segredos nunca voltam para a tela nem para logs; a tela mostra só origem e `…` + últimos 4 caracteres.
- Nada que já funciona pode quebrar: sem documento `config/chaves`, tudo se comporta como hoje (ambiente).
- Firestore e Vercel no plano grátis: no processador, no máximo uma leitura de `config/chaves` por minuto.
- Respostas e textos de tela em português do Brasil.

## Review Focus

1. Documento com só metade do par (ex.: `youtubeId` sem segredo): usar o par do ambiente inteiro, nunca misturar.
2. `POSTAI_CHAVE_CRIPTO` ausente ou trocada: segredo do Firestore não decifra → cair no ambiente, sem derrubar a página/tarefa.
3. Salvar com o campo de segredo vazio: mantém o segredo atual (mesmo que venha do ambiente) e ainda testa o par.
4. Troca do client ID do YouTube (ou client key do TikTok) com conta conectada: aviso para reconectar.
5. Gemini/Google fora do ar no teste: não grava e mostra o motivo.

Os itens 1–3 têm teste na Task 1; 4–5 são conferidos na Task 3 (build + leitura).

---

### Task 1: `lib/chaves.ts` (resolver, máscara, testes de chave)

**Files:**
- Create: `lib/chaves.ts`
- Test: `scripts/chaves.test.mjs`

**Interfaces — Produces:**
```ts
export type Origem = 'painel' | 'ambiente';
export interface ChavesDoc { youtubeId?: string; youtubeSegredoCifrado?: string; tiktokChave?: string; tiktokSegredoCifrado?: string; geminiCifrado?: string; atualizadoEm?: string }
export interface Chaves {
  youtube: { id: string; segredo: string; origem: Origem } | null;
  tiktok: { chave: string; segredo: string; origem: Origem } | null;
  gemini: { chave: string; origem: Origem } | null;
}
export function resolverChaves(doc: ChavesDoc | undefined, env: Record<string, string | undefined>, chaveCripto: string | undefined): Chaves;
export const finalDe: (s: string) => string;            // '…' + últimos 4
export function lerTesteGoogle(status: number, json: Record<string, unknown>): R<object>;
export async function testarClienteGoogle(id: string, segredo: string): Promise<R<object>>;
export async function testarChaveGemini(chave: string): Promise<R<object>>;
export const formatoTiktokOk: (s: string) => boolean;   // /^[A-Za-z0-9_-]{8,}$/
```
(`R<T>` = o tipo já usado em `lib/youtube.ts`.)

- [ ] **Step 1: testes que falham** em `scripts/chaves.test.mjs`:
  - `resolverChaves`: com doc completo e cifrado (gere com `cifrar` e uma chave de 32 bytes base64url) → `origem: 'painel'` e valores decifrados; sem doc → valores de `env` com `origem: 'ambiente'`; doc com `youtubeId` sem segredo → par do ambiente; `chaveCripto` errada → ambiente (não lança); nada em lugar nenhum → `null`.
  - `finalDe('GOCSPX-abcd1234')` → `'…1234'`.
  - `lerTesteGoogle(400, { error: 'invalid_grant' }).ok === true`; `lerTesteGoogle(400, { error: 'redirect_uri_mismatch' }).ok === true`; `lerTesteGoogle(401, { error: 'invalid_client' })` → `ok: false`, erro casa `/ID ou segredo/`; `lerTesteGoogle(500, {})` → `ok: false`, erro casa `/HTTP 500/`.
  - `formatoTiktokOk`: `'awabc12345'` true, `'a b'` false.
- [ ] **Step 2:** `npm test` → falha (módulo não existe).
- [ ] **Step 3: implementar.** `resolverChaves` decifra cada segredo num `try`, e o par só vale se as duas metades existirem. Nomes do ambiente: `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`, `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET`, `GEMINI_API_KEY`. `testarClienteGoogle`: POST `https://oauth2.googleapis.com/token` com `code=kinamidia-teste`, `redirect_uri=http://localhost`, `grant_type=authorization_code`, timeout de 15 s, passando por `lerTesteGoogle`. `testarChaveGemini`: GET `https://generativelanguage.googleapis.com/v1beta/models?pageSize=1` com o header `x-goog-api-key`; 200 → ok, senão `Gemini HTTP <status>: <mensagem>`. Sem `server-only` (o processador importa).
- [ ] **Step 4:** `npm test` → tudo passa.

### Task 2: leitura no painel e no processador

**Files:**
- Create: `lib/chavesPainel.ts`, `processador/chaves.ts`
- Modify: `lib/youtubePainel.ts`, `lib/tiktokPainel.ts`, `app/(painel)/acoes.ts:430,440`, `app/(painel)/configuracoes/page.tsx:204,210,237,243`, `app/(painel)/configuracoes/youtube/page.tsx:21`, `app/(painel)/configuracoes/tiktok/page.tsx:21`, `app/(painel)/ajuda/youtube/page.tsx:17`, `app/(painel)/ajuda/tiktok/page.tsx:15`, `processador/tarefas/youtube.ts:59`, `processador/tarefas/insights.ts:21`, `processador/tarefas/tiktok.ts:36`, `processador/gemini.ts:52`

**Interfaces:**
- Consumes: `resolverChaves`, `Chaves`, `ChavesDoc` (Task 1).
- Produces: `lerChaves(): Promise<Chaves>` (painel, `cache` do React, lê `config/chaves` via `dbAdmin()`); `chaves(): Promise<Chaves>` (processador, cache de 60 s em memória, `db()`); `credenciaisYoutube(): Promise<{ id; segredo } | null>` e `credenciaisTiktok(): Promise<{ chave; segredo } | null>`, agora assíncronas e com o mesmo formato de retorno.

- [ ] **Step 1:** criar os dois leitores e tornar `credenciaisYoutube`/`credenciaisTiktok` assíncronas. Todo chamador ganha `await`; na página de Configurações, ler uma vez antes do JSX.
- [ ] **Step 2:** no processador, trocar `amb('YOUTUBE_CLIENT_ID'|'YOUTUBE_CLIENT_SECRET'|'TIKTOK_CLIENT_KEY'|'TIKTOK_CLIENT_SECRET')` por `(await chaves()).youtube`/`.tiktok`. Se vier `null`, lançar `Falta a chave do YouTube (Configurações › Chaves).` (e o equivalente do TikTok), como o `amb` faz hoje. Em `gemini.ts`, `chamar` usa `(await chaves()).gemini?.chave` e devolve `{ ok: false, erro: 'Falta a chave do Gemini (Configurações › Chaves).' }` quando faltar.
- [ ] **Step 3:** `npm run typecheck` → sem erros; `npm test` → tudo passa.
- [ ] **Step 4:** `node --env-file=.env.local processador/index.ts --uma-vez youtube` → mesma saída de antes (sem documento, lê do ambiente).

### Task 3: aba "Chaves", ação de salvar e páginas de ajuda

**Files:**
- Modify: `app/(painel)/acoes.ts` (nova `salvarChaves`), `app/(painel)/configuracoes/page.tsx` (aba `['chaves', 'Chaves']`), `app/(painel)/ajuda/youtube/page.tsx:92-114`, `app/(painel)/ajuda/tiktok/page.tsx` (cartão das chaves), `docs/SPRINT.md`

**Interfaces — Consumes:** `lerChaves`, `finalDe`, `testarClienteGoogle`, `testarChaveGemini`, `formatoTiktokOk`, `cifrar`.

- [ ] **Step 1: `salvarChaves(f: FormData)`.** `exigirSessao()`; o campo `grupo` diz qual formulário é (`youtube` | `tiktok` | `gemini`). Segredo vazio = usa o atual de `lerChaves()`; se não houver atual, recusa. Exige `POSTAI_CHAVE_CRIPTO`. Testa (YouTube: `testarClienteGoogle`; TikTok: `formatoTiktokOk` nas duas; Gemini: `testarChaveGemini`) e, se falhar, `falhar('/configuracoes?aba=chaves', erro)`. Grava com `set(..., { merge: true })` em `config/chaves`, com os IDs em claro, os segredos com `cifrar` e `atualizadoEm`. Se mudou o ID/client key e o perfil tem `ytRefreshCifrado`/`tkRefreshCifrado`, a mensagem acrescenta "Reconecte o canal na aba YouTube/TikTok." `revalidarTudo()` e `redirect` com `msg`, como faz `salvarMarca`.
- [ ] **Step 2: aba.** Três `<form action={salvarChaves}>` em cartões no estilo das abas YouTube/TikTok. Cada um tem um chip com "Instalada (painel|ambiente) …XXXX" ou "Não instalada"; o ID vem preenchido com o atual, e o segredo é `type="password"` com `autoComplete="off"` e placeholder "deixe vazio para manter". Os avisos "Faltam as chaves…" das abas YouTube/TikTok apontam para `?aba=chaves`.
- [ ] **Step 3: ajuda.** O passo "Instalar as chaves" do YouTube e do TikTok vira "Cole as chaves em Configurações › Chaves", com link. Os comandos de ambiente ficam numa linha de reserva.
- [ ] **Step 4:** `npm test`, `npm run typecheck` e `npm run build` → tudo ok, e a rota `/configuracoes` continua no build.
- [ ] **Step 5:** `npm run dev` (:3001), sem sessão: `/configuracoes?aba=chaves` → 307 `/login`. Com sessão (o usuário testa ou autoriza): salvar o Gemini com a chave do `.env.local` → "Chave salva"; salvar um segredo do Google errado → erro "ID ou segredo".
- [ ] **Step 6:** registrar no `docs/SPRINT.md` uma seção nova, com a evidência (comandos e saídas). Perguntar antes do deploy da VM (`deploy-processador.sh`, para o processador ler `config/chaves`) e lembrar que o painel precisa do deploy do usuário.
