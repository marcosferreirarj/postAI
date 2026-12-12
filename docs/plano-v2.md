# postAI v2: auditoria e plano de implementação

Data: 11/12/2026. Estado: **proposta, esperando aprovação**. Nenhuma linha de código foi escrita para a v2.
Base: código do branch `kinamidia-fases-3-6`, `docs/SPRINT.md` e o mockup `painel-v2.html` (hoje na raiz do
repositório; o pedido cita `docs/mockups/painel-v2.html`).

> **Moeda.** Desde 11/12/2026 o projeto grava tudo em **R$** (`lib/catalogo.ts`: cotação R$ 5,98 = dólar de 10/12 + IOF).
> O teto de US$ 10 é **R$ 59,80**, e a fila pausa em 95%, ou seja, em **R$ 56,81** (os "US$ 9,50" do pedido).
> Este plano usa R$. O mockup ainda mostra US$ e vai ser convertido.

---

## 1. Resumo

1. O código está sólido: pipeline por etapas com reserva de orçamento, travas na publicação, 129 testes puros. Mas
   **cinco promessas não funcionam como foram descritas** (seção 2.7). Por exemplo, a fila pausada por orçamento
   não volta a andar no mesmo mês, nem quando você aumenta o teto, e o alerta de 100% não existe.
2. O processador já lê cerca de **26 mil documentos por dia**, mais da metade da cota grátis do Firestore. Novas
   rotinas que consultam o banco a cada poucos minutos (comentários, e-mail) só cabem se o laço atual ficar mais econômico.
3. Proponho uma **Fase 0** curta de correções antes das ferramentas novas.
4. A v2 entra em 4 fases: (1) autonomia, central de notificações, e-mail e custo por resultado; (2) duas versões, aprovação
   automática e telas novas; (3) comentários e remix; (4) lote, férias e experimentos.
5. Custo de IA num mês típico (20 posts, 8 Reels, 150 comentários): **≈ R$ 29,60 hoje** e **≈ R$ 33,80 com os preços de 2027**,
   abaixo do teto de R$ 59,80. Com o modo econômico (Flex no texto, lote nas imagens), cai para **≈ R$ 26,40 / R$ 29,30**
   (seção 7). O Omni sozinho é 70% da conta e não tem desconto.
6. Nenhuma ferramenta nova roda na Vercel. A exceção proposta é um **cron no Worker** para avisar quando o processador
   para, porque o processador não consegue avisar da própria queda (pergunta 1).

---

## 2. Auditoria

### 2.1 Mapa do repositório

| Pasta | O quê | Onde roda |
|---|---|---|
| `app/(painel)/` | Telas (Início, Aprovações, Calendário, Ideias e temas, Biblioteca, Métricas, Agendas e custos, Configurações, tutoriais `/ajuda/*`), `Casca.tsx` (menu, busca, "Gerar agora", consulta de geração a cada 5 s), `acoes.ts` (todas as Server Actions) | Vercel |
| `app/api/` | `/api/sessao` (cookie de sessão a partir do login Google) e `/api/health` (mostra `sistema/processador`) | Vercel |
| `app/login/` | Login com Google (Firebase Auth), allowlist `PAINEL_EMAILS` (`lib/acesso.ts`) | Vercel |
| `lib/` | Regras puras compartilhadas (`orcamento`, `catalogo`, `pipeline`, `fluxo`, `agenda`, `metricas`, `prints`, `capa`, `legendas`...), acesso a dados do painel (`dados.ts`, `server-only`), transações compartilhadas com o processador (`aprovacao.ts`), integrações por `fetch` (`youtube`, `tiktok`, `evolution*`, `midiaPainel`) | Vercel e VM |
| `processador/` | `index.ts` (laço único e serial, tarefas com intervalo mínimo), `tarefas/*` (despacho, pipeline, video, capa, publicar, youtube, tiktok, whatsapp, insights, token, backup, saude), clientes (`gemini`, `instagram`, `evolution`, `midia`, `ffmpeg`, `whisper`), `custos.ts` (Budget Guard no banco), `prompts.ts` | VM, container `kinamidia-processador` (2 CPU, 2 GB) |
| `infra/cloudflare/worker/` | `worker.js`: `PUT/DELETE /arquivos/*` (Bearer), `GET /m/*` (link assinado), `PUT /up/envios/*` (envio do navegador), `POST /whatsapp/<segredo>` (webhook da Evolution → `entradaWhatsapp`). Sem crons. | Cloudflare (grátis) |
| `infra/vm/`, `infra/scripts/` | Compose do projeto `kinamidia` e o deploy | VM |
| `scripts/` | Testes `node:test` e scripts avulsos (`migrar-reais.ts`, `amostras-voz.ts`) | Local |

**Como as peças conversam:** não há chamada direta entre painel e processador. O Firestore é o barramento: o painel
grava itens e configurações; o processador lê a cada 30 s a 5 min e grava estados. Arquivos sempre passam pelo Worker:
o processador envia com Bearer, a Meta e o processador baixam por link assinado, o navegador envia por link de envio
assinado. O webhook do WhatsApp vira documento em `entradaWhatsapp`, que o processador lê a cada 30 s.

### 2.2 Modelo de dados atual

O cliente não lê nada (`firestore.rules` nega tudo). O painel usa o Admin SDK, e o Worker usa REST com conta de serviço.
`firestore.indexes.json` está vazio: todas as consultas atuais usam um campo só ou igualdades.

| Coleção / documento | Campos principais | Escreve | Lê |
|---|---|---|---|
| `itens/{codigo}` | `codigo, fila, formato, status, etapa, legenda, roteiro, tema, temaId, briefing, nota, problemasRubrica, reescritas, tentativas, erro, arquivos[], reservaRestante, omniId/omniPedidos, igContainerId, igMediaId, publicadoEm, travaPublicacaoAte, agendadoPara, destinos, yt*/tk*/capa*, metricas, chaveIdempotencia, feitoComIa` | painel (criar, aprovar, legenda, reagendar), processador (todas as etapas) | os dois |
| `temas` | `tema, briefing, fila, formatoPadrao, destinos, prints, prioridade, ativo, usadoEm` | painel; `usadoEm` pelo despacho | os dois |
| `agendas` | `fila, dias[], horarios[], ativo` | painel | os dois |
| `despachos/{agenda_data_hora}` | `item, em` (idempotência da vaga) | processador | processador |
| `custos` | `item` (id ou `'painel'`), `etapa, modelo, uso, custo, competencia, em` | processador, painel | painel |
| `custosMes/{AAAA-MM}` | `real, reservado, alertasEnviados[], filasSemOrcamento[]` | processador, painel (`real` por incremento) | os dois |
| `catalogoModelos` | `modelo, etapa, entradaPorMilhao, saidaPorMilhao, porUnidade, validoDe, validoAte` (R$) | painel | os dois (processador com cache de 10 min) |
| `config/perfil` | número do WhatsApp, voz, tom, CTA, clichês, marca, tokens cifrados (Meta, YouTube, TikTok), `filasPausadas` | painel, processador (token) | os dois |
| `config/orcamento` | `teto, alertas[]` | painel | os dois |
| `config/chaves` | segredos cifrados (Gemini, YouTube, TikTok) | painel | os dois (processador com cache de 1 min) |
| `aprovacoes` | `item, canal, acao, comentario, origem, aceita, em` | painel, processador (WhatsApp) | painel (Atividade) |
| `insights/{item}_{dia}` | métricas do dia por mídia (+ `_yt_`) | processador | processador (roteiro/rubrica), painel (ideias) |
| `insightsConta/atual` | `alcanceDia, alcanceJanela, seguidoresDia, online[]` | processador | painel |
| `ideias`, `prints` | pauta da IA; galeria de capturas | painel | os dois |
| `logs` | `nivel:'alerta', texto, item, em` | processador | painel (Atividade) |
| `entradaWhatsapp` | `jid, texto, recebidoEm` | Worker | processador (apaga depois) |
| `sistema/contadores`, `sistema/despacho`, `sistema/processador` | contador de itens, última janela, sinal de vida | processador, painel (contador) | os dois |

### 2.3 Fluxo de um item

| Etapa | Arquivo · função | O que acontece |
|---|---|---|
| Agenda | `processador/tarefas/despacho.ts` · `despacho()` (a cada 5 min) + `lib/agenda.ts` · `vagasNaJanela`, `janelaDespacho` | A vaga vira item `RASCUNHO` 6 h antes da hora de publicar. Tema = maior prioridade, desempate pelo usado há mais tempo. Uma transação cria `despachos/{chave}` (idempotência), `itens/{n}` e incrementa `sistema/contadores`. Pula filas em `perfil.filasPausadas`. "Gerar agora" (`lib/dados.ts` · `gerarItem`) cria o mesmo `RASCUNHO` pelo painel. |
| Reserva | `processador/tarefas/pipeline.ts` · `comecar()` → `processador/custos.ts` · `reservarItem()` → `lib/orcamento.ts` · `reservar()` | Transação sobre `custosMes` + item: reserva `ESTIMATIVA_POR_FORMATO` (+ capa). Se recusar, grava a fila em `filasSemOrcamento` e alerta uma vez. |
| Roteiro | `pipeline.ts` · `roteiro` (`gerarJson` com schema, `promptRoteiro`) | Um JSON com roteiro, legenda, prompts e prints. Usa os insights dos últimos 35 dias (`topInsights`). |
| Avaliação | `pipeline.ts` · `rubrica` + `lib/pipeline.ts` · `decidirRubrica` | Nota de 0 a 10 com critérios fixos no prompt (`promptRubrica`). Abaixo de 7, volta ao roteiro, até 2 vezes. Depois disso segue mesmo com nota baixa. |
| Mídia | `pipeline.ts` · `imagem`, `laminas`; `tarefas/video.ts` · `tts`, `omni_iniciar`, `omni_aguardar`, `render`, `capa` | Imagem 2K → JPEG com carimbo; lâminas pelo FFmpeg; TTS → (narração longa volta ao roteiro) → clipe do Omni (até 3 pedidos pagos) → whisper + FFmpeg → capa opcional. |
| Pronto | `pipeline.ts` · `concluir()` | `PENDENTE_APROVACAO`, libera a sobra da reserva e manda o WhatsApp com o link de 7 dias. |
| Aprovação | `lib/aprovacao.ts` · `decidirItem()` (painel por `acoes.ts` · `aprovar/refazer`; WhatsApp por `tarefas/whatsapp.ts`) | Transação: só a partir de `PENDENTE_APROVACAO`; grava em `aprovacoes`; aprovado vai para `AGENDADO` (próxima vaga livre ou data) ou `APROVADO` (agora). `REFAZER` volta ao pipeline e reserva de novo. |
| Publicação | `tarefas/publicar.ts` · `liberarAgendados`, `travar`, `publicarItem` + `processador/instagram.ts` | `AGENDADO` vencido → `APROVADO` → trava de 15 min (`PUBLICANDO`) → confere o limite da Meta → containers com link de 2 h → espera `FINISHED` (até 5 min) → `media_publish` → grava `igMediaId` antes de tudo. Container antigo é conferido antes de criar outro. |
| Custo real | `custos.ts` · `registrarCusto()` (cada chamada) e `liberarReserva()` (fim, erro) | Preço vigente do catálogo × `usageMetadata`; baixa a reserva do item, soma em `custosMes.real`, cria `custos/*` e dispara alertas. |

