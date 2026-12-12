# Rebranding KinaMidia → postAI (2026-12-11)

Fontes: `postAI/` (manual e tokens), `logo/` (logotipos) e `postai-marca.zip` (ícones para Next.js, com o `favicon.ico` oficial).

## Intenção

O painel passa a se chamar **postAI** e a seguir o manual da marca, sem perder nenhuma função e sem parar nada do que já roda.

## Decisões do usuário (11/12/2026)

1. Profundidade: marca + ajuste das telas ao manual. A disposição das telas fica igual.
2. Endereço: troca só o endereço público. Nomes internos ficam.
3. Auditoria do YouTube: ainda não enviada, então privacidade, termos e ficha já saem como postAI.
4. Ícones: os oficiais do `postai-marca.zip`.

## O que muda

| Parte | Mudança |
|---|---|
| Ícones | `app/{favicon.ico,icon.svg,apple-icon.png,opengraph-image.png}` e `public/icon-*.png` trocados pelos oficiais |
| Logo no painel e no login | `Logo` em `app/(painel)/ui.tsx` vira a versão horizontal com ícone, a partir do SVG oficial. O nome usa `currentColor` para ficar tinta no claro e branco no escuro. Mínimo de 120 px de largura |
| Nome nas telas | "KinaMidia" → "postAI" em `app/`, no manifesto, nos metadados, na privacidade e nos termos |
| Nome fora das telas | Cabeçalho e rodapé dos e-mails, remetente padrão da Resend (Worker e processador) e alerta do WhatsApp |
| Tutoriais | Nome sugerido para os apps da Meta, do TikTok e do Google passa a ser `postAI`; ficha da auditoria em inglês também |
| Tokens | `globals.css` continua com os nomes curtos atuais, já com os valores do manual. Entram `--blue` e `--violet` para as cores fixas. Hex soltos em `.tsx` viram token, inclusive `--warn` e `--er`, que não existem hoje |
| Manual de interface | Chips, filtros e badges em pílula; algarismos tabulares em números; alvos de toque de 44 px até 900 px de largura; itens do menu com raio de 10 px |
| Emojis | Saem de `alerta.ts`, `tiktok.ts` e `ajuda/partes.tsx` (✓ vira ícone) |
| Endereço | Constantes com `kinamidia.vercel.app` passam ao endereço novo |
| Documentos | README, título do CLAUDE.md e SPRINT |

## O que não muda

- Firebase `kinamidia1`, Worker `kinamidia-worker`, container, bucket, instância da Evolution. (Em 12/12/2026 a variável `KINAMIDIA_CHAVE_CRIPTO` passou a `POSTAI_CHAVE_CRIPTO`, e o `user-agent` do processador e o cookie do tema passaram a `postai-*`.)
- Valores em R$, por decisão anterior. O manual mostra US$.
- Cores dos posts gerados: seguem o kit de cada cliente, não a marca do painel.
- Alterações ainda sem commit do "visual dos posts": o rebranding é feito por cima, sem desfazer nada.

## Abordagens

1. **Manter os nomes curtos dos tokens e ajustar os valores (escolhida).** 228 usos em 29 arquivos ficam como estão.
2. Importar `postAI/tokens.css`. Descartada: `--radius-*` e `--font-sans` sobrescrevem os do Tailwind 4, `.small` colide com a classe do painel, e o tema escuro automático (sem cookie) deixaria de funcionar.
3. Renomear todos os usos para os nomes do manual. Descartada: diff grande, mesmo resultado na tela e conflito com o trabalho sem commit.

## Endereço: ordem da troca

O endereço antigo continua ligado ao mesmo projeto da Vercel; assim, nada cai durante a troca.

1. Adicionar o endereço novo ao projeto da Vercel (pede OK).
2. Adicionar o endereço novo aos domínios autorizados do Firebase Auth (pede OK).
3. **Você:** incluir os novos endereços de retorno no Google (`/configuracoes/youtube`) e no TikTok (`/configuracoes/tiktok`), sem apagar os antigos, e mudar o nome do app na tela de consentimento.
4. Deploy do painel (**você**), do processador e do Worker (pedem OK).
5. Gerar de novo o kit da auditoria (`npm run kit:youtube`).

O código já monta o endereço de retorno a partir do host acessado, então os dois endereços funcionam ao mesmo tempo.

## Verificação

- `npm test`, `npm run typecheck`, `npm run build`.
- Teste novo: o e-mail sai com "postAI" e sem "KinaMidia".
- Busca por "KinaMidia" em `app`, `lib`, `processador` e `infra` sem resultado visível ao usuário.
- Capturas de todas as telas nos temas claro e escuro, em 1280 px e 390 px, pelo `scripts/painel-local.mjs`.

## Riscos

- "postAI" já é usado por terceiros: `postai.vercel.app`, `postai-app.vercel.app` e `postaiapp.vercel.app` estão ocupados. Não foi feita busca de marca no INPI.
- Ícone do app instalado no celular só atualiza depois de reinstalar.
