# Plano consolidado — Automação de Instagram (Next.js + Firebase + Gemini)

Dec 10, 2026 · @Someone

## Resumo

Uma ferramenta interna opera 1 perfil Profissional do Instagram de ponta a ponta: gera posts e Reels com a Gemini API, revisa por rubrica, pede aprovação humana (painel ou WhatsApp) e publica pela API oficial, com teto de **R$ 59,80/mês**.

A stack é a mesma do repositório **kina** (`C:\repositorios\pessoal\kina`):

- **Painel:** Next.js 16 + React 19 + TypeScript + Tailwind 4 na Vercel Pro (região `gru1`): páginas, Server Actions, login e `/api/health`. **Nada roda em segundo plano na Vercel**, porque função de longa duração lá é cara: sem crons, webhooks ou pipeline.
- **Trabalho em segundo plano — "VM processa, Worker na borda" (decisão de 10/12/2026):** o **processador** (`processador/`, Node 24 + TypeScript, container `kinamidia-processador` na VM que já é paga) faz despacho, pipeline (Gemini, FFmpeg, whisper.cpp), publicação, aprovação pelo WhatsApp, insights, renovação do token e backup. O Cloudflare Worker `kinamidia-worker` é só a porta pública: upload/download no R2 (link assinado que a Meta baixa) e o webhook da Evolution, que ele grava no Firestore pela REST. Sem n8n.
- **Banco e arquivos:** Firebase. O Firestore é acessado só pelo servidor (`firebase-admin` no painel, Admin SDK no processador, REST só no webhook do Worker). Os arquivos ficam no **Cloudflare R2** (camada grátis de 10 GB, sem custo de download): o Firebase fica no plano grátis (Spark), porque a conta de faturamento do kina já tem 5 projetos e recusou o `kinamidia1`. Projeto único `kinamidia1`, só produção (decisão de 10/12/2026: sem ambiente de teste).
- **Login:** Firebase Auth com Google, sessão em cookie conferida no servidor e allowlist de 1 e-mail.
- **Integrações por `fetch`, sem SDK:** Gemini API, Instagram Graph API e Evolution API, cada uma num adaptador que nunca lança exceção.
- **Duas filas:** Posts (imagem única ou carrossel) e Vídeos (Reels de 15–20 s).
- **FinOps:** estimativa antes de gerar, custo real por etapa e Budget Guard que pausa a geração no teto.
- **Peça na VM:** o container `kinamidia-processador` (Node + FFmpeg + whisper.cpp), sem porta publicada; só conexões de saída (Firestore, Gemini, Worker, Evolution, Meta). Nada do que já roda na VM (n8n, Evolution, scraper) é alterado.

## Stack alinhada ao kina

O plano anterior usava ferramentas que o kina não usa. Cada uma foi trocada pelo equivalente que o kina já usa e testa em produção.

| Plano anterior | Agora (igual ao kina) | Referência no kina |
| --- | --- | --- |
| n8n com 7 workflows | Processador na VM (`processador/`, tarefas em `processador/tarefas/`) + máquina de estados no Firestore | Sem equivalente no kina (lá o Worker chama rotas na Vercel); aqui nada pesa na Vercel nem precisa de CPU no Worker |
| API própria Hono + Drizzle em `api.cotemais.online` | Server Actions do painel (leitura, CRUD, aprovação) | `lib/acoes.ts` |
| PostgreSQL 16 na VM | Firestore (`southamerica-east1`), escrita só pelo servidor; `firestore.rules` nega tudo ao cliente | `lib/firebase/admin.ts`, `firestore.rules` |
| Auth.js com Google | Firebase Auth com Google, cookie conferido no servidor | `lib/firebase/serverAuth.ts` |
| Cloudflare R2 + Google Drive | Só Cloudflare R2 (bucket privado; a Meta baixa por um link do Worker com validade e assinatura). Exceção à stack do kina: o Firebase Storage exige o plano Blaze | — |
| Token da Meta na credencial do n8n | Token criptografado (AES-256-GCM) no Firestore, chave `POSTAI_CHAVE_CRIPTO` só na Vercel e no `processador.env` da VM | `lib/cripto.ts` |
| `pg_dump` diário no R2 | Tarefa `backup` do processador: cópia diária das coleções em JSON no R2, 14 dias (o backup nativo do Firestore exige Blaze) | — |
| Webhooks com HMAC | Webhook da Evolution no Worker, com segredo no caminho (hash SHA-256 + comparação em tempo constante); o processador não tem rota pública | `infra/cloudflare/worker/worker.js` |
| Testes (framework não definido) | Scripts `node` com `node:assert` | `infra/cloudflare/crons/tarefas.test.mjs`, `scripts/teste*.mjs` |

**A exceção é o FFmpeg.** O kina não monta vídeo, e o render de um Reel (Ken Burns, legenda ASS, mixagem) e o alinhador whisper.cpp não cabem bem numa função da Vercel. Por isso o processador fica na VM, em Node/TypeScript como o resto do projeto.

## Correções da verificação de dezembro de 2026

Cinco pontos do plano anterior mudaram ou ganharam detalhe. O Omni e o Veo estavam certos.

