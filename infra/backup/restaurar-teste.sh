#!/usr/bin/env bash
# Teste de restauração: pega o último dump do repositório, sobe um MySQL
# temporário DENTRO deste container (sem rede, só socket), restaura e confere
# as contagens contra o manifesto gravado na mesma rodada. Não toca no banco
# de produção. No fim, apaga tudo.
#
# Roda sozinho no dia DIA_DO_TESTE_DE_RESTAURACAO de cada mês (agendar.sh), na
# mão (no console do serviço, `/opt/backup/agendar.sh teste`) ou a pedido da
# tela de backup do Connect (PEDIDO_DO_CONNECT, posto pelo agendador).
#
# Precisa das mesmas variáveis do restic que o backup.sh (RESTIC_*, AWS_*).
# Espaço: o banco restaurado ocupa algo como 2–3× o dump; RESTAURAR_EM aponta
# para onde (padrão /tmp, dentro do container).
set -Eeuo pipefail
source /opt/backup/comum.sh

exigir RESTIC_REPOSITORY
[[ -n "${RESTIC_PASSWORD:-}${RESTIC_PASSWORD_FILE:-}" ]] || { log "defina RESTIC_PASSWORD"; exit 2; }
BANCO="${MYSQL_DATABASE:-connect41}"
# O cliente mysql obedece a MYSQL_HOST/MYSQL_TCP_PORT do ambiente e, com eles,
# ignora o --socket: sem este unset, a restauração iria para o banco de
# PRODUÇÃO configurado no serviço. Além disso, todo comando abaixo força
# --protocol=SOCKET.
unset MYSQL_HOST MYSQL_TCP_PORT MYSQL_PWD MYSQL_UNIX_PORT
BASE="$(mktemp -d "${RESTAURAR_EM:-/tmp}/restauracao.XXXXXX")"
DATADIR="$BASE/dados"
SOCK="$BASE/mysqld.sock"
PID=""
TESTE="$(date -u +%Y%m%dT%H%M%SZ)"
INICIO=$(date +%s)
MOTIVO=""
RODADA=""
CODIGO=""
TABELAS=""
CONTAGENS=""
problemas=()

encerrar() {
  if [[ -n "$PID" ]]; then
    mysqladmin --protocol=SOCKET --socket="$SOCK" -uroot shutdown 2>/dev/null || kill "$PID" 2>/dev/null || true
    wait "$PID" 2>/dev/null || true
  fi
  rm -rf "$BASE"
}
trap encerrar EXIT

falhar() { MOTIVO="$*"; log "$*"; return 1; }

