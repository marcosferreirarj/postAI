#!/bin/sh
# Somente leitura: o que já roda na VM, antes de qualquer mudança.
docker ps --format '{{.Names}}\t{{.Image}}\t{{.Ports}}'
docker network ls
free -h; nproc; df -h /