| Item | O plano dizia | Situação em 10/12/2026 | Efeito no plano |
| --- | --- | --- | --- |
| Imagens | Imagen 4 Fast/Standard/Ultra (R$ 0,12–0,36) | Os três Imagen 4 foram desligados da Gemini API em 17/08/2026. O substituto indicado é `gemini-nano-banana-2.1`: R$ 0,2009 por imagem 1K e R$ 0,3014 por 2K; metade disso via Batch API. Não tem camada gratuita. | Catálogo usa Nano Banana 2.1. `gemini-2.5-flash-image` (R$ 0,233) vale só como reserva: desliga em 15/03/2027. |
| TTS | "Gemini Flash TTS" (preview) | Os TTS preview foram desligados em 17/11/2026. Os atuais são `gemini-3.8-flash-tts` (R$ 2,99 entrada / R$ 53,82 por 1M tokens de áudio) e `gemini-3.8-flash-lite-tts` (R$ 2,99 / R$ 35,88). Kore e Puck continuam entre as 30 vozes prontas. | Narração de 20 s custa menos de R$ 0,06. |
| Preço promocional | — | Gemini 3.8 Flash e os TTS 3.8 têm preço introdutório até 31/12/2026. Em 01/01/2027 o preço dobra (3.8 Flash: de R$ 4,49/22,43 para R$ 8,97/44,85 por 1M tokens). | `catalogoModelos` precisa de vigência por data; estimativas já usam o preço de 2027. |
| Crédito do AI Pro | R$ 59,80/mês para a Gemini API | Confirmado. Para consumir o crédito na Gemini API é exigido um pré-pagamento mínimo de R$ 29,90 mantido como saldo. | Passo extra na Fase 1. |
| Limite de publicação | 50 posts/24 h | A página de publicação agora diz 100 por 24 h, mas a referência do endpoint ainda diz 50. | Sem efeito; a rota de publicação consulta `content_publishing_limit` antes de publicar. |

Confirmados sem mudança: Veo 3.1 desligado da Gemini API em 22/10/2026; Omni 1.2 Flash GA desde 05/11/2026, a R$ 71,76 por 1M tokens de vídeo (5.792 tokens por segundo em 720p, ≈ R$ 0,42/s), clipes de 3 a 15 s; `is_ai_generated=true` disponível na Instagram Login (no carrossel, só no container pai).

## Arquitetura

&#91;embedded content: arquitetura · 3 blocos na VM, 4 serviços externos\]

> O diagrama acima é do plano anterior: hoje são o painel na Vercel, o Firebase, o Worker na borda e 1 container (o processador) na VM.

| Peça | Onde | Função |
| --- | --- | --- |
| Painel Next.js (`kinamidia`) | Vercel Pro, `gru1` | Telas, Server Actions (CRUD, aprovação, "Gerar agora", configurações, conexão do WhatsApp), login, `/api/health`. Nada em segundo plano |
| `kinamidia-processador` | VM Hetzner, compose `kinamidia` em `/opt/kinamidia`, sem porta publicada | Laço com as tarefas `saude`, `despacho`, `whatsapp`, `pipeline`, `publicar`, `insights`, `token`, `backup`; Budget Guard por transação; FFmpeg 5.1 + whisper.cpp v1.9.6 + Inter Display Black |
| `kinamidia-worker` | Cloudflare Workers (grátis), `https://kinamidia-worker.kina-agendadores.workers.dev` | `PUT/DELETE /arquivos/<chave>` (Bearer), `GET/HEAD /m/<chave>?e=&s=` (link assinado HMAC), `POST /whatsapp/<segredo>` → `entradaWhatsapp` |
| Firestore | Projeto `kinamidia1`, banco `(default)` em `southamerica-east1` | Dados do sistema, travas e reservas por transação |
| Cloudflare R2 | Bucket `kinamidia-midia`, privado, só pelo Worker | Mídia dos itens (`imagens/<id>/…`, `videos/<id>/…`, `audios/<id>/…`) e backup diário (`backup/`, apagado em 14 dias) |

**Projetos próprios no Firebase e na Vercel.** O sistema não entra no `kina-prod`: usa um projeto próprio (`kinamidia1`, criado em outra conta Google por causa da cota de projetos, com `izoumengames@gmail.com` como dono) e um projeto novo na Vercel (`kinamidia`, em `https://kinamidia.vercel.app`), para que um erro aqui não toque nos dados das lojas. O código segue os mesmos padrões do kina.

**Worker só na borda.** O `kinamidia-worker` é só dele (não entra na tabela do `kina-crons`) e não tem cron: guarda e serve arquivos do R2 e recebe o webhook da Evolution. O trabalho fica no processador da VM, que já está paga (decisão de 10/12/2026: "VM processa, Worker na borda").

**Pipeline por etapas.** O item avança uma etapa por vez e o estado fica no Firestore (campo `etapa` dentro de `GERANDO`); se o container reiniciar, a mesma etapa roda de novo. O Omni é assíncrono: `omni_iniciar` pede o clipe e `omni_aguardar` consulta até ele terminar (desiste em 30 min).

**Isolamento na VM.** Só sobe o compose `kinamidia` em `/opt/kinamidia` com o serviço `processador` (limites 2 CPU e 2 GB), que só faz conexões de saída. Não há DNS novo, rota no proxy, Postgres nem container de backup. A credencial é a conta de serviço `kinamidia-processador@kinamidia1` (`roles/datastore.user`), em `/opt/kinamidia/segredos/credencial.json` com `chmod 600`; o R2 só é acessado pelo Worker. O webhook usa outra conta, `kinamidia-worker@kinamidia1`, só com a chave no segredo do Worker.

**Painel:** nunca recebe upload de vídeo pelo corpo da requisição (limite de 4,5 MB da Vercel). As prévias usam link assinado do Worker; o upload manual, se houver, vai direto ao R2 pelo cliente com URL pré-assinada.

## Modelo de dados

Oito coleções no Firestore, com nomes em português como no kina. Ao lado de cada uma, o nome da tabela no plano anterior. O token da Meta é gravado criptografado; a chave fica só na Vercel e na VM.

