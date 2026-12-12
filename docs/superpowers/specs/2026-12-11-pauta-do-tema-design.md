# Pauta do tema, histórico e fila geral — design

## Por quê

Hoje um tema é só um nome, um briefing e uma prioridade. A cada vaga, o roteiro recebe o tema e o briefing e mais nada
(`processador/prompts.ts`, `promptRoteiro`). A IA não sabe o que já saiu e pode repetir o mesmo assunto. O dono também
não tem onde ver o que um tema já produziu nem o que vem a seguir. As ideias da IA ficam soltas e sem ordem
(`gerarIdeias` em `app/(painel)/acoes.ts`).

Objetivo: cada tema tem uma **pauta em ordem**, gerada pela IA quando o dono pede. A agenda segue essa pauta, o que já
foi feito não é sugerido de novo, e duas telas mostram o que vai sair e o que já saiu: uma por tema e uma geral.

## Objetivos

1. **Pauta por tema:** uma lista em ordem de ideias `{ titulo, descricao }`, guardada no documento do tema.
2. **Gerar pauta com IA:** um botão no tema ("Gerar pauta" ou "Gerar mais 10 ideias") e uma caixa "Gerar pauta com IA"
   no formulário de novo tema, marcada por padrão e mostrando o custo. São 10 ideias por vez, a ≈ R$ 0,08 por geração,
   passando por `reservar()`, como já faz `gerarIdeias`. O prompt recebe o tema, o briefing, o kit da marca, os títulos
   do que já saiu no tema e a pauta atual, com a ordem de não repetir nada disso. Todas as ideias saem no
   `formatoPadrao` do tema, o que deixa o custo previsível e mantém os prints do tema valendo. As novas ideias entram **no fim** da pauta.
3. **A agenda consome a pauta:** o despacho escolhe o tema pela regra de hoje (prioridade; no empate, o usado há mais
   tempo) e, **na mesma transação** que já atualiza `usadoEm`, tira a primeira ideia da pauta. O item usa o título da
   ideia e o `formatoPadrao` do tema, e a descrição entra no briefing. Com a pauta vazia, o tema continua no sorteio no modo livre
   (como hoje) e o dono recebe pelo WhatsApp (`alertar`) o aviso "a pauta do tema X acabou". O aviso sai só na
   transição, quando a última ideia sai da pauta (pelo despacho ou pelo painel). Tema que nunca teve pauta não avisa,
   para o deploy não disparar uma rajada de mensagens.
4. **"Gerar agora":** com um tema escolhido, o modal abre com a próxima ideia da pauta já selecionada. O dono pode
   trocar por outra ideia do tema ou pelo assunto livre. O formato escolhido no modal continua valendo, porque a ideia
   é só o assunto. Com "A IA escolhe pelos temas e prioridade", o tema sorteado também usa a próxima ideia, como na
   agenda, e o aviso de sucesso diz qual tema e qual ideia saíram. O botão "Gerar" da lista de temas usa a próxima
   ideia. A ideia usada sai da pauta na mesma transação que cria o item.
5. **Sem repetição no roteiro:** `promptRoteiro` ganha um bloco "Já publicado neste tema, não repita o assunto nem o
   ângulo", com os **20 itens mais recentes** do mesmo `temaId`. Ficam de fora o próprio item e os que estão em `ERRO`.
   Cada linha leva o título da ideia, ou o começo da legenda, e até 200 caracteres do roteiro.
6. **Fila do tema** (uma tela por tema): em cima, "Próximas": a pauta em ordem, com ↑ ↓ para reordenar, × para
   descartar e "Gerar mais 10 ideias". Embaixo, "Já saiu": os itens do tema, do mais novo para o mais velho, com
   código, título, formato, status e data (publicação ou criação), cada um com link para `/aprovacoes?item=N`.
7. **Fila geral** (uma tela): "Próximos 7 dias", com as vagas das agendas ativas e, para cada vaga, o tema e a ideia
   previstos, simulando a regra do despacho com a pauta de cada tema. Pula as vagas que já viraram item
   (`despachos/{chave}`) e as filas pausadas. Embaixo, "Já saiu": os itens recentes de todos os
   temas, com o nome do tema.
