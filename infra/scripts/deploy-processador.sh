#!/bin/sh
# Envia lib/ + processador/ para /opt/kinamidia na VM e sobe só o projeto `kinamidia`.
# Não toca em nenhum container do cotemais. Rodar da raiz do repositório.
#   sh infra/scripts/deploy-processador.sh            build + up
#   sh infra/scripts/deploy-processador.sh --env      também regrava processador.env a partir do .env.local
# Pré-requisito (feito em 10/12/2026): /opt/kinamidia/segredos/credencial.json (conta kinamidia-processador).
set -eu
VM="marcos@167.233.73.158"
SSH="ssh -i $HOME/.ssh/id_hetzner -o IdentitiesOnly=yes"
if [ "${1:-}" = "--env" ]; then
  grep -E '^(FIREBASE_PROJECT_ID|GEMINI_API_KEY|WORKER_URL|ARQUIVOS_SEGREDO|MIDIA_SEGREDO|EVOLUTION_URL|EVOLUTION_APIKEY|EVOLUTION_INSTANCIA|POSTAI_CHAVE_CRIPTO|YOUTUBE_CLIENT_ID|YOUTUBE_CLIENT_SECRET|TIKTOK_CLIENT_KEY|TIKTOK_CLIENT_SECRET|RESEND_API_KEY|RESEND_FROM|PAINEL_URL)=' .env.local \
    | $SSH "$VM" 'umask 077; cat > /opt/kinamidia/processador.env && wc -l < /opt/kinamidia/processador.env'
fi
tar -cf - --exclude='*.test.*' lib/*.ts processador/*.ts processador/tarefas processador/package.json processador/Dockerfile -C infra/vm docker-compose.yml \
  | $SSH "$VM" 'cd /opt/kinamidia && rm -rf lib processador && tar -xf - && docker compose -p kinamidia up -d --build 2>&1 | tail -3 && docker ps --filter name=kinamidia-processador --format "{{.Names}} {{.Status}}"'