| Coleção | Antes | Conteúdo principal | Notas |
| --- | --- | --- | --- |
| `config/perfil` | `profile_settings` | @, IG user id, kit de marca (paleta, fontes, tom, CTA, clichês proibidos), voz do TTS, token da Meta cifrado, `tokenExpiraEm` | Um documento |
| `catalogoModelos` | `model_catalog` | Modelo, etapa, unidade de cobrança (token de texto, token de vídeo, imagem, token de áudio), preço, `validoDe` / `validoAte` | A vigência por data cobre a virada de preço de 01/01/2027 |
| `temas` | `topics` | Tema, fila (post ou vídeo), formato padrão, prioridade, ativo |  |
| `agendas` | `schedules` | Fila, dias e horários, fuso `America/Sao_Paulo` |  |
| `itens` | `content_items` | Fila, formato (`imagem`, `carrossel`, `reel_hibrido`, `reel_omni`), status, `etapa`, roteiro, legenda, nota da rubrica, `arquivos` (chaves no R2), `igContainerId`, `igMediaId`, `canalAprovacao`, `travaPublicacaoAte`, `chaveIdempotencia` | Status: `RASCUNHO` → `GERANDO` → `PENDENTE_APROVACAO` → `APROVADO` → `PUBLICANDO` → `PUBLICADO`, com `REFAZER` e `ERRO` |
| `custos` + `custosMes/{competencia}` | `cost_events` | Evento: item, etapa, modelo, tokens ou unidades, custo estimado, custo real, `usage` bruto. O documento do mês acumula o custo real e as reservas abertas | O Budget Guard lê e grava o documento do mês numa transação, como `usoIa` no kina |
| `aprovacoes` | `approvals` | Item, canal (painel ou WhatsApp), ação (aprovar ou refazer), comentário, número de origem, data | Registra também respostas recusadas |
| `insights` | `insights` | Mídia, data da coleta, `views`, `reach`, `saved`, `shares`, `total_interactions`, `reels_skip_rate`, `reposts`, tempo médio assistido | Alimenta a rubrica |

Coleções de apoio: `entradaWhatsapp` (mensagens recebidas pelo Worker, apagadas depois de lidas), `despachos` (uma marca por vaga de agenda), `sistema` (contador de itens e sinal de vida do processador) e `logs` (alertas).

O conjunto de métricas de Insights vem do plano anterior; será conferido de novo na Fase 6, quando a rota de Insights for construída.

## Tarefas do processador

São as responsabilidades dos antigos workflows do n8n, agora como tarefas do `kinamidia-processador` (`processador/index.ts`), uma de cada vez, cada uma no seu intervalo. Nenhuma tem rota pública; o Worker só grava o que chega do WhatsApp em `entradaWhatsapp`.

| Antes (n8n) | Tarefa | Intervalo | O que faz |
| --- | --- | --- | --- |
| `01_scheduler_dispatcher` | `despacho` | 5 min | Vagas de `agendas` dos últimos 6 min (fuso de SP) viram 1 item `RASCUNHO` cada (idempotente por `despachos/<vaga>`), com o tema ativo de maior prioridade usado há mais tempo |
| `02_pipeline_post` / `03_pipeline_video` | `pipeline` | 30 s | 1 item por vez: reserva no Budget Guard → roteiro (Gemini 3.8 Flash) → rubrica (nota ≥ 7, até 2 reescritas) → posts: imagem 2K (Nano Banana 2.1) + lâminas FFmpeg; Reels: TTS → Omni → whisper.cpp + FFmpeg → `PENDENTE_APROVACAO` + aviso no WhatsApp com link de 7 dias. 3 falhas na mesma etapa → `ERRO` + alerta |
| `04_instagram_publisher` | `publicar` | 1 min | Trava 1 item `APROVADO` por transação (15 min); `igMediaId` impede publicar duas vezes; confere `content_publishing_limit`; link assinado de 2 h; containers com `is_ai_generated=true` (no carrossel só no pai); espera `FINISHED`; publica |
| `05_insights_e_token` | `insights`, `token`, `backup` | 24 h | Métricas dos últimos 30 dias (alimentam roteiro e rubrica); renova o token com < 20 dias; JSON do Firestore em `backup/<dia>.json` |
| `06_whatsapp_approval` | `whatsapp` | 30 s | Lê `entradaWhatsapp`; só o número de Configurações (aceita o JID sem o nono dígito e `@lid`); `A 123` aprova, `R 123 motivo` refaz; responde e apaga |
| `99_error_handler` | `alertar()` | Erro em qualquer tarefa | Grava em `logs` e avisa no WhatsApp |

**Carrossel:** a capa é a imagem 2K da Gemini; cada lâmina tem foto própria em 1K, título com destaque e apoio, montados pelo FFmpeg (ASS) no processador, alternando foto cheia e cartão (11/12/2026).

**WhatsApp:** usa o mesmo servidor Evolution do cotemais, com uma instância nova só deste sistema e um prefixo próprio no nome (a mesma cerca de `PREFIXO_INSTANCIA` do kina). As instâncias existentes não são tocadas.

**Por que códigos curtos no WhatsApp:** responder "ok" ou "aprovar" não diz qual item, se houver dois pendentes. O aviso já traz o código pronto para copiar.

**Alinhamento por palavra:** o TTS da Gemini não devolve o tempo de cada palavra, então o processador roda whisper.cpp (v1.9.6, modelo `ggml-base`) na narração já acelerada pelo `atempo`.

## Pipeline de vídeo: especificações técnicas

As especificações abaixo saíram do teste com 3 vídeos e entram no processador como padrão.

