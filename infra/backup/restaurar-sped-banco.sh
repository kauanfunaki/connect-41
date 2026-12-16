#!/usr/bin/env bash
# Restauração do banco do SPED a partir do repositório dele.
#
#   restaurar-sped-banco.sh teste
#       O teste mensal: restaura a estrutura e as tabelas pequenas num MySQL
#       temporário dentro deste container (sem rede), confere as contagens com o
#       manifesto e, havendo mês no bucket, restaura o índice e as linhas do mais
#       novo e abre um XML: pacote + índice + dicionário, tudo da cópia.
#   restaurar-sped-banco.sh completo <arquivo-de-opções-do-mysql> <banco>
#       Restaura tudo num banco VAZIO (incidente). Ver docs/BACKUP.md.
set -Eeuo pipefail
source /opt/backup/comum.sh
source /opt/backup/copiar-sped.sh
source /opt/backup/comum-sped-banco.sh

MODO="${1:-teste}"
[[ "$MODO" == teste || ( "$MODO" == completo && $# -eq 3 ) ]] || { echo "uso: restaurar-sped-banco.sh teste | completo <opções.cnf> <banco>"; exit 2; }
configurar_o_banco_do_sped
# O cliente mysql obedece a MYSQL_HOST do ambiente: sem isto, a restauração
# poderia ir para o banco de PRODUÇÃO configurado no serviço.
unset MYSQL_HOST MYSQL_PORT MYSQL_TCP_PORT MYSQL_PWD MYSQL_USER MYSQL_PASSWORD MYSQL_UNIX_PORT

BASE="$(mktemp -d "${RESTAURAR_EM:-/tmp}/restauracao-sped.XXXXXX")"
SOCK="$BASE/mysqld.sock"
PID=""
INICIO="$(date +%s)"
encerrar() {
  if [[ -n "$PID" ]]; then
    mysqladmin --no-defaults --protocol=SOCKET --socket="$SOCK" -uroot shutdown 2>/dev/null || kill "$PID" 2>/dev/null || true
    wait "$PID" 2>/dev/null || true
  fi
  rm -rf "$BASE"
}
trap encerrar EXIT
desistir() {
  log "restauração do banco do SPED: $*"
  [[ "$MODO" == teste ]] && avisar_do_banco_do_sped falha "teste de restauração do banco do SPED falhou: $*"
  trap - ERR
  exit 1
}
trap 'desistir "parou na linha $LINENO (ver log do serviço)"' ERR

# ─── As peças, para o teste e para o incidente ───────────────────────────────
# CLIENTE: o comando mysql do destino. O dump das pesadas tem linha grande.
restaurar_dump() { # <tag> <caminho>
  log "restaurando $2"
  restic dump --host sped --tag "$1" --path "/$2" latest "/$2" \
    | { echo "SET SESSION foreign_key_checks=0, unique_checks=0, sql_log_bin=0;"; cat; } | "${CLIENTE[@]}" "$BANCO"
}
restaurar_linhas() { # <caminho: linhas.<tabela>.<mês>.tsv>
  local tabela colunas
  tabela="$(cut -d. -f2 <<<"$1")"
  colunas="COLUNAS_$tabela"
  log "restaurando $1"
  # xml_raw vazio é a marca, no motor, de "o XML está no bucket".
  restic dump --host sped --tag linhas --path "/$1" latest "/$1" \
    | "${CLIENTE[@]}" --local-infile=1 "$BANCO" -e "SET SESSION unique_checks=0; LOAD DATA LOCAL INFILE '/dev/stdin' INTO TABLE \`$tabela\` CHARACTER SET utf8mb4 ($(sed 's/dic_id/@dic/' <<<"${!colunas}")) SET dic_id = NULLIF(@dic, 'NULL'), xml_raw = ''"
}
restaurar_indice() { # <caminho: indice.<tabela>.<mês>.tsv>
  log "restaurando $1"
  restic dump --host sped --tag indice --path "/$1" latest "/$1" \
    | "${CLIENTE[@]}" --local-infile=1 "$BANCO" -e "SET SESSION unique_checks=0; LOAD DATA LOCAL INFILE '/dev/stdin' INTO TABLE xml_no_bucket ($COLUNAS_DO_INDICE)"
}
caminhos() { copias_guardadas --tag "$1" | awk '{print substr($2, 2)}' | sort -u; }
um() { "${CLIENTE[@]}" -N "$BANCO" -e "$1"; }

# ─── Incidente: tudo, num banco vazio ────────────────────────────────────────
if [[ "$MODO" == completo ]]; then
  [[ -r "$2" ]] || desistir "não li o arquivo de opções $2"
  BANCO="$3"
  CLIENTE=(mysql --defaults-extra-file="$2" --max-allowed-packet=1G --default-character-set=utf8mb4)
  ja="$(um "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE()")"
  [[ "$ja" == 0 ]] || desistir "o banco $BANCO já tem $ja tabelas: a restauração só vai para um banco vazio"
  # Falta de um destes dois só apareceria depois de horas.
  [[ "$(um "SELECT @@GLOBAL.local_infile")" == 1 && "$(um "SELECT @@GLOBAL.max_allowed_packet >= 536870912")" == 1 ]] \
    || desistir "no servidor de destino, rode antes: SET GLOBAL local_infile = 1; SET GLOBAL max_allowed_packet = 1073741824;"
  restaurar_dump estrutura banco.estrutura.sql
  restaurar_dump pequenas banco.pequenas.sql
  for c in $(caminhos pesada); do restaurar_dump pesada "$c"; done
  for c in $(caminhos linhas); do restaurar_linhas "$c"; done
  for c in $(caminhos indice); do restaurar_indice "$c"; done
  trap - ERR
  log "restauração completa em $(( ($(date +%s) - INICIO) / 60 )) min. Documento sem lugar no bucket fica com o XML vazio: confira com a consulta do docs/BACKUP.md."
  exit 0
fi

# ─── O teste ─────────────────────────────────────────────────────────────────
avisar_do_banco_do_sped inicio "teste de restauração do banco do SPED"
COMO=()
mkdir -p "$BASE/dados"
if [[ "$(id -u)" == 0 ]]; then chown -R mysql:mysql "$BASE"; COMO=(--user=mysql); fi
mysqld --no-defaults --initialize-insecure "${COMO[@]}" --datadir="$BASE/dados" >/dev/null 2>"$BASE/init.log" \
  || { tail -n 20 "$BASE/init.log" >&2; desistir "o MySQL temporário não inicializou"; }
mysqld --no-defaults "${COMO[@]}" --datadir="$BASE/dados" --socket="$SOCK" --pid-file="$BASE/mysqld.pid" \
  --skip-networking --mysqlx=OFF --innodb-buffer-pool-size=256M --disable-log-bin --local-infile=1 \
  --max-allowed-packet=1G --log-error="$BASE/erro.log" &
PID=$!
CLIENTE=(mysql --no-defaults --protocol=SOCKET --socket="$SOCK" -uroot --max-allowed-packet=1G --default-character-set=utf8mb4)
for _ in $(seq 1 60); do "${CLIENTE[@]}" -e "SELECT 1" >/dev/null 2>&1 && break; sleep 1; done
"${CLIENTE[@]}" -e "CREATE DATABASE teste" || { tail -n 20 "$BASE/erro.log" >&2; desistir "o MySQL temporário não subiu"; }
BANCO=teste

restaurar_dump estrutura banco.estrutura.sql
restaurar_dump pequenas banco.pequenas.sql

problemas=()
conferidas=0
MANIFESTO="$(restic dump --host sped --tag manifesto --path /banco.manifesto.json latest /banco.manifesto.json)"
while read -r tabela esperado; do
  [[ -n "$tabela" ]] || continue
  obtido="$(um "SELECT COUNT(*) FROM \`$tabela\`" 2>/dev/null || echo ausente)"
  if [[ "$obtido" == ausente ]]; then problemas+=("$tabela não existe"); continue; fi
  conferidas=$((conferidas + 1))
  # A contagem é lida pouco antes do dump: aceita 0,5% ou 50 linhas de diferença.
  margem=$(( esperado / 200 )); (( margem < 50 )) && margem=50
  diff=$(( obtido - esperado )); (( diff < 0 )) && diff=$(( -diff ))
  (( diff <= margem )) || problemas+=("$tabela: $obtido linhas, manifesto dizia $esperado")
  (( esperado == 0 || obtido > 0 )) || problemas+=("$tabela voltou vazia")
done < <(grep -oE '"[A-Za-z0-9_]+": *[0-9]+' <<<"$MANIFESTO" | sed -E 's/"([^"]+)": *([0-9]+)/\1 \2/')
(( conferidas > 0 )) || problemas+=("o manifesto não tem contagem nenhuma")

# Abrir um XML só com o que está guardado: a prova de que pacote, índice, linha
# e dicionário combinam. O pacote vem da cópia do bucket (ou do original).
XML="sem mês no bucket para conferir"
abrir_um_xml() {
  local parte mes tabela chave objeto inicio tamanho crc dic remoto balde
  parte="$(caminhos indice | { grep nfe_documentos || caminhos indice; } | tail -n1)" || return 1
  tabela="$(cut -d. -f2 <<<"$parte")"; mes="$(cut -d. -f3 <<<"$parte")"
  restaurar_indice "$parte" || return 1
  caminhos linhas | grep -qx "linhas.$tabela.$mes.tsv" || { XML="o índice de $tabela $mes está guardado, e as linhas ainda não"; return 0; }
  restaurar_linhas "linhas.$tabela.$mes.tsv" || return 1
  if [[ -n "${SPED_COPIA_BUCKET:-}" && -n "${SPED_COPIA_ACCESS_KEY_ID:-}" ]]; then remoto=COPIA; balde="$SPED_COPIA_BUCKET/atual"
  elif [[ -n "${SPED_ORIGEM_BUCKET:-}" ]]; then remoto=ORIGEM; balde="$SPED_ORIGEM_BUCKET"
  else XML="índice e linhas de $tabela $mes restaurados; sem as variáveis do bucket para abrir um XML"; return 0; fi
  read -r chave objeto inicio tamanho crc dic < <(um "SELECT i.chave, p.objeto, i.inicio, i.tamanho, i.crc32, d.dic_id FROM xml_no_bucket i JOIN xml_pacotes p ON p.id = i.pacote_id JOIN \`$tabela\` d ON d.chave = i.chave ORDER BY RAND() LIMIT 1") || return 1
  [[ -n "${dic:-}" ]] || return 1
  source /opt/backup/copiar-arquivos.sh
  export SPED_S3_ENDPOINT="${SPED_S3_ENDPOINT:-${ARQUIVOS_S3_ENDPOINT:-}}"
  configurar_o_rclone SPED
  rclone cat "${remoto,,}:$balde/$objeto" --offset "$inicio" --count "$tamanho" >"$BASE/blob" || return 1
  [[ "$(stat -c %s "$BASE/blob")" == "$tamanho" ]] || return 1
  # O CRC32 do blob, pelo rodapé do gzip.
  [[ "$(gzip -c <"$BASE/blob" | tail -c 8 | head -c 4 | od -An -tu4 | tr -d ' ')" == "$crc" ]] || return 1
  um "SELECT TO_BASE64(dicionario) FROM dicionarios_compressao WHERE id = $dic" | sed 's/\\n//g' | base64 -d >"$BASE/dicionario" || return 1
  zstd -q -d -D "$BASE/dicionario" -c "$BASE/blob" >"$BASE/doc.xml" || return 1
  grep -q "$chave" "$BASE/doc.xml" || return 1
  XML="abriu um XML de $tabela $mes pelo pacote, índice e dicionário guardados"
}
if [[ -n "$(caminhos indice)" ]]; then
  abrir_um_xml || problemas+=("não abriu o XML de amostra com o índice e o dicionário guardados")
fi

trap - ERR
DURACAO=$(( $(date +%s) - INICIO ))
if ((${#problemas[@]})); then
  desistir "${problemas[*]}"
fi
log "teste do banco do SPED ok: $conferidas tabelas conferidas; $XML; ${DURACAO}s"
avisar_do_banco_do_sped ok "teste de restauração do banco do SPED ok: $conferidas tabelas conferidas; $XML; ${DURACAO}s"
