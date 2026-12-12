# Chaves de integração cadastradas no painel — design curto

Data: 11/12/2026. Tamanho: mudança pequena.

## Por quê

Ligar o YouTube exigiu criar o cliente OAuth e depois copiar as chaves para três lugares (`.env.local`, Vercel,
VM) e ainda fazer deploy. Para a próxima vez, e pensando em vender o produto, as chaves devem ser cadastradas numa
tela do painel e passar a valer no painel e no processador sem deploy.

## Escopo

- Entram: `YOUTUBE_CLIENT_ID`/`YOUTUBE_CLIENT_SECRET`, `TIKTOK_CLIENT_KEY`/`TIKTOK_CLIENT_SECRET`, `GEMINI_API_KEY`.
- Ficam fora (não podem morar no Firestore, porque são elas que dão acesso a ele ou o decifram): Firebase,
  `POSTAI_CHAVE_CRIPTO`, segredos do Worker. Evolution fica fora por decisão (não mexer no WhatsApp, que já roda).
- Não é objetivo: vários clientes/inquilinos. Para vender, o modelo esperado é um único cliente OAuth do dono,
  auditado uma vez; cada cliente final só clica "Conectar".

## Abordagens

1. **`config/chaves` separado (escolhida).** Documento próprio; segredos cifrados com `POSTAI_CHAVE_CRIPTO`.
2. Campos em `config/perfil`: menos código, mas os segredos cifrados circulariam com o perfil por todo o painel.
3. Painel enviando para Vercel (API) e VM (SSH): descartada; guardaria token da Vercel e SSH no painel e ainda
   exigiria deploy a cada troca.

## Design

- **Dados:** `config/chaves` = `{ youtubeId, youtubeSegredoCifrado, tiktokChave, tiktokSegredoCifrado,
  geminiCifrado, atualizadoEm }`. Os IDs públicos (YouTube client ID, TikTok client key) ficam em claro.
- **Leitura:** uma função por lado (painel em `lib/`, processador em `processador/`) devolve as credenciais na ordem
  Firestore → variável de ambiente. Todo `process.env.YOUTUBE_*`/`TIKTOK_*` e `amb('YOUTUBE_*'|'TIKTOK_*')` e a
  chave do Gemini passam por ela. No processador, cache em memória de 60 s (o Gemini é chamado várias vezes por item).
- **Tela:** aba "Chaves" em Configurações. Um formulário por integração. Os segredos nunca voltam para a tela: ela
  mostra "instalada (Firestore|ambiente), termina em …XXXX" ou "não instalada". Campo vazio = mantém o valor atual.
- **Validação ao salvar (de graça):** Gemini → `GET /v1beta/models`; Google → troca de token com code falso
  (`invalid_client` = errado, `invalid_grant` = certo); TikTok → só formato (o endpoint não foi verificado).
  Chave recusada não é gravada.
- **Troca do cliente do YouTube/TikTok com canal já conectado:** a mensagem de sucesso avisa para reconectar
  (o refresh token pertence ao cliente antigo).
- **Ajuda:** o passo "Instalar as chaves no servidor" de `/ajuda/youtube` (e o equivalente do TikTok) passa a
  apontar para a aba Chaves; os comandos de ambiente viram nota de reserva.
- **Testes (`node:test`):** ordem Firestore → ambiente, máscara "termina em", classificação da resposta do Google.

## Calls do Claude (corrija se quiser diferente)

Cache de 60 s na VM; IDs públicos em claro; campo vazio mantém o valor; TikTok sem teste online; sem botão
"remover" (para voltar ao ambiente, basta apagar o documento).