| Parâmetro | Valor |
| --- | --- |
| Saída final | 1080x1920, 30 fps, H.264 CRF 18–20, AAC 160k, `+faststart` |
| Entrada do Omni | 720x1280, 24 fps, AAC; escala com lanczos |
| Ken Burns | Zoom de 6–7% por cena, alternando aproximar e afastar; `scale` com `eval=frame` + `crop` |
| Legenda | ASS, Inter Display Black, tamanho 78, contorno 7, MarginV 420; blocos de até 3 palavras, palavra falada em amarelo, "pop" na primeira do bloco |
| Cortes | Alinhados ao início de cada frase, pelo tempo de cada palavra |
| Áudio | Só a narração, com fade-out de 0,3 s; o áudio do Omni não entra (ele inventa fala) |
| Abertura híbrida | Clipe de 6 s no Omni; usar o trecho final (personagem olhando para a câmera) |
| Roteiro | ≈ 2,7 palavras por segundo da duração alvo; `atempo` só como ajuste fino, até 1,15 |
| Tempo de render | Menos de 1 min por Reel com 2 núcleos |

**Regras dos prompts do Omni:** em inglês; personagem descrito sempre da mesma forma (idade, cabelo, roupa, carro); tomadas com tempos marcados; só som ambiente, sem diálogo, locução ou música com voz; sempre incluir "No text, no subtitles, no logos, no watermarks on screen".

**Reel 100% Omni acima de 15 s:** o Omni gera no máximo 15 s por clipe. Um Reel de 20 s precisa de dois clipes (por exemplo 10 s + 10 s) costurados no FFmpeg, o que custa mais que um clipe de 15 s (ver FinOps).

**TTS:** a instrução de estilo vai no começo do texto, por exemplo "Fale em português do Brasil, tom enérgico de criador do Instagram, ritmo rápido mas claro: ...". Trilha sonora só royalty-free, guardada em `trilhas/` no R2.

## Segurança e confiabilidade

Cada risco tem um mecanismo definido, com o padrão do kina sempre que ele já existe.

| Risco | Mecanismo |
| --- | --- |
| Agendamento disparado por terceiros | O processador não tem rota HTTP; o Worker responde 404 a tudo que não seja arquivo (com Bearer ou link assinado) ou o webhook |
| Webhook da Evolution chamado por terceiros | Segredo de 48 caracteres no caminho (`/whatsapp/<segredo>`), conferido por hash SHA-256 em tempo constante; só o seu número é aceito pelo processador |
| Painel acessado por outra pessoa | Firebase Auth com Google; o servidor decodifica o cookie e exige `email_verified` + e-mail na allowlist (padrão `lib/firebase/serverAuth.ts`); toda Server Action começa por essa checagem; `firestore.rules` e `storage.rules` negam tudo ao cliente |
| Vazamento do token da Meta | AES-256-GCM no Firestore (padrão `lib/mercadoLivre/cripto.ts`); a chave (`POSTAI_CHAVE_CRIPTO`) fica só na Vercel e na VM |
| Token da Meta vencer (60 dias) | Renovação automática quando faltarem menos de 20 dias; alerta no WhatsApp com 10 dias se a renovação falhar |
| Publicar duas vezes | Transação do Firestore: lê o item, exige `APROVADO` e trava vencida, grava `PUBLICANDO` e `travaPublicacaoAte = agora + 15 min`; `chaveIdempotencia` por item; antes de criar outro container, verifica se já existe `igMediaId` |
| Container da Meta expirar (24 h) | O container é criado só na hora de publicar; se passar de 23 h, é descartado e recriado |
| Aprovação falsa pelo WhatsApp | O webhook aceita só o seu número; o código do item precisa estar em `PENDENTE_APROVACAO` |
| Estourar o orçamento | Budget Guard com reserva em transação antes da geração (ver FinOps) + alerta de orçamento no Cloud Billing |
| Perder o banco | Tarefa `backup` do processador: JSON diário das coleções no R2, 14 dias de retenção; teste de restauração mensal |
| Render derrubar a VM | Limites de CPU e memória no compose; 1 job por vez, pego por transação no Firestore |
| Credencial do processador vazar | Conta de serviço `kinamidia-processador` com papel mínimo (`roles/datastore.user`); sem credencial do R2 na VM (só o segredo de upload do Worker); arquivo com `chmod 600` |
| Chave da Gemini API vazar | Chave restrita à Generative Language API, guardada só no `processador.env` da VM (chmod 600); rotação se aparecer em log |

## FinOps: catálogo de custos e Budget Guard

Valores em reais: o Google cobra em dólar, e o projeto converte pela cotação de **R$ 5,98** (dólar comercial de 10/12/2026, R$ 5,7816, mais 3,5% de IOF do cartão internacional). A cotação fica em `COTACAO`, em `lib/catalogo.ts`; quando o câmbio mudar, os preços se editam em "Preços por modelo" no painel.

Com o teto de R$ 59,80 e preços de 2027, cabem cerca de 8 posts e 12 Reels híbridos por mês, com folga para refações. Os valores abaixo usam o preço que vale a partir de 01/01/2027, para a estimativa não ficar otimista em janeiro.

Infra sem custo fixo novo: Firebase no plano grátis (Spark: 50 mil leituras e 20 mil gravações por dia), R2 na camada grátis (10 GB), Worker no plano grátis. A Gemini usa a mesma chave do kina e o saldo pré-pago do AI Studio, então o Budget Guard é a única trava deste sistema; o gasto aparece junto com o do kina.

**Preços unitários do catálogo (paid tier, Standard)**

| Modelo | Uso | Preço |
| --- | --- | --- |
| `gemini-3.8-flash` | Roteiro, legenda, rubrica | R$ 8,97 entrada / R$ 44,85 saída por 1M tokens (metade até 31/12/2026) |
| `gemini-nano-banana-2.1` | Imagem do post ou capa do carrossel | R$ 0,2009 (1K) / R$ 0,3014 (2K) por imagem; Batch pela metade |
| `gemini-3.8-flash-tts` | Narração | R$ 107,64 por 1M tokens de áudio em 2027 (25 tokens/s) |
| `gemini-omni-1.2-flash` | Vídeo | R$ 71,76 por 1M tokens de vídeo; ≈ R$ 0,42/s em 720p, ≈ R$ 0,622/s em 1080p |