### 2.4 Budget Guard

- **Reserva:** `custos.ts:21` (`reservarItem`), numa transação, só no início da geração (`pipeline.ts:178`) e na capa
  avulsa (`tarefas/capa.ts:37`). Limite: `real + reservado + estimativa ≤ 95% do teto` (`lib/orcamento.ts:81`).
- **Custo real:** `custos.ts:46` (`registrarCusto`). A baixa da reserva é `min(restante, custo)`, e o custo passa
  inteiro para `real` mesmo que estoure a estimativa.
- **Liberação:** `custos.ts:70` (`liberarReserva`) em `concluir`, na 3ª falha de uma etapa e no fim da capa avulsa.
- **Falha no meio:** cada etapa tenta 3 vezes. Na 3ª, o item vai para `ERRO` e a sobra da reserva volta. "Tentar de novo"
  volta para a mesma etapa **sem reservar de novo** (`lib/dados.ts:244`): o item com reserva zerada continua gastando, e
  esse gasto não passa pela checagem de 95%. O Omni conta pedidos antes de pagar (`video.ts:47`).
- **Painel:** "Gerar ideias" e "Melhorar com IA" só **conferem** o orçamento (`reservar()` sem gravar) e depois somam
  `real` por incremento, com `item: 'painel'` e sem alertas (`lib/dados.ts:118`, shortcut registrado).
- **Alertas:** `alertasPendentes` compara só o **real** com 50/80/95% (`lib/orcamento.ts:101`). A pausa da fila é outro
  aviso ("Fila X pausada até o fim do mês"), uma vez por fila e por mês.

### 2.5 Integrações

| Serviço | Como | Detalhe |
|---|---|---|
| Gemini | `processador/gemini.ts`, `fetch` em `generativelanguage.googleapis.com/v1beta` | `gemini-3.8-flash` (`:generateContent` com schema JSON; recai no formato antigo se der HTTP 400), `gemini-nano-banana-2.1` (imagem 2K, `aspectRatio` 4:5/9:16), `gemini-3.8-flash-tts` (WAV), `gemini-omni-1.2-flash` (`POST /interactions` com `background: true` e consulta `GET /interactions/{id}`). Chave em `config/chaves` (cifrada) ou na variável de ambiente. Tokens de raciocínio (`thoughtsTokenCount`) são cobrados como saída. |
| Instagram | `processador/instagram.ts`, Instagram API com Instagram Login, `graph.instagram.com/v27.0` | `GET /{ig}/content_publishing_limit`, `POST /{ig}/media`, `GET /{container}?fields=status_code`, `POST /{ig}/media_publish`, `GET /{ig}/media?fields=id,caption`, `GET /{media}/insights`, `GET /{ig}/insights` (reach, follower_count, online_followers), `GET /refresh_access_token`. O painel valida o token com `GET /me`. Permissões pedidas no roteiro (`/ajuda/instagram`): `instagram_business_basic`, `instagram_business_content_publish`, `instagram_business_manage_insights`. **Nenhuma permissão de comentários.** |
| WhatsApp | Evolution API v2.3.7 (`cotemais-evolution`, instância `kinamidia`) | Envio: `POST /message/sendText/kinamidia` (`processador/evolution.ts`). Entrada: webhook `messages.upsert` → Worker → `entradaWhatsapp`. Só o número de `config/perfil` manda comando, e o JID antigo sem o nono dígito também vale. |
| R2 | Bucket `kinamidia-midia`, binding do Worker | Prefixos `imagens/`, `videos/`, `audios/`, `marca/`, `prints/`, `envios/`, `backup/` (regra de 14 dias). Assinatura HMAC em `lib/assinatura.ts`. |
| YouTube, TikTok | `lib/youtube.ts`, `lib/tiktok.ts` + tarefas | Fora do escopo da v2, mas as novas ferramentas não podem quebrar `ytEstado`/`tkEstado`. |

### 2.6 Lacunas e riscos

| # | Achado | Onde | Efeito nas ferramentas novas |
|---|---|---|---|
| R1 | **Laço serial.** Uma tarefa por vez; `publicar` pode esperar até 5 min pelo container (`aguardarContainers`, pausas de 20 s); o render leva cerca de 90 s. Nesse tempo ninguém lê o WhatsApp nem a fila. | `processador/index.ts:58` | Comentários, lote e e-mail entram no mesmo laço. Respostas e vetos atrasam minutos. |
| R2 | **Leituras do Firestore:** cerca de 26 mil por dia sem uso nenhum (pipeline: 4 leituras a cada 30 s ≈ 11,5 mil; capa, WhatsApp, publicar, YouTube, TikTok, despacho ≈ 14 mil). A cota grátis é de 50 mil por dia. | todas as tarefas | Sobra pouco para comentários, notificações e o painel aberto. |
| R3 | **Sem teste das transações.** Os 129 testes cobrem funções puras. `reservarItem`, `registrarCusto`, `liberarReserva`, `decidirItem`, `travar` e o despacho nunca rodaram em teste. | `scripts/*.test.mjs` | Aprovação automática, sublimite e travas de resposta dependem dessas transações. |
| R4 | **"Tentar de novo" não reserva.** O item volta a gastar fora do Budget Guard. | `lib/dados.ts:244` | O lote e as refações automáticas repetem o mesmo padrão. |
| R5 | **Gasto do painel sem reserva.** Só confere o orçamento e soma depois; corrida possível; sem alertas; custo com `item: 'painel'` sem dono. | `acoes.ts:118,394`, `lib/dados.ts:118` | "Sugerir resposta" nasce no painel e precisa de reserva de verdade. |
| R6 | **Despacho continua criando itens com a fila pausada por orçamento.** Os `RASCUNHO` acumulam e, na virada do mês, reservam e geram tudo de uma vez, para vagas que já passaram. | `despacho.ts` + `pipeline.ts:209` | Férias e lote precisam de agenda limpa. |
| R7 | **Sem limite diário próprio.** O "limite diário" atual é o da Meta (100 por 24 h). Não há "no máximo N posts por dia". | `publicar.ts:74` | A aprovação automática com "publicar assim que ficar pronto" precisa desse limite. |
| R8 | **Só a Meta conta como publicação** em `midiaComLegenda`: a busca do post perdido compara a legenda exata. Dois itens com a mesma legenda confundem a busca. | `instagram.ts:70` | O remix nunca pode repetir a legenda (já é requisito). |
| R9 | **Notas da rubrica sem calibragem.** A IA avalia o próprio texto; as notas observadas ficaram entre 7,5 e 7,8. Não há histórico para saber o que é uma nota 8,5. | `prompts.ts:244` | A aprovação automática usa essa nota como gatilho. |
| R10 | **Custo por item espalhado.** Só existe somando `custos` com `in` de 30 em 30. | `lib/dados.ts:265` | Custo por resultado e remix leem isso o tempo todo. |
| R11 | **Backup incompleto:** faltam `logs`, `despachos` e `entradaWhatsapp`. Sem `despachos`, uma restauração recria vagas. | `tarefas/backup.ts:5` | As coleções novas precisam entrar na lista. |
| R12 | **Ninguém avisa quando o processador para.** `/api/health` só mostra o sinal de vida. | `tarefas/saude.ts` | O evento "processador parado" (4.4) não tem quem dispare. |
| R13 | **Alerta = WhatsApp.** `alertar()` manda tudo para o WhatsApp. | `processador/alerta.ts` | A v2 tira os avisos do WhatsApp (passam para a tela e o e-mail). |
| R14 | Código morto ou desatualizado: `FIREBASE_STORAGE_BUCKET` e `storage.rules` sem uso (os arquivos foram para o R2); comentário de `lib/orcamento.ts:3` diz que o Worker aplica a reserva (hoje é o processador); `lib/dados.ts:118` cita "50/80/100%". | vários | Limpar na Fase 0. |

### 2.7 O que falta para o que já foi prometido funcionar

| Promessa | Como está | Falta |
|---|---|---|
| "Pausa a fila se real + reservas passar de 95%" | Pausa **a fila inteira até o fim do mês** na 1ª recusa (`filasSemOrcamento`), mesmo que a recusa seja de um Reel Omni de R$ 6,64 e um post de R$ 0,72 ainda caiba. **Aumentar o teto não despausa.** O painel não mostra que a fila está pausada. | Recalcular a pausa a cada tentativa (sem bandeira presa), limpar ao mudar o teto, mostrar no painel. |
| "Avisa em 50%, 80% e 100%" | Os alertas são de **50/80/95%** e usam só o gasto real. **Não existe alerta de 100%.** Itens já em geração podem levar o real acima do teto, e ninguém avisa. A fila trava com o real em 90% (reservas) sem nenhum alerta de percentual, só o aviso de pausa. | Alerta de 100% do real; aviso de pausa ligado ao comprometido (real + reservas); tudo também na central. |
| "Recusa e pausa" | O painel ("Melhorar com IA", "Gerar ideias") e "Tentar de novo" gastam sem reserva (R4, R5). | Passar pela mesma reserva transacional. |
| "Erros no registro de alertas e no WhatsApp" | Vale para erros de tarefa. Não vale para o processador parado (R12) nem para o painel. | Vigia externo (pergunta 1). |
| "Limite diário" na publicação | Só o da Meta (R7). | Limite próprio por fila em `config/autonomia`. |
| Métricas no roteiro e na avaliação | Funciona (top 3 por salvamentos + compartilhamentos), mas **ainda não há token da Meta**: nada foi coletado de verdade. Ficou pendente conferir o fuso de `online_followers`. | Token da Meta (você) antes da Fase 3. |
| Aprovação pelo WhatsApp | Testada só com número não permitido; falta o seu número e a leitura do QR (SPRINT §6). | Você. |

### 2.8 Perguntas em aberto da auditoria

Todas estão na seção 10: vigia do processador, `Tentar de novo` com reserva, migração do mockup, uso do token.

---

## 3. Mudanças no modelo de dados

Regra geral: nenhum campo atual muda de significado. Campos novos são opcionais, e item antigo sem o campo funciona como hoje.

### 3.1 `config/autonomia` (novo, um documento)

