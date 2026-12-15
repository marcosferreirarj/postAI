# Sprint — Fases 1 a 6 (postAI)

Plano: `Plano consolidado — Automação de Instagram (n8n + Gemini + Painel).md` › "Fase 1 passo a passo".

## 0. Placar

| # | Passo | Estado | Data |
|---|---|---|---|
| 1 | Diagnóstico somente leitura da VM | ✅ Feito | 10/12/2026 |
| 2a | Firebase: Firestore, rules, contas de serviço | ✅ Feito (projeto `kinamidia1`) | 10/12/2026 |
| 2b | Firebase: Auth com Google | ✅ Provedor Google ativo; `kinamidia.vercel.app` nos domínios autorizados — **falta você testar o login** | 10/12/2026 |
| 2c | Arquivos no Cloudflare R2 (bucket, ciclo de vida) | ⏳ **Você** ativa o R2 no painel da Cloudflare (uma vez); depois eu crio `kinamidia-midia` | — |
| 3 | Painel na Vercel | ✅ No ar em https://kinamidia.vercel.app | 10/12/2026 |
| 4 | Worker `kinamidia-worker` | ✅ Publicado (tarefa `saude`, de hora em hora) | 10/12/2026 |
| 5 | Chave da Gemini | ✅ Mesma chave do kina, segredo `GEMINI_API_KEY` no Worker; saldo pré-pago já existe | 10/12/2026 |
| 6 | Meta (app, Instagram Login, token, post de teste) | ⏳ Roteiro no painel, `/ajuda/instagram`; post de teste depende do R2 (2c) | — |
| 7 | `render` na VM | ✅ No ar, gravando sinal de vida no Firestore | 10/12/2026 |

## 0b. Placar da Fase 2

| # | Entrega | Estado | Data |
|---|---|---|---|
| 1 | CRUD de temas, agendas e catálogo (com preços padrão e vigência) | ✅ No ar | 10/12/2026 |
| 2 | Item manual + aprovar/refazer pelo painel (transação, registro em `aprovacoes`) | ✅ Testado local (contra produção) | 10/12/2026 |
| 3 | Custos do mês na tela inicial (real, reservado, teto, barra) | ✅ No ar | 10/12/2026 |
| 4 | Budget Guard (regra pura + testes); a transação entra no Worker na Fase 3 | ✅ Testado | 10/12/2026 |

**Pronto quando:** um item manual passa por PENDENTE_APROVACAO → APROVADO pelo painel. ✅ **Fase 2 concluída em 10/12/2026.**

## 1. Decisões tomadas nesta sprint

- Vercel só com o painel; todo trabalho em segundo plano no Cloudflare Worker (10/12/2026).
- Carrossel pelo Playwright no `render`, não por `next/og`.
- Firebase: projeto único `kinamidia1`, criado pelo usuário em outra conta Google (cota de projetos esgotada na
  principal), com `izoumengames@gmail.com` como dono. **Só produção**, sem ambiente de teste.
- Allowlist do painel: `PAINEL_EMAILS=izoumengames@gmail.com`.

## 2. Entregas com evidência

- **Diagnóstico da VM:** `docker ps` → `cotemais-caddy`, `cotemais-n8n` (n8n 2.26.8), `cotemais-evolution` (v2.3.7),
  `cotemais-postgres`, `cotemais-redis`; 4 vCPU, 7,6 GiB RAM, 42 GB livres; Ubuntu 24.04; Compose v5.2.0.
- **Firestore:** `gcloud firestore databases create` → `(default)` em `southamerica-east1`;
  `firebase deploy --only firestore` → "released rules firestore.rules" (nega tudo ao cliente).
- **App web do Firebase:** `1:176511157303:web:5d7bfa5d09706f440b2bb2`.
- **Contas de serviço:** `firebase-adminsdk-fbsvc` (chave só na Vercel, Production, sensível) e `kinamidia-render`
  (`roles/datastore.user`; chave só em `/opt/kinamidia/segredos/credencial.json`, `chmod 600`). Nenhuma chave ficou
  no disco local.
- **Vercel:** `vercel deploy --prod` → `https://kinamidia.vercel.app`. `GET /api/health` → HTTP 200,
  `"regiao":"gru1"`, `"firestore":{"ok":true,"render":{"ffmpeg":"ffmpeg version 5.1.9…","vistoEm":…}}`;
  `GET /` → 307 para `/login`; `GET /login` → 200.
- **Worker:** `wrangler deploy` → `kinamidia-worker`, `schedule: * * * * *`, `PAINEL_URL=https://kinamidia.vercel.app`;
  segredo `KINAMIDIA_CHAVE_CRIPTO`.
- **Render:** `sh infra/scripts/deploy-render.sh` → `kinamidia-render Up`, 10,6 MiB / 2 GiB; documento
  `sistema/render` atualizado a cada minuto. Depois do deploy: n8n `/healthz` 200, Evolution 200, containers do
  cotemais com uptime intacto (5 meses / 6 semanas).
- **Testes:** `npm test` → 9/9 (allowlist, tabela do Worker, Budget Guard, vigência de preço, competência no fuso de SP, transições de aprovação); `npx tsc --noEmit` ok.
- **Fase 2 no ar:** `vercel deploy --prod`; sem sessão, `/`, `/itens`, `/temas`, `/agendas`, `/catalogo` → 307 para `/login`; `/login` e `/api/health` → 200.
- **Teste local contra produção (`npm run dev`, porta 3001):** log → `POST /api/sessao 200` (login Google real), `semearCatalogoPadrao()`, `criarItem`, `decidirAprovacao`. Firestore (REST): `catalogoModelos` com 11 preços; `itens/1` → `APROVADO` em 2026-12-10T18:28:48Z; `aprovacoes` → item 1, aprovar, `aceita=true`, canal painel, izoumengames@gmail.com. Servidor local desligado depois.

## 3. O que falta (e quem faz)

Ver a seção 6 (Fases 3 a 6). O R2 foi ativado em 10/12/2026.

## 5. Histórico

| Data | O quê |
|---|---|
| 10/12/2026 | Plano alinhado à stack do kina; Vercel só painel, segundo plano no Worker; Fase 1 iniciada |
| 10/12/2026 | Firebase `kinamidia1` (Firestore, rules, contas de serviço), painel no ar, render no ar |
| 10/12/2026 | Blaze recusado (limite de 5 projetos na conta do kina): arquivos e backup vão para o R2; chave da Gemini do kina no Worker |
| 10/12/2026 | Fase 2 concluída: CRUDs, aprovação, custos; Budget Guard testado; fluxo validado local contra produção |
| 10/12/2026 | Logo maior: 18% nas imagens, 20% no Reel e fora do cabeçalho do Instagram (y=260) |
| 10/12/2026 | Nome do projeto: KinaMidia. Arquitetura "VM processa, Worker na borda" (sem n8n). Fases 3 a 6 implementadas; carrossel e Reel reais gerados na VM |
| 11/12/2026 | Logo do Reel 25% (270 px) no ar na VM; o Reel anterior ainda saiu com o código antigo (14%) |

## 6. Fases 3 a 6 — fila de posts, aprovação/publicação, fila de vídeos, insights e token

Plano: `docs/superpowers/plans/2026-12-10-igauto-fases-3-a-6.md`.
Regra nova (10/12/2026): nada que gaste dinheiro sem perguntar antes, com estimativa.

### Placar

| # | Entrega | Estado |
|---|---|---|
| 1 | Worker na borda (R2 por link assinado, upload com Bearer, webhook da Evolution → `entradaWhatsapp`) | ✅ No ar |
| 2 | R2 `kinamidia-midia` com ciclo de vida (`backup/` 14 dias) | ✅ |
| 3 | Configurações (número do WhatsApp, voz, kit de marca, token da Meta cifrado) | ✅ Código e build; **falta você usar** |
| 4 | Conexão do WhatsApp pelo painel (QR) | ✅ Instância `kinamidia` criada com webhook do Worker; **falta você ler o QR** |
| 5 | Processador na VM (`kinamidia-processador`: FFmpeg 5.1, whisper.cpp 1.9.6, Inter Display Black) | ✅ No ar |
| 6 | Fila de posts (roteiro → rubrica → imagem 2K → lâminas) | ✅ Testado real (item 2) |
| 7 | Fila de vídeos (roteiro → rubrica → TTS → Omni → whisper + FFmpeg) | ✅ Testado real (item 3) |
| 8 | Aprovação pelo WhatsApp (`A 12` / `R 12 motivo`) | ✅ Caminho testado com número não permitido; **falta o seu número** |
| 9 | Publicação no Instagram (trava, `is_ai_generated`, limite de 24 h) | ✅ Código e testes; **falta o token da Meta** |
| 10 | Insights, renovação do token, backup diário | ✅ Backup real no R2; insights/token **esperam o token** |
| 11 | Painel: Gerar agora, prévias, nota, custo, Tentar de novo | ✅ Build; **falta você conferir logado** |

### Evidências

- **Testes:** `npm test` → 54/54 (Worker, assinatura, cripto, WhatsApp, perfil, Evolution, agenda, legendas ASS, pipeline, Gemini, FFmpeg/Reel, Instagram, insights); `npx tsc --noEmit` ok; `npm run build` ok.
- **Worker:** `https://kinamidia-worker.kina-agendadores.workers.dev`. Smoke: `/` 404; `PUT /arquivos` sem auth 401, com auth 201; `GET /m` assinado 200, sem assinatura 403; `DELETE` 204; webhook com segredo errado 404, certo 200 e documento em `entradaWhatsapp`.
- **Evolution:** `POST /instance/create` → 201 (QR de 13 KB); `GET /webhook/find/kinamidia` → URL do Worker, `MESSAGES_UPSERT`, ativo. As outras 9 instâncias intactas.
- **Carrossel real (item 2, "3 hábitos simples para dormir melhor"):** `RASCUNHO` → `PENDENTE_APROVACAO` em ~2,5 min (roteiro 63 s, rubrica 44 s, nota 7,5, imagem 25 s, lâminas 6 s); capa + 4 lâminas JPEG 1080x1350 no R2; custo real **R$ 0,347**; reserva devolvida.
- **Reel híbrido real (item 3, "café coado"):** roteiro 24 s (2 tentativas antes estouraram 120 s; limite agora 240 s), rubrica nota 7,8, TTS 8 s, Omni pronto na 1ª consulta, render 89 s; `reel.mp4` 1080x1920, 30 fps, H.264, 20,03 s, AAC 48 kHz, legenda com a palavra falada em amarelo; custo real **R$ 2,577** (Omni R$ 2,494).
- **Gasto total dos testes:** R$ 2,93 em `custosMes/2026-12` (mais as 2 tentativas de roteiro que estouraram o tempo, não registradas, < R$ 0,12).
- **VM:** `docker ps` → `kinamidia-processador` + os 5 do cotemais com uptime intacto; o `igauto-render`, a rede `igauto_net`, `/opt/igauto` e a conta `igauto-render` foram removidos.
- **Backup:** `backup/2026-12-10.json` (8.710 bytes) no R2.

### Revisão final (10/12/2026)

Correções, cada uma com teste que falhou antes (`scripts/processador.test.mjs`):

- Omni: contador próprio `omniPedidos` (no máximo 3 clipes pagos por item; "Tentar de novo" zera). Clipe completo sem vídeo também registra custo; sem `usage`, o custo é estimado em 5792 tokens/s.
- Publicação: se um `igContainerId` já existe, o status dele é conferido antes. PUBLISHED busca a mídia pela legenda e não publica de novo. FINISHED reaproveita o container. EXPIRED/ERROR cria outro.
- Despacho: a janela vai da última execução (`sistema/despacho.ultimaJanela`) até agora, com mínimo de 6 min e teto de 24 h. Um laço ocupado não perde mais vaga.

Evidência: `npm test` → 58/58; `npm run typecheck` ok; `npm run build` ok; `sh infra/scripts/deploy-processador.sh` → `kinamidia-processador Up`; `vercel deploy --prod` ok; `/api/health` 200 com `vistoEm` novo; containers cotemais com uptime intacto.

### O que falta (você)

