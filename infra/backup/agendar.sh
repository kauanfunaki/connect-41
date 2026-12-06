#!/usr/bin/env bash
# Processo principal do serviço de backup.
#   agendar.sh          espera a HORA_DO_BACKUP todo dia; no DIA_DO_TESTE_DE_RESTAURACAO
#                       do mês, depois do backup, roda o teste de restauração
#   agendar.sh backup   uma rodada de backup agora (console do EasyPanel)
#   agendar.sh teste    um teste de restauração agora
#   agendar.sh lista    os snapshots do repositório
# A hora é a do fuso TZ do serviço (America/Sao_Paulo no EasyPanel; sem a
# variável, UTC).
set -Eeuo pipefail
source /opt/backup/comum.sh

case "${1:-}" in
  backup) exec /opt/backup/backup.sh ;;
  teste) exec /opt/backup/restaurar-teste.sh ;;
  lista) exec restic snapshots --host connect41 ;;
  "") ;;
  *) echo "uso: agendar.sh [backup|teste|lista]"; exit 2 ;;
esac

[[ "$HORA_DO_BACKUP" =~ ^[0-2][0-9]:[0-5][0-9]$ ]] || { log "HORA_DO_BACKUP inválida: $HORA_DO_BACKUP (use HH:MM)"; exit 2; }
log "agendador no ar: backup todo dia às $HORA_DO_BACKUP ($(date +%Z)); teste de restauração no dia $DIA_DO_TESTE_DE_RESTAURACAO"

while true; do
  agora=$(date +%s)
  alvo=$(date -d "today $HORA_DO_BACKUP" +%s)
  (( alvo <= agora )) && alvo=$(date -d "tomorrow $HORA_DO_BACKUP" +%s)
  log "próxima rodada: $(date -d "@$alvo" '+%d/%m %H:%M')"
  sleep $(( alvo - agora ))

  # Falha não derruba o agendador: o ping de falha já avisou, e amanhã tenta de novo.
  /opt/backup/backup.sh || log "backup falhou (código $?)"
  if [[ "$(date +%-d)" == "$DIA_DO_TESTE_DE_RESTAURACAO" ]]; then
    /opt/backup/restaurar-teste.sh || log "teste de restauração falhou (código $?)"
  fi
done