```json
{
  "versao": 7,
  "preset": "equilibrado",
  "atualizadoEm": "2026-12-20T13:00:00.000Z",
  "atualizadoPor": "dono@exemplo.com",
  "duasVersoes": { "modo": "ia" },
  "aprovacaoAuto": {
    "post":  { "ligada": true,  "notaMinima": 8.5, "acao": "agendar" },
    "video": { "ligada": false, "notaMinima": 8.5, "acao": "agendar" },
    "janelaVetoH": 0,
    "limiteDiario": { "post": 2, "video": 1 }
  },
  "respostas": {
    "modo": "auto",
    "categoriasAuto": ["elogio", "pergunta"],
    "categoriasNunca": ["preco", "reclamacao", "sensivel"],
    "limiteDia": 30,
    "silencio": { "ligado": true, "de": "22:00", "ate": "08:00" },
    "maxCaracteres": 300,
    "proibidas": ["desconto", "cura", "garantia"],
    "spam": "ocultar",
    "sublimiteMes": null
  },
  "lote": { "ligado": true, "hora": "02:00", "margemH": 3 },
  "remix": { "ligado": true, "aCada": 5, "intervaloMinDias": 21, "criterio": "salvamentos", "idadeMinDias": 7 }
}
```

- **`preset`**: `conferir` | `equilibrado` | `piloto` | `personalizado`. Os presets ficam em `lib/autonomia.ts` como constantes
  puras. Escolher um preset **preenche** os blocos. Qualquer edição de bloco grava `preset: 'personalizado'`.
- **`versao`**: sobe a cada gravação (transação). Toda ação automática registra a versão que a liberou.
- **Leitura:** o processador lê o documento **em cada decisão** (sem cache, 1 leitura). O volume é de dezenas por dia.
- **Validação:** `validarAutonomia()` puro (nota de 7 a 10, limites de 1 a 200, horários HH:MM, sublimite ≤ teto).

### 3.2 `acoesAuto` (nova, só acréscimo)

Histórico de tudo que a IA fez sozinha: o painel mostra e permite desfazer.

```json
{
  "tipo": "aprovacao",
  "alvo": "itens/42",
  "regra": "aprovacaoAuto.post",
  "detalhe": "nota 8,7 ≥ 8,5; ação agendar → sáb 18:30",
  "nota": 8.7,
  "preset": "equilibrado",
  "versaoConfig": 7,
  "em": "2026-12-20T15:02:11.000Z",
  "desfazivel": true,
  "desfeitaEm": null,
  "desfeitaPor": null
}
```

`tipo`: `aprovacao`, `escolhaVersao`, `resposta`, `ocultarComentario`, `remix`, `loteFallback`, `feriasDescarte`.
A aprovação automática também grava em `aprovacoes` com `canal: 'auto'`, para a Atividade de hoje continuar igual.

### 3.3 `notificacoes` (nova)

```json
{
  "tipo": "esperando",
  "grupo": "esperando",
  "titulo": "Post #42 esperando você",
  "texto": "Nota 7,9 · carrossel · \"3 hábitos para dormir melhor\"",
  "link": "/aprovacoes?item=42",
  "chave": "esperando_item_42",
  "lida": false,
  "criadaEm": "2026-12-20T15:00:00.000Z",
  "email": { "estado": "pendente", "envioId": null }
}
```

- `id = chave` (por exemplo `orcamento_2026-12_80`, `erro_publicacao_42_3`). Criar com `create()` torna a notificação idempotente.
- `tipo`: `resumo`, `orcamento`, `esperando`, `erro`, `auto` (ação automática), `sistema`.
- `email.estado`: `nao` (o tipo não vai por e-mail) | `pendente` | `agrupado` | `enviado` | `falhou`.
- Limpeza: a tarefa `backup` apaga as lidas com mais de 30 dias.

### 3.4 `emails/{chave}` (nova)

Trava do envio: `{ tipo, notificacoes: [ids], assunto, estado: 'enviando'|'enviado'|'falhou', resendId, tentativas, em }`.
A mesma `chave` vai no cabeçalho `Idempotency-Key` da Resend.

### 3.5 `config/notificacoes` (novo)

```json
{ "email": "dono@exemplo.com",
  "eventos": { "resumo": true, "orcamento": true, "esperando": true, "erro": true },
  "resumo": { "dia": 1, "hora": "08:00" },
  "agrupamento": { "janelaMin": 120, "maxPorDia": 4 } }
```

### 3.6 `itens` (campos novos)

| Campo | Para quê |
|---|---|
| `versoes?: { letra:'A'|'B', gancho, legenda, angulo, nota|null }[]` | Duas versões |
| `versaoEscolhida?: { letra, por:'usuario'|'ia', em }` | Duas versões e aprendizado |
| `aprovadoPor?: { regra, nota, versaoConfig, acaoAutoId }` | Selo "aprovado pela regra X, nota Y" |
| `vetoAte?: string|null` | Janela de veto |
| `remixDe?: string` | Remix |
| `experimento?: { id, variante:'A'|'B' }` | Experimentos |
| `ferias?: string` | Item do modo férias |
| `custoTotal?: number`, `custoPorEtapa?: Record<string, number>`, `custoRespostas?: number` | Custo por resultado (R10) |
| `metricas72h?: Record<string, number>`, `metricas72hEm?: string` | Experimentos e remix |
| `lote?: { jobs: Record<etapa, string>, prazo: string, fallback?: boolean }` | Lote |
| `comentariosAte?: string` | Cursor da leitura de comentários |
| status novo **`DESCARTADO`** | Férias B e itens que não passam no modo automático |

### 3.7 `comentarios/{igCommentId}` (nova)

```json
{ "item": "42", "mediaId": "1790…", "texto": "Amei! Funciona com café solúvel?", "autor": "maria.s",
  "em": "2026-12-20T18:40:00Z", "paiId": null,
  "categoria": "pergunta", "confianca": 0.86, "classificadoEm": "…",
  "estado": "novo",
  "resposta": { "texto": "…", "origem": "auto|sugestao|manual", "estado": "rascunho|enviando|enviada|apagada|erro",
                "replyId": null, "travaAte": null, "acaoAutoId": null, "custo": 0.0098 },
  "oculto": false }
```

`estado`: `novo` → `classificado` → `precisa_voce` | `respondido` | `ignorado` | `oculto`.

### 3.8 `experimentos` (nova)

```json
{ "variavel": "gancho", "A": "Pergunta", "B": "Número (\"3 erros…\")", "metrica": "salvamentos",
  "duracao": { "tipo": "publicacoes", "valor": 12 }, "janelaH": 72,
  "estado": "rodando", "inicio": "…", "fim": null,
  "contagem": { "A": 4, "B": 3 }, "resultado": null }
```

`resultado`: `{ vencedor, diferencaPct, nA, nB, p, conclusivo, explicacao, aplicadoEm }`.

### 3.9 `config/ferias`, `lotes`, `custosMes`

- `config/ferias`: `{ ativo, inicio, fim, posts, videos, modo:'A'|'B', notaMinima, previsao:{porMes:{'2026-12':12.3,'2027-01':8.1}}, criadoEm, encerradoEm }`.
- `lotes/{jobName}`: `{ etapa, modelo, itens:[ids], estado, criadoEm, prazo, uso, custo }`.
- `custosMes/{AAAA-MM}` ganha `categorias: { geracao, respostas, painel }` (real por categoria), `reservadoRespostas`,
  `economiaLote`, e `alertasEnviados` passa a aceitar 100. `filasSemOrcamento` sai (Fase 0).

### 3.10 Índices novos (`firestore.indexes.json`)

| Coleção | Campos | Consulta |
|---|---|---|
| `notificacoes` | `lida` ASC, `criadaEm` DESC | sino e lista |
| `notificacoes` | `email.estado` ASC, `criadaEm` ASC | tarefa `email` |
| `comentarios` | `estado` ASC, `em` DESC | tela Comentários |
| `acoesAuto` | `tipo` ASC, `em` DESC | histórico filtrado |
| `itens` | `status` ASC, `publicadoEm` DESC | remix, custo por resultado |

---

## 4. Ferramentas

Convenção de custo: preços do catálogo em R$. `gemini-3.8-flash`: R$ 4,49 por milhão de tokens de entrada e
R$ 22,43 por milhão de saída em 2026; o dobro a partir de 01/01/2027. Os tokens de raciocínio contam como saída.
Custos reais medidos: carrossel R$ 0,347 (texto ≈ R$ 0,047 + imagem R$ 0,301); Reel híbrido R$ 2,577 (Omni R$ 2,494).

### 4.0 Nível de autonomia

- **Painel:** tela **Piloto automático** (`/piloto`) com os três cartões de preset e os blocos de ajuste. Server Action
  `salvarAutonomia(parcial)`: transação que lê, valida, sobe `versao` e marca `personalizado` se o bloco diverge do preset.
  `aplicarPreset(nome)` preenche tudo.
- **Processador:** `processador/autonomia.ts` · `lerAutonomia()` (1 leitura, sem cache) + funções puras em `lib/autonomia.ts`:
  `podeAprovarSozinho(item, cfg, hoje)`, `podeResponderSozinho(comentario, cfg, contagemDia, agora)`, `escolherVersao(versoes)`.
- **Desfazer:** cada `acoesAuto` com `desfazivel` tem um botão no histórico (Piloto automático › Histórico). Aprovação
  desfeita → `voltarParaFila`; resposta → `DELETE` da resposta; ocultar → mostrar de novo.
- **Sem documento:** vale o preset `conferir` (o comportamento atual). Ninguém ganha automação sem escolher.
- **Aceite:** (1) aplicar "Equilibrado" grava os valores do preset e `versao+1`; (2) mudar a nota mínima depois marca
  `personalizado`; (3) o processador usa a nota nova na decisão seguinte, sem reiniciar; (4) toda ação automática tem
  `acoesAuto` com regra, nota e versão; (5) sem `config/autonomia`, nada é automático.

### 4.1 Duas versões de texto

**Comportamento**

| Modo | O que acontece |
|---|---|
| Desligado | Como hoje. |
| Eu escolho | O roteiro devolve A e B. A rubrica dá nota às duas. O item fica `PENDENTE_APROVACAO` com o selo "Escolha a versão". **Aprovar fica bloqueado** (painel e `A 12`) até a escolha. |
| A IA escolhe | Mesma geração. A versão de maior nota vira a `legenda`; a outra fica guardada para troca até a publicação. |

- **Uma chamada só:** o schema do roteiro ganha `versoes[2]` com `{ gancho, legenda, angulo }`. O prompt exige ângulos
  diferentes (por exemplo pergunta × número × história), e `angulo` é um rótulo curto. O roteiro, a imagem e os tópicos são comuns.
- **A rubrica avalia as duas na mesma chamada** (`notas[2]`). A reescrita acontece se a **melhor** ficar abaixo de 7.
- **Trava contra cópia:** se as duas legendas tiverem similaridade de trigramas > 0,6 (função pura), conta como problema
  da rubrica e reescreve.
- **Reel:** o gancho de abertura é falado. Decisão proposta: **a narração é gerada para a versão escolhida pela IA**
  (ou para a A no modo "eu escolho"), e a geração não para esperando você. Se você escolher a outra versão de um Reel,
  o item passa por **"renarrar"**: TTS → whisper → render, **reaproveitando o clipe do Omni** que já foi pago. Custo:
  ≈ R$ 0,03 de TTS e cerca de 2 min de VM, reservado na hora. Só depois disso o item pode ser aprovado.
  - *Por que não gerar as duas narrações sempre:* dobra o TTS e o render de todo Reel para uma troca que vai acontecer
    em parte deles.
  - *Por que não escolher antes da narração:* o item ficaria parado esperando você; o despacho dá 6 h de antecedência,
    e a geração do Reel leva cerca de 5 min mais a espera do Omni.
