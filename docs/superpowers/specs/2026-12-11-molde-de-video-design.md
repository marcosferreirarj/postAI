# Molde de vídeo: Reels com o mesmo formato

11/12/2026. Decisões do dono: tudo (roteiro + visual + formato + selo da série + capa fixa); personagem/cenário da casa
gerado pela IA uma vez; 1 Reel híbrido de teste depois de pronto (≈ R$ 2,93).

## Por que hoje cada Reel sai de um jeito

O que o FFmpeg monta já é fixo: legenda, logo, tela final, voz, 30 fps, duração alvo. Variam:

1. **Visual.** A IA escreve um `promptVideo` novo por item (`processador/prompts.ts`, `reel()`): personagem, cenário, luz
   e câmera mudam de um vídeo para outro. Nenhuma imagem de referência vai ao Omni. `paleta` é texto livre e pode estar vazio.
2. **Roteiro.** Só "frases curtas; a primeira prende". Sem batidas fixas, sem frase de fechamento, sem nome de série.
3. **Formato e capa.** `reel_hibrido` (6 s de clipe + quadros com Ken Burns) e `reel_omni` (15 s de clipe) têm cara
   diferente, e as ideias escolhem entre os dois. A capa é da IA (`capaIa`) ou o primeiro quadro.

## Fontes

- Omni 1.2 Flash aceita até 6 imagens de referência por pedido (até 3 por personagem, até 2 personagens), como partes
  `{"type":"image","data":<base64>,"mime_type":...}` antes do texto; o papel de cada imagem vai no prompt, em linguagem
  natural. Sem `seed`. Pessoas reais reconhecíveis são recusadas. A página não diz o custo da imagem de entrada.
  https://aistudio.google.com/docs/omni
- Série com o formato travado e só o assunto mudando, numerada; gancho nos 1–2 primeiros segundos; uma variável por vez.
  https://www.podcastvideos.com/instagram-reels-2026-repeatable-formats/ · https://blog.hootsuite.com/instagram-reels/

## Desenho

### 1. Perfil: o molde (`lib/tipos.ts` `Perfil`, `lib/perfil.ts`)

- `estiloVideo` (≤ 500): personagem, cenário, luz e câmera da casa. Vai em todo pedido ao Omni.
- `assinatura` (≤ 120): frase fixa que fecha toda narração.
- `referencias: Arquivo[]` (até 3, `marca/ref-{0..2}.jpg` no R2) e `refsEstado`: `'' | 'pendente' | 'gerando' | 'revisar' | 'aprovada' | 'erro'`.
  Só referência `aprovada` vai ao Omni.

### 2. Roteiro em batidas fixas (`processador/prompts.ts`)

- `reel()`: narração = gancho (1 frase) → 3 pontos (1 frase cada) → fechamento que termina com a `assinatura`, palavra por
  palavra. Com A/B o gancho fica nas versões, como hoje.
- Com `estiloVideo`: o `promptVideo` descreve só a ação e as tomadas, nunca a aparência do personagem ou do lugar.
- Rubrica: critério "segue as batidas e termina com a assinatura".
- `garantirAssinatura(roteiro, assinatura)` (puro, `lib/roteiro.ts`): se a IA esquecer, acrescenta. O laço do TTS
  já reescreve se estourar a duração.

### 3. Omni com referências (`gemini.ts`, `tarefas/video.ts`)

- `omniIniciar(prompt, s, refs)`: com refs, `input` vira a lista `[imagens..., {type:'text', text}]`; sem refs, igual hoje.
- `promptOmni`: `estiloVideo` + "as imagens anexadas são o personagem e o cenário fixos da marca: mesma pessoa, roupa,
  lugar e luz".

### 4. Gerar as referências (tarefa nova `referencias`, a cada 2 min, 1 leitura)

`refsEstado === 'pendente'` → Nano Banana 9:16: retrato do personagem; depois personagem de corpo inteiro no cenário e o
cenário vazio, as duas com a 1ª como referência → R2 → `revisar`. Custo ≈ R$ 0,30–0,60, com aviso no botão.
Painel, Configurações › "Molde do vídeo": campos `estiloVideo` e `assinatura`, botão "Gerar referências", prévias,
Aprovar / Gerar de novo / Remover.

### 5. Selo da série (`Tema.serie`, `Tema.serieEp`; `processador/ffmpeg.ts` `argsReel`)

- Tema com `serie` (ex.: "Dica rápida"): na 1ª execução do `render`, uma transação soma 1 em `serieEp` e grava
  `item.selo = "Dica rápida #12"`. Se o item já tem selo, ele é mantido (repetição e renarração não renumeram).
- Selo no canto superior esquerdo (y = 260, ao lado da logo), caixa na `corPrincipal` e texto na `corTexto`, de 0 a 3 s.

### 6. Capa sempre no mesmo modelo (`lib/pipeline.ts`, `tarefas/video.ts` `capa`, `ffmpeg.ts` `capaJpeg`)

- A etapa `capa` roda em todo Reel gerado (menos na renarração). Sem `capaIa`: quadro do clipe de abertura +
  `capaJpeg`, de graça. Com `capaIa`: como hoje.
- `capaJpeg` escreve o selo acima da faixa do título.

### 7. Um formato padrão

`reel_hibrido` é o padrão das ideias e da pauta; `reel_omni` só quando o dono escolhe no tema ou no "Gerar agora".

## Fora (por ora)

Trilha sonora fixa (o plano prevê `trilhas/` no R2; não existe no código); thumbnail do YouTube com a capa fixa (hoje
só com `capaIa`); referências nos posts de imagem.

## Testes

`garantirAssinatura`; schema/prompt do roteiro com batidas e assinatura; corpo do `omniIniciar` com e sem refs;
`argsReel` com selo (drawtext entre 0 e 3 s); `proximaEtapa` passa a incluir `capa` em todo Reel menos na renarração;
`validarConfiguracoes` com os campos novos; número do selo não muda na repetição.

## Arquivos

`lib/tipos.ts`, `lib/perfil.ts`, `lib/roteiro.ts`, `lib/pipeline.ts`, `processador/prompts.ts`, `processador/gemini.ts`,
`processador/ffmpeg.ts`, `processador/tarefas/video.ts`, `processador/capa.ts`, `processador/index.ts`,
`processador/tarefas/referencias.ts` (novo), `app/(painel)/configuracoes/*`, UI e ações de temas, `scripts/*.test.mjs`.