**Custo estimado por item**

| Item | Composição | Custo |
| --- | --- | --- |
| Post de imagem única | Texto + rubrica (≈ R$ 0,36) + 1 imagem 2K | ≈ R$ 0,72 |
| Carrossel de 5 lâminas | Texto + capa em 2K + 4 fotos em 1K; montagem pelo FFmpeg no processador | ≈ R$ 1,52 |
| Reel híbrido 720p | Texto + TTS (≈ R$ 0,06) + 6 s de Omni (R$ 2,51) | ≈ R$ 2,93 |
| Reel 100% Omni, 15 s, 720p | Texto + TTS + 15 s de Omni (R$ 6,22) | ≈ R$ 6,64 |
| Reel 100% Omni, 15 s, 1080p | Texto + TTS + 15 s de Omni (R$ 9,33) | ≈ R$ 9,75 |
| Reel 100% Omni, 20 s, 720p | Texto + TTS + 2 clipes de 10 s (R$ 8,31) | ≈ R$ 8,73 |

O custo de texto é uma estimativa (≈ 10 mil tokens de entrada e 6 mil de saída com 2 reescritas) e será recalibrado com o `usage` real das primeiras semanas. Cada "refazer" gera o item de novo e soma o custo outra vez.

**Regras do Budget Guard**

1. Antes de gerar, a tarefa `despacho` pede uma reserva do custo estimado do item.
2. Numa transação sobre `custosMes/{competencia}`, o app soma custo real do mês + reservas abertas + estimativa nova. Se passar de R$ 56,81 (95% do teto), recusa a reserva, pausa a fila e avisa no WhatsApp.
3. Ao fim de cada etapa, o app grava o custo real em `custos`, calculado pelo `usageMetadata` da resposta × preço vigente no catálogo, e baixa a reserva na mesma transação.
4. Alertas no WhatsApp em 50%, 80% e 100%.
5. No Cloud Billing, um alerta de orçamento de R$ 59,80 na conta vinculada. Alerta de orçamento não bloqueia gasto: quem bloqueia é o Budget Guard.

## Fase 1 passo a passo

A Fase 1 termina quando:

- `GET /api/health` do app na Vercel responde 200;
- o login funciona só com o e-mail permitido;
- 1 imagem de teste foi publicada no perfil pela API, vinda de um link assinado do Worker (R2), com o rótulo de IA;
- o container `render` está no ar na VM, sem nenhum serviço antigo reiniciado.

1. **Diagnóstico somente leitura na VM.** Rodar e guardar a saída de: `docker ps --format '{{.Names}}\t{{.Image}}\t{{.Ports}}'`, `docker network ls`, `free -h`, `nproc`, `df -h /`. Serve só para dimensionar o `render` e escolher um nome de container sem colisão. Nenhum comando altera nada.
2. **Firebase.** Projeto único `kinamidia1` (só produção): Firestore em `southamerica-east1`, plano grátis. Arquivos no R2 (ativar o R2 no painel da Cloudflare, uma vez). Ativar o Firebase Auth com provedor Google. Publicar `firestore.rules` e `storage.rules` negando tudo. No bucket de produção, criar a regra de ciclo de vida que apaga `publicacao/` em 3 dias. Agendar o backup diário do Firestore com retenção de 14 dias. Criar a conta de serviço do `render` com papéis mínimos.
3. **Repositório e Vercel.** Criar o app Next.js 16 copiando os padrões do kina (ver o prompt abaixo), com `/api/health`, o login e a allowlist. Criar o projeto na Vercel, fixar `gru1` no `vercel.json` e cadastrar as variáveis por ambiente: credenciais do Firebase, `PAINEL_EMAILS` e o domínio (só Production). Só o painel vai para a Vercel. O domínio pode ser o da Vercel ou um subdomínio por CNAME.
4. **Worker.** Publicar o `kinamidia-worker` (tabela copiada de `infra/cloudflare/crons` do kina), com só a tarefa `saude` nesta fase, e cadastrar `POSTAI_CHAVE_CRIPTO` com `wrangler secret put`.
5. **Google.** No AI Studio: criar o perfil do Google Developer Program, vincular a conta de faturamento, resgatar o crédito de R$ 59,80 e fazer o pré-pagamento mínimo de R$ 29,90. Criar a chave da Gemini API restrita à Generative Language API e cadastrá-la como segredo do Worker (`wrangler secret put GEMINI_API_KEY`). Criar o alerta de orçamento de R$ 59,80 no Cloud Billing.
6. **Meta.** Criar o app, adicionar o produto Instagram com "API setup with Instagram Login", adicionar o seu perfil como testador e pedir `instagram_business_basic` e `instagram_business_content_publish`. Gerar o token de longa duração, gravá-lo cifrado em `config/perfil` e publicar 1 imagem de teste vinda do R2 (link assinado do Worker) com `is_ai_generated=true`. Como o app só publica no seu próprio perfil, a expectativa é não precisar de App Review; confirmar no painel da Meta.
7. **Compose do `render` em `/opt/kinamidia`.** Só o serviço `render` (Node + FFmpeg + whisper.cpp, ainda sem jobs), sem porta publicada e com limites de CPU e memória. Credencial em arquivo com `chmod 600`, gerada e copiada só para a VM. Subir com `docker compose -p kinamidia up -d` e conferir que n8n, Evolution e scraper continuam respondendo.