- **Aprendizado:** `versaoEscolhida` + `versoes[].angulo` + métricas → o resumo de insights passa a dizer "ângulo
  *pergunta* venceu 5 de 7 escolhas e teve 30% mais salvamentos". Esse texto entra no roteiro e na rubrica.

**Ajustes:** `duasVersoes.modo` (`off` | `escolher` | `ia`). Padrão por preset: conferir = `escolher`, equilibrado = `ia`,
piloto = `ia`.

**Firestore:** `itens.versoes`, `itens.versaoEscolhida`; `acoesAuto` tipo `escolhaVersao` no modo IA.

**Tarefas**
- Processador: schema e prompt (`prompts.ts`); `rubrica` com duas notas; etapa `renarrar` (lista `tts → render → capa`
  com a flag `renarrar`; o `omni_*` é pulado quando o clipe já existe).
- Painel: cartões A/B lado a lado em Aprovações, com a nota e o ângulo; Server Action `escolherVersao(codigo, letra)`
  (transação: só em `PENDENTE_APROVACAO`; troca a `legenda`; no Reel com narração diferente, `status: GERANDO, etapa: tts,
  renarrar: true` e reserva).
- WhatsApp: a mensagem de "pronto" mostra as duas primeiras linhas de A e B; aceita `A 12 B` (aprova com a B).
  O `A 12` sozinho no modo "eu escolho" responde "Escolha a versão: A 12 A ou A 12 B".
- Worker: nada.

**Budget Guard:** a estimativa do formato ganha `+ ESTIMATIVA_VERSAO_B` (R$ 0,015 em 2026, R$ 0,03 em 2027);
"renarrar" reserva R$ 0,05.
**Custo:** ≈ 300 tokens de saída no roteiro + 400 de entrada e 150 de saída na rubrica ≈ **R$ 0,012 por item**
(R$ 0,024 em 2027). Mês típico (28 itens): **R$ 0,34** (R$ 0,67 em 2027). Renarrações: se 1 em 4 Reels trocar,
R$ 0,06 por mês.

**Erros:** veio uma versão só → reescreve (conta tentativa); a renarração estoura a duração → volta ao roteiro só da
versão escolhida; a escolha chega com o item em outro status → recusa com mensagem.

**Aceite:** (1) com `escolher`, aprovar sem escolha é recusado no painel e no WhatsApp; (2) com `ia`, a `legenda` é a da
maior nota e a outra fica em `versoes`; (3) trocar no Reel dispara a renarração sem novo pedido ao Omni (`omniPedidos`
não muda); (4) o custo extra aparece em `custos` do item; (5) duas legendas quase iguais não passam pela rubrica.

### 4.2 Remix dos campeões

**Quem é campeão** (`lib/remix.ts`, puro):
- Itens `PUBLICADO` com `publicadoEm ≤ agora − idadeMinDias` (padrão 7) e `metricas`.
- A pontuação depende do `criterio`: alcance (`reach`), salvamentos por mil alcançados, engajamento
  (`total_interactions ÷ reach`) ou custo por resultado (menor `custoTotal ÷ salvamentos`).
- Campeão = top 20% dos últimos 90 dias **e** ≥ 1,2 × a mediana, com no mínimo 5 publicações na base.
  Abaixo disso a aba explica que ainda não há base para comparar.

**Remixar** (`gerarRemix(id, formato?)`):
- Cria um `RASCUNHO` com `remixDe`, o mesmo `temaId`, e no briefing: *"Ângulo que funcionou: <roteiro e gancho do original>.
  Escreva texto novo; não repita frases da legenda original."* A legenda original vai no prompt como proibida.
- Pode trocar o formato (carrossel → Reel e assim por diante). A mídia é sempre gerada de novo; os arquivos nunca são copiados.
- **Trava:** se a nova legenda tiver similaridade de trigramas > 0,5 com a do original, conta como problema da rubrica e reescreve.
- No máximo 1 remix por original a cada `intervaloMinDias` (padrão 21) e 2 no total.

**Automático:** no despacho, a cada `aCada` vagas (contador em `sistema/despacho.desdeRemix`), a vaga sorteia um campeão
elegível em vez do tema, se houver. Grava `acoesAuto` tipo `remix`.

**Comparar:** a tela Resultados mostra o par original × remix com a mesma métrica, nas mesmas 72 h (`metricas72h`).

**Firestore:** `itens.remixDe`; `sistema/despacho.desdeRemix`.
**Tarefas:** processador: despacho e `lib/remix.ts`; painel: aba "Remix" em Ideias (lista de campeões, botões Remixar e
"Remixar como Reel") e botão Remixar em Resultados; worker: nada.
**Budget Guard:** igual a um item novo (mesma reserva). **Custo extra:** R$ 0 (o remix ocupa uma vaga que já seria gerada).
Remix manual fora da agenda custa o mesmo que "Gerar agora".
**Erros:** original apagado → o remix segue sem a ligação; sem campeão → a vaga usa o tema normal; sem métricas → a aba
fica vazia com explicação.
**Aceite:** (1) item com menos de 7 dias não aparece; (2) remix nunca tem legenda com similaridade > 0,5; (3) `remixDe`
gravado; (4) com `aCada: 5`, a 5ª vaga vira remix se houver campeão, e só ela; (5) o mesmo original não é remixado
duas vezes dentro de 21 dias.

### 4.3 Respostas a comentários com IA

**API da Meta:** ver o quadro "Confirmado na documentação" no fim desta seção.

**Leitura:** tarefa `comentarios` no processador.
- Uma rodada a cada 15 min (ajustável), só nos itens publicados há até 14 dias. A lista desses itens e os cursores ficam em
  um documento `sistema/comentarios` (`{ midias: [{ item, mediaId, ate }] }`). Uma rodada vazia custa **1 leitura** do Firestore.
- Para cada mídia: `GET /{media-id}/comments` com os campos e as respostas; grava só os comentários mais novos que `ate`.
- Ignora os comentários do próprio perfil (`from.id == igUserId`).

**Classificação:** os novos de uma rodada vão juntos numa chamada `gemini-3.8-flash` com o raciocínio no mínimo
(`thinkingConfig`) e um schema `{ id, categoria, confianca }[]`. Categorias: `elogio`, `pergunta`, `preco`,
`reclamacao`, `sensivel`, `spam` (spam e ofensa). Confiança < 0,7 → `precisa_voce`.

**Modos**

| Modo | Comportamento |
|---|---|
| Desligado | Não lê nada. |
| Sugerir | Lê e classifica (barato, mantém a tela útil). Botão "Sugerir resposta" (Server Action com reserva; 1 chamada). Você edita e clica em "Publicar resposta" (vira tarefa do processador). |
| Automático | Responde sozinho se **todas** as regras deixarem: categoria em `categoriasAuto` e fora de `categoriasNunca`; fora do horário silencioso; abaixo de `limiteDia`; sublimite com saldo; resposta ≤ `maxCaracteres`; sem palavra de `proibidas` (conferido na resposta gerada, não só no comentário). Senão: `precisa_voce`. |

- **Spam e ofensa:** `ocultar` (`POST /{comment}?hide=true`), `ignorar` ou `avisar` (central).
- **Resposta:** prompt com o tom, o CTA, os clichês proibidos, a legenda do post e o comentário. Regras fixas: não inventar
  preço, prazo ou promessa; não falar de saúde; no máximo 1 emoji.
- **Trava por comentário:** a transação `resposta.estado: rascunho → enviando (travaAte +10 min)`. Depois de enviar, grava
  `replyId`. Se a trava venceu sem `replyId`, **antes de reenviar** a tarefa lista as respostas do comentário e procura
  uma do próprio perfil com o mesmo texto (o padrão de `acaoContainerAnterior`).
- **Apagar:** botão em cada resposta automática → `DELETE /{reply-id}`; `acoesAuto.desfeitaEm`.

**Orçamento (sublimite):**
- **Decisão: `respostas.sublimiteMes` começa vazio (sem sublimite).** Sem valor, as respostas reservam do saldo geral, como
  qualquer chamada, e a tela Custos e o resumo semanal mostram quanto foi para respostas. O resto deste bloco vale quando
  você preencher um valor.
- Com valor, o sublimite é **separado** do saldo da geração. A reserva da geração passa a usar
  `limite = 95% × teto − (sublimite − gasto em respostas)`.
- Assim, o dinheiro das respostas nunca some da geração sem você ver: a tela Custos mostra "R$ X separados para respostas" (quando houver valor).
- A reserva de cada resposta confere as duas coisas: o sublimite e o limite geral.
- Sublimite esgotado → modo automático suspenso até a virada do mês, com notificação. O sugerir continua se houver saldo geral.

**Ajustes e padrões:** os do mockup (seção 3.1). Padrão por preset: conferir = `sugerir`; equilibrado = `auto` com
`elogio, pergunta`; piloto = `auto` com `elogio, pergunta`, limite 50 por dia.

**Firestore:** `comentarios`, `sistema/comentarios`, `itens.custoRespostas`, `custosMes.categorias.respostas`.

**Tarefas**
- Processador: `tarefas/comentarios.ts` (ler, classificar, responder, ocultar, publicar respostas manuais, apagar);
  `instagram.ts` ganha `comentarios()`, `responder()`, `ocultar()`, `apagar()`, `respostasDe()`.
- Painel: tela `/comentarios` (abas Todos · Precisa de você · Respondidos pela IA · Ocultos), "Sugerir resposta",
  editar e publicar, apagar resposta. Tutorial `/ajuda/instagram` passa a pedir a permissão de comentários e a nova
  autorização do token.
- Worker: só com webhook (ver o quadro): rota `POST/GET /instagram/<segredo>` que valida a assinatura e grava
  `entradaComentarios`, como o WhatsApp.

**Custo:**
- Classificação: ≈ R$ 0,02 por rodada com comentários novos; ≈ 20 rodadas por mês ≈ **R$ 0,40** (R$ 0,80 em 2027).
- Resposta: ≈ 700 tokens de entrada + 320 de saída ≈ **R$ 0,010** (R$ 0,021 em 2027).
- Com 150 comentários: ≈ 90 automáticas + 20 sugestões ≈ **R$ 1,13** (R$ 2,27 em 2027).
- Total ≈ **R$ 1,53 por mês** (R$ 3,07 em 2027). Sem sublimite, isso sai do saldo geral e aparece em Custos.

**Erros:** token sem a permissão → notificação "reconecte o Instagram com a permissão de comentários" e o modo cai para
desligado; 429 → espera até a próxima rodada; comentário apagado pelo autor → `ignorado`; resposta recusada pela Meta
→ `erro` + notificação (sem reenvio automático).

