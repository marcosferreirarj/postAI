# Marca nas Configurações — desenho curto (aprovado em 10/12/2026)

## Por quê
Toda imagem, lâmina e Reel gerado deve sair com a identidade do negócio: logo, cores e contexto do que se vende.

## O que entra
- Cartão "Marca" em `/configuracoes`: upload da logo (PNG/JPG/WebP, até 1 MB, prévia), 3 cores
  (principal, texto, destaque), "Sobre o negócio" (até 2.000 caracteres) e caixas de onde a logo aparece:
  capa/imagem, lâminas, Reel inteiro, tela final do Reel, IA desenha a logo na cena da capa (todas marcadas por padrão).
- Logo no R2 em `marca/logo.png`, enviada pelo painel ao Worker (`PUT /arquivos`, Bearer).
- "Sobre o negócio" e as cores entram em roteiro, rubrica, imagem e vídeo (Omni).
- Capa: logo como imagem de referência ao Gemini (se marcado); carimbo FFmpeg (se marcado).
- Lâminas: fundo = principal, texto = cor de texto, logo no canto inferior esquerdo.
- Reel: destaque da legenda = cor de destaque; logo ~70% de opacidade no canto superior o vídeo todo (se marcado);
  tela final de 1,5 s com a logo sobre a cor principal (se marcado).

## Abordagens consideradas
- Carimbo FFmpeg (exato, custo zero) **e** IA com a logo como referência (integra na cena, risco de deformar) —
  **escolhido "os dois"**, cada peça ligável na tela.
- Só IA: descartado (deforma a logo, Omni não aceita bem).
- Só guardar: descartado (sem efeito nos posts).

## Não-objetivos
- Escolher posição, tamanho ou opacidade da logo na tela (fixos: ~14% da largura).
- Logo no prompt do Omni (o carimbo resolve).

## Calls do construtor
- `coresDaPaleta` sai; sem cores cadastradas valem #111111, #FFFFFF, #FFFF00 (como hoje).
- "Paleta e estilo visual" continua, só para estilo.

## Custo
~R$ 0,012 a mais por item. Teste real aprovado: remontar itens 2 e 3 + 1 carrossel e 1 Reel novos (~R$ 2,99).