Como não tenho acesso SSH à VM a partir daqui, os passos 1 e 7 viram scripts para você rodar e me devolver a saída. Os passos 2, 5 e 6 dependem do seu login e eu os acompanho tela a tela, se quiser.

## Fases seguintes

Cada fase termina com algo que funciona de ponta a ponta, para nenhuma ficar meio pronta.

| Fase | Entrega | Pronto quando |
| --- | --- | --- |
| 2. Painel | CRUD de temas, agendas e catálogo; tela de aprovação; painel de custos; Budget Guard | Um item manual passa por `PENDENTE_APROVACAO` → `APROVADO` pelo painel |
| 3. Fila de Posts | Tarefas `despacho` e `pipeline` (posts), template de carrossel no `render`, aviso no WhatsApp | Um post gerado pela agenda chega aprovado ao painel, com custo real registrado |
| 4. Publicação e aprovação pelo WhatsApp | Tarefa `publicar`, webhook `/whatsapp/<segredo>` no Worker, `alerta()` | Aprovar por `A 123` publica o post uma única vez, mesmo com o cron rodando duas vezes |
| 5. Fila de Vídeos | Tarefa `pipeline` (vídeos), TTS, Omni, jobs no `render` (alinhamento por palavra + FFmpeg) | Um Reel híbrido sai com legenda sincronizada e custa até R$ 3,29 |
| 6. Insights e token | Tarefa `insights`, rubrica alimentada por Insights, renovação do token | A rubrica cita métricas reais do perfil; o token é renovado sem intervenção |

A aprovação pelo WhatsApp vem antes dos vídeos de propósito: o fluxo de publicação fica testado com posts baratos antes de gastar com Omni.

## Pendências

Nenhuma pendência bloqueia a Fase 1. As demais são necessárias a partir da Fase 3.

| Pendência | Decisão ou recomendação | Necessária na |
| --- | --- | --- |
| Formato padrão da Fila de Vídeos | **Decidido:** híbrido como padrão, 100% IA escolhido por vídeo no painel | Fase 5 |
| Resolução do Omni | **Decidido:** 720p; o pipeline escala para 1080x1920 com lanczos | Fase 5 |
| Voz do TTS | **Decidido:** escolher depois de ouvir amostras de Kore e Puck no `gemini-3.8-flash-tts` | Fase 5 |
| Kit de marca | Adiado; o sistema guarda o kit em `config/perfil` e o painel permite preencher depois | Fase 3 |
| CPU do Worker | O plano grátis dá 10 ms de CPU por disparo. Medir as etapas na Fase 3; a que passar vira job do `render` (recomendado) ou se assina o Workers Paid, R$ 29,90/mês | Fase 3 |
| Domínio do painel | Domínio da Vercel ou subdomínio por CNAME; é também o redirect do app da Meta | Fase 1 |

## Prompt para iniciar no Claude Code

Cole o bloco abaixo numa sessão nova do Claude Code, aberta numa pasta vazia que vai virar o repositório (por exemplo `C:\repositorios\pessoal\kinamidia`). A primeira tarefa dele é transformar o prompt num `CLAUDE.md`, para o contexto valer em todas as sessões seguintes.

```markdown
# Projeto postAI — automação de 1 perfil Profissional do Instagram

Responda sempre em português do Brasil. Quando precisar de uma decisão minha, pergunte em múltipla escolha, marque a opção recomendada e diga o custo e o impacto de cada uma. Antes de afirmar preço, limite ou nome de modelo, confira na documentação oficial: os modelos mudaram muito em 2026.

## Stack: a mesma do repositório kina
Referência: `C:\repositorios\pessoal\kina`. Antes de escrever um módulo, leia o equivalente lá e siga o mesmo padrão. Não adicione dependência que o kina não usa sem me perguntar.
- Next.js 16 (App Router) + React 19 + TypeScript + Tailwind 4, na Vercel (`vercel.json` com `regions: ["gru1"]`). Esta versão do Next tem mudanças incompatíveis: leia `node_modules/next/dist/docs/` antes de escrever código.
- Firebase: Firestore via `firebase-admin`, só no servidor (`lib/firebase/admin.ts`); Firebase Auth com Google e cookie conferido no servidor (`lib/firebase/serverAuth.ts`); `firestore.rules` e `storage.rules` negam tudo ao cliente.
- Arquivos: Cloudflare R2, bucket `kinamidia-midia` (o Firebase está no plano grátis, sem Storage). A Meta e as prévias baixam por link assinado e com validade servido pelo Worker.
- Integrações por `fetch`, sem SDK, cada uma num adaptador em `lib/` que nunca lança e devolve `{ ok }` (`lib/ia/gemini.ts`, `lib/whatsapp/evolution.ts`). Arquivos de servidor começam com `import 'server-only'`.
- Segredos cifrados no Firestore com AES-256-GCM (`lib/mercadoLivre/cripto.ts`). Segredo de webhook no caminho, conferido por hash (`lib/whatsapp/segredo.ts`).
- **Nada roda em segundo plano na Vercel (é caro).** Crons, pipeline, publicação e webhook da Evolution ficam no Cloudflare Worker `kinamidia-worker` (`infra/cloudflare/worker`), que faz o trabalho ele mesmo e fala com o Firestore por REST e com o R2 pelo binding. A tabela de cron é a do kina (`infra/cloudflare/crons/tarefas.js`), mas lá o Worker só chama a Vercel; aqui não.
- Testes: scripts `node` com `node:assert` (`*.test.mjs`), sem framework.
- Controle de execução em `docs/SPRINT.md`, como no kina.

## Primeira tarefa
1. Crie o `CLAUDE.md` na raiz com o conteúdo deste prompt (resumido onde fizer sentido).
2. Monte o app Next.js com a estrutura abaixo, `/api/health`, login com allowlist e as rules negando tudo.
3. Escreva `infra/scripts/diagnostico.sh` (somente leitura) e me peça para rodar na VM, ou rode você por SSH depois que eu autorizar.
4. Com a saída do diagnóstico, proponha o compose do `render` e espere minha aprovação antes de subir qualquer coisa.

## Regra nº 1: nada do que já roda pode parar
Na VM já rodam n8n (n8n.cotemais.online), Evolution API (evo.cotemais.online) e um scraper (scraper.cotemais.online). Este sistema não usa o n8n. Proibido: editar, reiniciar ou recriar containers, volumes, redes ou composes existentes; rodar `docker compose down`, `docker system prune` ou `docker network prune`; mexer no proxy reverso. Na Evolution, só criar a instância nova deste sistema, com prefixo próprio. Não tocar nos projetos `kina-dev`/`kina-prod` nem no Worker `kina-crons`. Todo comando que altera algo na VM precisa da minha confirmação explícita antes, com o comando exato mostrado. Depois de qualquer mudança, confira que n8n, Evolution e scraper continuam respondendo.

## Infraestrutura
- Vercel Pro (projeto novo), Firebase `kinamidia1` (só produção, `southamerica-east1`, plano grátis), painel em `https://kinamidia.vercel.app`, Cloudflare Worker `kinamidia-worker`.
- VM Hetzner só CPU, host 167.233.73.158, usuário `marcos` (root via `sudo -i`), apenas para o container `render`.
- SSH do Windows: `ssh -i $HOME\.ssh\id_hetzner -o IdentitiesOnly=yes marcos@167.233.73.158`
- Senhas e chaves nunca no repositório: `.env.local.example` com nomes; valores na Vercel (sensíveis), nos segredos do Worker e no `.env` do `render` na VM (chmod 600).