**Aceite:** (1) a mesma resposta nunca sai duas vezes, mesmo com o processador derrubado entre o envio e a gravação
(teste com fetch simulado); (2) `preco`, `reclamacao` e `sensivel` nunca recebem resposta automática, mesmo marcados em
`categoriasAuto` (`categoriasNunca` vence); (3) horário silencioso, limite diário e palavras proibidas bloqueiam e mandam
para `precisa_voce`; (4) com sublimite preenchido, esgotá-lo suspende o automático e notifica; (5) apagar pelo painel remove na Meta e
marca o histórico; (6) a rodada sem novidade custa 1 leitura do Firestore.

> **Confirmado na documentação (Meta, 11/12/2026).** As páginas mudaram para `developers.facebook.com/documentation/instagram-platform/…`.
> - **Ler:** `GET graph.instagram.com/{media-id}/comments` devolve só os comentários de primeiro nível, do mais novo para o
>   mais antigo, com no máximo 50 por consulta. **Não há filtro por data**, então a tarefa pagina até chegar ao `ate` já visto.
>   Campos: `id, text, timestamp, username, from, hidden, like_count, parent_id, replies{…}`. As respostas vêm por
>   `replies{id,text,username,timestamp}` ou por `GET /{comment-id}/replies`.
>   Fonte: `…/instagram-graph-api/reference/ig-media/comments`, `…/reference/ig-comment`.
> - **Responder:** `POST /{comment-id}/replies?message=…` → `{id}`. Só responde a comentário de primeiro nível; não
>   responde a comentário **oculto**, por isso a ordem é classificar → responder → (se spam) ocultar. Nenhum limite de
>   tamanho documentado: o nosso `maxCaracteres` é o limite.
> - **Ocultar:** `POST /{comment-id}?hide=true|false`. **Apagar:** `DELETE /{comment-id}`. A doc se contradiz sobre quem
>   pode apagar (o dono da mídia ou o autor do comentário). Apagar a **nossa própria resposta** vale nos dois casos, que é
>   o único uso do plano. Mesmo assim, fica para conferir no teste à mão.
> - **Permissão:** `instagram_business_manage_comments` (além de `instagram_business_basic`). **Standard Access basta**
>   para a conta do próprio dono com papel no app, **sem App Review**. Você precisa gerar o token de novo com o escopo novo;
>   o tutorial `/ajuda/instagram` vai ser atualizado.
> - **Webhook `comments`:** existe para Instagram Login, mas exige **app publicado (Live) + Advanced Access**, o que
>   significa App Review e Business Verification, além de conta pública. Por isso **o plano usa a leitura periódica**
>   pelo processador; o webhook fica como evolução (pergunta 4).
> - **Limite de chamadas:** `4800 × impressões` em 24 h por par app e conta. Não há limite próprio para respostas públicas.
>   O limite de 750 por hora vale só para respostas privadas (DM), que o plano não usa.
> - **IA:** não existe campo para marcar uma resposta como feita pela IA (o `is_ai_generated` é só para publicações).
> - Não confirmado: os parâmetros de paginação de `/comments` (supomos `paging.next`, como no resto da Graph API).

### 4.4 Notificações: tela e e-mail (Resend)

**Central (base de tudo):**
- `processador/notificar.ts` · `notificar({ tipo, titulo, texto, link, chave })` cria `notificacoes/{chave}` com `create`
  (a mesma chave não duplica). `alertar()` passa a chamar `notificar` + `logs` (a Atividade continua). O WhatsApp fica só
  para o fluxo de aprovação (item pronto, confirmação, veto).
- O painel também notifica, pela mesma função em `lib/` (sem `firebase-admin` no `lib/`, como `lib/aprovacao.ts`).
- Sino na casca com a contagem por `count()` (`lida == false`): **1 leitura por carregamento** de página. A lista abre só
  ao clicar (20 documentos). "Marcar todas como lidas" em lote.

**E-mail (tarefa `email` no processador, a cada 5 min):**
- `RESEND_API_KEY`, `RESEND_FROM` no `processador.env` (e no `.env.local.example`, só os nomes). O destinatário vem de
  `config/notificacoes.email`.
- `POST https://api.resend.com/emails` com `Authorization: Bearer`, **`User-Agent: postai-processador/1.0`** (sem ele a
  Resend devolve 403) e `Idempotency-Key: <chave do e-mail>`.
- Trava: `emails/{chave}` criado em transação antes do envio. Reenvio só com a mesma chave (a Resend guarda por 24 h e não
  manda de novo; com outro corpo devolve 409, que conta como "já enviado").
- Sem chave: cria **uma** notificação por dia, "e-mail não enviado: RESEND_API_KEY ausente" (chave
  `sistema_resend_<dia>`), e segue.
- Erros: 429 e 5xx tentam de novo na próxima rodada (até 3 vezes); 400, 401, 403 e 422 → `falhou` + notificação, sem
  nova tentativa; `daily_quota_exceeded` → espera a virada (meia-noite UTC).

**Eventos e agrupamento**

| Evento | Quando | Agrupamento |
|---|---|---|
| Resumo semanal | Segunda, 08:00 (ajustável) | 1 por semana (`resumo_<ano>-W<semana>`) |
| Alertas de gasto | 50%, 80%, 100% do real; pausa da geração | Imediato, 1 por limiar por mês |
| Itens esperando você | Post, Reel, escolha de versão, comentário em "Precisa de você" | **Janela de 2 h**: o 1º pendente abre a janela, e o e-mail sai no fim dela com tudo o que entrou. **No máximo 4 por dia**; depois disso, só a central até o dia seguinte. Nada entre 22:00 e 07:00 (sai às 07:00). |
| Erros e falhas | Publicação em `ERRO`, token com < 10 dias, processador parado | Imediato, 1 por evento (`chave` com o id) |

- **Resumo semanal:** publicados, alcance, salvamentos, custo da semana, custo por mil alcançados e por salvamento, experimentos
  em andamento, o que está agendado para a próxima semana e as ações automáticas da semana. É feito por uma função pura
  `montarResumo(dados)` → `{ assunto, html, texto }`, testável.
- **Templates:** HTML simples (tabela de 600 px, Inter com fonte de reserva, cores da marca, botão "Abrir no painel" com o
  link direto). Ficam em `lib/emails.ts`, em português.
- **Processador parado:** ver a pergunta 1. Recomendo um cron do Worker a cada 15 min: lê `sistema/processador.vistoEm`
  pelo REST que o Worker já usa e, se passou de 15 min, envia pela Resend com `Idempotency-Key = parado_<hora>`. O Worker
  ganha o segredo `RESEND_API_KEY`. Custo: R$ 0 (crons do plano grátis).
- **Resend grátis:** 100 e-mails por dia e 3.000 por mês. O uso previsto é de 40 a 80 por mês. Sem domínio próprio, o
  remetente `onboarding@resend.dev` só entrega para o e-mail da própria conta da Resend (pergunta 3).

**Ajustes:** `config/notificacoes` (seção 3.5). Padrão: os 4 eventos ligados, resumo na segunda às 08:00, janela de 2 h,
no máximo 4 por dia.
**Tarefas:** processador: `notificar.ts`, `tarefas/email.ts`, `lib/emails.ts`; painel: sino + lista na casca, aba
Configurações › E-mail (destinatário, "Enviar e-mail de teste", que vira notificação com e-mail pendente) e Notificações
(liga e desliga por evento); worker: cron do vigia (se aprovado).
**Budget Guard:** nenhum (sem IA). **Custo:** R$ 0.
**Aceite:** (1) sem `RESEND_API_KEY` nada quebra e aparece 1 aviso por dia; (2) 6 itens prontos em 1 h geram **1** e-mail;
(3) o 5º grupo do dia não vai por e-mail; (4) derrubar o processador entre a trava e a gravação do id não duplica o
e-mail (mesma `Idempotency-Key`); (5) alerta de 80% sai uma vez só no mês, mesmo com várias baixas depois; (6) o processador
parado por 15 min gera e-mail (se o vigia for aprovado).

### 4.5 Geração em lote

**O que a documentação permite** (quadro abaixo): o desconto é de 50% por **dois caminhos**:
- **Flex** (`service_tier: "flex"` no corpo da chamada normal): resposta em 1 a 15 min, sem job. Vale para
  `gemini-3.8-flash` e `gemini-3.8-flash-tts`.
- **Batch** (job assíncrono, até 24 h): a única opção com desconto para a imagem `gemini-nano-banana-2.1`.
- **Omni não tem desconto** (nem lote nem Flex), e é 70% do gasto.

**Proposta "modo econômico"** (só para os itens que vêm da agenda, que já nascem 6 h antes da hora de publicar):

| Etapa | Como | Por quê |
|---|---|---|
| Roteiro, rubrica, reescrita | **Flex** | Mesmo desconto do lote, sem esperar 24 h. Timeout de 15 min; em 503 ou 429, 1 nova tentativa em Flex e depois o modo normal. |
| TTS (Reel) | **Flex** | O modelo aceita Flex; o desconto é pequeno (≈ R$ 0,015 por Reel), mas é só um campo a mais. |
| Imagem 2K (post, capa) | **Batch noturno** | R$ 0,30 → R$ 0,15. É a maior economia possível fora do Omni. |
| Omni, whisper, FFmpeg | normal | Sem desconto. |

**Rotina das imagens** (`tarefas/lote.ts`, horário configurável, padrão 02:00):
1. **Pré-despacho:** às 02:00 a rotina cria os `RASCUNHO` das vagas de posts das próximas 24 a 36 h (o despacho normal pula
   as vagas que já têm `despachos/{chave}`, então nada duplica). Cada item recebe
   `lote.prazo = hora de publicar − 6 h − margemH`.
2. Roteiro e rubrica rodam em Flex na mesma madrugada. Ao chegar à etapa `imagem`, o item vai para `imagem_lote` (estado de espera).
3. **A cada 30 min**, se houver itens esperando, a tarefa monta **um** job inline (`POST models/gemini-nano-banana-2.1:batchGenerateContent`,
   uma chave por item; o limite inline é de 20 MB, o que cabe com a logo e o print como referência).
4. **Antes** de chamar a API, grava `lotes/{chave}` com estado `criando` (criar job não é idempotente). Se cair no meio,
   procura o job pelo `displayName` em `GET batches` antes de criar outro.
5. Consulta `GET batches/{id}` a cada 10 min. Aceita `JOB_STATE_*` e `BATCH_STATE_*` (a doc usa os dois). Cada resposta
   traz `usageMetadata`: o custo é registrado item por item.
6. **Prazo de segurança:** se `agora > lote.prazo` e a imagem não voltou, gera no modo normal, ignora o resultado tardio
   (não grava arquivo nem paga duas vezes no nosso registro) e grava `acoesAuto` tipo `loteFallback` com a diferença.
   Job `EXPIRED` (48 h) ou `FAILED` → modo normal para todos os itens dele.

- "Gerar agora", refação, renarração, respostas a comentários e o painel ficam **sempre no modo normal** (como pedido).
- **Budget Guard:** a reserva usa a estimativa do formato com o desconto das etapas econômicas; o custo real vem do
  `usageMetadata` × o preço do catálogo para a etapa com sufixo (`roteiro_flex`, `imagem_2k_lote`, já com os preços de 2027).
  A resposta traz `usageMetadata.serviceTier`: se o Google atendeu em `standard`, cobra o preço normal.
  `custosMes.economiaLote += preço normal − preço pago`, e a tela Custos mostra "Economia do mês com o modo econômico".
