#!/usr/bin/env bash
# Backup diário do Connect 41: dump do MySQL + volumes de arquivos → restic (R2).
#
# Variáveis (no serviço do EasyPanel; nunca no repositório):
#   MYSQL_HOST, MYSQL_PORT=3306, MYSQL_DATABASE=connect41
#   MYSQL_USER, MYSQL_PASSWORD (ou MYSQL_PASSWORD_FILE) — conta só de leitura
#   RESTIC_REPOSITORY  ex.: s3:https://<conta>.r2.cloudflarestorage.com/<bucket>/connect41
#   RESTIC_PASSWORD    senha do repositório (guardar também FORA da VPS)
#   AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY — token do R2 com escrita só neste bucket
#   VOLUMES            pastas montadas a copiar, separadas por espaço (ex.: "/volumes/storage /volumes/uploads")
#   PING_URL           opcional, mas sem ele ninguém fica sabendo da falha
#   RETER_DIARIOS=14  RETER_SEMANAIS=8  RETER_MENSAIS=12
set -Eeuo pipefail
source /opt/backup/comum.sh

exigir RESTIC_REPOSITORY
[[ -n "${RESTIC_PASSWORD:-}${RESTIC_PASSWORD_FILE:-}" ]] || { log "defina RESTIC_PASSWORD"; exit 2; }
# Sem MYSQL_HOST, a instância só copia os volumes (a da máquina da app).
[[ -n "${MYSQL_HOST:-}${VOLUMES:-}" ]] || { log "nada a copiar: defina MYSQL_HOST e/ou VOLUMES"; exit 2; }

RODADA="$(date -u +%Y%m%dT%H%M%SZ)"
TMP="$(mktemp -d)"
OPCOES=""
trap 'rm -rf "$TMP" ${OPCOES:+"$OPCOES"}' EXIT
trap 'pingar falha "backup $RODADA falhou na linha $LINENO (ver log do serviço)"' ERR

pingar inicio "backup $RODADA"
log "rodada $RODADA"

# Repositório novo: inicializa uma vez (idempotente).
if ! restic cat config >/dev/null 2>&1; then
  log "repositório restic ainda não existe — criando"
  restic init
fi

if [[ -n "${MYSQL_HOST:-}" ]]; then
OPCOES="$(arquivo_do_mysql)"

# 1) Manifesto: contagens exatas das tabelas principais e a última migration.
#    Vai junto do dump e é o que o teste de restauração confere.
#    Consulta que falha aqui não derruba o backup: o campo sai vazio ou -1.
consultar() { mysql --defaults-extra-file="$OPCOES" -N -e "$1" 2>/dev/null || true; }
VERSAO="$(consultar 'SELECT VERSION()')"
[[ -n "$VERSAO" ]] || { log "não conectou no MySQL ($MYSQL_HOST:$MYSQL_PORT)"; false; }
{
  echo "{"
  echo "  \"rodada\": \"$RODADA\","
  echo "  \"versao\": \"$VERSAO\","
  echo "  \"ultima_migration\": \"$(consultar "SELECT migration_name FROM \`$MYSQL_DATABASE\`._prisma_migrations WHERE finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 1")\","
  echo "  \"contagens\": {"
  primeira=1
  for t in $TABELAS_CONFERIDAS; do
    n="$(consultar "SELECT COUNT(*) FROM \`$MYSQL_DATABASE\`.\`$t\`")"
    [[ "$n" =~ ^[0-9]+$ ]] || n=-1
    ((primeira)) || echo ","
    printf '    "%s": %s' "$t" "$n"
    primeira=0
  done
  echo ""
  echo "  }"
  echo "}"
} >"$TMP/manifesto.json"
log "manifesto: $(tr -d '\n ' <"$TMP/manifesto.json")"

# 2) Dump lógico, em fluxo direto para o restic (nada fica em disco na VPS).
#    --single-transaction: foto consistente sem travar as tabelas (InnoDB).
#    --quick: linha a linha, sem carregar tabela inteira na memória.
#    A última linha do dump ("-- Dump completed") prova que ele chegou ao fim.
log "dump do banco $MYSQL_DATABASE"
mysqldump --defaults-extra-file="$OPCOES" \
  --single-transaction --quick --hex-blob \
  --routines --triggers --events \
  --no-tablespaces --set-gtid-purged=OFF \
  --databases "$MYSQL_DATABASE" \
  | tee >(tail -c 200 >"$TMP/fim-do-dump") \
  | restic backup --stdin --stdin-filename "$MYSQL_DATABASE.sql" \
      --tag mysql --tag "rodada:$RODADA" --host connect41 --quiet
sleep 1 # o tail roda num subprocesso; dá tempo de ele gravar
grep -q "Dump completed" "$TMP/fim-do-dump" || { log "o dump não terminou (sem 'Dump completed')"; false; }

restic backup --stdin --stdin-filename manifesto.json --tag manifesto --tag "rodada:$RODADA" \
  --host connect41 --quiet <"$TMP/manifesto.json"
else
  log "MYSQL_HOST vazia: esta instância não copia o banco"
fi

# 3) Volumes de arquivos (storage/, uploads/). O restic guarda só o que mudou.
if [[ -n "${VOLUMES:-}" ]]; then
  read -r -a pastas <<<"$VOLUMES"
  for p in "${pastas[@]}"; do [[ -d "$p" ]] || { log "volume não montado: $p"; false; }; done
  log "volumes: ${pastas[*]}"
  restic backup "${pastas[@]}" --tag volumes --tag "rodada:$RODADA" --host connect41 --quiet
else
  log "VOLUMES vazia: os arquivos (storage/, uploads/) NÃO estão sendo copiados"
fi

# 4) Retenção: 14 diários, 8 semanais, 12 mensais, por tipo. Só roda depois de
#    um backup que deu certo — se o backup para, nada antigo é apagado.
restic forget --host connect41 --group-by host --tag mysql \
  --keep-daily "${RETER_DIARIOS:-14}" --keep-weekly "${RETER_SEMANAIS:-8}" --keep-monthly "${RETER_MENSAIS:-12}" --quiet
restic forget --host connect41 --group-by host --tag manifesto \
  --keep-daily "${RETER_DIARIOS:-14}" --keep-weekly "${RETER_SEMANAIS:-8}" --keep-monthly "${RETER_MENSAIS:-12}" --quiet
restic forget --host connect41 --group-by host --tag volumes \
  --keep-daily "${RETER_DIARIOS:-14}" --keep-weekly "${RETER_SEMANAIS:-8}" --keep-monthly "${RETER_MENSAIS:-12}" --quiet

# Aos domingos: libera o espaço do que saiu da retenção e confere uma amostra
# dos dados no R2 (o download do R2 não é cobrado).
if [[ "$(date -u +%u)" == "7" ]]; then
  log "domingo: prune e check"
  restic prune --quiet
  restic check --read-data-subset=5% --quiet
fi

TAMANHO="$(restic stats --mode raw-data --quiet 2>/dev/null | awk '/Total Size/ {print $3, $4}')"
log "ok — repositório com ${TAMANHO:-?}"
pingar ok "backup $RODADA ok; repositório ${TAMANHO:-?}; $(tr -d '\n ' <"$TMP/manifesto.json")"
