# Visual dos posts: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Execução nesta sessão, sem subagentes.

**Goal:** toda lâmina sai com foto, título com destaque e apoio; capa e imagem única saem com título.

**Architecture:** regras puras em `lib/visual.ts`; montagem (ASS + FFmpeg) em `processador/visual.ts`, no lugar de
`lamina`/`carimbar`; a etapa `laminas` gera uma foto por rodada e só monta quando não falta nenhuma.

**Tech Stack:** Node 24 (TypeScript direto), FFmpeg 5.1 com libass, Firestore, `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-11-visual-dos-posts-design.md`

## Global Constraints

- Nenhuma dependência nova. Nenhuma chamada paga, deploy ou commit sem o dono mandar.
- Título da capa até 45 caracteres; título da lâmina até 40; apoio até 90. Foto da lâmina em 1K (etapa de custo `imagem_1k`).
- Logo com 18% da largura, canto superior direito, uma vez por imagem. Contraste mínimo do destaque: 3:1.
- Reels não mudam.

## Review Focus

1. A IA passa do limite de caracteres ou usa palavra muito longa → a fonte diminui, o texto não sai da lâmina (tarefa 2).
2. `destaque` que não está no título → título sem destaque, sem erro (tarefa 1).
3. Texto com `{`, `}` ou `\` → aparece sem virar comando do ASS (tarefa 2).
4. Print apagado da galeria depois do roteiro → a lâmina ganha foto, nunca fica vazia (tarefa 4).
5. Falha ou queda no meio das fotos → não paga de novo pelas que já saíram (tarefas 4 e 5).

## Tarefas

### 1. Regras puras e roteiro
**Arquivos:** criar `lib/visual.ts`, `scripts/visual.test.mjs`; mudar `lib/tipos.ts`, `processador/prompts.ts`,
`scripts/processador.test.mjs`.

**Produz:** `Titulo { titulo, destaque }`, `Lamina extends Titulo { apoio, foto }`, `Visual = 'cheia' | 'cartao'`;
`Item.capa?`, `Item.laminas?`, `Item.fotos?: string[]`, `Item.visual?`;
`laminasDoItem(item): Lamina[]` (cai para `topicos`), `fotosFaltando(item): number[]`, `contraste(a, b): number`,
`escurecer(hex): string`, `outroVisual(v?): Visual`, `partes(t: Titulo): [antes, destaque, depois]`;
`promptFoto(l: Lamina, estiloCapa: string, visual: Visual, m: Marca): string`.

- [ ] Testes: schema exige `capa` (imagem e carrossel) e `laminas` (só carrossel), nunca `topicos`; a rubrica lê título da
  capa, títulos e apoios; experimento de gancho cita o título da capa; `topicos` antigos viram títulos; `fotosFaltando`
  pula print e foto pronta; `partes` ignora destaque ausente e acha sem diferenciar maiúsculas.
- [ ] Rodar (falha) → implementar → `node --test scripts/visual.test.mjs scripts/processador.test.mjs` passa.

### 2. Montagem
**Arquivos:** criar `processador/visual.ts`; mudar `processador/ffmpeg.ts` (sai `argsLamina`, `lamina`, `carimbar`,
`CAIXA_LAMINA`; `filtroLogo` troca `inf-esq` por `post`), `processador/Dockerfile` (InterDisplay-Medium),
`scripts/prints.test.mjs`, `scripts/processador.test.mjs`, `scripts/visual.test.mjs`.

**Produz:** `assArte(t: TextoArte, modo: Visual | 'print', cores): string`, `argsArte(a: Arte): string[]`,
`montarArte(...): Promise<Buffer>`; `TextoArte = Titulo & { apoio?, numero?, arraste? }`.

- [ ] Testes: ordem das entradas nos três modos, com e sem logo; destaque ilegível sai na cor do título; a maior palavra
  cabe em 960 px; comandos ASS no texto são removidos; sem título não há degradê nem legenda.
- [ ] Rodar (falha) → implementar → testes passam.

### 3. Gemini em 1K
**Arquivos:** `processador/gemini.ts`. `corpoImagem` e `gerarImagem` ganham `tamanho: '1K' | '2K' = '2K'` no fim.

- [ ] Teste: padrão 2K; com `'1K'`, `imageSize` é `1K`.

### 4. Pipeline
**Arquivos:** `processador/tarefas/pipeline.ts`, `scripts/visual.test.mjs`.

- [ ] `roteiro`: valida `capa.titulo` e `laminas`; define `visual` uma vez por item e grava `sistema/visual.ultimo`.
- [ ] `pedidoImagem`: com `capa` em `logoEm`, não anexa a logo. `gravarImagem` monta foto + título + logo.
- [ ] `laminas`: falta foto → gera uma, cobra `imagem_1k`, grava em `fotos` e devolve `'aguardar'`; não falta → monta.
- [ ] `comecar` zera `fotos`.
- [ ] Testes com Firestore em memória e `fetch` falso: uma foto por rodada; repetição não gera a mesma foto; print apagado vira foto.

### 5. Lote noturno
**Arquivos:** `processador/tarefas/lote.ts`, `scripts/lote.test.mjs`.

- [ ] Carrossel manda `item-<id>` (2K) e `item-<id>-f<N>` (1K) no mesmo job; ao voltar, grava e cobra cada uma com preço
  de lote; foto que faltou fica para o modo normal; capa que faltou cai no modo normal sem perder as fotos.
- [ ] O aviso de `loteFallback` soma a diferença da capa e das fotos que faltam.

### 6. Custos e painel
**Arquivos:** `lib/orcamento.ts`, `app/(painel)/agendas/Agendas.tsx`, `app/(painel)/calendario/Calendario.tsx`,
`app/(painel)/page.tsx`, `app/(painel)/configuracoes/Clientes.tsx`, `scripts/orcamento.test.mjs`.

- [ ] Estimativa do carrossel = `brl(0.12) + 4 * brl(0.0336)`; as três telas usam o carrossel para posts.
- [ ] Prévia da marca no visual novo, com a logo no canto superior direito.

### 7. Verificação
- [ ] `npm test`, `npm run typecheck`, `npm run build`.
- [ ] Montagem real no FFmpeg 5.1 da VM com fotos existentes (R$ 0), arquivos temporários apagados no fim.
- [ ] Captura da prévia em `/configuracoes` pelo painel local.
- [ ] `docs/SPRINT.md` com as evidências. Perguntar sobre deploy e teste pago.
