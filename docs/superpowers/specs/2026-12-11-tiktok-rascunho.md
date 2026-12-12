# TikTok por rascunho (Content Posting API, fluxo "Upload")

Levantamento de 11/12/2026. Implementado do nosso lado em 11/12/2026 (ver `docs/SPRINT.md` §17); falta verificar a aprovação do app no TikTok.

**Decisões (11/12/2026):** o rascunho sai **na hora de publicar**; o painel acompanha **só a entrega** (não consulta se você publicou);
em tudo que gera ou agenda vídeo (tema, gerar item, agendador), o usuário escolhe **qualquer combinação** de Instagram,
YouTube e TikTok, inclusive um destino só.

## 1. O que é

O processador da VM sobe o vídeo aprovado para a conta do TikTok **como rascunho** (escopo `video.upload`).
O TikTok avisa no app ("notificação na caixa de entrada"). Você abre, cola a legenda, marca o selo de IA e publica.
É um toque por post. Não precisa da auditoria do "Direct Post", que é a etapa que libera o post público automático.

## 2. O que a API exige

Fonte: developers.tiktok.com, páginas atualizadas em 26 e 30/11/2026. As páginas de criação de app, de token e de
revogação responderam 403, e o que vem delas está marcado como **não verificado**.

| Ponto | Regra |
|---|---|
| Início do envio | `POST https://open.tiktokapis.com/v2/post/publish/inbox/video/init/` com corpo `{ source_info: { source: "FILE_UPLOAD", video_size, chunk_size, total_chunk_count } }` e resposta `publish_id` + `upload_url` |
| **Legenda** | **Não tem campo.** O corpo só leva `source_info`, e a legenda é escrita no app. |
| Envio dos bytes | `PUT upload_url` em partes **sequenciais** de 5 a 64 MB. A última pode ter até 128 MB. Abaixo de 5 MB vai inteiro. `total_chunk_count = floor(tamanho / chunk_size)`. Cabeçalhos `Content-Type: video/mp4`, `Content-Length` e `Content-Range: bytes a-b/total`. A resposta é 206 enquanto falta parte e 201 no fim. |
| Validade | `upload_url` vale 1 h. |
| Situação | `POST /v2/post/publish/status/fetch/` com `{ publish_id }`. Os estados são `PROCESSING_UPLOAD` → `SEND_TO_USER_INBOX` (rascunho entregue) → `PUBLISH_COMPLETE` (você publicou) ou `FAILED` com `fail_reason`. |
| Limites | Início: 6/min por token. Situação: 30/min. **Até 5 rascunhos pendentes em 24 h** (erro `spam_risk_too_many_pending_share`). |
| Vídeo | MP4/MOV/WebM, H.264/H.265, **23 a 60 fps**, de 360 a 4096 px por lado, **até 10 min**, até 4 GB. Os Reels atuais (1080×1920, H.264, 30 fps) já servem. |
| OAuth | `https://www.tiktok.com/v2/auth/authorize/?client_key&scope&redirect_uri&state&response_type=code`. O redirect precisa ser **https**, fixo e sem parâmetros. |
| Tokens | Acesso dura **2 h**. Refresh dura **180 dias** e **muda a cada renovação**: é preciso gravar o novo, senão a conexão cai. |
| Endpoint de token | `POST https://open.tiktokapis.com/v2/oauth/token/` com `client_key`, `client_secret`, `code`, `grant_type`, `redirect_uri`. *Não verificado (403).* |
| App | Criar o app em developers.tiktok.com e adicionar **Login Kit** e **Content Posting API**. O app precisa estar "aprovado para o escopo `video.upload`". *Não verificado (403):* modo sandbox para testar com a própria conta, e a revisão do app pedir URL do site, termos de uso e política de privacidade. |

## 3. Como entra no sistema (espelhando o YouTube)

O YouTube já resolveu quase tudo: destino no item, OAuth com refresh cifrado no perfil, tarefa no processador com
trava, tentativas e alerta. O TikTok copia o mesmo formato com prefixo `tk`.

### Diferenças que mudam o desenho

1. **Não tem agendamento nativo.** O YouTube sobe antes e o próprio YouTube publica na hora. No TikTok, o rascunho
   sai **na hora de publicar**, quando o item fica `APROVADO`, `PUBLICANDO` ou `PUBLICADO`. A notificação serve de lembrete.