- **Ajustes:** `lote.ligado` (padrão desligado no `conferir`, ligado nos outros), `lote.hora` 02:00, `lote.margemH` 3.
- **Erros:** job `FAILED`/`EXPIRED` → modo normal para os itens; resposta com JSON inválido → conta uma tentativa daquele
  item; o processador parado durante a noite → o despacho normal das 6 h assume.
- **Aceite:** (1) com o modo econômico ligado, os itens da agenda geram roteiro e rubrica com `service_tier: flex` e a
  imagem pelo lote; (2) a imagem que não volta até o prazo cai no modo normal e registra a diferença; (3) o mesmo item
  nunca entra em dois jobs; (4) "Gerar agora" nunca usa Flex nem lote; (5) a resposta atendida em `standard` é cobrada
  pelo preço normal; (6) a economia do mês bate com a soma das diferenças.

> **Confirmado na documentação (Gemini, 11/12/2026).** Agora em `aistudio.google.com/docs/batch-api`, `/flex-inference`, `/pricing`.
> - **Batch:** 50% do preço; meta de 24 h, sem garantia; job pendente ou rodando por mais de 48 h → `EXPIRED`, sem
>   resultado. Entrada inline (< 20 MB) ou JSONL pelo File API (até 2 GB). Endpoints: `POST models/{m}:batchGenerateContent`,
>   `GET batches/{id}`, `POST batches/{id}:cancel`. Cada resposta traz `usageMetadata`. No Tier 1: 100 jobs simultâneos e
>   3 milhões de tokens na fila para o `gemini-3.8-flash`.
> - **Flex (Preview):** 50% do preço, latência-alvo de 1 a 15 min, pode recusar com 503 sem cair sozinho para o normal.
>   Pede-se com `"service_tier": "flex"` no corpo. Conta nos limites normais.
> - **Preços em US$ (normal → lote/flex):**
>   - `gemini-3.8-flash`: 0,75/3,75 → 0,375/1,875 por milhão de tokens; **dobra em 01/01/2027** em todos os modos.
>   - `gemini-3.8-flash-tts`: 0,50/9,00 → 0,25/4,50; também dobra em 2027.
>   - `gemini-nano-banana-2.1` 2K: 0,0504 → 0,0252 (só lote, sem Flex); sem mudança em 2027.
>   - `gemini-omni-1.2-flash`: ≈ US$ 0,07 por segundo em 720p (US$ 0,023 em 360p), sem lote nem Flex; sem mudança em 2027.
> - O cache implícito dá 90% de desconto na entrada repetida acima de 4.096 tokens. Os nossos prompts ficam abaixo disso,
>   então não conta na estimativa.
> - Não confirmado: lote de TTS (a página do modelo diz que aceita, mas o guia não mostra exemplo). O plano usa Flex no TTS.

### 4.6 Aprovação automática

**Regra** (`lib/autonomia.ts` · `podeAprovarSozinho`, pura), chamada em `concluir()` e em `escolherVersao()`:
aprova sozinho se **todas** valerem:
1. `aprovacaoAuto[fila].ligada`;
2. `nota ≥ notaMinima` (a nota da versão em uso);
3. com `duasVersoes.modo == 'escolher'`: `versaoEscolhida` existe. **Regra:** a aprovação automática nunca pula a sua
   escolha. Assim que você escolher, a regra roda de novo na mesma ação;
4. o item não veio de `REFAZER` pedido por você (refação volta para a sua mão);
5. a fila não está em `filasPausadas`.

**Ação:**
- `agendar` → `decidirItem(..., canal 'auto', modo 'proximo')`: próximo horário livre (como hoje).
- `publicar` → assim que pronto, respeitando `limiteDiario[fila]` (publicados + agendados no dia de SP). Se estourar, vai
  para o próximo horário livre.
- **Janela de veto** (`janelaVetoH`, padrão 0 nos presets, opções 2/6/12 h): com janela, `publicar` vira `AGENDADO` com
  `agendadoPara = agora + janela`. A notificação e o WhatsApp avisam: "#42 aprovado pela regra (nota 8,7). Publica às
  17:40. Para vetar: V 42". O veto (`V 42` ou o botão) chama `voltarParaFila` + `acoesAuto.desfeitaEm`.
  Reaproveita o `AGENDADO` atual: zero mudança na publicação.
- Abaixo da nota: fluxo normal (notificação "esperando você" + WhatsApp como hoje).
- Marca: `itens.aprovadoPor`, `aprovacoes` com `canal: 'auto'`, `acoesAuto`. O painel mostra o selo "Aprovado pela regra
  Posts ≥ 8,5 · nota 8,7".

**Calibragem (R9):** antes de ligar o automático, a tela mostra a distribuição das notas dos últimos 30 itens e quantos
teriam passado com a nota escolhida. Recomendação: começar em 8,5 e revisar depois de 2 semanas.

**Ajustes:** seção 3.1. Padrões dos presets como no mockup (conferir: desligada; equilibrado: posts ≥ 8,5, agendar;
piloto: posts ≥ 7,5 publicar e vídeos ≥ 7,5 agendar). Nos presets a nota mínima nunca fica abaixo de 7 (a nota da rubrica).
**Budget Guard:** nenhum. **Custo:** R$ 0.
**Erros:** sem vaga livre → `AGENDADO` sem data + notificação; aprovação concorrente (você e a regra) → a transação de
`decidirItem` aceita só a primeira.
**Aceite:** (1) nota 8,4 com mínimo 8,5 não aprova; 8,5 aprova; (2) com "eu escolho", nada é aprovado antes da escolha e
é aprovado na hora da escolha se a nota passar; (3) com veto de 2 h, o item publica 2 h depois e `V 42` impede;
(4) o limite diário empurra o excedente para o próximo dia; (5) item refeito a seu pedido não é aprovado sozinho;
(6) todo aprovado sozinho tem selo, `aprovacoes.canal = 'auto'` e `acoesAuto`.

### 4.7 Modo férias

**Ativar** (`/agendas`, aba Férias): período, número de posts e de vídeos, modo e nota mínima (modo B).
- **Previsão** (pura, `lib/ferias.ts`): estimativa por formato (com versão B e capa), separada por competência. Para cada
  mês: `comprometido atual + previsão ≤ 95% do teto`. Se o período atravessa a virada, mostra os dois meses separados e
  avisa se algum não cabe. Ativar fica bloqueado se não couber.
- Durante: `perfil.filasPausadas` **não** é usado. O despacho troca as agendas pelas vagas das férias (melhores horários de
  `insightsConta.online` ou, sem dados, os horários das agendas atuais). A faixa "Modo férias até dd/mm" aparece em todas
  as telas, com o botão **Encerrar agora**.

| Modo | Comportamento |
|---|---|
| A. Tudo antes de sair | Cria agora todos os itens (`ferias: id`), com `agendadoPara` já distribuído. A geração segue o pipeline normal. A tela "Revisar férias" lista tudo para aprovar em massa ("Aprovar todos com nota ≥ X" e um a um). Aprovado mantém a data. Na saída, o que não foi aprovado fica parado e entra no resumo. |
| B. Durante, aprovando sozinho | O despacho gera no ritmo das vagas das férias. Aprovação automática forçada com a `notaMinima` das férias. Abaixo dela: reescreve até `MAX_REESCRITAS`; se ainda falhar → **`DESCARTADO`** + notificação + `acoesAuto` tipo `feriasDescarte`. A reserva volta. |

