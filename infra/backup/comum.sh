#!/usr/bin/env bash
# Funções comuns aos scripts de backup. Carregado com `source`.
set -Eeuo pipefail

# No stderr: o stdout de alguns comandos é capturado (manifesto, dump).
log() { printf '%s [backup] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2; }

# Falha cedo, e com o nome da variável, se faltar configuração.
exigir() {
  local faltando=()
  for v in "$@"; do [[ -n "${!v:-}" ]] || faltando+=("$v"); done
  if ((${#faltando[@]})); then
    log "faltam variáveis de ambiente: ${faltando[*]}"
    exit 2
  fi
}

# Ping no estilo Healthchecks.io / Uptime Kuma (push). Sem PING_URL, não avisa
# ninguém — e o serviço registra isso no log a cada rodada.
#   pingar inicio|ok|falha "mensagem"
pingar() {
  local estado="$1" msg="${2:-}" url="${PING_URL:-}"
  [[ -n "$url" ]] || { log "PING_URL vazia: ninguém é avisado deste resultado ($estado)"; return 0; }
  case "$estado" in
    inicio) url="$url/start" ;;
    falha) url="$url/fail" ;;
  esac
  curl -fsS -m 15 --retry 3 --data-raw "${msg:0:9000}" "$url" >/dev/null || log "não consegui avisar o PING_URL ($estado)"
}

# Arquivo de opções do cliente MySQL: a senha não aparece em `ps` nem no log.
arquivo_do_mysql() {
  exigir MYSQL_HOST MYSQL_USER
  local senha="${MYSQL_PASSWORD:-}"
  [[ -z "$senha" && -n "${MYSQL_PASSWORD_FILE:-}" ]] && senha="$(cat "$MYSQL_PASSWORD_FILE")"
  [[ -n "$senha" ]] || { log "defina MYSQL_PASSWORD ou MYSQL_PASSWORD_FILE"; exit 2; }
  local arq
  arq="$(mktemp)"
  chmod 600 "$arq"
  {
    echo "[client]"
    echo "host=$MYSQL_HOST"
    echo "port=$MYSQL_PORT"
    echo "user=$MYSQL_USER"
    printf 'password="%s"\n' "${senha//\"/\\\"}"
    echo "default-character-set=utf8mb4"
  } >"$arq"
  echo "$arq"
}

# Tabelas cuja contagem vai no manifesto e é conferida na restauração.
TABELAS_CONFERIDAS="${TABELAS_CONFERIDAS:-companies users fiscal_documents drive_folders drive_files audit_logs notifications _prisma_migrations}"