1. **Configurações** (https://kinamidia.vercel.app/configuracoes): seu número do WhatsApp com DDI e DDD.
2. **WhatsApp** (`/whatsapp`): "Conectar / gerar QR" e ler com o celular do robô (Aparelhos conectados).
3. **Meta:** seguir o passo a passo em `/ajuda/instagram` (inclui a permissão `instagram_business_manage_insights`) e colar o token em Configurações.
4. **Conferir no painel** os itens 2 (carrossel) e 3 (Reel, com a sincronia da legenda) e aprovar ou pedir refação.

## 7. Marca nas Configurações (logo, cores, "Sobre o negócio")

Desenho: `docs/superpowers/specs/2026-12-10-marca-design.md`. Plano: `docs/superpowers/plans/2026-12-10-marca.md`.
Regra nova (10/12/2026): **nenhum deploy sem perguntar antes**, toda vez. Depois, na mesma data: o Claude só sobe variáveis de ambiente na Vercel e regras/índices no Firebase (sempre perguntando); o código do painel e todo commit no GitHub são seus.

| # | Entrega | Estado |
|---|---|---|
| 1 | Cartão "Marca": logo (PNG/JPEG/WebP ≤ 1 MB → R2 `marca/logo`), 3 cores, "Sobre o negócio" (2.000), caixas de onde a logo aparece | ✅ No ar |
| 2 | Negócio + cores em roteiro, rubrica, imagem e Omni; logo como referência da IA na capa | ✅ Testes |
| 3 | Carimbo FFmpeg: capa e lâminas (inf. esq., 18%), Reel inteiro (sup. dir., 25%, 260 px do topo, 70%), tela final 1,5 s; destaque da legenda na cor | ✅ No ar na VM (11/12/2026) |
| 4 | Teste real: remontar itens 2 e 3 + 1 carrossel e 1 Reel novos (~R$ 2,99, aprovado) | ⏳ **Você** cadastra a marca no painel |

Evidência: `npm test` → 70/70; `npm run typecheck` ok; `npm run build` ok; `vercel env add ARQUIVOS_SEGREDO production --sensitive`;
`sh infra/scripts/deploy-processador.sh` → `kinamidia-processador Up`; `vercel ls` → deploy de produção Ready (painel com o cartão).
Logo maior (10/12/2026): `processador/ffmpeg.ts` `filtroLogo` 14% → 18% (imagens) / 20% e y=260 (Reel, abaixo do cabeçalho do Instagram); prévia em `Clientes.tsx` com `width: '18%'`. `npm test` → 93/93; `npm run typecheck` ok.
Logo do Reel 20% → 25% (11/12/2026): o Reel das 20:55 saiu com 14% porque a VM ainda rodava o código antigo (`docker exec kinamidia-processador grep` → `0.14`, `W-w-48:48`). `filtroLogo` `sup-dir` 0.25 (270 px), teste e prévia em `Clientes.tsx` com `25%`. `npm test` → 105/105; `npm run typecheck` ok; `sh infra/scripts/deploy-processador.sh` → `kinamidia-processador Up`, `RestartCount 0`, no container `sup-dir: 0.25` e `W-w-48:260`; `cotemais-*` intactos. Prévia do painel só muda após deploy da Vercel (seu).

## 8. Briefing do tema (contexto do dono para o roteiro)

| # | Entrega | Estado |
|---|---|---|
| 1 | Tema ganha `briefing` (texto de várias linhas na tela de Temas), copiado para o item pela agenda e pelo "Gerar agora" | ✅ Testes |
| 2 | "Gerar agora" abre um campo "Contexto só desta vez", que vai junto com o briefing do tema | ✅ Testes |
| 3 | Briefing entra no prompt do roteiro ("siga à risca") e no da rubrica | ✅ Testes |
| 4 | Painel na Vercel: **você** sobe o código; processador (VM): pergunto antes | ⏳ Pendente |

Evidência: `npm test` → 71/71; `npm run typecheck` ok; `npm run build` ok.

## 9. Catálogo mostra custo por post, não por modelo

| # | Entrega | Estado |
|---|---|---|
| 1 | Cartão "Quanto custa cada post": estimativa por formato (`ESTIMATIVA_POR_FORMATO`) + média real dos últimos 90 dias (`custos` × formato do item, só itens com geração terminada) | ✅ Testes |
| 2 | Tabela de preço por modelo e "Novo preço" num bloco "Avançado" fechado (continua sendo a base do custo real) | ✅ Build |
| 3 | Painel na Vercel: **você** sobe o código | ⏳ Pendente |

Evidência: `npm test` → 72/72; `npm run typecheck` ok; `npm run build` ok.

## 10. R2 organizado por tipo de mídia

| # | Entrega | Estado |
|---|---|---|
| 1 | Chaves novas: `imagens/<id>/capa.jpg` e `lamina-N.jpg`, `videos/<id>/omni.mp4` e `reel.mp4`, `audios/<id>/narracao.wav` (antes `itens/<id>/…`) | ✅ Typecheck |
| 2 | Itens 2 e 3 migrados: copiar, conferir bytes, atualizar `arquivos` no Firestore, apagar `itens/…` (inclui `omni.mp4` do item 3) | ✅ Produção |
| 3 | Deploy do processador (VM) | ⏳ Aguarda o seu OK |

Evidência: `npm test` → 72/72; `npm run typecheck` ok.
Migração (script avulso, local contra produção): 8 objetos copiados com bytes conferidos; Firestore `itens/2` → `imagens/2/*`, `itens/3` → `videos/3/reel.mp4` e `audios/3/narracao.wav`; HEAD em `itens/2/capa.jpg` e `itens/3/reel.mp4` → 404, em `imagens/2/capa.jpg` e `videos/3/reel.mp4` → 200.

## 11. Agendador de posts prontos

Decisões (10/12/2026): post pronto entra direto na agenda (sem aprovação); aceita imagem, carrossel e Reel (MP4/MOV);
envio do navegador direto ao Worker por link assinado; legenda digitada, com botão "Melhorar com IA".

| # | Entrega | Estado |
|---|---|---|
| 1 | Worker: `PUT /up/envios/<arq>?e=&s=` com assinatura própria de envio (`PUT <chave>`, não serve para baixar), CORS, só JPEG/MP4/MOV | ✅ Testes |
| 2 | Regras puras `lib/agendador.ts`: 1 imagem, 2–10 no carrossel, 1 vídeo; JPEG ≤ 8 MB, vídeo ≤ 100 MB; legenda ≤ 2.200; data não pode ter passado | ✅ Testes |
| 3 | Painel (Itens → "Agendar post pronto"): converte fotos para JPEG ≤ 1440 px, confere proporção 4:5–1,91:1 e duração do Reel (3 s–15 min), envia, agenda; "Cancelar" enquanto AGENDADO | ✅ Build |
| 4 | Status novo `AGENDADO` + `agendadoPara`; `publicar` libera os vencidos (consulta só lê os vencidos: `agendadoPara` volta a null) | ✅ Testes |
| 5 | "Melhorar com IA": Server Action, 1 chamada `gemini-3.8-flash` (~R$ 0,012), checa o orçamento e grava em `custos` | ✅ Testes |
| 6 | `feitoComIa` (caixa no formulário): sem IA, não manda `is_ai_generated` à Meta | ✅ Testes |
| 7 | "Novo item manual" (só legenda, sem arquivo, não publicava) removido | ✅ |
| 8 | `GEMINI_API_KEY` na Vercel (eu, com o seu OK); painel na Vercel (**você**); Worker e processador (VM): pergunto antes | ⏳ Pendente |

Evidência: `npm test` → 77/77; `npm run typecheck` ok; `npm run build` ok.

## 12. YouTube Shorts (canal dark)

Configuração: tutorial em tela no painel, `/ajuda/youtube` (link "Passo a passo" em Configurações › Canal do YouTube), com a situação de cada etapa.
Decisões (10/12/2026): **1 canal** do YouTube ao lado do Instagram (continua 1 perfil); o destino (Instagram,
YouTube ou os dois) é escolhido no **tema** e no **agendador de post pronto**; agendamento **nativo do YouTube**
(envio logo após aprovar, privado com `publishAt`); conexão por **botão no painel** (OAuth, callback na página
`/configuracoes/youtube`, refresh token cifrado em `config/perfil`).

| # | Entrega | Estado |
|---|---|---|
| 1 | Google Cloud: API ativa ✅ (Claude); consentimento "Em produção", cliente OAuth, pedido de auditoria | ⏳ **Você** (roteiro, passos 2 a 5) |
| 2 | `destinos` no tema e no item (ausente = só Instagram); seletor "Publicar em" no tema e no agendador (YouTube só com vídeo; título opcional; confere vertical e ≤ 3 min) | ✅ Testes + build |
| 3 | Painel: "Conectar YouTube" (estado anti-CSRF em cookie) + página `/configuracoes/youtube` (troca o code, cifra o refresh token, guarda o canal) | ✅ Build |
| 4 | Processador: tarefa `youtube` (1/min): aprovado ou agendado → `ytEstado: pendente` → envio retomável com URI da sessão no item (retomada consulta a sessão: nunca sobe duas vezes), `publishAt` se faltar > 15 min, `containsSyntheticMedia` = "feito com IA"; 3 falhas → `erro` + alerta; "Tentar de novo" vale para erro do YouTube | ✅ Testes |
| 5 | Item só do YouTube vira PUBLICADO quando o vídeo está lá (`publicar` já não exige token da Meta para isso); cancelar AGENDADO apaga o vídeo agendado no YouTube | ✅ Typecheck |
| 6 | Roteiro de Reel devolve `titulo` (→ `tituloYoutube`); insights grava `insights/<item>_yt_<dia>` (views, likes, comments) | ✅ Testes |
| 6b | Tutorial em tela `/ajuda/youtube`: 7 passos, endereços de retorno para copiar, links do console do `kinamidia1`, situação lida do servidor (chaves instaladas, canal conectado) e botão Conectar; `docs/roteiro-youtube.md` removido (o painel é a fonte) | ✅ Build; sem sessão → 307 `/login` |
| 7 | `YOUTUBE_CLIENT_ID`/`SECRET` no `.env.local`, na Vercel (production, sensíveis) e na VM (`deploy-processador.sh --env`) em 11/12/2026; falta o deploy do painel (**você**) para a Vercel ler as chaves | ✅ Chaves; ⏳ deploy do painel |

Também: item só do YouTube usa prompt de Shorts (legenda = descrição) no roteiro e na rubrica.

Evidência: `gcloud services enable youtube.googleapis.com --project kinamidia1` → "finished successfully";
`gcloud alpha services quota list --service=youtube.googleapis.com` → `video_insert` 100/dia (balde próprio),
`default` 10.000/dia. `node --env-file=.env.local processador/index.ts --uma-vez youtube` → "sem YouTube conectado
(Configurações)". Servidor local (:3001), sem sessão: `/configuracoes/youtube` (com e sem `code`), `/configuracoes`,
`/temas`, `/itens` → 307 para `/login`; `/api/health` → 200.
`npm test` → 86/86 (novo `scripts/youtube.test.mjs`: destinos, metadados/agendamento, URL do OAuth,
situação da sessão, retomada com Content-Range por fetch simulado); `npm run typecheck` ok; `npm run build` ok
(rota nova `/configuracoes/youtube`).
Passo 7: `vercel env ls production` → `YOUTUBE_CLIENT_ID` e `YOUTUBE_CLIENT_SECRET` (Sensitive, Production);
`deploy-processador.sh --env` → `processador.env` com 11 linhas, `kinamidia-processador Up`, logs `saude` ok e `despacho`
ok; containers `cotemais-*` intactos (Up 5 meses / 6 semanas).

## 13. Painel novo (marca postAI + mockup do Claude Design)

Fonte do visual: `mockup.html` (raiz) e `kinamidia-marca/` (logos, cores `#2F6BFF` → `#7A3CFF`, tinta `#0E1024`, Inter).
Decisões (10/12/2026, múltipla escolha):

- **Visual idêntico ao mockup**: menu lateral (Visão geral / Conteúdo / Sistema) e barra inferior no celular; tema claro/escuro;
  busca Ctrl K; atalhos A/R/J/K; toasts e modais. Telas: Início, Aprovações, Calendário, Ideias e temas, Biblioteca,
  Métricas, Agendas e custos, Configurações (abas Instagram, WhatsApp, Marca, Aprovação e tom, YouTube).
  "Restaurar dados de exemplo" do mockup não entra.
- **Agenda = hora de PUBLICAR.** A geração de cada vaga começa **6 h antes**. Aprovar oferece "próximo horário livre"
  (padrão), "agora" ou "escolher data"; aprovados podem "voltar para a fila" e ser reagendados.
- **Calendário completo**: itens, vagas tracejadas, arrastar para reagendar, "Sem data", "Gerar para ele".
- **Ideias com Gemini Flash** (≈ R$ 0,06 por clique; coleção `ideias`): gerar agora, virar tema, descartar.
- **Métricas**: tela "em breve" até existir o token da Meta.
- **Teto e alertas editáveis** em `config/orcamento` (pausa em 95%; alertas 50/80/95%).
- **Legenda editável** na aprovação; hashtags = as do fim da legenda, como etiquetas (sem campo novo).
- **4 vozes** (Kore, Puck, Aoede, Charon) com amostra gravada uma vez em `public/vozes/`.
- **YouTube** vira aba em Configurações + "Publicar em" nos formulários; **Catálogo** vira "Preços por modelo" em Agendas e custos.
- **Atividade de hoje** derivada de itens, `aprovacoes` e `logs` (sem gravação nova).
- Gasto de teste autorizado: até R$ 0,12 (1 geração de ideias + 4 amostras de voz).

| # | Entrega | Estado |
|---|---|---|
| 1 | Arquivos da marca (`app/` e `public/`), tokens e fonte | ✅ local |
| 2 | Casca: menu lateral, barra inferior, tema, busca, toasts | ✅ local |
| 3 | Telas no visual novo | ✅ local |
| 4 | Agenda de publicação + aprovação com horário | ✅ processador na VM; painel aguarda Vercel |
| 5 | Calendário | ✅ local |
| 6 | Ideias com IA | ✅ testado em produção |
| 7 | Teto/alertas editáveis | ✅ processador na VM; painel aguarda Vercel |
| 8 | Legenda editável, 4 vozes + amostras | ✅ amostras gravadas |

Evidência (10/12/2026):

- `npm test` → `ℹ tests 93 · ℹ pass 93 · ℹ fail 0` (novo `scripts/painel.test.mjs`: vagas do dia, próxima vaga,
  despacho 6 h antes, destino do aprovado, hashtags, prompt de ideias; `orcamento.test.mjs` com pausa em 95% e teto editável).
- `npx tsc --noEmit` → sem erros. `npm run build` → `✓ Compiled successfully`, sem aviso (com `metadataBase`).
  Rotas: `/`, `/aprovacoes`, `/calendario`, `/ideias`, `/biblioteca`, `/metricas`, `/agendas`, `/configuracoes`,
  `/configuracoes/youtube`, `/ajuda/youtube`, `/login`, `/api/health`, `/api/sessao`. Saíram `/itens`, `/temas`,
  `/catalogo`, `/whatsapp` (viraram Biblioteca, Ideias e temas, Agendas e custos, aba WhatsApp).
- `node --env-file=.env.local scripts/amostras-voz.ts` → Kore 270800 B R$ 0,00748; Puck 266480 B R$ 0,00736;
  Aoede 225200 B R$ 0,00622; Charon 237200 B R$ 0,00652 (total R$ 0,02757; WAV `RIFF…WAVE` em `public/vozes/`).
- Geração real de ideias (`promptIdeias` + `SCHEMA_IDEIAS`, `gemini-3.8-flash`) → 231 tokens de entrada, 1784 de saída,
  R$ 0,04102, 5/5 ideias válidas gravadas em `ideias` (ex.: "carrossel | Natal · 24/12 …"). Custo lançado em `custos`/`custosMes`.
- Gasto de teste total: R$ 0,0688 (limite autorizado R$ 0,12).

Deploy do processador (10/12/2026, `sh infra/scripts/deploy-processador.sh`):

- 1ª tentativa caiu em loop: `ERR_MODULE_NOT_FOUND: Cannot find package 'firebase-admin' imported from /app/lib/aprovacao.ts`
  (na VM o `lib/` não enxerga o `node_modules` do processador). Correção: `lib/aprovacao.ts` só importa tipos do
  firebase-admin e grava `ytEstado: null` em vez de `FieldValue.delete()` (todo uso de `ytEstado` é por igualdade).
  Nenhuma vaga nem item afetado (0 agendas, 0 itens na fila).
- 2ª tentativa → `kinamidia-processador Up About a minute`, `reinicios=0`; log: saude ok, `despacho: 0 vaga(s)`,
  whatsapp, pipeline, publicar, youtube, insights, token, backup ok. `cotemais-*` intactos (Up 5 months / 6 weeks).
- 3º deploy: `ideias` entrou no backup diário → `backup/2026-12-10.json (13053 bytes; … ideias 5)`, `running reinicios=0`.

- Prévia da marca fiel (decisão: manter 18%/20% e mostrar o real): card do post 4:5 e card do Reel 9:16 com a logo na
  posição, tamanho e opacidade do `filtroLogo` e a legenda na altura do `.ass`. Simulação no tamanho real: logo 194×265 px
  no post e 216×294 px no Reel. `tsc` ok, `npm run build` → `✓ Compiled successfully`.

- Aviso do React 19 "Encountered a script tag while rendering React component" (script do tema no `<head>`): o tema agora
  vem do cookie `kinamidia-tema` lido no layout (`data-theme` já no HTML do servidor); sem cookie, `@media (prefers-color-scheme)`.
  `curl -H "Cookie: kinamidia-tema=dark" :3001/login` → `<html … data-theme="dark">`, sem `<script>`; sem cookie → sem atributo.

- Biblioteca/Aprovações quebravam com `Cannot read properties of undefined (reading 'filter')` em `linksDoItem`: item antigo
  sem o campo `arquivos`. `listarItens` agora devolve `arquivos: []` quando falta (cobre as 5 telas). `tsc` ok.

Pendente: deploy do painel na Vercel (o usuário faz). Tela autenticada ainda não conferida no navegador.

## 14. Prints do sistema e animação da logo

Desenho: `docs/superpowers/specs/2026-12-10-prints-design.md`. Plano: `docs/superpowers/plans/2026-12-10-prints.md`.
Decisões (10/12/2026, múltipla escolha): print **real em moldura** nas lâminas e cenas **e** como referência da IA na capa;
animação da logo com posição **escolhível** (caixas "Animação na abertura/no fim" em Marca › Onde a logo aparece; desligadas por padrão);
formato da animação "não sei" → aceita MP4/MOV/WebM e detecta transparência.

| # | Entrega | Estado |
|---|---|---|
| 1 | Galeria (Configurações › Prints do sistema): JPEG ≤ 1920 px/1,5 MB em `prints/<uuid>.jpg`, coleção `prints` (rótulo, descrição, largura/altura), excluir; no backup diário | ✅ Build |
| 2 | Seleção no "Gerar agora" e no tema (até 4, obrigatórios; item herda do tema); sem marcados, o roteiro escolhe até 3 da galeria (enum no schema, sem chamada extra) | ✅ Testes |
| 3 | Carrossel: lâmina com texto em cima e print emoldurado (notebook se deitado, celular se em pé); imagem/carrossel: print como 2º anexo da capa | ✅ Testes de argumentos |
| 4 | Reel híbrido: trecho da narração achado nas palavras do whisper → a cena troca o quadro do Omni pelo print emoldurado (1080x1920) | ✅ Testes |
| 5 | Animação da logo: envio direto ao Worker (`envios/<uuid>.mp4|mov|webm`, ≤ 8 s, ≤ 100 MB), 2ª passada do FFmpeg antes/depois do Reel; com alfa sobre a cor principal, sem alfa ocupa a tela; no fim substitui a tela final | ✅ Testes de argumentos |
| 6 | Worker aceita `video/webm` em `/up` | ✅ No ar (versão `5fb75b6b`) |
| 7 | Deploy do processador (VM) e render real conferido a olho | ✅ No ar; FFmpeg real conferido (R$ 0,00) |
| 8 | Painel na Vercel | ⏳ **Você** |

Evidência (10/12/2026): `npm test` → `ℹ tests 110 · ℹ pass 110 · ℹ fail 0` (novo `scripts/prints.test.mjs`, 17 testes: validação,
ids inválidos/excluídos, marcados esquecidos, teto de 3, trecho não achado/na abertura, sobra de prints, schema com galeria vazia,
prompts, moldura, lâmina, cena, sonda ProRes 4444/WebM alfa/MP4, junção com abertura e fim); `npm run typecheck` ok;
`npm run build` ok.
Teste grátis no container `kinamidia-processador` (FFmpeg 5.1 da VM, imagens sintéticas): lâmina com print deitado/em pé, lâmina
sem print, cenas 1080x1920, sonda `webm {alfa:true, decodificador:"libvpx-vp9"}` / `mp4 {alfa:false}`, junção abertura+fim
→ `final-webm.mp4 7,01 s com áudio`, só fim → `final-mp4.mp4 5,01 s`. Defeito achado e corrigido: a base do notebook saía
transparente (drawbox do 5.1 não pinta alfa) → moldura agora em fundo opaco na cor da lâmina (teste novo). Arquivos de teste apagados.
Deploys (11/12/2026, com OK): `deploy-processador.sh` → `kinamidia-processador Up`, log com `backup … prints 0`, pipeline ok;
`wrangler deploy` → versão `5fb75b6b-ec40-4ac4-9e04-2824381de46f`, `GET /` 404. `cotemais-*` intactos (Up 5 months / 6 weeks).

## 15. Preços em reais

Decisões (11/12/2026, múltipla escolha): **tudo gravado em R$** (catálogo, estimativas, teto, custos); cotação = dólar
comercial de 10/12/2026 (R$ 5,7816) + IOF de 3,5% = **R$ 5,98** (`COTACAO`/`brl` em `lib/catalogo.ts`); teto = US$ 10
convertido = **R$ 59,80** (pausa em R$ 56,81); plano, mockup e docs também convertidos.

| # | Entrega | Estado |
|---|---|---|
| 1 | Catálogo padrão, estimativas por formato, teto padrão e limites (R$ 1 a R$ 6.000) em R$; painel, mensagens do WhatsApp e motivos de recusa com "R$" | ✅ Testes |
| 2 | `scripts/migrar-reais.ts`: converte catálogo, `custos`, `custosMes`, `itens.reservaRestante` e `config/orcamento.teto` num lote só; marca `moeda: 'BRL'` e se recusa a rodar 2 vezes | ✅ Simulado contra produção |
| 3 | Rodar a migração com `--gravar` | ✅ Gravado (com OK) |
| 4 | Deploy do processador (VM) | ✅ No ar (com OK) |
| 5 | Painel na Vercel | ⏳ **Você** |

Evidência (11/12/2026): `npm test` → `ℹ tests 110 · ℹ pass 110 · ℹ fail 0`; `npm run typecheck` ok; `npm run build` ok.
`node --env-file=.env.local scripts/migrar-reais.ts` (simulação) → `31 documentos, cotação 5.98.` (11 preços, 17 custos,
`custosMes/2026-12` → `real 9.342907, reservado 2.890499`, `itens/5` com reserva aberta, `config/orcamento` só `moeda`, sem teto gravado).
Ordem segura: migrar → deploy do processador → painel. Ao contrário, o código novo reservaria em R$ contra o teto em US$.
Produção (11/12/2026, com OK): `migrar-reais.ts --gravar` → `34 documentos, cotação 5.98. Gravado.` (3 custos novos do item 5
desde a simulação); 2ª execução → `Já migrado: config/orcamento.moeda = BRL.`; `deploy-processador.sh` → `kinamidia-processador Up`.
Conferência: custos depois da migração já em R$ (`video 2.493804`, `tts 0.027526`); `custosMes/2026-12` → `real 11.879234`.

### Status ao vivo no painel (11/12/2026)

O chip "Gerando a mídia" só mudava com F5. Agora, enquanto houver item em `RASCUNHO`/`GERANDO`/`REFAZER`, a casca
chama a Server Action `estadoGeracao` a cada 5 s (só com a aba visível) e dá `router.refresh()` quando muda o
código/status/etapa de algum deles (`assinaturaGeracao` em `lib/dados.ts`; lê só os itens em geração). Sem nada
gerando, não consulta. Evidência: `npm run typecheck` ok; `npm test` → `ℹ pass 110 · ℹ fail 0`. Vai junto no próximo deploy do painel.

## 16. Tela de Métricas (11/12/2026)

Decisões (11/12/2026): coletar conta + posts; "O que a IA aprendeu" por conta fixa, sem Gemini (R$ 0); fazer agora,
antes do token, com testes.

- **Coleta (processador, tarefa `insights`, diária):** além da foto em `insights/<item>_<dia>`, copia as métricas em
  `itens/<id>.metricas`. Nova `insightsConta/atual`: `reach` por dia (`time_series`, 30 dias), alcance único das janelas
  7/14/30/60 dias (`total_value`), `follower_count` e `online_followers` quando a Meta entrega (só contas com 100+
  seguidores; a doc v27 não lista mais essas duas, sem aviso de remoção). `insightsConta` entrou no backup.
- **Cálculo:** `lib/metricas.ts` (puro): engajamento = Σinterações ÷ Σalcance; alcance do período = total único da Meta
  (não a soma dos dias); comparação com o período anterior; seguidores e custo de IA por seguidor; grade dia × faixa de 3 h;
  formatos com 2+ posts que engajam 20% acima ou abaixo da média.
- **Tela:** `/metricas?p=7|30` lê só `itens` publicados e `insightsConta/atual`. `custosDosItens` agora busca em lotes de 30.
- **Fora:** período de 90 dias (a Meta guarda 90 dias, sem como comparar com o anterior), barras separadas por Post/Reel
  (o `time_series` não aceita quebra por tipo de mídia), "Copiar CSV" e "Criar essas agendas".
- **A conferir na 1ª coleta real:** fuso das horas do `online_followers` (suposto UTC) e se a janela de 30 dias passa no
  limite de `since/until` da Meta.

Evidência: `node --test scripts/metricas.test.mjs` → `ℹ pass 8 · ℹ fail 0`; `npm test` → `ℹ tests 118 · ℹ pass 118 · ℹ fail 0`;
`npm run typecheck` ok; `npm run build` → `✓ Compiled successfully`, `ƒ /metricas`. Vai no próximo deploy do processador e do painel.

## 16. Capa do Reel e thumbnail do Short pela IA

Decisões (11/12/2026, múltipla escolha): caixa "Capa personalizada com IA" no **"Enviar post pronto" (Reel) e no "Gerar agora"
(Reels)**; o Gemini gera a imagem 9:16 **sem texto** e o **FFmpeg escreve o título** (fonte e cores da marca). Uma imagem serve
para os dois destinos. Pedido do usuário: só código e testes sem custo (nenhuma chamada ao Gemini, nenhum deploy).

| # | Entrega | Estado |
|---|---|---|
| 1 | `lib/capa.ts` (puro): capa do Reel, texto (escolhido > título do YouTube > 1ª linha da legenda), contexto, espera do Instagram, decisão da thumbnail | ✅ Testes |
| 2 | `processador/capa.ts`: 3 quadros do vídeo (720 px) + logo `iaCapa` + contexto → `gerarImagem(…, '9:16')` → `capaJpeg` (título numa faixa da cor principal dentro do miolo 3:4) → `imagens/<id>/capa-reel.jpg`; custo `imagem_2k` | ✅ Typecheck (sem render real) |
| 3 | Pipeline: etapa `capa` entre `render` e `pronto`, só com `capaIa`; na 3ª falha segue sem capa (alerta) em vez de perder o Reel; reserva do item soma `ESTIMATIVA_CAPA` (R$ 0,30) | ✅ Testes |
| 4 | Tarefa `capa` (30 s, com trava de 10 min): itens do agendador com `capaEstado` pendente; reserva R$ 0,30, gera, libera a reserva; 3 falhas ou sem orçamento → `erro` + alerta, publica sem capa | ✅ Typecheck |
| 5 | Instagram: `publicar` espera `capaEstado` pendente/gerando; Reel com capa manda `cover_url` (link assinado de 2 h) | ✅ Testes |
| 6 | YouTube: ao enviar um vídeo com `capaIa` → `ytCapaEstado` pendente; a tarefa `youtube` consulta `processingDetails` (1 unidade/min, até 60) e chama `thumbnails.set` (≈ 50 unidades) quando `succeeded`; 403 explica a verificação por telefone; reagendar sobe de novo e repete a thumbnail | ✅ Testes (fetch simulado) |
| 7 | Painel: caixas nos dois formulários (≈ R$ 0,30), "Texto da capa" (até 80) no agendador; checagem de orçamento ao agendar; "Excluir" recusa enquanto a capa gera; etapa "Gerando a capa" | ✅ Build |
| 8 | Render real da capa no FFmpeg da VM e 1 capa real no Gemini (≈ R$ 0,30) | ⏳ Pedir OK |
| 9 | Deploy do processador (VM) e painel na Vercel | ⏳ Pedir OK / **Você** |

Evidência (11/12/2026): `npm test` → `ℹ tests 129 · ℹ pass 129 · ℹ fail 0` (novo `scripts/capa.test.mjs`, 11 testes);
`npm run typecheck` ok; `npm run build` ok. Sem FFmpeg local: `argsCapa` só conferido nos argumentos.
Ordem segura de deploy: processador antes do painel (o painel cria itens com `capaEstado` pendente que só a VM nova atende).
Deploy do processador (11/12/2026, com OK): `deploy-processador.sh` → `kinamidia-processador Up`; laço completo
`insights: sem token da Meta; sem YouTube`, `backup: … insightsConta 0 …`; `cotemais-*` intactos (Up 5 months / 6 weeks).
Painel: falta o seu deploy.

## 14. Validação das conexões Instagram e YouTube (11/12/2026)

Achados:
- **Produção desatualizada:** o deploy da Vercel em `kinamidia.vercel.app` (`dpl_6gHE…`, 10/12 17:39) é anterior às rotas do
  YouTube: `curl https://kinamidia.vercel.app/configuracoes/youtube` → 404 e `/ajuda/youtube` → 404 (`/configuracoes` → 307 `/login`).
  Sem o deploy novo, a volta do Google cai em 404.
- **Chaves do Google ausentes:** `vercel env ls` e `.env.local` sem `YOUTUBE_CLIENT_ID`/`SECRET` (o passo 1 do §12 continua com você).
- **Instagram:** código e API ok (`graph.instagram.com/v27.0/me` responde `OAuthException 190` com token falso, ou seja, a versão existe);
  a instrução da tela apontava para `docs/roteiro-meta.md`, que não aparece no painel.

| # | Etapa | Estado |
|---|---|---|
| 1 | `/ajuda/instagram`: roteiro da Meta em tela (situação lida do servidor, links da Meta e dos convites de testador, colar o token ali mesmo); `docs/roteiro-meta.md` removido | ✅ Build |
| 2 | Aba Instagram aponta para o passo a passo; aba YouTube desativa "Conectar" e avisa quando faltam as chaves | ✅ Typecheck |
| 3 | `/ajuda/youtube`: passo 2 detalhado (assistente "Começar", escopo manual), passo 4 com os comandos exatos (`.env.local`, `vercel env add`, `deploy-processador.sh --env`) e o aviso de que a Vercel só lê variável nova depois de um deploy | ✅ Build |
| 4 | Peças dos tutoriais em `app/(painel)/ajuda/partes.tsx` | ✅ |

Evidência: `npm test` → 129/129; `npm run typecheck` ok; `npm run build` lista `/ajuda/instagram`, `/ajuda/youtube`,
`/configuracoes/youtube`; `next start -p 3001` sem sessão: as quatro rotas → 307 `/login`, rota inexistente → 404.
Falta: **seu deploy do painel**; depois, chaves do Google (§12 passo 1) e token da Meta (`/ajuda/instagram`).

## 17. TikTok por rascunho (levantamento, 11/12/2026)

Escolha: fluxo **Upload** (`video.upload`): o vídeo chega como rascunho no app e você publica com 1 toque, sem a auditoria
do Direct Post. Levantamento completo em `docs/superpowers/specs/2026-12-11-tiktok-rascunho.md` (API conferida na
documentação do TikTok de 26 e 30/11/2026; páginas de criação de app e de token deram 403 e ficaram marcadas como não verificadas).
Decisões: rascunho na hora de publicar; acompanha só a entrega; qualquer combinação de destinos (Instagram, YouTube, TikTok) em tudo que gera ou agenda vídeo. 

| # | Etapa | Estado |
|---|---|---|
| 1 | `lib/tiktok.ts` (fetch, sem SDK): OAuth, renovação com refresh **rotativo**, início do rascunho (`FILE_UPLOAD`), envio em partes de 10 MB, situação, limite de 5 pendentes | ✅ Testes (fetch simulado) |
| 2 | `destinos` ganha `tiktok` (só vídeo); "Publicar em" único (`PublicarEm` em `ui.tsx`) com as 3 caixas em Gerar agora, Temas e Agendador; agendador confere ≤ 10 min | ✅ Typecheck + build |
| 3 | Aprovar marca `tkEstado: pendente`; reagendar/voltar para a fila avisam quando o rascunho já foi entregue; "Tentar o TikTok de novo" | ✅ Typecheck |
| 4 | Processador: tarefa `tiktok` (1/min) manda o rascunho quando o item chega à hora de publicar, confere o processamento, avisa no WhatsApp com a legenda; `publish_id` guardado antes dos bytes (não duplica rascunho); tarefa `token` renova o refresh se faltar < 30 dias | ✅ Rodou local |
| 5 | Item sem Instagram vira PUBLICADO quando YouTube `enviado` e TikTok `entregue`; item só TikTok usa o prompt do Instagram | ✅ Typecheck |
| 6 | Configurações › TikTok, retorno `/configuracoes/tiktok`, tutorial `/ajuda/tiktok`; `TIKTOK_CLIENT_KEY`/`TIKTOK_CLIENT_SECRET` no `.env.local.example` e no `deploy-processador.sh` | ✅ Build |

Evidência: `npm test` → 137/137 (8 novos em `scripts/tiktok.test.mjs`); `npm run typecheck` ok; `npm run build` lista `/ajuda/tiktok` e
`/configuracoes/tiktok`; `node --env-file=.env.local processador/index.ts --uma-vez tiktok` → "tiktok: sem TikTok conectado (Configurações)".

Falta (você, depois): **verificar a aprovação do app** no TikTok for Developers (revisão do escopo `video.upload`, se há Sandbox,
se pede termos/privacidade públicos); criar o app e pôr as chaves (`.env.local`, Vercel, `deploy-processador.sh --env`); deploy do painel e do
processador (cada um com seu OK); conectar a conta e testar com 1 vídeo já existente no R2.

## 18. Chaves no painel (11/12/2026)

Decisões (múltipla escolha): escopo YouTube + TikTok + Gemini; guardadas em `config/chaves` (separado do perfil),
segredos cifrados com `KINAMIDIA_CHAVE_CRIPTO`; variáveis de ambiente continuam como reserva. Design em
`docs/superpowers/specs/2026-12-11-chaves-no-painel-design.md`, plano em `docs/superpowers/plans/2026-12-11-chaves-no-painel.md`.

| # | Entrega | Estado |
|---|---|---|
| 1 | `lib/chaves.ts`: painel → ambiente (par inteiro de um lugar só; não decifrou = ambiente), `finalDe`, testes grátis (Google: troca com code falso; Gemini: lista modelos) | ✅ Testes |
| 2 | Painel (`lib/chavesPainel.ts`) e processador (`processador/chaves.ts`, cache 60 s) leem daí; `credenciaisYoutube/Tiktok` assíncronas; Gemini com fonte injetável (`usarChaveGemini`) porque o painel também chama o Gemini | ✅ Typecheck |
| 3 | Aba **Configurações › Chaves** (`salvarChaves`: testa antes de gravar, segredo vazio mantém o atual, avisa para reconectar se o cliente mudou); ajudas do YouTube e TikTok apontam para a aba | ✅ Build |
| 4 | Deploy do processador (VM) e do painel (Vercel) | ⏳ Perguntar / **você** |

Evidência: `npm test` → 143/143 (novo `scripts/chaves.test.mjs`, 6 testes); `npm run typecheck` ok; `npm run build` ok.
Revisão independente: 1 achado importante corrigido (trocar o ID com segredo vazio gravaria o par misturado; agora `segredoParaSalvar` exige o segredo novo).
Pendências menores: mensagens de "Faltam YOUTUBE_CLIENT_ID… no servidor" em `acoes.ts` e nas páginas de retorno ainda citam variáveis; falha de decifrar cai no ambiente sem aviso no log.
Leitor do processador contra produção, sem `config/chaves` → `{"youtube":"ambiente","tiktok":null,"gemini":"ambiente"}`.
Testes de chave reais: Google certo → ok; segredo errado → "O Google recusou o ID ou segredo do cliente."; Gemini certo → ok;
errado → "Gemini HTTP 400: API key not valid". Servidor local :3001 sem sessão: `/configuracoes?aba=chaves`, `/ajuda/youtube`,
`/ajuda/tiktok` → 307 `/login`.

## Auditoria do YouTube: páginas públicas e roteiro do formulário (2026-12-11)

O formulário de auditoria (`yt_api_form`, 6 seções) exige política de privacidade pública (URL https + prints), termos
de uso (imagem ou PDF), print da página inicial com o link e, para app sem conta de demonstração, um vídeo do fluxo
de envio. Decisões: solicitante **individual** (`self`), contato público = e-mail da conta Google do painel.

| # | Entrega | Estado |
|---|---|---|
| 1 | `app/(publico)`: `/privacidade` (uso dos Serviços de API do YouTube, link para a Política do Google, dados guardados, cookies, revogação em security.google.com, pedido de exclusão em até 7 dias) e `/termos` (link para os Termos do YouTube), fora do login | ✅ Build |
| 2 | `/login` cita YouTube Shorts e TikTok e tem os links das duas páginas | ✅ Build |
| 3 | `/ajuda/youtube`: conectar (canal de teste) vem antes da auditoria; passo 6 preenche o formulário campo a campo, em inglês, com o texto da descrição pronto, os 5 métodos usados (`videos.insert/list/delete`, `channels.list`, `thumbnails.set`) e cota padrão | ✅ Build |
| 4 | Simplificação: `npm run kit:youtube` (`scripts/kit-auditoria-youtube.mjs`) gera com o Chrome do PC, sem login, `auditoria-youtube/` (gitignored) com o print da política, o print da tela de entrada e o PDF dos termos; o passo 6 virou ficha (`FichaAuditoria.tsx`) com botão Copiar por campo, número do projeto já preenchido (176511157303, via `gcloud projects describe`) | ✅ Build; kit rodado |
| 5 | Deploy do painel (as URLs do formulário e o kit só funcionam depois dele) e envio do formulário | ⏳ Perguntar / **você** |

Evidência: `npm run typecheck` ok; `npm test` → 142/142; `npm run build` lista `/privacidade`, `/termos`.
`next start -p 3099`, sem sessão: `/privacidade` → 200, `/termos` → 200, `/login` → 200 (com `href="/privacidade"`,
`href="/termos"`), `/configuracoes` → 307.
`npm run kit:youtube -- http://localhost:3099` (build local) → 3 arquivos ok em ~5 s (PNG 181 KB e 27 KB, PDF 108 KB),
conferidos à vista; `npm test` → 143/143; `npm run build` ok.

## 18. postAI v2: auditoria e plano (11/12/2026)

Pedido: auditoria do código + plano das 9 ferramentas novas (autonomia, duas versões, remix, comentários, notificações e
e-mail, lote, aprovação automática, férias, experimentos, custo por resultado), **sem código**. Plano em `docs/plano-v2.md`.
APIs conferidas na documentação de 11/12/2026: comentários da Meta (leitura periódica com Standard Access; o webhook exige
App Review), Gemini (Batch e Flex a 50%; Omni sem desconto), Resend (Idempotency-Key de 24 h, User-Agent obrigatório).

| # | Etapa | Estado |
|---|---|---|
| 1 | Auditoria (mapa, dados, fluxo, Budget Guard, integrações, riscos, promessas pendentes) | ✅ `docs/plano-v2.md` §2 |
| 2 | Plano por ferramenta, telas, fases 0–4, custos, riscos, testes | ✅ `docs/plano-v2.md` §3–9 |
| 3 | Plano aprovado; decisões em `docs/plano-v2.md` §10 (inclui: nada do que não está no mockup sai) | ✅ 11/12/2026 |

## 19. v2 · Fase 0: correções (11/12/2026)

Plano: `docs/plano-v2.md` §6 (Fase 0). Decisões em §10.

| # | Entrega | Estado |
|---|---|---|
| 1 | Pausa por orçamento recalculada a cada rodada (`escolherCandidato` em `lib/orcamento.ts`): um Reel caro não trava os posts; teto maior destrava na hora; `custosMes.pausadas` no lugar da bandeira presa `filasSemOrcamento`; aviso ao pausar | ✅ Testes |
| 2 | Alerta de 100% sempre ativo (`ALERTA_TETO`); textos novos (`textoAlerta`); o gasto do painel avisa pelo despacho (`conferirAlertas`) | ✅ Testes |
| 3 | Painel reserva antes de gastar ("Gerar ideias", "Melhorar com IA": `comGastoPainel` + `lib/gastos.ts`); "Tentar de novo" reserva de novo ou recusa sem orçamento | ✅ Testes |
| 4 | Despacho pula a vaga que não cabe no orçamento (não acumula rascunho para o mês seguinte) e avisa | ✅ Testes |
| 5 | Laço mais econômico: pipeline com 1 consulta por rodada, perfil com cache de 60 s, capa/YouTube/TikTok a cada 2 min; publicação espera a Meta no máximo 60 s por rodada (antes 5 min) e até 30 min no total | ✅ Typecheck |
| 6 | Firestore falso em memória (`scripts/fakeFirestore.mjs`) e `scripts/transacoes.test.mjs` (reserva, baixa, liberação, alertas, Tentar de novo, gasto do painel, aprovação, despacho) | ✅ 10 testes |
| 7 | Backup com `logs` e `despachos`; painel mostra a pausa por orçamento e explica o alerta de 100% | ✅ Build |
| 8 | Deploy do processador (VM) ✅ 11/12/2026 (com OK); painel (Vercel) | ⏳ **Você** |

Evidência: `node --test scripts/transacoes.test.mjs` → `ℹ pass 10 · ℹ fail 0` (antes das mudanças o arquivo falhava por
falta das funções); `npm test` → `ℹ tests 153 · ℹ pass 153 · ℹ fail 0`; `npm run typecheck` ok; `npm run build` ok.
Leituras do Firestore sem uso, estimadas: ≈ 26 mil → ≈ 14 mil por dia.
Deploy (11/12/2026, com OK): `deploy-processador.sh` → `kinamidia-processador Up`, `running reinicios=0`; 1º laço: `despacho: 0 vaga(s)`,
`pipeline: nada a fazer`, `publicar: sem token da Meta`; `cotemais-*` intactos (Up 5 months / 6 weeks).
Fora desta fase: retirar `storage.rules` / `FIREBASE_STORAGE_BUCKET` (mexe no `firebase.json` de deploy; fica para quando
houver deploy de regras). Ordem de deploy: qualquer uma (processador e painel não dependem um do outro nesta fase).

## 20. v2 · Fase 1: base (11/12/2026)

Plano: `docs/plano-v2.md` §4.0, §4.4 e §4.9.

| # | Entrega | Estado |
|---|---|---|
| 1 | `lib/autonomia.ts`: presets Conferir tudo / Equilibrado / Piloto automático (valores do mockup), `presetDe` (vira Personalizado ao divergir), `normalizarAutonomia` (sem documento = Conferir, nada automático), `validarAutonomia` (nota 7–10, sublimite ≤ teto ou vazio, HH:MM) | ✅ Testes |
| 2 | Central de notificações (`lib/notificacoes.ts`): `notificar` idempotente por chave (`create`); `alertar` grava log + notificação; WhatsApp só para aprovação (alertas só vão ao WhatsApp enquanto não houver `RESEND_API_KEY`); "#N esperando você" ao concluir item | ✅ Testes |
| 3 | E-mail pela Resend (`lib/emails.ts`, tarefa `email` a cada 5 min): User-Agent, `Idempotency-Key`, trava `emails/{chave}`, 409 = já enviado, 429/5xx até 3 vezes, 4xx falha e avisa no sino; "esperando você" agrupado em janela de 2 h, máx. 4/dia, nada entre 22h e 7h; resumo semanal (segunda 08:00); sem chave → 1 aviso por dia | ✅ Testes |
| 4 | Sino na casca (`count()` = 1 leitura por página; lista de 20 só ao abrir; marcar lidas) e item "Notificações" no Mais do celular; abas Configurações › E-mail (destinatário, e-mail de teste) e › Notificações (eventos, resumo, agrupamento) | ✅ Build |
| 5 | Vigia do processador: cron do Worker a cada 15 min; `sistema/processador.vistoEm` > 15 min → e-mail (`Idempotency-Key = parado_<último sinal>`: 1 por parada) | ✅ Teste |
| 6 | Custo por item: `registrarCusto` grava `custoTotal` e `custoPorEtapa` na mesma transação; `scripts/migrar-custo-total.ts` (simulação / `--gravar`); Métricas com custo por mil alcançados, por salvamento, por interação e por seguidor (`follows`, pedido com recuo se a Meta recusar), por formato e por tema (soma ÷ soma) | ✅ Testes |
| 7 | Backup com `acoesAuto`; apaga notificações lidas e travas de e-mail com mais de 30 dias | ✅ Teste |
| 8 | Processador (VM) ✅ 11/12/2026 (com OK, sem `--env`); migração do custo ✅ (5 itens gravados; nova simulação → 0 a atualizar); e-mail (Worker + RESEND_*) adiado por escolha sua: sem chave, os alertas seguem no WhatsApp; painel (Vercel) | ⏳ **Você** |

Evidência: `node --test scripts/notificacoes.test.mjs` → `ℹ pass 17 · ℹ fail 0`; `node --test infra/cloudflare/worker/worker.test.mjs`
→ `ℹ pass 9 · ℹ fail 0`; `npm test` → `ℹ tests 170 · ℹ pass 170 · ℹ fail 0`; `npm run typecheck` ok; `npm run build` ok;
`npx wrangler@4 deploy --dry-run` → `Total Upload: 14.27 KiB` (sem deploy).
Índices: nenhum composto novo (todas as consultas da fase usam um campo só).

## 21. v2 · Fase 2: autonomia de conteúdo (11/12/2026)

Plano: `docs/plano-v2.md` §4.1, §4.6 e §5.

| # | Entrega | Estado |
|---|---|---|
| 1 | Duas versões (A/B): o roteiro devolve `versoes[2]` (gancho, legenda, ângulo) numa chamada; a rubrica dá nota às duas (`SCHEMA_RUBRICA_AB`); trava contra cópia (trigramas > 0,6 reescreve); "a IA escolhe" põe a de maior nota em uso e registra `acoesAuto` (`escolhaVersao`); "eu escolho" bloqueia a aprovação (painel e WhatsApp) até a escolha | ✅ Testes |
| 2 | Reel: a narração fala o gancho da versão em uso antes do roteiro (`textoNarracao`); trocar de versão num Reel renarra (`tts → render`, sem Omni nem capa; reserva R$ 0,05; `omniPedidos` não muda) | ✅ Testes |
| 3 | Aprovação automática (`podeAprovarSozinho` + `lib/autoaprovacao.ts`): nota ≥ mínima, escolha feita, não veio de refação, fila não pausada; agendar ou publicar com limite diário e janela de veto; `aprovacoes.canal = 'auto'`, `acoesAuto`, `aprovadoPor` (selo), notificação; roda no fim da geração e na escolha de versão | ✅ Testes |
| 4 | WhatsApp: `A 12 B` (aprova com a versão B; no Reel dispara a renarração), `V 12` (veta: volta para a fila, apaga o Short agendado no YouTube); a mensagem de "pronto" mostra A e B | ✅ Testes |
| 5 | Painel: `/piloto` (presets, blocos de ajuste com versão e Personalizado, calibragem das notas, histórico com Desfazer); Aprovações com cartões A/B, "Usar a versão", selo "Aprovado pela regra" e Vetar; Início com "Precisa de você", nível e "Ações automáticas de hoje" | ✅ Build |
| 6 | Navegação nova: grupos Visão geral · Conteúdo · Desempenho · Automação · Sistema; `/metricas` → `/resultados` (redirect 308 em `next.config.ts`); `/custos` novo (teto, alertas, quanto custa cada formato, preços por modelo, virada de preços) e Agendas só com agendas; aba "Aprovação e tom" → "Tom"; mockup em `docs/mockups/painel-v2.html`, em R$ | ✅ Build |
| 7 | §5.1 (nada sai): Gerar agora, busca, atalhos, agendador, Tentar de novo, legenda editável, calendário, temas/ideias, métricas (agora em Resultados), agendas, controle de gastos e catálogo (agora em Custos), saúde, atividade, Instagram, WhatsApp, YouTube, TikTok, Chaves, Prints, Marca e Tom continuam | ✅ Conferido no código |
| 8 | Processador (VM) ✅ 11/12/2026; painel (Vercel) | ⏳ **Você** |

Evidência: `node --test scripts/autonomia.test.mjs` → `ℹ pass 9 · ℹ fail 0`; `npm test` → `ℹ tests 180 · ℹ pass 180 · ℹ fail 0`;
`npm run typecheck` ok; `npm run build` → rotas `/piloto`, `/custos`, `/resultados`.
Custo: R$ 0 nesta fase sem gerar nada; com duas versões ligadas, ≈ R$ 0,012 por item (plano §4.1), não reservado à parte
(a sobra da reserva do formato cobre; a baixa nunca passa do real).

## 22. v2 · Fase 3: engajamento (11/12/2026)

Plano: `docs/plano-v2.md` §4.2, §4.3 e §5.

| # | Entrega | Estado |
|---|---|---|
| 1 | Tarefa `comentarios` (a cada 2 min; Meta lida a cada 15 min): `sistema/comentarios` guarda as mídias dos últimos 14 dias e o cursor de cada uma (rodada vazia = 1 leitura); novos viram `comentarios/{id}` (o próprio perfil é ignorado); classificação numa chamada (`thinkingLevel: minimal`), reserva e baixa na categoria `respostas` | ✅ Testes |
| 2 | Decisão: spam ocultado (ou ignorado/avisado) só no automático; `podeResponderSozinho` ("nunca" vence, confiança ≥ 0,7, silêncio, limite do dia, sublimite); resposta gerada conferida (tamanho, palavras proibidas sem acento) e, se reprovada, fica como rascunho para você; `acoesAuto` `resposta` e `ocultarComentario` com desfazer | ✅ Testes |
| 3 | Trava da resposta: `enviando` + `travaAte` 10 min; depois de uma queda, procura a nossa resposta com o mesmo texto antes de reenviar (nunca responde duas vezes) | ✅ Teste |
| 4 | Pedidos do painel via `sistema/comentarios.pedidos`: publicar (sugestão editada ou manual), apagar a resposta, mostrar o comentário de novo; o Desfazer do Piloto usa o mesmo caminho | ✅ Teste |
| 5 | Sublimite (§4.3): com valor, a geração reserva até `95% × teto − (sublimite − gasto em respostas)` (`reservar(..., sublimite)` no pipeline, capa, despacho, Tentar de novo, renarração e ações do painel); esgotado → automático suspenso + notificação; Custos mostra o gasto com comentários e o sublimite | ✅ Teste |
| 6 | Painel: `/comentarios` (Todos · Precisa de você · Respondidos pela IA · Ocultos; Sugerir resposta ≈ R$ 0,02, editar e publicar, ignorar, apagar resposta, mostrar de novo); menu grupo Engajamento; barra do celular Início · Aprovar · Agenda · Comentários · Mais (Ideias foi para o Mais); contador no menu; ajuda do token cita `instagram_business_manage_comments` | ✅ Build |
| 7 | Remix (`lib/remix.ts`): campeão = top 20% e ≥ 1,2 × mediana (base ≥ 5, publicado há ≥ 7 dias, últimos 90, fora de experimento); critérios salvamentos, alcance, engajamento e custo por resultado; 1 remix a cada 21 dias e 2 no total; item novo com `remixDe`, `remixBase` e a legenda original proibida no briefing; rubrica reescreve se a legenda passar de 0,5 de similaridade e vira erro se continuar depois das reescritas | ✅ Testes |
| 8 | Remix na agenda: a `aCada`-ésima vaga (`sistema/despacho.desdeRemix`) vira remix de um campeão elegível da mesma fila (sorteado), com `acoesAuto` `remix`; sem campeão, usa o tema | ✅ Testes |
| 9 | Painel do remix: Ideias → "Ideias e remix" com aba Remix (Remixar, Remixar como Reel); Remixar em Resultados; Resultados mostra original × remix (72 h quando medidas) | ✅ Build |
| 10 | Processador (VM) ✅ 11/12/2026; painel (Vercel) e token da Meta com `instagram_business_manage_comments` | ⏳ **Você** |

Evidência: `node --test scripts/comentarios.test.mjs` → `ℹ pass 8 · ℹ fail 0`; `node --test scripts/remix.test.mjs` →
`ℹ pass 6 · ℹ fail 0`; `npm test` → `ℹ tests 194 · ℹ pass 194 · ℹ fail 0`; `npm run typecheck` ok; `npm run build` →
rota `/comentarios` (build da seção 23).
Índices: nenhum composto novo (comentários listados por `em` e filtrados em memória; remix lê `publicadoEm >=` e `remixDe ==`).
Custo previsto: ≈ R$ 1,53/mês com 60 comentários/dia (plano §4.3); remix R$ 0 extra (ocupa uma vaga que já seria gerada).

## 23. v2 · Fase 4: escala (11/12/2026)

Plano: `docs/plano-v2.md` §4.5, §4.7, §4.8 e §5.

| # | Entrega | Estado |
|---|---|---|
| 1 | Modo econômico (`lib/lote.ts`): só itens da agenda (nunca "Gerar agora", refação, renarração, respostas ou painel); roteiro, rubrica e TTS com `service_tier: flex` e recuo para o normal; resposta atendida em `standard` paga o preço cheio; custo = 50% do preço do catálogo, etapa gravada com `_flex`/`_lote` e `custosMes.economiaLote` += diferença | ✅ Testes |
| 2 | Lote noturno das imagens (tarefa `lote`, a cada 10 min): pré-despacho na hora do lote (vagas de posts das próximas 30 h, com `lotePrazo` = vaga − 6 h − margem); item esperando sai da seleção do pipeline (não trava a fila); 1 job a cada 30 min (`lotes/{chave}` gravado antes de criar; após queda, procura pelo nome); o mesmo item nunca entra em dois jobs; prazo vencido, job falho/expirado ou modo desligado → modo normal com `acoesAuto` `loteFallback` e o resultado tardio ignorado | ✅ Testes |
| 3 | Férias (`lib/ferias.ts`): vagas distribuídas por igual (melhores horários do público, senão os das agendas); previsão por mês (na virada, os dois meses) e ativar bloqueado se algum não couber; no período as agendas param e as filas pausadas não valem | ✅ Testes |
| 4 | Férias modo A (tudo antes de sair, aprovação em massa "nota ≥ X" mantendo a hora da vaga) e modo B (gera no ritmo das vagas, rubrica reescreve até a nota das férias, aprova para a hora da vaga ou `DESCARTADO` com aviso e `feriasDescarte`); fim ou "Encerrar agora" → agendas voltam na rodada seguinte do despacho e o resumo sai uma vez | ✅ Testes |
| 5 | Painel das férias: Agendas → "Agendas e férias" com aba Férias (prever, ativar, revisar, encerrar; aviso se os comentários estão em "só sugestão"); faixa "Modo férias de dd/mm até dd/mm" com Encerrar agora em todas as telas | ✅ Build |
| 6 | Experimentos (`lib/experimentos.ts`, `lib/estatistica.ts`): um por vez (transação); despacho alterna A e B pela contagem (diferença ≤ 1), fora de remix e férias; horário pela hora em que publicou; formato troca o formato; gancho (uma versão só, conferido na rubrica), CTA e hashtags (número exato, excesso cortado) no prompt | ✅ Testes |
| 7 | Medição: `insights` grava `metricas72h` na primeira coleta com ≥ 72 h; teste de permutação (exato até 12 posts; 10.000 sorteios com semente fixa); conclusivo com p < 0,1 e ≥ 5 por lado; explicação leiga; fechamento automático no fim da duração com notificação; experimentos conclusivos entram no "o que funcionou" do roteiro; aviso se 2 semanas sem itens | ✅ Testes |
| 8 | Painel dos experimentos: `/experimentos` (criar, parcial do que roda, encerrar, "Aplicar vencedor" só na variável: horário na agenda, formato nos temas, gancho/CTA/hashtags no perfil); Calendário marca itens de férias e de teste; Início mostra comentários em "Precisa de você"; Custos mostra a economia do mês | ✅ Build |
| 9 | Backup com `comentarios`, `experimentos` e `lotes` | ✅ |
| 10 | Processador (VM) ✅ 11/12/2026 (modo econômico e férias começam desligados); painel (Vercel) | ⏳ **Você** |

Evidência: `node --test scripts/lote.test.mjs` → `ℹ pass 8 · ℹ fail 0`; `node --test scripts/ferias.test.mjs` → `ℹ pass 7 · ℹ fail 0`;
`node --test scripts/experimentos.test.mjs` → `ℹ pass 8 · ℹ fail 0`; `npm test` → `ℹ tests 217 · ℹ pass 217 · ℹ fail 0`;
`npm run typecheck` ok; `npm run build` → rotas `/comentarios`, `/experimentos`, `/agendas`, `/custos`.
Índices: nenhum composto novo (todas as consultas novas usam um campo só).
Não conferido sem gastar: o formato exato da resposta do `GET batches/{id}` (o parser aceita `response.inlinedResponses`,
`metadata.output` e `dest`, e os dois prefixos de estado) e o campo `usageMetadata.serviceTier`; a primeira noite com o modo
econômico ligado confirma. Custo extra: R$ 0 (lote e Flex só reduzem; férias e experimentos usam as vagas que já seriam geradas).

Deploy de 11/12/2026 (seções 20 a 23): `sh infra/scripts/deploy-processador.sh` → `Container kinamidia-processador Recreated · Started`;
`docker logs` → `processador: tarefas saude, despacho, whatsapp, pipeline, capa, publicar, email, comentarios, lote, youtube, tiktok, insights, token, backup`,
`saude: ffmpeg version 5.1.9 ... whisper-cli ok`, `despacho: 0 vaga(s)`, `pipeline: nada a fazer`; `cotemais-*` todos `Up` (intocados).
Migração: `node --env-file=.env.local scripts/migrar-custo-total.ts` → `25 custos, 6 itens com custo, 5 a atualizar` (cada total = soma das
etapas, ex.: item 6 → 0,4102); `--gravar` → `Gravado.`; nova simulação → `0 a atualizar`.

## 24. Pauta do tema, histórico e fila (11/12/2026)

Spec: `docs/superpowers/specs/2026-12-11-pauta-do-tema-design.md` (aprovada em 11/12, implementada agora).

| # | Entrega | Estado |
|---|---|---|
| 1 | `lib/pauta.ts` (puro): `temaDaVez` (regra única do despacho, Gerar agora e previsão), `tirarDaPauta`, `juntarPauta` (sem título repetido), `editarPauta` (↑ ↓ ×), `historicoDoTema` (20 mais recentes, sem ERRO), `vagasFuturas` + `preverFila` | ✅ Testes |
| 2 | `temas.pauta` (lista `{ titulo, descricao }`) e `itens.ideia`; despacho tira a 1ª ideia **na mesma transação** que cria o item (título no item, descrição no briefing); pauta vazia → modo livre; aviso (`alertar`) só na transição | ✅ Testes |
| 3 | Roteiro: "Assunto deste post" e bloco "Já publicado neste tema, não repita" (itens do mesmo `temaId`, só igualdade, sem índice) | ✅ Testes |
| 4 | "Gerar pauta" / "+10 ideias" (Gemini, ≈ R$ 0,08, `comGastoPainel`), também como caixa marcada no Novo tema; Gerar agora com "Ideia da pauta" (próxima pré-selecionada); a ideia sai na transação do item | ✅ Build |
| 5 | Ideias e remix com abas **Ideias · Temas · Fila · Remix**; `/ideias/[temaId]` (Próximas com ↑ ↓ × e Gerar agora; Já saiu); Fila com os próximos 7 dias e Já saiu; ideia solta ganha "Pôr na pauta…"; apagar tema → Desfazer recria com o mesmo id e a pauta | ✅ Build |
| 6 | Processador (VM) ✅ 11/12/2026; painel (Vercel) | ⏳ **Você** |

Evidência: `node --test scripts/pauta.test.mjs` → `ℹ pass 9 · ℹ fail 0`; `npm test` → `ℹ tests 226 · ℹ pass 226 · ℹ fail 0`;
`npm run typecheck` ok; `npm run build` → rotas `/ideias` e `/ideias/[temaId]`.
Índices: nenhum novo. Custo: R$ 0 até você clicar em "Gerar pauta" (≈ R$ 0,08 por clique). Temas antigos começam com a pauta vazia e não avisam.
Deploy VM: `sh infra/scripts/deploy-processador.sh` → `kinamidia-processador Recreated · Started`, `RestartCount 0`,
`grep -c tirarDaPauta` no container → 2; `cotemais-*` todos `Up` (5 meses / 6 semanas, intocados).
Teste real autorizado (tema "GTA VI", mesmo caminho do `gerarPauta`: reserva → Gemini → baixa → transação): 1ª chamada
R$ 0,0524 (214 entrada / 2293 saída) com as ideias perdidas por erro **no script de teste** (variável repetida; o painel não tem
esse erro); 2ª chamada R$ 0,0541 (214 / 2370) → 10 ideias gravadas em `temas/2lPZfZs4cbPwsW806wXD.pauta`, nenhuma repete
o post que já saiu (ex.: "O mapa de GTA VI é 2,5x maior que o de GTA V?", "A misteriosa Port Gellhorn…"). Total gasto: R$ 0,106.

## 25. Molde de vídeo: Reels padronizados (11/12/2026)

Desenho: `docs/superpowers/specs/2026-12-11-molde-de-video-design.md`. Decisões do dono: tudo (roteiro + visual + formato +
selo + capa fixa); personagem gerado pela IA uma vez; 1 Reel híbrido de teste (≈ R$ 2,93) depois de pronto.

| # | Entrega | Estado |
|---|---|---|
| 1 | Roteiro em batidas fixas (gancho → 3 pontos → fechamento) + frase de fechamento (`assinatura`), garantida por `garantirAssinatura`; rubrica cobra as batidas no Reel | ✅ Testes |
| 2 | Omni com o molde: `estiloVideo` + até 6 imagens de referência aprovadas (`corpoOmni`: imagens antes do texto); com molde, o `promptVideo` só descreve a ação | ✅ Testes |
| 3 | Referências: Configurações › Molde do vídeo › "Gerar referências" (2 imagens 2K, ≈ R$ 0,60, `comGastoPainel`), Aprovar / Gerar de novo / Remover; só aprovadas vão ao Omni | ✅ Build |
| 4 | Selo da série: `Tema.serie` (Novo tema e página do tema); o render numera por transação (`serieEp`) e grava `item.selo` uma vez; selo de 0 a 3 s no canto sup. esq. e no topo da capa | ✅ Testes |
| 5 | Capa fixa em todo Reel (menos na renarração): sem `capaIa`, quadro de 4,5 s do clipe do Omni + título + selo, sem custo | ✅ Testes |
| 6 | `reel_hibrido` como padrão nas ideias | ✅ |
| 7 | Processador na VM | ✅ 11/12/2026 |
| 8 | Molde preenchido e referências aprovadas (pelo painel local, com o bypass) | ✅ 11/12/2026 |
| 9 | Reel híbrido de teste (item 7) | ✅ R$ 2,64 |
| 10 | Bypass do login no `next dev` + `scripts/painel-local.mjs` (Playwright) | ✅ Testes |
| 11 | Painel na Vercel (aba Molde do vídeo, campo Série) | ⏳ **Você**, quando quiser usar fora deste computador |

Evidência: `node --test scripts/molde.test.mjs` → `ℹ pass 10 · ℹ fail 0`; `npm test` → `ℹ tests 236 · ℹ pass 236 · ℹ fail 0`;
`npm run typecheck` ok; `npm run build` ok (`/configuracoes`, `/ideias/[temaId]`). FFmpeg não roda local: o filtro do selo
(`drawtext … enable='between(t,0,3)'`) só é conferido na VM, no Reel de teste.
Deploy: `sh infra/scripts/deploy-processador.sh` → `Container kinamidia-processador Recreated · Started`; `docker logs` →
`saude: ffmpeg version 5.1.9 ... whisper-cli ok`, `despacho: 0 vaga(s)`; `cotemais-*` todos `Up` (5 meses / 6 semanas, intocados).
FFmpeg real no container (sem IA, R$ 0): `drawSelo` + `argsCapa` com "Dica rápida #12" → selo visível no quadro de 1 s e
ausente no de 3,5 s; capa com selo no topo e título na faixa; acentos corretos.
Fora: trilha sonora fixa; capa fixa como thumbnail do YouTube (só com `capaIa`); referências nos posts de imagem.

### Teste real do molde (11/12/2026), todo pelo painel local, sem login manual

- **Bypass:** `lib/acesso.ts` `bypassLocalValido` (só com `NODE_ENV=development` e o cookie igual a `PAINEL_BYPASS_LOCAL`,
  ≥ 32 caracteres, só no `.env.local`). `node --test scripts/acesso.test.mjs` → `pass 2`. Sem cookie e com cookie errado:
  `GET /configuracoes?aba=molde` → `307 → /login`; com o segredo (Playwright) → `200`.
- **Molde** (escolhido por mim, o perfil não tinha "Sobre o negócio"): apresentador fictício de óculos e camiseta azul-marinho,
  estúdio com estante, globo e mapa; fechamento "Segue para mais curiosidades."; série "Geografia em 20s" no tema Geografia.
- **Referências:** "Gerar referências" → 38 s, 2 imagens 9:16 do mesmo personagem; aprovadas.
- **Reel (item 7):** roteiro → rubrica (503 da Gemini, nova tentativa ok) → TTS → Omni **com as 2 referências** (aceito, pronto
  na 1ª consulta) → render 191 s → capa fixa → `PENDENTE_APROVACAO`. `selo = "Geografia em 20s #1"`, `capaEstado = pronta`.
  Custo **R$ 2,64** (vídeo R$ 2,494, igual ao de antes: as referências não mudaram o custo). Quadros: o mesmo apresentador do
  começo ao fim, igual às referências; selo no início do conteúdo; legenda com a palavra em amarelo; capa com selo e título.
- **Duplicado:** o 1º clique em "Gerar" criou o item 7 e o script não leu o aviso; o 2º criou o item 8, marcado `DESCARTADO`
  antes de gerar (R$ 0). Correção: `clicarEsperandoAviso()` em `scripts/painel-local.mjs`.
- **Ajustes depois do teste** (deploy na VM, `npm test` → 238/238): (1) o `promptVideo` com molde põe o personagem em cena
  em toda tomada (o 1º saiu com um globo 3D; o wrapper do Omni já forçou o apresentador); (2) nada escrito em cena (o clipe
  mostrou "21h"); (3) rubrica A/B sabe que o gancho fica na versão (tinha apontado "2 pontos" num roteiro com 3).

## 26. Referência visual para tema e ideias (11/12/2026)

Spec `docs/superpowers/specs/2026-12-11-referencia-visual-design.md` · plano `docs/superpowers/plans/2026-12-11-referencia-visual.md`.

| # | Etapa | Estado |
|---|---|---|
| 1 | Regras puras (`lib/referencia.ts`): tipos, 14 MB, chave `envios/ref-*`, `juntarBriefing`, `mimeParaGemini` | ✅ Testes |
| 2 | `gerarJson` com `anexos` e `timeoutMs`; `promptAnalise`/`SCHEMA_ANALISE`; `promptIdeias` com referência (proíbe copiar) | ✅ Testes |
| 3 | Server Actions `prepararReferencia`, `analisarReferencia`, `gerarIdeias(p, ref?)`; vídeo apagado do R2 no `finally` | ✅ Typecheck |
| 4 | "Novo tema": Analisar referência (preenche tema vazio, briefing somado, formato) · "Gerar 5 ideias": anexo opcional | ✅ Playwright |
| 5 | Teste real pelo painel local: capa do item 6 + Reel do item 7 (MP4 9,1 MB) | ✅ R$ 0,115 |
| 6 | Painel na Vercel | ⏳ **Você**, quando quiser usar fora deste computador |

Evidência: `npm run typecheck && npm test && npm run build` → `ℹ tests 245 · ℹ pass 245 · ℹ fail 0`, build ok.
Playwright (painel local, R$ 0): vídeo de 15 MB → aviso "O vídeo está vazio ou passa de 14 MB.", 0 PUT e 0 Gemini; botões
"Analisar referência · ≈ R$ 0,15" (vídeo) e "≈ R$ 0,05" (imagem), "Gerar 5 ideias · ≈ R$ 0,21" com vídeo; com a Server Action
segurada e cancelada, o botão mostra "Analisando…". Sem deploy de Worker (ele já aceita `envios/` com MP4/MOV/WebM) nem da VM.
Revisão final (agente novo): corrigidos `.mov` → `video/mov` para o Gemini, teto de 150 s no Gemini e 20 s no download (a
Vercel corta em ~300 s e pularia o `finally`), e o "Analisando…" que não aparecia. Menores adiados: tamanho do vídeo checado
só depois de baixar; `.avi`/`.mkv` recebem mensagem de imagem; ideias sem "Sobre o negócio" ainda falam em "adaptar ao negócio";
limpeza do servidor sem teste automatizado.

### Teste real da referência (11/12/2026), aprovado pelo dono (≈ R$ 0,41 reservados)

Playwright no painel local, `scratchpad/teste-real.mjs`. Custos em `custos` (gemini-3.8-flash, etapa `roteiro`):
imagem 66 s, R$ 0,0339 (1.301 tokens de entrada); vídeo 73 s, R$ 0,0356 (3.047); 5 ideias com o vídeo 54 s, R$ 0,0455.
**Total R$ 0,115.** Aviso "Referência analisada: revise e salve o tema." e formulário preenchido (capa → "Post de imagem";
Reel → "Reel híbrido", com ritmo, narração e enquadramento do apresentador). "5 ideias novas no topo." (ficaram na aba Ideias).
R2: `envios/ref-4c7b2105-….mp4` e `envios/ref-c5e43151-….mp4` → `HEAD 404` (apagados). Nenhum tema foi salvo.
O assunto foi adaptado ao "Sobre o negócio" (o Reel de geografia virou "fatos de tecnologia"); o estilo veio fiel.
**Decisão do dono:** manter o assunto da referência; o negócio só no ângulo e na chamada para ação (`NAO_COPIAR` em
`processador/prompts.ts`). Teste "referência: o assunto vem dela…" RED → GREEN; `npm test` → 246/246; typecheck ok.
Re-teste aprovado (R$ 0,0718): Novo tema com o Reel 7 em 29 s → "Curiosidades geográficas fascinantes: a fronteira improvável…"
(assunto mantido, estilo igual); 5 ideias em 63 s → geografia no gancho (mapa, fusos, cabos no oceano) com o ângulo de
tecnologia do negócio, puxadas também por "Datas" e "Métricas" marcadas. R2 dos dois envios → `HEAD 404`.
Total gasto nos testes da referência: R$ 0,187.

### O que faltava testar (11/12/2026), sem deploy do painel

`scratchpad/teste-falta.mjs` (Playwright + Firestore + R2), 13 de 13 verificações PASSOU:
- **A** (R$ 0) envio que não chegou ao R2 (PUT simulado) → "A referência não terminou de subir. Envie de novo."
- **B** (R$ 0) chave forjada `envios/<uuid>.mp4` (isca real no R2) trocada na Server Action → "Referência inválida…";
  isca `HEAD 200` depois (não apagada), removida no fim (`HEAD 404`).
- **C** (R$ 0) vídeo de lixo com envio real → "Gemini HTTP 400: Unable to process input…"; reserva igual à de antes,
  nenhum `custos` novo, `envios/ref-210b4029-….mp4` → `HEAD 404`.
- **D** `.mov` QuickTime real (remux `-c copy -f mov` no FFmpeg do `kinamidia-processador`, cabeçalho `ftyp qt`, 9,5 MB),
  enviado como `video/quicktime` e repassado ao Gemini como `video/mov` → aceito em 32 s, R$ 0,0323, tema "Curiosidades
  geográficas extremas… Estreito de Bering", Reel híbrido; `envios/ref-0e377766-….mov` → `HEAD 404`.
- **E** imagem (capa do item 6: ponte aérea com outdoor da marca) com a regra nova de assunto → 45 s, R$ 0,0345,
  "Presença de marca estratégica e posicionamento…".
Gasto desta rodada R$ 0,067; total dos testes da referência **R$ 0,254**. Na VM só o `docker exec` no `kinamidia-processador`
(arquivos em `/tmp` apagados no mesmo comando); `cotemais-*` intocados. Painel na Vercel: não publicado (pedido do dono). O `.mov` (iPhone → `video/mov`) não foi testado: os vídeos gerados são MP4.

## 27. Visual dos posts: fim da lâmina preta (11/12/2026)

Desenho: `docs/superpowers/specs/2026-12-11-visual-dos-posts-design.md`; plano: `docs/superpowers/plans/2026-12-11-visual-dos-posts.md`.
Decisões do dono: alternar foto cheia e cartão; uma foto da IA por lâmina; cores e "Sobre o negócio" ele preenche no painel.

| # | Entrega | Estado |
|---|---|---|
| 1 | Roteiro devolve `capa` (título + destaque) e `laminas` (título, destaque, apoio, foto) no lugar de `topicos`; a rubrica lê tudo | ✅ Testes |
| 2 | `processador/visual.ts`: foto cheia, cartão e print emoldurado, com ASS + FFmpeg; logo no canto superior direito, uma vez | ✅ Testes + montagem na VM |
| 3 | Etapa `laminas`: uma foto 1K por rodada, gravada em `item.fotos` (a repetição não paga de novo); alternância em `sistema/visual` | ✅ Testes |
| 4 | Lote noturno leva as fotos junto com a capa; a que faltar sai no modo normal | ✅ Testes |
| 5 | Reserva do carrossel R$ 0,72 → R$ 1,52; Agendas, Calendário e Início estimam pelo carrossel; prévia da marca nova | ✅ Testes, build e captura local |
| 6 | Deploy do processador na VM | ✅ No ar (11/12/2026, 22h51) |
| 6b | Painel na Vercel | ⏳ **Você** publica (só prévia da marca e estimativas mudam) |
| 7 | Teste real: 1 carrossel em cada visual (≈ R$ 2,30) | ✅ Foto cheia (item 6 refeito, 12/12/2026); ⏳ cartão: **esperando você** decidir se ele continua |

- `npm test` → 257/257; `npx tsc --noEmit` ok; `npm run build` ok.
- Montagem real no FFmpeg 5.1.9 do `kinamidia-processador` (R$ 0, fotos dos itens 2 e 6, em `/tmp/tv`, apagado no fim): 10 casos,
  0,3 a 0,8 s cada; acentos, destaque, título de 121 caracteres e item sem título conferidos. `cotemais-*` intocados.
- Defeito achado e corrigido: o print emoldurado saía lavado (branco 235 em vez de 255), também nas cenas do Reel. Causa: `pad`
  no YUV do JPEG. Agora em RGB; medido depois: branco 255 na lâmina e na cena do Reel.
- Deploy: `sh infra/scripts/deploy-processador.sh` → `kinamidia-processador Up`; log `pipeline: nada a fazer`, `lote: nada a fazer`;
  `fc-list` mostra Inter Display Black e Medium; `/api/health` → `processador.vistoEm 2026-12-12T01:51:28Z`; `cotemais-*` com o uptime intacto.
- Carrossel real em foto cheia (item 6, "GTA VI", refeito a pedido do dono, `visual: cheia` fixado no item): `REFAZER` 20:37:22Z → `PENDENTE_APROVACAO` 20:42:29Z,
  `fotos=4 tent=0 erro=null`, capa + 4 lâminas com fotos diferentes, conferidas uma a uma; custo R$ 1,20 (`custoTotal` 0,4102 → 1,6148).
- Defeito achado, **não corrigido**: `proximoVisual()` roda em todo formato (o objeto `prints` da etapa `roteiro` avalia os quatro ramos), então post de
  imagem e Reel também avançam a alternância do carrossel (`sistema/visual` gravado às 19:08:04Z pelo item 9, uma imagem).

## Rebranding KinaMidia → postAI (11/12/2026)

Desenho: `docs/superpowers/specs/2026-12-11-rebranding-postai-design.md`. Decisões: marca + ajuste ao manual (disposição
igual), endereço novo `usepostai.vercel.app` ao lado do antigo, nomes internos mantidos, valores em R$.

| # | Entrega | Estado |
|---|---|---|
| 1 | Ícones oficiais (`postai-marca.zip`), logo horizontal em SVG, `kinamidia-marca/` apagada | ✅ Local |
| 2 | Nome em telas, privacidade, termos, ficha da auditoria, tutoriais, e-mails e alertas do WhatsApp | ✅ Local |
| 3 | Manual: cores por token, sem gradiente, sem emoji, toque de 44 px no celular; corrigidos a rolagem lateral de Custos no celular e o selo cortado no Início | ✅ Local |
| 4 | `usepostai.vercel.app` na Vercel (projeto `kinamidia`) e nos domínios autorizados do Firebase | ✅ 11/12/2026: `/login`, `/privacidade` e `/api/health` → 200 nos dois endereços; login no endereço novo ainda não testado |
| 5 | Endereços de retorno no Google e no TikTok (sem apagar os antigos) e nome do app na tela de consentimento | ⏳ **Você** |
| 6 | Deploy: painel (**você**), processador e Worker (perguntar), só depois do item 4 (os e-mails apontam para o endereço novo) | ⏳ |
| 7 | `npm run kit:youtube` de novo, antes de enviar a auditoria | ⏳ Depois do deploy |

Evidência: `npm run typecheck` ok; `npm test` → 257/257 (o e-mail confere "postAI"); `npm run build` ok. Capturas pelo
`scripts/painel-local.mjs` de 18 telas em claro e escuro, 1280 e 390 px: todas 200, sem "KinaMidia" no texto, sem rolagem
lateral, sem erro no console; favicon, manifesto e prévia de links → 200.

### Troca do nome antigo no que é só código e texto (12/12/2026), a pedido do dono

Trocados para postAI: pacotes npm (`postai`, `postai-processador`), cookie do tema (`postai-tema`; o tema escolhido volta ao
padrão uma vez), `user-agent` dos e-mails, código de teste das chaves do Google, exemplo do `RESEND_FROM`, mockup e títulos dos documentos.
Evidência: `npm run typecheck && npm test && npm run build` → 257/257, build ok. Só local: sem deploy do painel nem do processador.
Continuam com o nome antigo por apontarem para recursos no ar: Worker, bucket, container, imagem,
rede e pasta da VM, instância da Evolution e o endereço antigo da Vercel. O banco `kinamidia1` fica, por decisão do dono.

### `KINAMIDIA_CHAVE_CRIPTO` → `POSTAI_CHAVE_CRIPTO` e projeto novo na Vercel (12/12/2026)

Decisão do dono: trocar só a variável e recriar o projeto da Vercel (o `kinamidia` será apagado).

| # | Etapa | Estado |
|---|---|---|
| 1 | Código, `.env.local`, exemplo, testes e `deploy-processador.sh` com o nome novo (mesmo valor) | ✅ Local |
| 2 | Processador na VM: `sh infra/scripts/deploy-processador.sh --env`. (levou `--env`) | ✅ 12/12/2026 |
| 3 | Projeto novo `postai` na Vercel, 18 variáveis e `vercel deploy --prod` | ✅ No ar (12/12/2026) |
| 4 | `usepostai.vercel.app` movido para o `postai` | ✅ 12/12/2026 |
| 5 | Entrar com a conta Google em `usepostai.vercel.app` e só então apagar o projeto `kinamidia` | ⏳ **Você** |

Evidência: `npm run typecheck && npm test && npm run build` → 257/257, build ok. `vercel env ls production` → 19 variáveis; 18 estão
no `.env.local` e a outra, `FIREBASE_STORAGE_BUCKET`, é opcional (arquivos no R2). Leitura do Firestore com a credencial do
`.env.local` → `config/perfil:ytRefreshCifrado decifra` (único segredo cifrado em `config/perfil` e `config/chaves`).

Vercel: `vercel env ls production` → 18 variáveis; deploy `postai-8ewdyoed6` Ready; em `usepostai.vercel.app`, `/api/health` → 200 com
Firestore ok, `/login`, `/privacidade` e `/termos` → 200, telas do painel sem sessão → 307 para `/login`, `POST /api/sessao` com token
inválido → 401; Playwright: "Entrar com Google" abre `accounts.google.com`, sem erro de domínio. O `postai` está ligado ao GitHub:
um push na `main` publica o que estiver commitado (hoje, só o README), então o código precisa ser commitado inteiro antes.

### Pauta no molde do formato do tema (12/12/2026)

Problema: `promptPauta` só citava o nome do formato, então as ideias vinham como assuntos soltos (carrossel com cara de Reel).
Decisões do dono: o tema continua com 1 formato e as ideias são pensadas para ele; trocar as 19 ideias antigas por novas.

| # | Entrega | Estado |
|---|---|---|
| 1 | `MOLDE_PAUTA` em `processador/prompts.ts`: imagem = 1 fato e a cena da foto; carrossel = ângulo + 4 pontos; Reel = gancho falado, 3 pontos e cena. Descrição salva até 600 caracteres (era 400) | ✅ Testes |
| 2 | Pautas de "GTA VI" e "Geografia Posts" trocadas (10 ideias em cada), direto no Firestore | ✅ 12/12/2026 |
| 3 | Depois do teste: no máximo 3 de 10 títulos de carrossel começam com número; `ESTIMATIVA_PAUTA` de R$ 0,08 para R$ 0,10 | ✅ Testes, sem geração real |
| 4 | Legenda com papel por formato (`LEGENDA` em `processador/prompts.ts`): imagem = o que a foto não mostra; carrossel = sem repetir as lâminas; Reel = até 600 caracteres, com algo fora da narração. Só YouTube: sem mudança | ✅ Testes, sem geração real |
| 5 | "Melhorar com IA" em Aprovações recebe tema, ideia, briefing, roteiro, capa e lâminas do post; no agendador, post avulso segue como antes | ✅ Testes, sem geração real |
| 6 | Deploy do painel (Vercel: pauta e "Melhorar com IA") e do processador (VM: legenda; leva `--env`, ver acima) | ⏳ **Você** |
| 7 | Preencher tom, chamada para ação, sobre o negócio e clichês proibidos em Configurações (hoje vazios) | ⏳ **Você** |

Evidência da legenda: `npm test` → `ℹ tests 261 · ℹ pass 261 · ℹ fail 0`; `npm run typecheck` e `npm run build` ok; pedido montado com o item #7 real
conferido sem chamar o Gemini.

Evidência: geração real → imagem R$ 0,0702 (302 entrada / 3071 saída) e carrossel R$ 0,0806 (336 / 3529), total R$ 0,15; a 1ª
chamada de "GTA VI" deu HTTP 503, sem custo, com a reserva devolvida. Moldes de Reel sem geração real.

### "Gerar pauta": aviso na tela e lista atualizada sozinha (12/12/2026)

Problema: sem sinal de que a pauta estava gerando, e as ideias só apareciam ao recarregar a página.
Causas: (1) o "Pensando…" era ligado dentro da transição, e o React só o mostrava no fim; (2) com um item em geração, a Casca
empilhava um `estadoGeracao` a cada 5 s na fila de Server Actions do Next, e a tela só se atualiza quando a fila esvazia.

| # | Entrega | Estado |
|---|---|---|
| 1 | `Temas.tsx`: "Gerando pauta…" na hora (na linha do tema e no "Adicionar tema"); erro vira aviso; os links não travam durante a geração | ✅ |
| 2 | `Casca.tsx`: uma consulta de `estadoGeracao` por vez | ✅ |
| 3 | Deploy do painel (Vercel) | ⏳ **Você** |

Evidência (Playwright no `next dev`, geração simulada de 30 s, sem Gemini e sem gravar no Firestore): antes, aviso aos 30,4 s e lista aos
35,6 s, com 7 consultas e 7 recargas; depois, "Gerando pauta…" na hora, aviso aos 30,3 s e lista aos 31,6 s. "Ver fila" no meio: antes só abria no fim
da geração, agora em 2 s. `npm test` → `ℹ tests 258 · ℹ pass 258 · ℹ fail 0`; `npm run typecheck` e `npm run build` ok.

Página do tema (12/12/2026, 2ª rodada): o dono relatou "carrega e nunca responde" em "Geografia Posts". A geração funcionou (custos às 16:34:05
e 16:34:46, R$ 0,165 no total; a pauta foi de 10 para 30), mas as ideias novas entram do 11º lugar em diante, fora da tela, e a página foi
recarregada no meio da 1ª geração, o que liberou um 2º clique pago.

| # | Entrega | Estado |
|---|---|---|
| 4 | `[temaId]/Pauta.tsx`: "Gerando 10 ideias… leva cerca de 1 min"; no fim a tela rola até a 1ª ideia nova, com a etiqueta "Nova"; links livres durante a geração | ✅ |
| 5 | Trava no servidor: `temas.pautaGerandoEm` (transação em `travarPauta`, vence em 5 min); o 2º pedido do mesmo tema é recusado sem custo; página recarregada ou outra aba segue em "Gerando…" e recebe as ideias sozinha | ✅ Testes |

Evidência: Playwright numa cópia do projeto, geração simulada de 75 s → `Próximas (20)` → `(30)` aos 75,6 s, 10 etiquetas "Nova", a primeira visível;
`npm test` → `ℹ pass 258 · ℹ fail 0`; `npx tsc --noEmit` ok.

Trava: `npm test` → `ℹ tests 259 · ℹ pass 259 · ℹ fail 0`; typecheck e build ok. Playwright (cópia do projeto, temas em memória, geração de 30 s):
clique, 2º clique em outra aba → recusado; página recarregada → "Gerando 10 ideias…" e depois `Próximas (20)` → `(30)` nas duas abas, com uma só geração.

### Botão "Remover logo" (12/12/2026)

Configurações › Marca: `removerLogo` em `acoes.ts` zera `logoMime`, botão em `configuracoes/Clientes.tsx`. O arquivo `marca/logo` fica no R2 até a próxima logo.
Evidência: `npm run typecheck` ok; sem teste na tela, a pedido do dono. Deploy do painel (Vercel): ⏳ **Você**.

### Tema novo aparece na hora (12/12/2026)

`ideias/Temas.tsx`: com "Gerar pauta com IA" marcado, o tema só aparecia quando a IA terminava (o Next só atualiza a tela quando a fila de Server Actions esvazia).
Agora a pauta é pedida depois que o tema entra na lista, e a linha dele já mostra "Gerando pauta…".
Evidência: Playwright no `next dev`, `gerarPauta` segurada por 15 s no navegador (sem Gemini), tema temporário criado e apagado: antes, tema na tela aos 16,6 s; depois, aos 1,3 s.
`npm test` → `ℹ tests 261 · ℹ pass 261 · ℹ fail 0`; `npm run typecheck` ok. Deploy do painel (Vercel): ⏳ **Você**.

### Segunda voz no fim do Reel #10 (12/12/2026)

Causa: o clipe cru do Omni (`videos/10/omni.mp4`) traz o apresentador falando a partir de 11,3 s, apesar do "só som ambiente", e a montagem mistura
esse áudio a 25% sob a narração. A regra do plano ("sem diálogo, locução ou música com voz") não estava nos prompts.

| # | Entrega | Estado |
|---|---|---|
| 1 | `processador/prompts.ts`: o `promptVideo` e todo pedido ao Omni proíbem fala, locução e música com voz | ✅ Testes, sem geração real |
| 2 | Áudio do Omni na montagem | Decisão do dono era manter a 25%; **revertida** depois do Reel #11 (seção abaixo) |
| 3 | Reel #10 (pendente de aprovação) | ✅ Decisão do dono: fica como está, com a segunda voz |
| 4 | Deploy do processador (VM) | ✅ 12/12/2026, junto com a correção do #11 |

Evidência: espectro e transcrição do clipe cru (fala de 11,3 s a 15 s) e da narração do TTS (limpa). `npm test` → `ℹ tests 262 · ℹ pass 262 · ℹ fail 0`; `npm run typecheck` ok.

### Reel #11: duas vozes, "#FFFFFF" na cena, legenda sobre o mapa, mapa parado (12/12/2026)

A VM gerou o #11 com o código de 11/12 (a correção do #10 não estava lá). Causas: (1) o clipe cru do Omni traz uma locução masculina completa, com texto
inventado, e a montagem somava esse áudio à narração (no #10, narração feminina Kore; no #11, Puck, masculina); (2) `promptOmni` mandava "texto #FFFFFF"
e o modelo escreveu o código na cena; (3) e (4) nada no pedido reservava o lugar da legenda nem proibia painel chapado, e a ideia da pauta pedia "Fundo #111111, traçado náutico".

| # | Entrega | Estado |
|---|---|---|
| 1 | `argsReel`: só a narração toca; o áudio do Omni não entra em nenhum Reel (some o som ambiente) | ✅ Testes |
| 2 | Pedidos de imagem e vídeo sem código de cor: `semHex` troca por nome ("bright yellow"); a cor do texto não vai mais | ✅ Testes |
| 3 | `promptOmni` e `promptVideo`: terço de baixo livre para a legenda; assunto em 3D que reage às mãos; uma tomada por frase; nunca painel chapado | ✅ Testes, sem geração real |
| 4 | Pauta de Reel: a cena pede objeto 3D, sem fundo chapado e sem código de cor | ✅ Testes, sem geração real |
| 5 | Legenda com as palavras do roteiro e os tempos do whisper (`comRoteiro` em `lib/legendas.ts`); menos da metade igual = usa o que foi ouvido | ✅ Testado na VM com as narrações do #10 e do #11 |
| 6 | Deploy do processador na VM (`--env`), a pedido do dono | ✅ 12/12/2026 |
| 7 | Deploy do painel (Vercel: item 4) | Adiado por decisão do dono |
| 8 | Conferir num Reel novo (o #11 custou R$ 6,54) | ⏳ **Você** |

Evidência: `npm test` → `ℹ tests 266 · ℹ pass 266 · ℹ fail 0`; `npm run typecheck` e `npm run build` ok. Transcrição do clipe cru do #11: "Existe um lugar isolado no planeta…".
Deploy: `sh infra/scripts/deploy-processador.sh --env` → `kinamidia-processador Up`; os 5 containers do cotemais com os mesmos IDs e uptime (5 meses / 6 semanas);
as 14 tarefas rodaram sem erro e `POSTAI_CHAVE_CRIPTO` abre os segredos salvos. Legenda do #11 na VM: "é um mais distante" → "é o mais distante"; do #10: "ilhas de omédias" → "Ilhas Diomedes".
Não feito: geração ou montagem de um Reel com o código novo.

### Link do WhatsApp mostra o carrossel inteiro (12/12/2026)

Causa: `concluir()` assinava o link só do primeiro arquivo, que no carrossel é a capa. Agora `linkDoPronto` (`processador/midia.ts`) grava no R2
`imagens/<id>/previa.html` com a capa e todas as lâminas, e o aviso leva a essa página (7 dias). Se o envio da página falhar, o aviso sai com a capa. Vídeo e imagem única não mudam; Worker sem mudança.

Evidência: `npm test` → `ℹ tests 267 · ℹ pass 267 · ℹ fail 0`; `npm run typecheck` ok. Deploy do processador na VM: containers do cotemais com os mesmos IDs e uptime.
Em produção: `pipeline: item 13: pronto` e `previa.html` do #13 gravada pela VM, com as 5 imagens em HTTP 200. Avisos enviados antes do deploy (ex.: #6 e #12) seguem com o link só da capa.

### Botão "Reprovar e excluir" (12/12/2026)

Aprovações: "Reprovar e excluir" no item que espera aprovação e "Excluir" nos aprovados, agendados, com erro e descartados. Apaga o item e toda a mídia dele no R2,
inclusive a que não está em `arquivos` (clipe do Omni, narração, fotos das lâminas), que o "Excluir" antigo deixava para trás.
Regra em `excluirItem` (`lib/aprovacao.ts`): recusa gerando, publicando, publicado ou com envio em andamento. Short só sai do YouTube se ainda estava agendado.
O custo já pago fica no mês; a vaga da agenda não gera de novo (`despachos`).
Evidência: `npm test` → `ℹ tests 270 · ℹ pass 270 · ℹ fail 0`; `npm run typecheck` ok. Playwright no `next dev`: botão nos 10 itens pendentes e confirmação cancelada.
Não feito: exclusão de um item real. Deploy do painel (Vercel): ⏳ **Você**.

### Biblioteca: clicar na mídia abre a própria mídia (12/12/2026)

`biblioteca/Biblioteca.tsx`: o clique na grade abre a imagem ou o vídeo num modal, sem sair da Biblioteca (antes ia para Aprovações). A tabela Histórico continua abrindo o item em Aprovações.
Evidência: Playwright no `next dev`: imagem e vídeo abrem com o mesmo arquivo da miniatura, a URL fica em `/biblioteca`, Esc e o X fecham; o vídeo toca no Chromium, Chrome e Edge.
`npm test` → `ℹ tests 270 · ℹ pass 270 · ℹ fail 0`; `npm run typecheck` ok. Só local, sem deploy do painel.

### Biblioteca: botão Baixar na visualização da mídia (12/12/2026)

| # | Entrega | Estado |
|---|---|---|
| 1 | `biblioteca/Biblioteca.tsx`: botão **Baixar** no modal, pelo link assinado com `&baixar=postAI-<código>-<n>` | ✅ Local |
| 2 | `infra/cloudflare/worker/worker.js`: `&baixar=` em `/m/` responde com `content-disposition: attachment`; a assinatura continua obrigatória | ✅ Testes |
| 3 | Deploy do Worker (`kinamidia-worker`), autorizado pelo dono | ✅ 12/12/2026, versão `1073ba5e` |

Evidência: Playwright no `next dev`, contra o Worker publicado: `postAI-14-1.jpg` (322962 bytes) e `postAI-11-1.mp4` (9163649 bytes), mesmos tamanhos do R2.
`npm test` → `ℹ tests 270 · ℹ pass 270 · ℹ fail 0`; `npm run typecheck` ok.

### Reel #15: faixa vazia e desfocada embaixo do personagem (13/12/2026)

Causa: a correção do #11 pedia ao Omni o "terço de baixo livre para a legenda", e ele desenhou uma faixa vazia, com borda reta, em todo o clipe
(já está no `videos/15/omni.mp4`; a montagem não desfoca nada). A legenda nem usa essa área: fica logo acima dela.

| # | Entrega | Estado |
|---|---|---|
| 1 | `promptOmni` e `promptVideo`: quadro cheio até a borda de baixo, mãos e assunto acima da cintura; não se pede mais área livre nem se cita legenda | ✅ Testes, sem geração real |
| 2 | Deploy do processador na VM | ✅ 13/12/2026 |
| 3 | Reel #15 (pendente de aprovação) | ✅ Decisão do dono: fica como está, com a faixa |

Evidência: quadros do clipe cru e do Reel lado a lado. `npm test` → `ℹ tests 320 · ℹ pass 320 · ℹ fail 0`; `npm run typecheck` ok.
Deploy: só `processador/prompts.ts` diferia da VM; containers do cotemais com os mesmos IDs. Só um Reel novo confirma o item 1.

## 28. SaaS: admin, clientes e tipos (plano, 13/12/2026)

Plano: `docs/plano-saas.md`. Decisões do dono: o postAI vira SaaS; `/admin` com clientes dos tipos loja, agência e canal dark; o sistema
de hoje é o canal dark do dono e não muda. Também decididos: `/admin` pelo Google, menu "Clientes",
preço depois do piloto, refação além do limite bloqueada, sem vender para outros canais dark, painel na Vercel grátis.

| # | Etapa | Estado |
|---|---|---|
| 0 | Conta do dono publicando no Instagram | ⏳ **Você** (token da Meta) |
| 1 | Acesso: `/login` com e-mail, senha e Turnstile; `/admin` pelo Google | ✅ código e VM · ⏳ painel |
| 2 | Separação por marca, sem mudança de tela | ✅ código e VM · ⏳ painel |
| 3 | Admin completo, clientes e tipos | ✅ código e VM · ⏳ painel |
| 4 | Loja usando sozinha (convite, termos, limites, link do WhatsApp) | ✅ código e VM · ⏳ painel |
| 5 | Agência (várias marcas, aprovação por link) | ✅ código e VM · ⏳ painel |
| 6 | Vender sem trabalho manual (Mercado Pago, cadastro aberto, botão do Instagram) | ✅ código e VM · ⏳ painel e contas reais |
| 7 | Conversas (comentário vira mensagem, Direct no painel) | ✅ código e VM · ⏳ painel e conta real |
| 8 | Anúncios (impulsionar post, verba paga direto à Meta) | ✅ código e VM · ⏳ painel e conta real |

**Banco, login, Worker e processador estão em produção desde 13/12/2026 (OK do dono, opção A).** Faltam o Turnstile e o painel. Sem gasto e sem commit.

### Evidência (13/12/2026)

| Comando | Saída |
|---|---|
| `npx tsc --noEmit` | sem erros |
| `npm test` | 320 testes, 320 ok |
| `npm run build` | compilou, todas as rotas listadas |
| `npm run e2e` | 16 passos ok: dono, admin, loja, agência, Instagram direto, conversas, anúncios, celular, assinatura, cadastro aberto, bloqueio e exclusão |
| `node scripts/e2e-comparar.mjs <cópia do commit 6e14cf4>` (no emulador) | 31 telas do canal dark com só 2 diferenças: link "Admin" no menu e o campo de e-mail em Configurações › E-mail, que estava sem estilo (23 px) e ficou como os outros (42 px) |

Cota grátis do Firestore (estimativa, limite de 50 mil leituras por dia): dono 15,6 mil; cada marca +886; com regra de comentário ligada, +1.440.
Dez marcas, todas com regra: cerca de 39 mil.

### Produção (13/12/2026)

| # | Passo | Estado | Evidência |
|---|---|---|---|
| 1 | Índices do Firestore | ✅ | `firebase deploy --only firestore:indexes`; as 6 consultas em grupo responderam `ok` |
| 2 | Cadastro do dono | ✅ | `admins.mjs incluir` e `dono`; `clientes/principal` ativo, `canal_dark` |
| 3 | Firebase Auth | ✅ | criação de conta pelo navegador desligada (`signUp 400 ADMIN_ONLY_OPERATION`); e-mail e senha ligados |
| 4a | Worker | ✅ | versão `e4a60a95-0cf7-4c50-8c4a-15f26a57e189`; mesmas respostas de antes nas rotas testadas |
| 4b | Turnstile | ⏳ **Você** | o acesso do wrangler não tem `challenge-widgets.write`: rodar `npx wrangler@4 login` |
| 5 | Processador na VM | ✅ | 21 tarefas rodaram sem erro; backup gravado; 75 MB de memória; containers do cotemais com os mesmos ids |
| 6 | Painel na Vercel | ⏳ **Você** | só quando o dono mandar; precisa das duas chaves do Turnstile |

Defeito achado e corrigido antes do passo 5: sem `RESEND_API_KEY`, `emailClientes` relia todos os avisos pendentes a cada 5 min (9 hoje; com 200,
passaria da cota grátis). Agora sai antes de consultar; teste em `scripts/marcas.test.mjs`.

**Voltar atrás:** processador: na VM, `/opt/kinamidia/antes-saas.tgz` e a imagem `kinamidia-processador:antes-saas`. Worker:
`npx wrangler@4 rollback 1073ba5e-f364-4601-9c16-897260725703`.

**Aviso "RESEND_API_KEY ausente" fora do sino (13/12/2026):** era recado técnico na central de quem usa o painel. A tarefa `email` não cria mais o aviso;
`sistema/processador.emailLigado` diz se a chave existe e Admin › Integrações mostra "E-mail (Resend)" ligado ou desligado. `npm test` → 320 ok; processador na VM ✅
(`email: sem RESEND_API_KEY`, containers do cotemais com os mesmos ids; `/api/health` local → `"emailLigado":false`); painel só local. `npm run e2e` não rodou
(o `next dev` da porta 3001 estava no ar).

**Regras e índices no Firebase (15/12/2026):** `npx firebase-tools deploy --only firestore:rules,firestore:indexes --project kinamidia1` →
"rules file firestore.rules compiled successfully", "latest version of firestore.rules already up to date", "deployed indexes in firestore.indexes.json
successfully for (default) database", "Deploy complete!". ✅

### O que só se confirma com contas reais

- **Meta, anúncios:** a lista de contas (`/me/adaccounts`), o objetivo "Conversas no WhatsApp" e o impulsionamento de post vindo do login do Instagram
  foram escritos pela documentação, que não confirma tudo. O primeiro anúncio é criado pausado, sem gastar.
- **Meta, login do Instagram fechado para apps novos (13/12/2026; o dono usa um app antigo que ainda tem a opção; ⏳ falta decidir para os clientes):** o app novo só mostra "login unificado" e "login do Facebook".
  O guia de migração da Meta confirma: "Newly created apps can't set up the Instagram API with Instagram Login" (sem exceção nem data; apps antigos
  seguem). O código só aceita o token antigo (`graph.instagram.com`). O unificado usa `graph.facebook.com`, permissões `instagram_*`, conta por
  `/me/assigned_instagram_accounts` e app dentro de um portfólio empresarial. Afeta também os apps dos clientes e o app único do `/admin`. O tutorial avisa.
  Fonte: `developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/migration-guide`.
- **Meta, Instagram:** formato da resposta do login direto e da leitura do Direct. O botão "Conectar Instagram" exige análise do app pela Meta.
- **Mercado Pago:** assinatura aceita cartão de crédito ou saldo, sem Pix; o e-mail do pagador precisa ser o da conta dele no Mercado Pago.
- **Termos e privacidade:** texto pronto, sem revisão de advogado.
- **Preço dos planos:** continua em aberto, para depois do piloto. Cadastro aberto e Mercado Pago nascem desligados.
