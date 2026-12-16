#!/usr/bin/env bash
# O que o backup e o teste de restauração do banco do SPED têm em comum.
# Carregado com `source`, depois do comum.sh e do copiar-sped.sh.

backup_do_banco_do_sped_ligado() { [[ -n "${SPED_BANCO_MYSQL_HOST:-}" ]]; }

# Passa as variáveis SPED_BANCO_* para os nomes que o restic, o mysql e o
# comum.sh leem, SÓ neste processo. Todas são trocadas, inclusive as vazias: uma
# esquecida não pode cair na do Connect e gravar um repositório no outro.
configurar_o_banco_do_sped() {
  exigir SPED_BANCO_RESTIC_REPOSITORY SPED_BANCO_RESTIC_PASSWORD \
    SPED_BANCO_AWS_ACCESS_KEY_ID SPED_BANCO_AWS_SECRET_ACCESS_KEY
  if [[ "$SPED_BANCO_RESTIC_REPOSITORY" == "${RESTIC_REPOSITORY:-}" ]]; then
    log "SPED_BANCO_RESTIC_REPOSITORY é o repositório do Connect: use um bucket próprio"
    exit 2
  fi
  PING_DO_CONNECT="${PING_URL:-}"
  export RESTIC_REPOSITORY="$SPED_BANCO_RESTIC_REPOSITORY" RESTIC_PASSWORD="$SPED_BANCO_RESTIC_PASSWORD"
  export AWS_ACCESS_KEY_ID="$SPED_BANCO_AWS_ACCESS_KEY_ID" AWS_SECRET_ACCESS_KEY="$SPED_BANCO_AWS_SECRET_ACCESS_KEY"
  unset RESTIC_PASSWORD_FILE RESTIC_PASSWORD_COMMAND RESTIC_REPOSITORY_FILE AWS_SESSION_TOKEN AWS_PROFILE MYSQL_PASSWORD_FILE
  export MYSQL_HOST="${SPED_BANCO_MYSQL_HOST:-}" MYSQL_PORT="${SPED_BANCO_MYSQL_PORT:-3350}"
  export MYSQL_USER="${SPED_BANCO_MYSQL_USER:-}" MYSQL_PASSWORD="${SPED_BANCO_MYSQL_PASSWORD:-}"
  export MYSQL_DATABASE="${SPED_BANCO_MYSQL_DATABASE:-xml_vault}"
  export RESTIC_LIMIT="${SPED_BANCO_LIMITE_DE_ENVIO:-30720}"
  [[ "$RESTIC_LIMIT" =~ ^[0-9]+$ ]] || RESTIC_LIMIT=30720
}

# ok e início só vão ao check próprio: no do backup do Connect, um "ok" daqui
# taparia a falha de lá. Sem o próprio, só a falha avisa, no do Connect.
avisar_do_banco_do_sped() {
  if [[ -n "${SPED_BANCO_PING_URL:-}" ]]; then
    PING_URL="$SPED_BANCO_PING_URL" pingar "$@"
  elif [[ "$1" == falha ]]; then
    PING_URL="$PING_DO_CONNECT" pingar "$@"
  fi
}

# As cópias guardadas, uma por linha: "<quando> <caminho> <tag,tag,…>".
copias_guardadas() {
  restic snapshots --host sped --json "$@" \
    | { grep -o '{"time":"[^"]*"[^]]*"paths":\[[^]]*\][^]]*"tags":\[[^]]*\]' || true; } \
    | sed -E 's/^\{"time":"([^"]*)".*"paths":\["([^"]*)"\].*"tags":\[([^]]*)\]$/\1 \2 \3/; s/"//g'
}

# A condição das chaves de um mês (AAMM nas posições 3 a 6 da chave): uma faixa
# por código de UF, para andar pela chave primária. "Z" porque o CNPJ da chave
# pode ter letra.
faixas_do_mes() {
  local mes="$1" uf saida=""
  for uf in $(seq 10 99); do
    saida+="${saida:+ OR }(chave > '$uf$mes' AND chave <= '$uf${mes}ZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ')"
  done
  printf '(%s)' "$saida"
}

# As quatro famílias de parte por mês: de onde sai, o filtro e as colunas.
#   linhas.<tabela>.<AAMM>.tsv   as linhas dos documentos, SEM o XML
#   indice.<tabela>.<AAMM>.tsv   onde cada XML mora nos pacotes do bucket
COLUNAS_cte_documentos="chave, route_id, data_rota, step_type, dic_id, baixado_em"
COLUNAS_nfe_documentos="chave, cnpj_dest, dic_id, baixado_em"
COLUNAS_DO_INDICE="tabela, chave, pacote_id, inicio, tamanho, crc32"
codigo_da_tabela() { if [[ "$1" == cte_documentos ]]; then echo 1; else echo 2; fi; }