## Arquitetura
- Vercel só com o painel: páginas, Server Actions (cada uma começa conferindo a sessão), `/api/sessao` e `/api/health`. Nunca recebe upload de vídeo pelo corpo (limite de 4,5 MB): prévias e uploads por link assinado do R2 (via Worker).
- Pipeline por etapas: cada disparo da tarefa `pipeline` avança uma etapa por item (`status` + `etapa` no Firestore), dentro dos 10 ms de CPU do plano grátis. O Omni é iniciado num disparo e consultado nos seguintes. CPU pesada vai para o `render`.
- `render` na VM: Node/TypeScript + FFmpeg + whisper.cpp, compose em `/opt/kinamidia`, projeto `kinamidia`, sem porta publicada. Pega 1 job por vez na coleção `renders` por transação, lê e grava no R2. Limites de CPU e memória (ex.: 1,5 CPU, 2 GB). Conta de serviço com papéis mínimos.
- Carrosséis: template HTML renderizado pelo Playwright no `render`.
- Backup: tarefa `backup` do Worker, JSON diário das coleções no R2, 14 dias.
- R2: `biblioteca/`, `trilhas/`, `backup/` (14 dias) e `publicacao/` (ciclo de vida de 3 dias; é de onde a Meta baixa).
- Instagram: Instagram API with Instagram Login (graph.instagram.com), sem Página do Facebook. Publicar sempre com `is_ai_generated=true` (no carrossel, só no container pai). Consultar `GET /<IG_ID>/content_publishing_limit` antes de publicar.
- Aprovação humana obrigatória, pelo painel ou pelo WhatsApp (Evolution, webhook em `/api/whatsapp/[segredo]`): `A 123` aprova, `R 123 motivo` pede refação; aceitar só o meu número.

## Estrutura do repositório (como o kina)
- `app/` — páginas do painel, `app/api/sessao` e `app/api/health` (nada mais na Vercel)
- `lib/` — adaptadores (`ia/gemini.ts`, `instagram.ts`, `whatsapp/evolution.ts`, `firebase/`, `blob/`), Budget Guard, pipeline, `alerta.ts`, `cripto.ts`
- `scripts/` — testes `*.test.mjs` e utilitários (seed do catálogo)
- `infra/cloudflare/worker` — `kinamidia-worker` (tarefas agendadas + webhook)
- `infra/render` — Dockerfile, docker-compose.yml, worker do render
- `infra/scripts` — diagnóstico e deploy do render
- `docs/` — plano, `SPRINT.md`, decisões e catálogo de preços

## Modelo de dados (Firestore)
`config/perfil` (kit de marca, voz, token da Meta cifrado, `tokenExpiraEm`), `catalogoModelos` (modelo, etapa, unidade de cobrança, preço, `validoDe`/`validoAte`), `temas`, `agendas` (fuso America/Sao_Paulo), `itens` (formato `imagem|carrossel|reel_hibrido|reel_omni`; status `RASCUNHO, GERANDO, PENDENTE_APROVACAO, APROVADO, PUBLICANDO, PUBLICADO, REFAZER, ERRO`; `etapa`, `arquivos`, `igContainerId`, `igMediaId`, `canalAprovacao`, `travaPublicacaoAte`, `chaveIdempotencia`), `custos` (estimado, real, usage bruto) + `custosMes/{competencia}` (real + reservas), `aprovacoes`, `insights`, `renders`, `logs`.