# O relatório do teste ao Connect (FUN-1296).
relatorio_do_teste() {
  local ok="$1" arq="$BASE/relatorio.json" pedido=null motivo=null lista="" p
  [[ -n "${PEDIDO_DO_CONNECT:-}" ]] && pedido="$(json_texto "$PEDIDO_DO_CONNECT")"
  [[ -n "$MOTIVO" ]] && motivo="$(json_texto "$MOTIVO")"
  for p in "${problemas[@]}"; do lista+="${lista:+,}$(json_texto "$p")"; done
  {
    printf '{"versao":1,"tipo":"teste","rodada":"%s","inicio":%s,"fim":%s,"ok":%s' "$TESTE" "$INICIO" "$(date +%s)" "$ok"
    printf ',"motivo":%s,"pedido":%s' "$motivo" "$pedido"
    printf ',"teste":{"copia":%s,"snapshot":%s,"tabelas":%s,"contagens":{%s},"problemas":[%s]}' \
      "$(json_texto "${RODADA#rodada:}")" "$(json_texto "$CODIGO")" "${TABELAS:-null}" "$CONTAGENS" "$lista"
    printf ',"configuracao":%s}\n' "$(json_da_configuracao)"
  } >"$arq"
  relatar "$arq"
}

ao_falhar() {
  local linha="$1"
  [[ -n "$MOTIVO" ]] || MOTIVO="o teste parou na linha $linha (ver log do serviço)"
  pingar falha "teste de restauração falhou: $MOTIVO"
  relatorio_do_teste false || true
}
trap 'ao_falhar $LINENO' ERR

pingar inicio "teste de restauração"

# 1) Qual é a última rodada com dump?
ULTIMO="$(restic snapshots --host connect41 --tag mysql --latest 1 --json)"
RODADA="$(grep -o '"rodada:[^"]*"' <<<"$ULTIMO" | tail -n1 | tr -d '"')" || true
CODIGO="$(grep -o '"short_id":"[0-9a-f]*"' <<<"$ULTIMO" | tail -n1 | cut -d'"' -f4)" || true
[[ -n "$RODADA" ]] || falhar "nenhum dump no repositório"
log "restaurando ${RODADA#rodada:}"

# 2) MySQL temporário, só por socket, com pouca memória.
mkdir -p "$DATADIR"
# Como root (fora do serviço), o mysqld precisa de --user; no serviço já é o mysql.
COMO=()
if [[ "$(id -u)" == "0" ]]; then chown -R mysql:mysql "$BASE"; COMO=(--user=mysql); fi
mysqld --initialize-insecure "${COMO[@]}" --datadir="$DATADIR" >/dev/null 2>"$BASE/init.log" \
  || { cat "$BASE/init.log"; falhar "o MySQL temporário não inicializou"; }
mysqld "${COMO[@]}" --datadir="$DATADIR" --socket="$SOCK" --pid-file="$BASE/mysqld.pid" \
  --skip-networking --mysqlx=OFF --innodb-buffer-pool-size=256M \
  --log-error="$BASE/erro.log" &
PID=$!
for _ in $(seq 1 60); do mysqladmin --protocol=SOCKET --socket="$SOCK" -uroot ping >/dev/null 2>&1 && break; sleep 1; done
mysqladmin --protocol=SOCKET --socket="$SOCK" -uroot ping >/dev/null || { tail -n 30 "$BASE/erro.log"; falhar "o MySQL temporário não subiu"; }

# 3) Restaura (o dump traz o CREATE DATABASE).
restic dump --host connect41 --tag "mysql,$RODADA" latest "$BANCO.sql" \
  | mysql --protocol=SOCKET --socket="$SOCK" -uroot --default-character-set=utf8mb4
log "restaurado em $(( $(date +%s) - INICIO )) s"

# 4) Confere contra o manifesto da mesma rodada.
MANIFESTO="$(restic dump --host connect41 --tag "manifesto,$RODADA" latest manifesto.json)"
q() { mysql --protocol=SOCKET --socket="$SOCK" -uroot -N -e "$1"; }
resumo=()

ULTIMA="$(grep -o '"ultima_migration": *"[^"]*"' <<<"$MANIFESTO" | sed 's/.*: *"\(.*\)"/\1/')" || true
if [[ -n "$ULTIMA" ]]; then
  achou="$(q "SELECT COUNT(*) FROM \`$BANCO\`._prisma_migrations WHERE migration_name = '${ULTIMA//\'/}'")"
  [[ "$achou" == "1" ]] || problemas+=("última migration $ULTIMA não está no banco restaurado")
fi

while read -r tabela esperado; do
  [[ -n "$tabela" ]] || continue
  [[ "$esperado" == "-1" ]] && continue # tabela não existia na rodada
  obtido="$(q "SELECT COUNT(*) FROM \`$BANCO\`.\`$tabela\`" 2>/dev/null || echo "ausente")"
  resumo+=("$tabela=$obtido")
  if [[ "$obtido" == "ausente" ]]; then
    problemas+=("$tabela não existe")
    CONTAGENS+="${CONTAGENS:+,}$(json_texto "$tabela"):{\"esperado\":$esperado,\"obtido\":null}"
    continue
  fi
  CONTAGENS+="${CONTAGENS:+,}$(json_texto "$tabela"):{\"esperado\":$esperado,\"obtido\":$obtido}"
  # O manifesto é lido segundos antes do dump: aceita a diferença do que entrou
  # nesse intervalo (até 0,5% ou 50 linhas), nunca uma tabela vazia ou cortada.
  margem=$(( esperado / 200 )); (( margem < 50 )) && margem=50
  diff=$(( obtido - esperado )); (( diff < 0 )) && diff=$(( -diff ))
  (( diff <= margem )) || problemas+=("$tabela: $obtido linhas, manifesto dizia $esperado")
done < <(grep -oE '"[A-Za-z0-9_]+": *-?[0-9]+' <<<"$MANIFESTO" | sed -E 's/"([^"]+)": *(-?[0-9]+)/\1 \2/')

TABELAS="$(q "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = '$BANCO'")"
[[ "$TABELAS" =~ ^[0-9]+$ ]] || TABELAS=""
DURACAO=$(( $(date +%s) - INICIO ))
trap - ERR

if ((${#problemas[@]})); then
  MOTIVO="as contagens não bateram com o manifesto"
  log "FALHOU: ${problemas[*]}"
  pingar falha "teste de restauração de ${RODADA#rodada:} falhou: ${problemas[*]}"
  relatorio_do_teste false
  exit 1
fi
log "ok: ${RODADA#rodada:}, $TABELAS tabelas, ${resumo[*]}, ${DURACAO}s"
pingar ok "teste de restauração ok: ${RODADA#rodada:}, $TABELAS tabelas, ${resumo[*]}, ${DURACAO}s"
relatorio_do_teste true
