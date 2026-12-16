#!/usr/bin/env bash
# Processo principal do serviço de backup.
#   agendar.sh          espera a HORA_DO_BACKUP todo dia; no DIA_DO_TESTE_DE_RESTAURACAO
#                       do mês, depois do backup, roda o teste de restauração. Entre
#                       uma rodada e outra, acorda a cada INTERVALO_DOS_PEDIDOS segundos
#                       (5 min) e pergunta ao Connect se há pedido da tela de backup
#                       (só com CONNECT_URL e CONNECT_TOKEN; sem elas, só dorme)
#   agendar.sh backup   uma rodada de backup agora (console do EasyPanel)
#   agendar.sh teste    um teste de restauração agora
#   agendar.sh lista    os snapshots do repositório
#   agendar.sh arquivos só a cópia do bucket dos Arquivos (copiar-arquivos.sh)
#   agendar.sh sped     só a cópia do bucket dos XMLs do SPED (copiar-sped.sh)
#   agendar.sh sped-banco [tudo|teste|lista]  o backup do banco do SPED
#                       (backup-sped-banco.sh), num repositório só dele
# A hora é a do fuso TZ do serviço (America/Sao_Paulo no EasyPanel; sem a
# variável, UTC).
set -Eeuo pipefail
source /opt/backup/comum.sh

case "${1:-}" in
  backup) exec /opt/backup/backup.sh ;;
  teste) exec /opt/backup/restaurar-teste.sh ;;
  lista) exec restic snapshots --host connect41 ;;
  arquivos) exec /opt/backup/copiar-arquivos.sh ;;
  sped) exec /opt/backup/copiar-sped.sh ;;
  sped-banco) shift; exec /opt/backup/backup-sped-banco.sh "$@" ;;
  "") ;;
  *) echo "uso: agendar.sh [backup|teste|lista|arquivos|sped|sped-banco]"; exit 2 ;;
esac

[[ "$HORA_DO_BACKUP" =~ ^[0-2][0-9]:[0-5][0-9]$ ]] || { log "HORA_DO_BACKUP inválida: $HORA_DO_BACKUP (use HH:MM)"; exit 2; }
INTERVALO="${INTERVALO_DOS_PEDIDOS:-300}"
[[ "$INTERVALO" =~ ^[0-9]+$ && "$INTERVALO" -ge 60 ]] || INTERVALO=300
log "agendador no ar: backup todo dia às $HORA_DO_BACKUP ($(date +%Z)); teste de restauração no dia $DIA_DO_TESTE_DE_RESTAURACAO"
if falar_com_o_connect; then
  log "pedidos do Connect: pergunta a cada $INTERVALO s"
else
  log "CONNECT_URL/CONNECT_TOKEN vazias: sem relatório ao Connect e sem pedidos da tela"
fi

proxima_rodada() {
  local agora alvo
  agora=$(date +%s)
  alvo=$(date -d "today $HORA_DO_BACKUP" +%s)
  (( alvo <= agora )) && alvo=$(date -d "tomorrow $HORA_DO_BACKUP" +%s)
  echo "$alvo"
}

# Um pedido da tela: o mesmo script da rodada automática, com o id do pedido
# para o relatório fechar o pedido. Falha não derruba o agendador.
atender_pedido() {
  local id="$1" tipo="$2"
  log "pedido do Connect: $tipo ($id)"
  case "$tipo" in
    backup) PEDIDO_DO_CONNECT="$id" /opt/backup/backup.sh || log "backup pedido falhou (código $?)" ;;
    teste) PEDIDO_DO_CONNECT="$id" /opt/backup/restaurar-teste.sh || log "teste pedido falhou (código $?)" ;;
  esac
}

alvo="$(proxima_rodada)"
log "próxima rodada: $(date -d "@$alvo" '+%d/%m %H:%M')"
while true; do
  agora=$(date +%s)
  if (( agora >= alvo )); then
    # Falha não derruba o agendador: o ping de falha já avisou, e amanhã tenta de novo.
    /opt/backup/backup.sh || log "backup falhou (código $?)"
    if [[ "$(date +%-d)" == "$DIA_DO_TESTE_DE_RESTAURACAO" ]]; then
      /opt/backup/restaurar-teste.sh || log "teste de restauração falhou (código $?)"
    fi
    # O SPED leva horas: em segundo plano, depois do backup (tenha ele dado certo
    # ou não), e um de cada vez — o banco primeiro, depois a cópia do bucket. Cada
    # um avisa a própria falha e evita dois iguais juntos.
    if [[ -n "${SPED_BANCO_MYSQL_HOST:-}${SPED_ORIGEM_BUCKET:-}" ]]; then
      {
        if [[ -n "${SPED_BANCO_MYSQL_HOST:-}" ]]; then
          nice -n 10 /opt/backup/backup-sped-banco.sh || log "backup do banco do SPED falhou (código $?)"
          if [[ "$(date +%-d)" == "$DIA_DO_TESTE_DE_RESTAURACAO" ]]; then
            nice -n 10 /opt/backup/backup-sped-banco.sh teste || log "teste do banco do SPED falhou (código $?)"
          fi
        fi
        if [[ -n "${SPED_ORIGEM_BUCKET:-}" ]]; then
          nice -n 10 /opt/backup/copiar-sped.sh || log "cópia do SPED falhou (código $?)"
        fi
      } &
    fi
    alvo="$(proxima_rodada)"
    log "próxima rodada: $(date -d "@$alvo" '+%d/%m %H:%M')"
    continue
  fi

  pedido="$(buscar_pedido)" || pedido=""
  if [[ -n "$pedido" ]]; then
    read -r pedido_id pedido_tipo <<<"$pedido"
    atender_pedido "$pedido_id" "$pedido_tipo"
    continue
  fi

  espera=$(( alvo - agora ))
  (( espera > INTERVALO )) && espera=$INTERVALO
  sleep "$espera"
done