- **Comentários nas férias:** proposta — manter a configuração atual, com um aviso se estiver em `sugerir` ("os
  comentários vão esperar você até dd/mm"). Alternativa: forçar o automático só com elogios (pergunta 6).
- **Fim:** a tarefa `despacho` vê `fim` passado → `ativo: false`, as agendas voltam, e o e-mail de resumo das férias sai
  (publicados, descartados, custo, comentários).
**Firestore:** `config/ferias`, `itens.ferias`, status `DESCARTADO`. **Tarefas:** processador: despacho e `lib/ferias.ts`;
painel: aba Férias, faixa, revisão em massa; worker: nada.
**Budget Guard:** a previsão bloqueia ativar sem saldo; cada item reserva normalmente. **Custo extra:** R$ 0 (os itens
substituem os das agendas).
**Erros:** a fila pausa por orçamento durante as férias → notificação + e-mail imediato; o processador cai → o vigia
(4.4); a data de fim antes do início → erro de validação.
**Aceite:** (1) previsão separada por mês na virada; (2) agendas normais não geram itens no período; (3) modo B descarta
com aviso o que não passa depois das reescritas; (4) "Encerrar agora" volta as agendas na próxima rodada do despacho;
(5) o resumo sai uma vez só.

### 4.8 Experimentos

- **Criar** (`/experimentos`): variável, A, B, duração (semanas ou publicações), métrica. Recusa criar se já existe um
  `rodando` com a **mesma variável** (transação) e, por padrão, **um experimento por vez no total** (pergunta 7).
- **Aplicar a variante:** o despacho alterna A e B equilibrando `contagem` (a variante com menos itens vai primeiro;
  empate → sorteio). O item ganha `experimento: { id, variante }`. O que cada variável muda:

| Variável | Onde atua |
|---|---|
| Horário | O item vai para a vaga da variante: a agenda do experimento tem os dois horários, e o despacho usa o horário da variante sorteada. |
| Formato | Substitui o `formatoPadrao` do tema. |
| Estilo de gancho | Instrução fixa no prompt do roteiro + checagem na rubrica. Itens em experimento de gancho **não** usam duas versões. |
| CTA | Substitui o `cta` do perfil no prompt. |
| Hashtags | Número exato de hashtags no prompt + ajuste final (corta o excesso). |

- Remix e férias ficam fora de experimento. Itens com experimento não são remixados durante o experimento.
- **Medir:** a tarefa `insights` grava `metricas72h` no primeiro snapshot com idade ≥ 72 h (a coleta é diária, então a
  janela real fica entre 72 e 96 h; é a mesma para A e B e vai escrita na tela).
- **Resultado** (`lib/estatistica.ts`, puro): **teste de permutação** sobre a diferença das médias (10.000 sorteios com
  semente fixa; exato quando nA + nB ≤ 12). Ele não supõe distribuição normal e funciona com amostras pequenas.
  - Em linguagem leiga: *"Embaralhamos os resultados entre A e B milhares de vezes. Em só 4% dos embaralhamentos a diferença
    foi tão grande quanto a real, então é pouco provável que seja sorte."*
  - Conclusivo se p < 0,1 **e** pelo menos 5 por variante. Senão: "Amostra pequena: A foi 18% melhor, mas pode ser sorte".
- **Aplicar vencedor:** horário → troca o horário na agenda; formato → `formatoPadrao` dos temas da fila; gancho →
  `perfil.estiloGancho` (campo novo, entra no prompt); CTA → `perfil.cta`; hashtags → `perfil.qtdHashtags`. Grava
  `resultado.aplicadoEm`.
- **Aprendizado:** experimentos conclusivos entram no `resumoInsights` ("Gancho com número: +22% de salvamentos, 6 × 6 posts").
**Firestore:** `experimentos`, `itens.experimento`, `itens.metricas72h`, `perfil.estiloGancho`, `perfil.qtdHashtags`.
**Budget Guard:** nenhum. **Custo:** R$ 0.
**Erros:** item do experimento falha ou é descartado → não conta; métrica ausente após 7 dias → fica fora com aviso;
experimento sem itens por 2 semanas → notificação.
**Aceite:** (1) não cria dois experimentos da mesma variável; (2) A e B ficam com contagens que diferem em no máximo 1;
(3) o teste de permutação dá p = 1 com A = B e p pequeno com uma diferença grande (testes com dados fixos); (4) amostra
abaixo de 5 por lado mostra o aviso; (5) "Aplicar vencedor" altera só o ajuste da variável.

### 4.9 Custo por resultado

- **Custo do item:** `registrarCusto` passa a incrementar `itens.custoTotal` e `itens.custoPorEtapa[etapa]` na mesma
  transação que já atualiza o item. Uma migração soma os `custos` antigos. Refações, versão B e renarração já caem no item
  (mesmo id). As respostas a comentários vão em `itens.custoRespostas` (a tela mostra separado e somado). O custo do painel
  (ideias, legenda) fica como "custo geral do mês", fora dos itens.
- **Indicadores** (`lib/metricas.ts`, puros): custo por mil alcançados (`custo ÷ reach × 1000`), por salvamento, por
  interação (`total_interactions`) e por seguidor ganho.
- **Agrupamento:** por item, por formato, por tema (`temaId`) e por período (7, 30, 90 dias), com a soma dos custos dividida
  pela soma dos resultados (nunca a média das razões).
- **Seguidor ganho:** a métrica por mídia `follows` só existe para alguns tipos de mídia, e a da conta (`follower_count`
  por dia) só aparece com 100 ou mais seguidores. Proposta: pedir `follows` na coleta das mídias (se a Meta recusar, fica
  sem); no nível do período, `custo ÷ novos seguidores da conta`. A tela explica que esses seguidores podem ter vindo de
  outra coisa, e que o número por post é parcial.
- **Uso:** critério "custo por resultado" no remix, métrica dos experimentos e bloco do resumo semanal.
**Tarefas:** processador: `custos.ts`, coleta de `follows`; painel: Resultados (tabela por item com as 4 colunas,
gráfico por formato/tema, filtro de período), Custos (custo geral, economia do lote, sublimite de respostas); script
`scripts/migrar-custo-total.ts` (simulação e `--gravar`, como o de reais).
**Custo:** R$ 0.
**Aceite:** (1) `custoTotal` = soma dos `custos` do item (teste com fake); (2) a refação soma no mesmo item; (3) item sem
alcance mostra "—", sem dividir por zero; (4) o agrupamento usa a soma das somas.

---

## 5. Reorganização das telas

O visual novo (marca, Inter, tema claro e escuro, menu lateral, barra inferior) **já está no ar desde a §13 do SPRINT**.
A v2 muda a navegação e as telas.

| Grupo | Rota | Hoje | Mudança |
|---|---|---|---|
| Visão geral | `/` Início | Início | + cartão "Precisa de você" (aprovações + escolhas de versão + comentários), "Ações automáticas de hoje", faixa de férias |
| Conteúdo | `/aprovacoes` | igual | + A/B lado a lado, selo de aprovação automática, botão Vetar, renarração |
| | `/calendario` | igual | + itens de férias e de experimento marcados |
| | `/ideias` "Ideias e remix" | Ideias e temas | abas Ideias · Temas · **Remix** |
| | `/biblioteca` | igual | + custo por resultado por item, botão Remixar |
| Engajamento | `/comentarios` | — | **nova** |
| Desempenho | `/resultados` | `/metricas` | renomeada (redirect 308 de `/metricas` em `next.config.ts`); + custo por resultado, original × remix |
| | `/experimentos` | — | **nova** |
| Automação | `/piloto` | — | **nova**: presets, aprovação automática, duas versões, respostas, lote, histórico de ações automáticas |
| | `/agendas` "Agendas e férias" | Agendas e custos | sai a parte de custos; entra a aba Férias |
| | `/custos` | dentro de Agendas | **nova**: teto, alertas, preços por modelo, sublimite de respostas, economia do lote, custo geral |
| Sistema | `/configuracoes` | abas Instagram, WhatsApp, Marca, Aprovação e tom, YouTube (+ TikTok, Chaves, Prints) | abas Instagram, WhatsApp, **E-mail**, **Notificações**, Marca, Tom, YouTube, TikTok, Chaves, Prints. "Aprovação e tom" vira "Tom" (a aprovação foi para o Piloto automático) |

### 5.1 Regra: nada do que já existe sai (decisão de 11/12/2026)

O mockup orienta o fluxo e a hierarquia. **Ele não é lista do que fica.** Tudo o que foi construído e não aparece no mockup
continua funcionando e ganha um lugar na navegação nova. Remover qualquer coisa só com pergunta antes. Inventário e destino:

| Funcionalidade existente | Hoje | Na v2 |
|---|---|---|
| Gerar agora (formato, tema ou assunto livre, "Contexto só desta vez", prints, Publicar em, capa da IA) | Casca, todas as telas | Igual, na casca |
| Busca Ctrl K, atalhos A/R/J/K, toasts, tema claro e escuro, status ao vivo da geração | Casca | Igual |
| Enviar post pronto (agendador: imagem, carrossel, Reel; conversão para JPEG; "Melhorar com IA"; "Feito com IA"; título do YouTube; capa da IA com texto) | Biblioteca | Biblioteca, igual |
| Excluir agendado, Tentar de novo, Tentar YouTube/TikTok de novo | Biblioteca, Aprovações | Igual (o "Tentar de novo" passa a reservar, decisão da Fase 0) |
| Legenda editável na aprovação, hashtags como etiquetas, prévia fiel da marca (post 4:5 e Reel 9:16) | Aprovações | Igual, ao lado dos cartões A/B |
| Aprovar com "próximo horário", "agora" ou "escolher data"; reagendar; voltar para a fila | Aprovações, Calendário | Igual |
| Calendário com vagas tracejadas, arrastar para reagendar, "Sem data", "Gerar para ele" | Calendário | Igual |
| Temas com briefing, prioridade, destinos e prints obrigatórios; Ideias com IA (gerar, virar tema, descartar, desfazer) | Ideias e temas | Abas Ideias · Temas · Remix |
| Métricas: alcance por dia, desempenho por post, melhores horários, ritmo da semana, "O que a IA aprendeu" | `/metricas` | `/resultados` (as mesmas seções + custo por resultado) |
| Agendas (CRUD, ligar e desligar) | Agendas e custos | Agendas e férias |
| Controle de gastos (teto e alertas), "Quanto custa cada formato", Preços por modelo (catálogo com vigência, "Carregar preços padrão") | Agendas e custos | `/custos` |
| Saúde do sistema, Atividade de hoje, Aguardando aprovação | Início | Início |
| Instagram (token, `/ajuda/instagram`), WhatsApp (número, QR, conectar e desconectar) | Configurações | Igual |
| YouTube (OAuth, `/ajuda/youtube`, thumbnail da IA), TikTok por rascunho (OAuth, `/ajuda/tiktok`) | Configurações | Igual (o mockup não tem: ficam) |
| Chaves (Gemini, YouTube e TikTok cifradas no painel) | Configurações | Igual |
| Prints do sistema (galeria, moldura, seleção no tema e no Gerar agora) | Configurações | Igual |
| Marca (logo, 3 cores, onde a logo aparece, animação da logo na abertura e no fim) | Configurações | Igual |
| Tom (voz com 4 amostras, Sobre o negócio, tom, CTA, estilo visual, clichês) | "Aprovação e tom" | Aba "Tom". As regras de aprovação vão para o Piloto automático; os campos atuais continuam na aba |
| Processador: despacho 6 h antes, YouTube com `publishAt`, rascunho do TikTok, capa da IA, insights, renovação de tokens (Meta e TikTok), backup | VM | Igual; as tarefas novas entram ao lado |

Critério de aceite da Fase 2: cada linha desta tabela é conferida no painel novo antes do deploy.

- **Sino** em `Casca.tsx` (topo, todas as telas): contagem via `count()`, lista em modal, "marcar como lida".
- **Celular:** a barra inferior fica com Início, Aprovar, Agenda, Comentários e Mais (hoje tem Início, Aprovar, Calendário,
  Biblioteca e Mais).
- **Ajustes ao mockup que proponho:**
  1. Valores em R$, não em US$;
  2. manter as abas YouTube, TikTok, Chaves e Prints, que o mockup não tem;
  3. o histórico de ações automáticas fica dentro do Piloto automático, com o link "Desfazer";
  4. "Janela para vetar" também vale para "agendar", não só para "publicar" (um item agendado para daqui a 20 min também
     merece veto). Proposta: a janela vale para os dois;
  5. o mockup coloca "Respostas automáticas" no preset Equilibrado; mantenho, mas só com elogios e perguntas.
- Componentes novos em `app/(painel)/`: `Sino.tsx`, `VersoesAB.tsx`, `SeloAuto.tsx`, `FaixaFerias.tsx`, e uma pasta para
  cada rota nova. Antes de escrever, ler `node_modules/next/dist/docs/` (rotas, redirects, Server Actions do Next 16).
- O mockup está em `painel-v2.html` na raiz. Proponho movê-lo para `docs/mockups/` na Fase 2.

---

## 6. Fases

| Fase | Entregas | Depende de | Pronto quando |
|---|---|---|---|
| **0. Correções** (antes de tudo) | Pausa recalculada e sem bandeira presa, alerta de 100%, aviso de pausa ligado ao comprometido; reserva transacional para painel e "Tentar de novo"; despacho não cria item com a fila sem orçamento; laço mais econômico (perfil com cache de 30 s no processador, consultas de capa, YouTube e TikTok a cada 2 min, `whatsapp` e `publicar` sem esperas longas: o `aguardarContainers` vira um estado, não um `sleep`); fake de Firestore para testar as transações (R3); backup com as coleções que faltam; limpeza do R14 | — | Leituras ≤ 15 mil por dia sem uso; testes das transações passando |
| **1. Base** | `config/autonomia` + `lib/autonomia.ts` (presets, sem ações ainda), `acoesAuto`, central de notificações + sino, e-mail (Resend) com os 4 eventos, vigia do processador (se aprovado), `custoTotal` + migração + Resultados com custo por resultado | Fase 0 | Um alerta de 80% vira notificação + e-mail único; custo por mil alcançados por item na tela |
| **2. Autonomia de conteúdo** | Duas versões (incluindo a renarração), aprovação automática com veto e limite diário, `V 12`/`A 12 B` no WhatsApp, navegação nova + `/piloto` + `/custos` + `/resultados` | Fase 1 | Preset Equilibrado agenda sozinho um post com nota ≥ 8,5 e registra tudo |
| **3. Engajamento** | Comentários (leitura, classificação, sugestão, automático, sublimite, apagar), remix (manual e na agenda) | Fase 2 e **token da Meta com a permissão de comentários** | Comentário de elogio respondido sozinho uma vez, apagável; remix criado de um campeão |
| **4. Escala** | Lote, férias (A e B), experimentos | Fases 1–3 (experimentos precisam de métricas reais de várias semanas) | Economia do lote visível; férias com previsão por mês; experimento concluído com explicação |

Ordem dentro de cada fase: regra pura + teste → transação + teste com fake → processador → painel → deploy (sempre
perguntando: processador antes do painel, como na §16 do SPRINT).

---

## 7. Custos estimados

Cenário: 20 posts (10 imagem, 10 carrossel), 8 Reels híbridos, 150 comentários por mês. Teto R$ 59,80; a geração pausa
em R$ 56,81.

| Item | 2026 (hoje) | 2027 (texto e TTS em dobro) |
|---|---|---|
| Base: 20 posts × R$ 0,35 | R$ 7,00 | R$ 7,90 |
| Base: 8 Reels × R$ 2,58 | R$ 20,60 | R$ 21,20 |
| Refações (≈ 10% dos itens) | R$ 0,50 | R$ 0,60 |
| Duas versões (28 itens + renarrações) | R$ 0,40 | R$ 0,73 |
| Comentários (classificação + ≈ 110 respostas) | R$ 1,53 | R$ 3,07 |
| Remix, aprovação automática, férias, experimentos, notificações, e-mail, custo por resultado | R$ 0 | R$ 0 |
| Ideias e legendas no painel (≈ 4 por mês) | R$ 0,20 | R$ 0,40 |
| **Total sem lote** | **≈ R$ 30,20** | **≈ R$ 33,90** |
| Modo econômico: 20 imagens em lote (− R$ 3,01) + texto e TTS em Flex (− R$ 0,79 / − R$ 1,56) | − R$ 3,80 | − R$ 4,57 |
| **Total com o modo econômico** | **≈ R$ 26,40** | **≈ R$ 29,33** |

- O Omni (R$ 2,49 por Reel) é **70% do gasto** e **não tem desconto** (nem lote nem Flex). A maior alavanca continua sendo
  o formato: cada Reel trocado por um carrossel economiza R$ 2,20. A doc lista o Omni em 360p a cerca de 1/3 do preço do
  720p. Isso pode valer um teste para a abertura de 6 s do Reel híbrido, mas fica fora deste plano.
- Tudo cabe com folga: cerca de 50% do teto. Ainda assim, o pior caso de um Reel Omni puro (R$ 6,64 de reserva) continua
  sendo o que trava a fila primeiro. A correção da Fase 0 evita que ele trave os posts junto.

---

## 8. Riscos e mitigação

| Risco | Mitigação |
|---|---|
| A nota da rubrica é otimista e a aprovação automática publica conteúdo fraco | Calibragem na tela (distribuição das notas), presets com nota ≥ 8,5 no Equilibrado, janela de veto, limite diário, histórico desfazível |
| Resposta automática ruim em público | `categoriasNunca` vence sempre, palavras proibidas conferidas na resposta gerada, tamanho máximo, limite diário, apagar com 1 clique, suspensão automática ao esgotar o sublimite |
| Resposta ou e-mail duplicados | Trava por comentário + conferência das respostas antes de reenviar; `emails/{chave}` + `Idempotency-Key` da Resend (24 h) |
| Cota de leituras do Firestore | Fase 0 (≤ 15 mil por dia sem uso), `count()` no sino, cursor único dos comentários, estimativa por tarefa (abaixo) |
| Laço serial atrasa respostas e vetos | Fase 0 tira os `sleep` da publicação; tarefas novas com teto de tempo por rodada (comentários: 60 s) |
| Comentários: a Meta exige revisão para o webhook | A leitura periódica precisa só de Standard Access + `instagram_business_manage_comments` no token do dono (confirmado); o webhook fica de fora |
| Lote atrasa e o item perde a vaga | Só as imagens vão em lote, com prazo de segurança (margem de 3 h) e queda para o modo normal; texto e TTS em Flex (minutos) |
| Job de lote criado duas vezes (a criação não é idempotente) | `lotes/{chave}` gravado antes da chamada; busca por `displayName` antes de recriar |
| Flex em Preview: pode mudar ou recusar (503) | 1 nova tentativa e depois o modo normal; o custo real segue `usageMetadata.serviceTier` |
| Previsão de férias errada na virada do mês | Previsão por competência e bloqueio de ativação; a pausa por orçamento notifica por e-mail na hora |
| Experimentos com amostra pequena levam a conclusões erradas | Teste de permutação, mínimo de 5 por lado, texto de "pode ser sorte", aplicar vencedor só com clique |
| Custo do Gemini muda (já mudou em 2026) | Catálogo com vigência (01/01/2027 já cadastrado); estimativas por formato revisadas com a média real dos 90 dias (já existe) |

**Leituras do Firestore por dia (estimativa, depois da Fase 0):**

| Rotina | Leituras/dia | Gravações/dia |
|---|---|---|
| Laço atual otimizado | ≈ 12.000 | ≈ 1.500 |
| Comentários (96 rodadas, cursor único, ≈ 5 comentários novos) | ≈ 200 | ≈ 30 |
| Notificações (sino: ≈ 100 carregamentos; lista: ≈ 10 aberturas × 20) | ≈ 300 | ≈ 15 |
| E-mail (288 rodadas) | ≈ 300 | ≈ 10 |
| Autonomia (decisões) | ≈ 50 | ≈ 20 |
| Lote (só nas noites com job aberto) | ≈ 150 | ≈ 50 |
| Despacho com remix e experimento | ≈ 600 | ≈ 5 |
| **Total** | **≈ 13.600 (27% da cota)** | **≈ 1.630 (8%)** |

---

## 9. Testes

**Automatizados (`node:test`, sem custo):**
- Puros: `lib/autonomia.ts` (presets, personalizado, `podeAprovarSozinho`, `podeResponderSozinho` com todas as regras),
  `lib/remix.ts` (campeões, idade mínima, similaridade), `lib/ferias.ts` (previsão por competência, distribuição dos
  horários), `lib/estatistica.ts` (permutação com dados fixos), `lib/metricas.ts` (custo por resultado, divisão por zero),
  `lib/emails.ts` (resumo e agrupamento: janela de 2 h, máximo de 4 por dia, silêncio noturno), schemas e prompts (A/B,
  remix, resposta), orçamento (sublimite, alerta de 100%, pausa recalculada).
- Transações com um **fake de Firestore em memória** (Fase 0): reserva, baixa, liberação, `decidirItem` com `canal: 'auto'`,
  trava de resposta, trava de e-mail, despacho com remix e experimento, `custoTotal`.
- Integrações com `fetch` simulado (o padrão de `youtube.test.mjs`): Resend (sucesso, 409, 429, 403), comentários (listar,
  responder, reenvio depois de queda, ocultar, apagar), Batch (criar, consultar, resultado, expirado).

**À mão (com o seu OK, porque gasta ou publica):**
- E-mail de teste real (R$ 0).
- 1 item com duas versões e a troca num Reel (≈ R$ 2,60, porque o Reel inteiro é gerado).
- Aprovação automática com janela de veto de 2 h e veto pelo WhatsApp (o custo do item).
- 1 resposta automática real num comentário seu de teste e o botão Apagar (≈ R$ 0,01).
- 1 lote real com 2 itens (≈ R$ 0,70).
- Férias modo A com 2 posts em 2 dias (≈ R$ 0,70).
- Conferir o painel logado nas telas novas, no celular e no computador, claro e escuro.

---

## 10. Decisões (11/12/2026, múltipla escolha)

| # | Pergunta | Decisão |
|---|---|---|
| 1 | Plano e ordem | **Aprovado, com a Fase 0 antes** |
| 2 | Vigia do processador parado | **Cron no Worker** a cada 15 min + Resend (segredo `RESEND_API_KEY` também no Worker) |
| 3 | "Tentar de novo" | **Reserva de novo** a estimativa das etapas que faltam |
| 4 | Remetente do e-mail | **Domínio próprio** verificado na Resend (você cria os 3 registros DNS quando chegarmos na Fase 1) |
| 5 | Comentários | **Leitura a cada 15 min** pelo processador (sem webhook) |
| 6 | Sublimite das respostas | **Você define; vazio = sem sublimite.** `respostas.sublimiteMes` começa `null`: as respostas usam o saldo geral (limite de 95% do teto), a tela Custos mostra quanto foi para respostas e o resumo semanal também. Com um valor preenchido, vale a separação da seção 4.3 |
| 7 | Comentários nas férias | **Mantém a configuração atual**, com aviso se estiver em "sugerir" |
| 8 | Experimentos | **Um por vez no total** |
| 9 | Mockup | **Mover para `docs/mockups/` e converter para R$** na Fase 2 |
| 10 | O que não está no mockup | **Fica** (seção 5.1) |

Pendente com você: gerar de novo o token da Meta com `instagram_business_manage_comments` antes da Fase 3.

## 10b. Perguntas originais (respondidas acima)

1. **Vigia do processador parado:** (a) cron do Worker a cada 15 min + Resend — R$ 0, mas o Worker deixa de ser só a
   porta; (b) Healthchecks.io grátis (o processador avisa que está vivo, e o serviço manda e-mail se parar) — R$ 0, mas é um
   serviço externo a mais; (c) não vigiar — o processador parado só aparece quando você abrir o painel.
2. **"Tentar de novo" com reserva:** (a) reserva de novo a estimativa da etapa que falta (recomendado); (b) continua sem reserva.
3. **Remetente do e-mail:** (a) domínio próprio verificado na Resend (3 registros DNS) — qualquer destinatário; (b)
   `onboarding@resend.dev` — só se o destinatário for o e-mail da sua conta da Resend.
4. **Comentários:** (a) leitura a cada 15 min pelo processador (recomendado: Standard Access, sem App Review); (b)
   webhook pelo Worker: resposta em segundos, mas exige app Live, Advanced Access, App Review e Business Verification da Meta.
5. **Sublimite de respostas:** R$ 3,00 por mês (recomendado em 2026) ou R$ 5,00 (folga para 2027).
6. **Comentários nas férias:** (a) mantém a configuração atual com aviso (recomendado); (b) força o automático só com elogios.
7. **Experimentos:** (a) um por vez no total (recomendado, sem mistura); (b) um por variável ao mesmo tempo (mais rápido,
   resultado mais difícil de ler).
8. **Fase 0 antes da v2:** (a) sim (recomendado); (b) junto com a Fase 1.
9. **Mockup:** posso mover `painel-v2.html` para `docs/mockups/` e converter os valores para R$?
10. Para a Fase 3 é preciso o **token da Meta**, com a permissão de comentários. Isso fica com você.
