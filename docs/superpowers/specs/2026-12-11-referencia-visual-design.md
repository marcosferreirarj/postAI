# Referência visual para tema e ideias — design curto

**Data:** 2026-12-11 · **Tamanho:** mudança pequena (painel + `gerarJson`; processador e Worker sem mudança de código)

## Por quê

Na hora de criar um tema ou pedir ideias, o dono quer mostrar uma imagem ou um vídeo e deixar a IA entender
o assunto, o estilo e o padrão em vez de descrever tudo por escrito.

## Objetivos

- **Novo tema:** botão "Analisar referência" (imagem ou vídeo). A IA preenche **tema**, **briefing** (assunto +
  estilo + padrão) e sugere o **formato**. O dono revisa e salva como hoje.
- **Gerar 5 ideias:** anexo opcional. Com ele, as 5 ideias partem da referência, somadas ao pedido e às
  caixas que já existem (métricas, datas, negócio).
- O mesmo seletor de arquivo e a mesma regra de envio nos dois lugares.

## Fora do escopo

- Guardar a referência no tema nem mandá-la a cada geração (opção descartada: custo por item e mudança no pipeline).
- Importar por link do Instagram/TikTok (as plataformas bloqueiam o download).
- Analisar vários arquivos de uma vez.

## O que não pode acontecer

- Copiar o conteúdo de outro perfil: o prompt extrai o **padrão** (gancho, estrutura, ritmo, enquadramento,
  paleta, tom) e adapta ao kit do perfil; nunca transcreve texto, marca ou bordão da referência.
- Deixar o arquivo no R2: o vídeo é apagado depois da análise, com ou sem erro.
- Gastar sem o dono clicar: só analisa no clique, com a estimativa no botão.

## Abordagens consideradas

| Abordagem | Troca | Escolha |
|---|---|---|
| Vídeo inteiro pelo R2, análise síncrona na Server Action | Entende narração e ritmo; limite de tamanho | **Escolhida pelo dono** |
| Só quadros extraídos no navegador | Sem R2 nem limite, mas não ouve nem sente ritmo | Descartada |
| Tarefa no processador da VM | Aceita vídeo grande, mas o resultado chega fora da tela | Descartada |
| Só imagem por agora | Menor obra, não atende Reel | Descartada |

O resultado da análise vai **para o tema e para as ideias** (decisão do dono).

## Como (decidido)

- **Imagem:** o navegador converte para JPEG de até 1920 px, como os prints. A imagem vai no `FormData` da Server
  Action (cabe no `bodySizeLimit` de 2 MB).
- **Vídeo (mp4/mov):** passo 1 `prepararReferencia({mime, tamanho})` valida o arquivo e devolve o link de envio do
  Worker em `envios/ref-<uuid>.<ext>` (o Worker já aceita `envios/` com MP4/MOV/WebM: sem deploy). Passo 2: a ação de análise recebe a chave, valida o prefixo, baixa pelo
  link assinado (`linkPrevia`), manda ao Gemini e apaga do R2 num `finally`.
- **`gerarJson`:** ganha `anexos?: {bytes, mime}[]` em `OpcoesJson`. As partes `inlineData` vão antes do texto,
  como em `corpoImagem`.
- **Gasto:** passa pelo `comGastoPainel`. Estimativas: imagem ≈ R$ 0,05; vídeo ≈ R$ 0,15; ideias com
  referência ≈ R$ 0,06 + anexo.
- **Testes (`node:test`):** validação da referência (mime, tamanho, prefixo da chave) e o corpo do `gerarJson` com
  anexos.

## Decisões minhas (o dono pode corrigir)

- **Limite do vídeo ≈ 14 MB:** o pedido inline do Gemini tem teto de 20 MB e o base64 aumenta o arquivo em 33%.
  O builder confere o teto atual na documentação do Gemini; se tiver subido, aumenta o limite.
- **Ações separadas:** `analisarReferencia` para o tema; `gerarIdeias` ganha o anexo opcional.
- **Arquivo órfão:** um envio abandonado deixa arquivo em `envios/ref-*`, com o mesmo `shortcut:` que já existe
  em `prepararEnvio`.

## O que fica para o builder

Texto exato do prompt, mensagens de erro, onde o botão fica no formulário e o estado de "analisando…".