## Modelos e preços (conferidos em 10/12/2026; confira de novo antes de semear o catálogo)
- Texto: `gemini-3.8-flash` — R$ 4,49/22,43 por 1M até 31/12/2026; R$ 8,97/44,85 a partir de 01/01/2027.
- Imagem: `gemini-nano-banana-2.1` — R$ 0,2009 (1K), R$ 0,3014 (2K); Batch pela metade. Imagen 4 foi desligado.
- TTS: `gemini-3.8-flash-tts` — R$ 2,99 entrada / R$ 53,82 por 1M tokens de áudio até 31/12/2026, dobra em 2027; 25 tokens/s. Instrução de estilo no início do texto.
- Vídeo: `gemini-omni-1.2-flash` (Interactions API) — R$ 71,76 por 1M tokens de vídeo, 5.792 tokens/s em 720p (≈ R$ 0,42/s); clipes de 3 a 15 s.
- Estimativas por item: post ≈ R$ 0,72; Reel híbrido ≈ R$ 2,93; Reel 100% Omni 15 s ≈ R$ 6,64.

## Decisões fechadas
- Fila de Vídeos: híbrido por padrão (abertura de 6 s no Omni + resto no FFmpeg); 100% Omni escolhido por vídeo no painel.
- Omni em 720p. Voz do TTS a definir ouvindo Kore e Puck. Kit de marca preenchido depois, pelo painel.
- Budget Guard: teto de R$ 59,80/mês. Reserva o custo estimado antes de gerar, numa transação sobre `custosMes/{competencia}`; recusa se real do mês + reservas + estimativa > R$ 56,81; grava custo real por etapa a partir do `usageMetadata` × preço vigente; alertas no WhatsApp em 50/80/100%.
- Publicação sem duplicar: transação `APROVADO → PUBLICANDO` com `travaPublicacaoAte`, `chaveIdempotencia`, checar `igMediaId` antes de recriar container; container criado só na hora de publicar (expira em 24 h).
- Token da Meta: cifrado no Firestore, chave só nos segredos do Worker; renovar quando faltarem menos de 20 dias.

## Especificações de vídeo (do teste aprovado)
Saída 1080x1920, 30 fps, H.264 CRF 18–20, AAC 160k, +faststart. Omni entrega 720x1280/24 fps: escalar com lanczos. Ken Burns de 6–7% por cena, alternando, com `scale` eval=frame + `crop`. Legenda ASS: Inter Display Black 78, contorno 7, MarginV 420, blocos de até 3 palavras, palavra falada em amarelo, pop na primeira. Cortes no início de cada frase, pelo tempo de cada palavra (alinhador forçado no `render`, ex.: whisper.cpp, se o TTS não devolver timestamps). Narração 1.0, ambiente do Omni 0.25, fade-out 0,3 s. Abertura híbrida usa o final do clipe de 6 s. Roteiro ≈ 2,7 palavras/s; atempo só até 1,15. Prompts do Omni em inglês, personagem descrito sempre igual, tomadas com tempo marcado, só som ambiente, e sempre "No text, no subtitles, no logos, no watermarks on screen". Trilha só royalty-free.

## Rotas
Tarefas do Worker: `despacho` (15 min), `pipeline` (1 min), `publicar` (15 min), `insights` (diária); webhook da Evolution em `POST /whatsapp/<segredo>` no Worker. Na Vercel, só o painel e `/api/health`. Erros de qualquer tarefa passam por `alerta()`: grava em `logs`, marca o item como `ERRO` e avisa no WhatsApp.

## Fases
1. Infra: diagnóstico da VM, Firebase `kinamidia1` (Firestore, Auth, rules, conta de serviço), R2 (bucket e ciclo de vida), app com /api/health e login na Vercel, Worker de cron, Gemini API com crédito do AI Pro (pré-pagamento de R$ 29,90 + alerta de orçamento), app da Meta com Instagram Login e publicação de 1 imagem de teste, compose do `render`. Pronto quando /api/health responde 200, só o meu e-mail entra, a imagem de teste está no perfil com rótulo de IA e nenhum serviço antigo foi reiniciado.
2. Painel: CRUDs, tela de aprovação, custos, Budget Guard.
3. Fila de Posts. 4. Publicação e aprovação pelo WhatsApp. 5. Fila de Vídeos. 6. Insights e renovação do token.
Cada fase só começa depois que eu aprovar a anterior.

## Como trabalhar
- Commits pequenos, um por passo, mensagens em português.
- Testes (`node:assert`) para Budget Guard, trava de publicação, segredo do webhook e parser do WhatsApp antes de ligar nos crons.
- Ao fim de cada passo: o que mudou, como verificar e o que vem a seguir; atualize `docs/SPRINT.md`.
```

## Fontes

- [Gemini API: preços](https://ai.google.dev/gemini-api/docs/pricing) e [descontinuações](https://ai.google.dev/gemini-api/docs/deprecations) (consultadas em 10/12/2026)
- [Preço do Omni 1.2 Flash](https://tokencost.app/blog/gemini-omni-1-2-flash-pricing) e [mudanças em relação ao 1.1](https://www.oflight.co.jp/en/columns/gemini-omni-1-2-flash-pricing-video-api-2026)
- [Preço do Nano Banana 2.1](https://www.layer3labs.io/guides/nano-banana-2-1-api-pricing)
- [Preços dos TTS Gemini 3.8](https://cloud.google.com/text-to-speech/pricing) e [vozes do 3.8 Flash TTS](https://openrouter.ai/google/gemini-3.8-flash-tts)
- [Preço introdutório do Gemini 3.8 Flash até 31/12/2026](https://ai.google.dev/pricing)
- [Créditos do Google Cloud no AI Studio (pré-pagamento de R$ 29,90)](https://blog.google/innovation-and-ai/technology/developers-tools/google-cloud-credits-gdp-ai-studio/)
- [Instagram: publicação de conteúdo](https://developers.facebook.com/documentation/instagram-platform/content-publishing) e [changelog com `is_ai_generated`](https://developers.facebook.com/documentation/instagram-platform/changelog)
- Padrões de código: repositório kina (`C:\repositorios\pessoal\kina`), arquivos citados na seção "Stack alinhada ao kina"
