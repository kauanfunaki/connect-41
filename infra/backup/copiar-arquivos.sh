#!/usr/bin/env bash
# Cópia diária do bucket dos Arquivos (MIG-1120, decisão de 11/12/2026).
#
# Os Arquivos do Connect vão para o bucket R2 connect41-arquivos, e o restic do
# backup.sh copia volumes, não buckets. Este script copia o bucket dos Arquivos
# para um segundo bucket, connect41-arquivos-copia, com o rclone:
#   copia:<bucket>/atual/...               espelho do bucket dos Arquivos
#   copia:<bucket>/apagados/<AAAA-MM-DD>/  o que saiu ou mudou no espelho naquele dia
# Nada é apagado de verdade na hora: o arquivo que some do bucket dos Arquivos
# (exclusão definitiva, script errado, chave vazada) vai para apagados/<data> e
# fica lá por RETER_APAGADOS_DIAS dias (padrão 365).
#
# Duas chaves, nenhuma delas é a da app:
#   ARQUIVOS_ORIGEM_*  Object Read only, só no connect41-arquivos
#   ARQUIVOS_COPIA_*   Object Read & Write, só no connect41-arquivos-copia
# Quem rouba a chave da app apaga os Arquivos, mas não alcança a cópia.
#
# Variáveis (sem ARQUIVOS_ORIGEM_BUCKET, a cópia fica desligada e o backup segue):
#   ARQUIVOS_S3_ENDPOINT                 https://<account-id>.r2.cloudflarestorage.com
#   ARQUIVOS_ORIGEM_BUCKET               connect41-arquivos
#   ARQUIVOS_ORIGEM_ACCESS_KEY_ID, ARQUIVOS_ORIGEM_SECRET_ACCESS_KEY
#   ARQUIVOS_COPIA_BUCKET                connect41-arquivos-copia
#   ARQUIVOS_COPIA_ACCESS_KEY_ID, ARQUIVOS_COPIA_SECRET_ACCESS_KEY
#   RETER_APAGADOS_DIAS=365
#   ARQUIVOS_MAX_APAGAR=5000             trava: acima disso por rodada, o rclone para
#
# A cópia em si (copiar_um_bucket) serve também ao bucket dos XMLs do SPED, em
# copiar-sped.sh, com as variáveis SPED_*.
#
# Uso: o backup.sh chama `copiar_os_arquivos` depois dos volumes. Para rodar só
# esta parte (a primeira cópia, por exemplo): /opt/backup/agendar.sh arquivos

copia_dos_arquivos_ligada() { [[ -n "${ARQUIVOS_ORIGEM_BUCKET:-}" ]]; }

# Os dois "remotes" do rclone, só pelo ambiente deste processo: nenhum arquivo
# de configuração com chave fica no disco. As variáveis são as do prefixo:
# ARQUIVOS (aqui) ou SPED (copiar-sped.sh).
configurar_o_rclone() {
  local p="$1" endpoint id segredo
  endpoint="${p}_S3_ENDPOINT"
  export RCLONE_CONFIG_ORIGEM_TYPE=s3 RCLONE_CONFIG_COPIA_TYPE=s3
  export RCLONE_CONFIG_ORIGEM_PROVIDER=Cloudflare RCLONE_CONFIG_COPIA_PROVIDER=Cloudflare
  export RCLONE_CONFIG_ORIGEM_ENDPOINT="${!endpoint}" RCLONE_CONFIG_COPIA_ENDPOINT="${!endpoint}"
  id="${p}_ORIGEM_ACCESS_KEY_ID"; segredo="${p}_ORIGEM_SECRET_ACCESS_KEY"
  export RCLONE_CONFIG_ORIGEM_ACCESS_KEY_ID="${!id}" RCLONE_CONFIG_ORIGEM_SECRET_ACCESS_KEY="${!segredo}"
  id="${p}_COPIA_ACCESS_KEY_ID"; segredo="${p}_COPIA_SECRET_ACCESS_KEY"
  export RCLONE_CONFIG_COPIA_ACCESS_KEY_ID="${!id}" RCLONE_CONFIG_COPIA_SECRET_ACCESS_KEY="${!segredo}"
  # As chaves valem só para objetos: sem isto, o rclone tenta criar o bucket e
  # leva 403.
  export RCLONE_CONFIG_ORIGEM_NO_CHECK_BUCKET=true RCLONE_CONFIG_COPIA_NO_CHECK_BUCKET=true
  export RCLONE_CONFIG=/dev/null
}

