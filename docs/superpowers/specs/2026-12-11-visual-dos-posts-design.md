# Visual dos posts: fim da lâmina preta

11/12/2026. **Estado: aprovado pelo dono em 11/12/2026.**

Decisões do dono: alternar os visuais A (foto cheia) e B (cartão); uma foto da IA por lâmina; as cores da marca e o
"Sobre o negócio" ele mesmo preenche no painel.

## Por que os posts estão fracos

1. Só a capa tem foto. As lâminas são texto sobre `corPrincipal` (`processador/ffmpeg.ts` `argsLamina`), ainda no preto padrão.
2. A capa e o post de imagem única saem sem título: nada diz por que parar ou arrastar.
3. Cada lâmina é uma frase só, sem título, destaque ou apoio.
4. A logo sai duas vezes na capa: a IA desenha uma na cena (`iaCapa`) e o FFmpeg carimba outra (`capa`).

Carrossel é o formato certo: cerca de 9 vezes os salvamentos da imagem única (Metricool 2026,
https://metricool.com/press-release-instagram-study-2026/). O conserto é no visual.

## Objetivo

Toda lâmina tem foto e título legível no celular, e a capa diz em uma frase por que arrastar.

Não entra agora: nota da IA para o visual pronto; "visual" como variável em Experimentos (o visual fica gravado no item,
então dá para comparar depois); refazer os carrosséis 2 e 6; mudanças nos Reels.

## Caminhos considerados

| Caminho | Prós e contras | Escolha |
|---|---|---|
| FFmpeg + legenda ASS (já usada nos Reels) | Sem dependência nova; o ASS colore uma palavra no meio da frase, o que o `drawtext` não faz | **Sim**, sem instalar nada pesado na VM |
| HTML + Chromium no container | Layout mais livre; imagem Docker e memória bem maiores numa VM dividida com o cotemais | Não |
| A IA desenha a lâmina com o texto dentro | Visual mais solto; erra acento e palavra, e cada correção custa outra imagem | Não |

## Desenho

### 1. Roteiro (`processador/prompts.ts`, `lib/tipos.ts`)

- Imagem e carrossel devolvem `capa: { titulo (até 45 caracteres), destaque }`. `destaque` é um trecho do título.
- Carrossel devolve `laminas`: 4 itens `{ titulo (até 40), destaque, apoio (até 90), foto }`, no lugar de `topicos`.
  `foto` é a descrição em inglês da cena daquela lâmina, sem texto, no mesmo estilo e luz da capa.
- Cada lâmina é um ponto. Se o título da capa tiver número, ele bate com os 4 pontos.
- O estilo de gancho do perfil ou do experimento vale também para o título da capa.
- A rubrica passa a ler o título da capa, os títulos e os apoios.
- Item que já estava gerando com `topicos` na hora do deploy termina usando cada tópico como título.

### 2. Alternância A e B

- `item.visual: 'cheia' | 'cartao'`, definido no roteiro do carrossel: o contrário do último, guardado em `sistema/visual`.
- O item mantém o visual ao repetir uma etapa e ao refazer.
- A capa e a imagem única são sempre foto cheia.

### 3. Fotos das lâminas (`processador/tarefas/pipeline.ts`, `gemini.ts`)

- A etapa `laminas` gera uma foto 4:5 em 1K por lâmina, grava em `imagens/<id>/foto-N.jpg` e anota em `item.fotos` logo
  depois de cada uma. Se a etapa falhar no meio, a repetição gera só as que faltam e não paga de novo.
- Refazer começa com fotos novas.
- Lâmina com print do sistema continua com o print emoldurado sobre a cor da marca e não gera foto.
- Modo econômico: as fotos vão no mesmo lote noturno da capa. A que não voltar é gerada no modo normal.

### 4. Montagem (`processador/ffmpeg.ts`, `processador/Dockerfile`)

- **Foto cheia:** foto na lâmina toda, degradê na cor principal escurecida, título branco e apoio embaixo.
- **Cartão:** foto nos 54% de cima, bloco na cor principal embaixo, texto em `corTexto`.
- O trecho `destaque` sai em `corDestaque`. Se o contraste com o fundo for menor que 3:1, sai na cor do título.
- Número da lâmina no canto superior esquerdo. "Arraste →" na capa do carrossel.
- Título maior que o previsto diminui a fonte em degraus; nunca corta nem sai da lâmina.
- O Dockerfile ganha a fonte Inter Display Medium, para o apoio.

### 5. Logo

- Continua com 18% da largura (pedido do dono em 10/12/2026), mas vai para o canto superior direito, porque o texto ocupa embaixo.
- Com "carimbo na capa" ligado, a IA não recebe a logo para desenhar na cena do post. A capa dos Reels não muda.
- A prévia em Configurações mostra a posição nova.

### 6. Custo (`lib/orcamento.ts` e telas)

| | Hoje | Novo |
|---|---|---|
| Carrossel, custo real esperado | R$ 0,35 | cerca de R$ 1,15 (4 × R$ 0,2009 a mais) |
| Carrossel no modo econômico | a capa pela metade | capa e fotos pela metade: cerca de R$ 0,60 |
| Carrossel, reserva no orçamento | R$ 0,72 | R$ 1,52 |
| Imagem única | sem mudança | sem mudança |

Agendas, Calendário e Início estimam hoje todo post pelo preço da imagem única; passam a usar o do carrossel, o mais caro.

## Testes

- `npm test`: schema e prompt; alternância; item antigo com `topicos`; argumentos do FFmpeg nos dois visuais, com e sem
  print e logo; contraste; degraus da fonte; retomada sem pagar foto duas vezes; lote com fotos faltando; estimativas.
- Montagem no FFmpeg 5.1 da VM com fotos que já existem (R$ 0), para conferir o degradê, os acentos e o título mais longo.
- **Pergunto antes:** deploy do processador na VM e teste real com 1 carrossel A e 1 B (cerca de R$ 2,30).