2. **Não tem legenda na API.** No mesmo instante, o WhatsApp (`avisar`) manda a legenda pronta para copiar e, se o
   item for "feito com IA", o lembrete de ligar o selo "Conteúdo gerado por IA".
3. **O refresh token muda a cada uso.** Só o processador renova. O painel nunca precisa de token do TikTok, porque
   não existe "apagar" no fluxo de rascunho. Cada renovação grava o novo refresh no perfil antes de usar o token.
4. **Não dá para desfazer.** O rascunho entregue fica na sua caixa do TikTok. Reagendar ou voltar para a fila *antes*
   da hora não exige nada, porque ainda não saiu. *Depois* da entrega, o painel só avisa: "o rascunho já está no seu TikTok".
5. **Não tem capa nem thumbnail na API.** A capa se escolhe no app. A capa da IA fica só no Instagram e no YouTube.

### Arquivos

| Arquivo | Mudança |
|---|---|
| `lib/tipos.ts` | `DESTINOS` ganha `'tiktok'`. Tipo `EstadoTiktok` = `pendente → enviando → processando → entregue`, mais `erro`. No item: `tkEstado`, `tkPublishId`, `tkTravaAte`, `tkTentativas`, `tkErro`. No perfil: `tkRefreshCifrado`, `tkRefreshVenceEm`, `tkUsuario`. |
| `lib/perfil.ts` | Valores padrão dos 3 campos do perfil. |
| **`lib/tiktok.ts`** (novo, ~150 linhas) | Por `fetch`, sem SDK, no molde de `lib/youtube.ts`: `urlAutorizacao`, `trocarCodigo`, `renovar` (devolve acesso + **novo** refresh + validade), `meuUsuario`, `planoDePartes(tamanho)` (função pura), `iniciarRascunho`, `enviarParte`, `situacao(publishId)`. Nada lança, e o token nunca aparece em mensagem de erro. |
| `lib/youtube.ts` | `validarDestinos`: o TikTok também só aceita vídeo, e a mensagem cita os três destinos. |
| **`lib/tiktokPainel.ts`** (novo) | Credenciais e URL de retorno. Cópia enxuta de `youtubePainel.ts`, sem token. |
| `app/(painel)/acoes.ts` | `conectarTiktok` (estado anti-CSRF em cookie) e `desconectarTiktok`. Exige o TikTok conectado ao agendar ou aprovar com ele nos destinos. Avisos de reagendar e cancelar quando já foi entregue. |
| **`app/(painel)/configuracoes/tiktok/page.tsx`** (novo) | Retorno do OAuth: confere o estado, troca o code, cifra o refresh e grava o `@usuario`. |
| `app/(painel)/configuracoes/page.tsx` | Aba "TikTok": conectado como `@x`, Conectar/Reconectar e link para o passo a passo. |
| **`app/(painel)/ajuda/tiktok/page.tsx`** (novo) | Tutorial em tela como o do YouTube: criar o app, adicionar os produtos, cadastrar o redirect, enviar para revisão, colar as chaves. |
| **`app/termos/page.tsx`**, **`app/privacidade/page.tsx`** (novos, públicos) | Só se a revisão do app pedir (ver §2). Duas páginas estáticas fora de `(painel)`, sem login. |
| `app/(painel)/ui.tsx` | `NOME_DESTINO.tiktok = 'TikTok (rascunho)'`. |
| `Casca.tsx`, `biblioteca/AgendarPost.tsx`, `ideias/Ideias.tsx`, `ideias/page.tsx`, `layout.tsx` | "Publicar em" com 3 caixas (Instagram, YouTube, TikTok) em todos os formulários de vídeo, qualquer combinação, cada uma desativada sem conexão. Hoje o tema só tem "também no YouTube" (`Ideias.tsx:187`), e isso passa a ser as 3 caixas. No agendador, confere ≤ 10 min para o TikTok. |
| `aprovacoes/Aprovacoes.tsx` | Chip "+ TikTok" e a situação do envio (entregue, erro). |
| `lib/aprovacao.ts` | Ao aprovar com TikTok nos destinos: `tkEstado: 'pendente'`. `voltarParaFila` limpa o estado se ainda não foi entregue. `reagendarItem` mantém o estado. |
| `lib/dados.ts` | Item agendado com TikTok nasce `tkEstado: 'pendente'`. "Tentar de novo" também vale para erro do TikTok. `cancelarAgendado` bloqueia durante `enviando`. |
| **`processador/tarefas/tiktok.ts`** (novo, ~120 linhas) | Roda 1 vez por minuto. Pega 1 item `pendente` (ou `enviando` com a trava vencida) cuja hora já chegou e trava. Renova o token e grava o refresh novo. Inicia, envia as partes, consulta até `SEND_TO_USER_INBOX` e manda a legenda no WhatsApp. O limite de 5 pendentes não conta como falha: fica pendente e alerta uma vez. São 3 falhas até `erro` + alerta. Para não repetir rascunho: se já existe `tkPublishId`, consulta a situação antes de começar outro. |
| `processador/index.ts` | `tiktok: { intervalo: MIN, rodar: tiktok }`. |
| `processador/tarefas/token.ts` | Renova o refresh do TikTok quando faltar menos de 30 dias, porque um perfil sem post por 6 meses perderia a conexão. Alerta se falhar. |
| `processador/tarefas/publicar.ts` | `fecharSoYoutube` → `fecharSemInstagram`: o item sem Instagram vira PUBLICADO quando todos os destinos estão entregues (YouTube `enviado` e TikTok `entregue`). |
| `.env.local.example`, `infra/scripts/deploy-processador.sh` | `TIKTOK_CLIENT_KEY` e `TIKTOK_CLIENT_SECRET`, no painel e no processador. |
| **`scripts/tiktok.test.mjs`** (novo) | `planoDePartes` (< 5 MB, 5 a 64 MB, > 64 MB e o exemplo oficial de 50.000.123 bytes), URL de autorização, leitura da situação, troca do refresh com `fetch` simulado, regra de "hora chegou" e `validarDestinos` com TikTok. Ajusta o teste do YouTube que hoje espera `tiktok` descartado (`scripts/youtube.test.mjs:9`). |

