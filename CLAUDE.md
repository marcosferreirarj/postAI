# postAI — automação de Instagram para vários clientes, com o canal dark do dono na raiz

Marca: nome sempre **postAI**; manual em `postAI/README.md`, logos em `logo/`. Nomes internos (Firebase, Worker, container, bucket, variáveis) seguem `kinamidia`.

Responda em português do Brasil. Toda pendência ou decisão minha: pergunte em múltipla escolha, com a opção recomendada primeiro e o custo e o impacto de cada uma. O plano inteiro (o porquê, modelos, preços, specs de vídeo, fases) está em
`Plano consolidado — Automação de Instagram (n8n + Gemini + Painel).md`. O estado da execução está em
`docs/SPRINT.md`: leia antes de começar e atualize no mesmo turno em que uma etapa terminar, com evidência
(comando + saída).

## Regras que não mudam

- **Stack = a do repositório kina** (`C:\repositorios\pessoal\kina`): Next.js 16 + React 19 + TS + Tailwind 4,
  Firebase (Firestore e Auth; projeto único `kinamidia1`, só produção, plano grátis), arquivos no Cloudflare R2, integrações por `fetch` sem SDK, testes `node:test`.
  Antes de escrever um módulo, leia o equivalente no kina. Esta versão do Next tem mudanças incompatíveis:
  leia `node_modules/next/dist/docs/` antes de escrever código.
- **Nada roda em segundo plano na Vercel (é caro).** Na Vercel só o painel: páginas, Server Actions,
  `/api/sessao`, `/api/health`. Arquitetura "VM processa, Worker na borda": o processador Node da VM
  (`processador/`, container `kinamidia-processador`) faz despacho, pipeline (Gemini, FFmpeg, whisper.cpp),
  publicação, aprovação pelo WhatsApp, insights, token e backup; o Cloudflare Worker `kinamidia-worker`
  (`infra/cloudflare/worker`) só é a porta pública: upload/download no R2 e webhook da Evolution.
- **Nada que gaste dinheiro sem perguntar** (chamadas ao Gemini, itens de teste, planos pagos): pergunte antes, com a estimativa.
- **Nada do que já roda na VM pode parar.** Na VM rodam `cotemais-caddy`, `cotemais-n8n`,
  `cotemais-evolution`, `cotemais-postgres`, `cotemais-redis`. Proibido editar, reiniciar ou recriar esses
  containers, volumes, redes ou o compose deles; proibido `docker compose down`, `system prune`,
  `network prune`. O postAI só usa o projeto compose `kinamidia` em `/opt/kinamidia`.
- **Todo acesso ao banco passa pela marca.** No painel, `banco()` ou `exigirContexto()`/`exigirAcao()` (`lib/contexto.ts`); no processador, `db()` dentro de
  `comMarca`. A marca `principal` (dono) fica nas coleções da raiz; as outras, em `marcas/{id}/…`. `dbAdmin` e `dbGlobal` só nos arquivos listados em
  `scripts/guardas.test.mjs`. O canal dark do dono não muda de tela, dado nem comportamento por causa do SaaS. Plano: `docs/plano-saas.md`.
- Firebase: projeto `kinamidia1`. Não tocar nos projetos `kina-dev`/`kina-prod` nem no Worker `kina-crons`.
- Acessos da VM, n8n e Evolution estão em `loginvm.txt` (no `.gitignore`): nunca commitar nem ecoar.
- Segredos nunca no repositório: `.env.local.example` só com nomes.

## Comandos

- `npm test` — testes (`scripts/*.test.mjs`, `infra/**/*.test.mjs`)
- `npm run typecheck`, `npm run build`
- Admins do `/admin` (só por script): `node --env-file=.env.local scripts/admins.mjs [incluir|remover|dono <e-mail>]`
- Teste de ponta a ponta no emulador do Firebase (nada em produção): `npm run e2e`
- Worker: `cd infra/cloudflare/worker && npx wrangler@4 deploy`
- Processador na VM: `sh infra/scripts/deploy-processador.sh` (`--env` regrava o `processador.env` a partir do `.env.local`)
- Painel local sem login (teste automatizado): com `npm run dev` no ar, `node --env-file=.env.local scripts/painel-local.mjs <caminho> [captura.png]`;
  como módulo, `abrirPainel()` devolve a página do Playwright já autenticada. Bypass só no `next dev`, com o segredo
  `PAINEL_BYPASS_LOCAL` do `.env.local` (nunca na Vercel).
- Uma tarefa só, local contra produção: `node --env-file=.env.local processador/index.ts --uma-vez <tarefa>` (FFmpeg/whisper só na VM)

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
