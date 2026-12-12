# Contexto de build: /opt/kinamidia na VM (lib/ + processador/), enviado por infra/scripts/deploy-processador.sh.

# 1) whisper.cpp (alinhamento das palavras da narração) + modelo base multilíngue.
FROM debian:bookworm-slim AS whisper
RUN apt-get update && apt-get install -y --no-install-recommends build-essential cmake git curl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
RUN git clone --depth 1 --branch v1.9.6 https://github.com/ggml-org/whisper.cpp /w \
 && cmake -S /w -B /w/build -DBUILD_SHARED_LIBS=OFF -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_EXAMPLES=ON -DGGML_NATIVE=OFF -DCMAKE_BUILD_TYPE=Release \
 && cmake --build /w/build -j4 --target whisper-cli
RUN mkdir /modelos && curl -fsSL -o /modelos/ggml-base.bin https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin

# 2) Processador: Node 24 (TypeScript direto) + FFmpeg + Inter Display Black e Medium.
FROM node:24-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg fontconfig libgomp1 ca-certificates curl unzip \
 && mkdir -p /usr/share/fonts/inter \
 && curl -fsSL -o /tmp/inter.zip https://github.com/rsms/inter/releases/download/v4.1/Inter-4.1.zip \
 && unzip -j /tmp/inter.zip '*InterDisplay-Black.ttf' '*InterDisplay-Medium.ttf' -d /usr/share/fonts/inter \
 && rm /tmp/inter.zip && fc-cache -f \
 && apt-get purge -y curl unzip && apt-get autoremove -y && rm -rf /var/lib/apt/lists/*
COPY --from=whisper /w/build/bin/whisper-cli /usr/local/bin/whisper-cli
COPY --from=whisper /modelos /modelos
WORKDIR /app
COPY processador/package.json processador/
RUN cd processador && npm install --omit=dev --no-audit --no-fund
COPY lib/ lib/
COPY processador/ processador/
USER node
CMD ["node", "processador/index.ts"]