**Fica igual:** o Worker da Cloudflare, porque o envio sai da VM e a situação é consultada por polling, sem webhook. Também
ficam iguais os prompts da Gemini (a legenda do Instagram serve), os índices e as regras do Firestore (consulta por um campo só) e o R2.

### Não entra (fica para depois)

- Métricas do TikTok. Precisariam do escopo `video.list`, de outra revisão e de um vínculo com o `publish_id`.
- Prompt específico de TikTok para item só TikTok. Usa o do Instagram.
- Saber se você publicou o rascunho (`PUBLISH_COMPLETE`): decidido não acompanhar.
- Post de foto (carrossel) no TikTok.
- Post direto sem toque, que é a opção 2 do levantamento anterior e exige a auditoria.

## 4. Custo e esforço

- **Dinheiro: zero.** A API é grátis, não chama a Gemini e o R2 não muda.
- **Código:** ~1 dia. São 6 arquivos novos e ~15 ajustes pequenos, mais os testes.
- **Você:** ~30 min para criar o app no TikTok for Developers, mais a espera da revisão do app (prazo desconhecido;
  enquanto isso o sandbox, se existir para esse fluxo, permite testar com a sua conta).
- **Deploys** (cada um com seu OK): variáveis na Vercel, `deploy-processador.sh --env` e `git push`, para o painel subir.
- **Teste real:** sobe 1 vídeo já existente no R2 para o seu rascunho. Não custa nada, mas aparece na sua conta do TikTok.

## 5. Riscos

1. **Revisão do app** (*não verificado*): o TikTok pode exigir site, termos e privacidade públicos e recusar um app
   de uso pessoal. Sem aprovação, só o sandbox funciona, se existir.
2. **Callback só em https**: `http://localhost:3001` não funciona. O teste local do botão "Conectar" precisa de produção
   ou de um túnel.
3. **Refresh rotativo**: se gravar o novo refresh falhar logo depois da renovação, a conexão cai e é preciso reconectar.
   Por isso a gravação vem antes de qualquer uso do token.
4. **Limite de 5 pendentes em 24 h**: se você não abrir os rascunhos, os seguintes ficam presos. O alerta pelo WhatsApp avisa.
