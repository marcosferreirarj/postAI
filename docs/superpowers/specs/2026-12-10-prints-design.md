# Prints do sistema nos posts — desenho

Data: 10/12/2026. Aprovado pelo usuário ("implemente").

## Por quê

O postAI faz marketing de um sistema. Post sobre "fechar o caixa" fica mais forte mostrando a tela real do PDV.
O dono cadastra capturas de tela com um rótulo ("PDV", "Relatórios") e a geração usa o print certo quando o
assunto fala daquela tela; na hora de gerar ele também pode marcar os prints na mão.

## Abordagens consideradas

1. **Print real em moldura (FFmpeg)** — tela fiel, custo de IA zero; mais trabalho no FFmpeg.
2. **Print como referência da IA** — integrado à cena, mas a IA redesenha a tela (textos e números inventados).
3. **Os dois** — escolhido pelo usuário: lâminas e cenas com o print real; a capa da IA recebe o print como referência.

## Desenho

- **Galeria**: aba "Prints do sistema" em Configurações. Cada print: JPEG (o navegador converte, até 1920 px de largura)
  em `prints/<uuid>.jpg` no R2 (PUT com Bearer pela Server Action, como a logo), documento em `prints`
  `{ rotulo, descricao, chave, largura, altura, criadoEm }`. Excluir apaga o documento e o arquivo. Entra no backup diário.
- **Escolha**: "Gerar agora" e o formulário de tema ganham a lista de prints para marcar (`prints: string[]` no tema e
  no item; o item herda do tema). Marcados = obrigatórios e os únicos oferecidos. Nenhum marcado = o roteiro recebe a
  galeria inteira (rótulo + descrição) e escolhe até 3, só se o assunto falar daquela tela. Sem chamada extra: os campos
  entram no JSON do roteiro, com `enum` dos ids válidos.
- **Carrossel**: o roteiro devolve `printsTopicos` (um id ou '' por lâmina). Lâmina com print: texto em cima
  (menor), print emoldurado embaixo, contador e logo como hoje.
- **Reel híbrido**: o roteiro devolve `telas: [{ print, trecho }]` (trecho = palavras exatas da narração onde a tela
  aparece). Na montagem, o trecho é achado nas palavras do whisper; a cena que contém esse instante troca o quadro do
  Omni pelo print emoldurado em 1080x1920 (mesmo Ken Burns). Trecho não achado → próxima cena livre.
- **Capa (imagem e carrossel)**: o primeiro print usado vai como referência para o Gemini, depois da logo, com o prompt
  dizendo qual anexo é qual e pedindo a tela num notebook/celular da cena.
- **Moldura**: deitado (largura > altura) = notebook (borda escura + base); em pé = celular (borda escura grossa).

## Fora

- Reel só Omni (sem cenas paradas). Editar rótulo de um print (exclui e cadastra de novo). Rubrica não avalia prints.

## Custo

Zero a mais de chamadas. Uma referência a mais na capa: fração de centavo.