8. **Ideias soltas:** a tela de Ideias continua igual e ganha "Pôr na pauta de…", que escolhe um tema da mesma fila do
   formato. A ideia entra no fim da pauta e sai da coleção `ideias`.

## Fora do escopo

- Editar o texto de uma ideia da pauta ou escrever ideias à mão. Para isso existem a pauta da IA, as ideias soltas e o
  assunto livre do "Gerar agora".
- Repor a pauta automaticamente. Isso gastaria dinheiro sem perguntar, e o projeto proíbe.
- Arrastar para reordenar. As setas funcionam no celular e no teclado.
- Mudar a regra de escolha do tema entre temas.

## O que não pode acontecer

- Duas vagas ou dois cliques pegarem a mesma ideia.
- Uma ideia sumir sem virar item. Por exemplo, a transação falha depois de a ideia já ter saído da pauta.
- Gastar com o Gemini sem o clique do dono.
- Precisar de índice novo no Firebase. Se precisar, é deploy, e o deploy pede autorização.

## Restrições

- Stack e regras do `CLAUDE.md`: a IA e a escrita no Firestore rodam no processador da VM ou em Server Actions; nada
  roda em segundo plano na Vercel.
- As leituras por tema (`itens` com `where('temaId', '==', id)`) usam só igualdade e ordenam em memória, então não
  precisam de índice composto. Vale `shortcut:` com o limite: aguenta enquanto o tema tiver menos de alguns milhares
  de itens; acima disso, criar o índice `temaId + criadoEm`.
- Testes com `node:test` em `scripts/*.test.mjs`.

## Abordagens consideradas

| Abordagem | Contras |
|---|---|
| **Lista `pauta` dentro do documento do tema (escolhida)** | Limite de 1 MiB por documento, longe de ser atingido com algumas centenas de ideias. |
| Reusar a coleção `ideias` com `temaId` e `ordem` | Uma consulta a mais na transação do despacho, reordenar regrava vários documentos, e precisa de índice composto. |
| Subcoleção `temas/{id}/pauta` | Os mesmos contras da anterior, e o backup teria de ler subcoleções. |

Escolhida pelo dono porque o despacho já lê e atualiza o tema numa transação: tirar a primeira ideia entra nela sem
custo, e reordenar é regravar uma lista.

## Decisões do dono

- "Fila" quer dizer a pauta em ordem, mais o que já saiu, por tema e no geral.
- Pauta vazia: o tema segue no modo livre, com o histórico no prompt, e o dono recebe um aviso pelo WhatsApp.
- Histórico no roteiro: os 20 itens mais recentes do tema.
- Vale para post e para vídeo.
- Formato: sempre o `formatoPadrao` do tema, tanto nas ideias quanto nos itens.
- O sorteio do "Gerar agora" (sem tema escolhido) também usa a pauta.
- A IA gera a pauta pelo botão no tema, 10 ideias por vez.
- "Gerar agora": vem a próxima ideia da pauta, e o dono pode trocar.
- As ideias soltas continuam e ganham "Pôr na pauta".

## Escolhas do design (corrigíveis)

- A ideia sai da pauta quando o item é criado. Se o item der erro ou for para refazer, ela não volta.
- Setas ↑ ↓ para reordenar.
- A fila geral mostra 7 dias.
- O item guarda o título da ideia, para o histórico e para a regra de não repetir.
- O aviso de pauta vazia sai só na transição e nunca para tema que não tinha pauta.
- O "Desfazer" do `excluirTema` recria o tema com o **mesmo id** e com a pauta, para não perder o histórico, que é
  ligado pelo `temaId`.
- A fila geral pula as vagas já despachadas e as filas pausadas.

## Para o implementador

- Os nomes dos campos e das ações, a rota das telas novas (sugestão: `/ideias/[temaId]` e uma aba ou rota "Fila" dentro
  de Ideias e temas, sem item novo no menu) e onde fica a função pura de previsão da fila geral (sugestão:
  `lib/agenda.ts`, ao lado de `vagasDoDia`, com teste).
- `ideiaParaTema` cria um tema com a pauta vazia, e isso continua igual.
- Atualizar `docs/SPRINT.md` com uma seção nova e as evidências.