# Imprime a frase do resultado ("espelho: N arquivos, X; apagados hoje: M") e
# devolve ≠ 0 com a frase do motivo no stderr quando falha. Com um caminho no
# primeiro argumento, grava ali também os números em JSON (json_dos_arquivos),
# que o backup.sh põe no relatório ao Connect.
#   copiar_os_arquivos [arquivo-json]
copiar_os_arquivos() {
  local reter="${RETER_APAGADOS_DIAS:-365}"
  [[ "$reter" =~ ^[0-9]+$ && "$reter" -ge 30 ]] || reter=365
  copiar_um_bucket ARQUIVOS "dos Arquivos" "${ARQUIVOS_MAX_APAGAR:-5000}" "$reter" "${1:-}" \
    --transfers 4 --checkers 8 --stats 0 --log-level ERROR
}

# O espelho de um bucket em outro, com o que sai guardado em apagados/<data>.
#   copiar_um_bucket <prefixo> <nome> <máximo de saídas> <dias dos apagados> <arquivo-json ou ""> [opções do rclone sync...]
# Dias = 0: os apagados nunca são limpos. LOG_DO_RCLONE (um descritor aberto)
# separa as linhas do rclone da frase do motivo; sem ela, as duas vão no stderr.
copiar_um_bucket() {
  local p="$1" nome="$2" maximo="$3" reter="$4" arquivo_json="$5"
  shift 5
  local faltando=() v
  for v in S3_ENDPOINT ORIGEM_ACCESS_KEY_ID ORIGEM_SECRET_ACCESS_KEY \
    COPIA_BUCKET COPIA_ACCESS_KEY_ID COPIA_SECRET_ACCESS_KEY; do
    v="${p}_$v"
    [[ -n "${!v:-}" ]] || faltando+=("$v")
  done
  if ((${#faltando[@]})); then
    echo "cópia $nome: faltam ${faltando[*]}" >&2
    return 2
  fi
  local origem="${p}_ORIGEM_BUCKET" copia="${p}_COPIA_BUCKET"
  origem="${!origem}" copia="${!copia}"
  if [[ "$origem" == "$copia" ]]; then
    echo "cópia $nome: o bucket de cópia não pode ser o próprio bucket $nome" >&2
    return 2
  fi
  configurar_o_rclone "$p"

  local hoje destino apagados saida=0
  hoje="$(date +%F)"
  destino="copia:$copia/atual"
  apagados="copia:$copia/apagados"

  # Origem vazia ou ilegível não pode virar "apagar tudo": a lista tem de vir
  # sem erro e, se o espelho já tem arquivos, a origem também tem de ter.
  local na_origem no_espelho
  na_origem="$(rclone lsf -R --files-only --fast-list "origem:$origem" 2>/dev/null | wc -l)" \
    || { echo "cópia $nome: não consegui listar o bucket $origem" >&2; return 1; }
  no_espelho="$(rclone lsf -R --files-only --fast-list "$destino" 2>/dev/null | wc -l)" || no_espelho=0
  if (( na_origem == 0 && no_espelho > 0 )); then
    echo "cópia $nome: o bucket $origem veio vazio e o espelho tem $no_espelho arquivos; nada foi mexido" >&2
    return 1
  fi

  # sync com --backup-dir: o que sairia do espelho (apagado ou trocado na
  # origem) é movido para apagados/<hoje>, nunca apagado.
  # --checksum compara pelo MD5 (o ETag do R2 nos envios de parte única, que é
  # como o Connect e o motor do SPED gravam) e pelo tamanho. Os dois vêm na
  # lista do bucket: nenhum arquivo igual é lido, e nem a data de cada um.
  rclone sync "origem:$origem" "$destino" \
    --backup-dir "$apagados/$hoje" \
    --checksum --fast-list \
    --max-delete "$maximo" \
    --retries 3 --low-level-retries 10 \
    "$@" 2>&"${LOG_DO_RCLONE:-2}" || saida=$?
  if ((saida)); then
    echo "cópia $nome: o rclone sync parou (código $saida; ver log do serviço)" >&2
    return 1
  fi

  # Retenção dos apagados: pela data no nome da pasta (a data do objeto movido
  # é a do envio original, não a da exclusão).
  local limite pasta dia
  if ((reter > 0)); then
    limite="$(date -d "$hoje - $reter days" +%F)"
    while IFS= read -r pasta; do
      dia="${pasta%/}"
      [[ "$dia" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || continue
      if [[ "$dia" < "$limite" ]]; then
        rclone purge "$apagados/$dia" --log-level ERROR || echo "cópia $nome: não consegui limpar apagados/$dia" >&2
      fi
    done < <(rclone lsf --dirs-only "$apagados" 2>/dev/null || true)
  fi

  local tamanho n_apagados n_arquivos n_bytes
  tamanho="$(rclone size --fast-list --json "$destino" 2>/dev/null || true)"
  n_apagados="$(rclone lsf -R --files-only "$apagados/$hoje" 2>/dev/null | wc -l)" || n_apagados=0
  n_arquivos="$(printf '%s' "$tamanho" | grep -o '"count":[0-9]*' | head -n1 | cut -d: -f2)" || true
  n_bytes="$(printf '%s' "$tamanho" | grep -o '"bytes":[0-9]*' | head -n1 | cut -d: -f2)" || true
  printf 'espelho: %s arquivos, %s bytes; para apagados/%s hoje: %s\n' "$n_arquivos" "$n_bytes" "$hoje" "$n_apagados"
  # Os mesmos números para o relatório ao Connect (a tela de backup), quando
  # quem chama pede: o número que o rclone não deu sai null.
  if [[ -n "$arquivo_json" ]]; then
    json_da_copia "$copia" true "$n_arquivos" "$n_bytes" "$n_apagados" >"$arquivo_json"
  fi
}

# O resultado da cópia como o relatório ao Connect leva (campo "arquivos"):
#   json_dos_arquivos <ok: true|false|null> [arquivos] [bytes] [apagados hoje]
# ok=false: a cópia falhou nesta rodada (o motivo vai no "motivo" da rodada);
# ok=null: ligada, mas a rodada parou antes de chegar nela.
json_dos_arquivos() { json_da_copia "${ARQUIVOS_COPIA_BUCKET:-}" "$@"; }

# O mesmo, para qualquer bucket de cópia:
#   json_da_copia <bucket> <ok> [arquivos] [bytes] [apagados hoje]
json_da_copia() {
  local bucket="$1" ok="$2" n
  local -a numeros=()
  for n in "${3:-}" "${4:-}" "${5:-}"; do
    [[ "$n" =~ ^[0-9]+$ ]] && numeros+=("$n") || numeros+=(null)
  done
  printf '{"ok":%s,"arquivos":%s,"bytes":%s,"apagadosHoje":%s,"bucket":%s}\n' \
    "$ok" "${numeros[0]}" "${numeros[1]}" "${numeros[2]}" "$(json_texto "$bucket")"
}

# Rodado direto (agendar.sh arquivos): só a cópia, com log e aviso de falha.
if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  set -Eeuo pipefail
  source /opt/backup/comum.sh
  copia_dos_arquivos_ligada || { log "ARQUIVOS_ORIGEM_BUCKET vazia: a cópia dos Arquivos está desligada"; exit 2; }
  log "cópia dos Arquivos: $ARQUIVOS_ORIGEM_BUCKET → ${ARQUIVOS_COPIA_BUCKET:-?}"
  if resultado="$(copiar_os_arquivos 2>"${TMPDIR:-/tmp}/erro-copia-arquivos.txt")"; then
    log "cópia dos Arquivos ok: $resultado"
  else
    motivo="$(head -c 500 "${TMPDIR:-/tmp}/erro-copia-arquivos.txt" | tr '\n' ' ')"
    log "cópia dos Arquivos falhou: $motivo"
    pingar falha "cópia dos Arquivos falhou: $motivo"
    exit 1
  fi
fi
