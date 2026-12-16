#!/usr/bin/env bash
# Cópia diária do bucket dos XMLs do SPED (MEL-890, 16/12/2026).
#
# O motor do SPED (repositório sped_generator, docs/XML-VAULT-NO-BUCKET.md) leva
# os XMLs do MySQL dele para o bucket sped-xml-vault, em pacotes de até 64 MB. O
# XML que sai do banco passa a existir só ali: esta é a segunda cópia. É a mesma
# cópia do bucket dos Arquivos (copiar_um_bucket, em copiar-arquivos.sh), com
# três diferenças:
# - roda DEPOIS do backup e em segundo plano (agendar.sh), porque a primeira
#   cópia passa de 100 GB e leva horas. Não atrasa o backup do banco, e uma
#   falha aqui não derruba a rodada: avisa à parte;
# - só uma por vez: com uma em andamento, a outra sai sem fazer nada;
# - pacote não muda nem some: mais de SPED_MAX_APAGAR saídas numa rodada é
#   defeito, e o rclone para. O que sai fica em apagados/<data> para sempre, a
#   não ser que SPED_RETER_APAGADOS_DIAS diga outra coisa.
#
# Interrompida (redeploy, queda), a próxima continua de onde parou: só vai o que
# falta no espelho.
#
# Variáveis (sem SPED_ORIGEM_BUCKET, a cópia fica desligada):
#   SPED_S3_ENDPOINT                 vazio: usa o ARQUIVOS_S3_ENDPOINT
#   SPED_ORIGEM_BUCKET               sped-xml-vault
#   SPED_ORIGEM_ACCESS_KEY_ID, SPED_ORIGEM_SECRET_ACCESS_KEY   Object Read only, só nele
#   SPED_COPIA_BUCKET                sped-xml-vault-copia
#   SPED_COPIA_ACCESS_KEY_ID, SPED_COPIA_SECRET_ACCESS_KEY     Object Read & Write, só nele
#   SPED_MAX_APAGAR=20
#   SPED_RETER_APAGADOS_DIAS=0       0 = nunca apaga; senão, pelo menos 30
#   SPED_LIMITE_DE_BANDA=30M         MB por segundo, para não tomar a rede da app; "off" tira
#   SPED_PING_URL                    opcional: um check próprio no Healthchecks (início, ok e
#                                    falha). Sem ele, só a falha avisa, no PING_URL do backup
#
# Uso: /opt/backup/agendar.sh sped (à mão), ou pelo agendador, todo dia.

copia_do_sped_ligada() { [[ -n "${SPED_ORIGEM_BUCKET:-}" ]]; }

# O resultado da última cópia, para o relatório do backup seguinte levar à tela.
ESTADO_DO_SPED="${ESTADO_DO_SPED:-/var/cache/restic/copia-do-sped.json}"

# O campo "sped" do relatório: null desligada; ligada e sem resultado ainda,
# ok=null. Nunca falha: é o backup do banco que está chamando.
json_da_copia_do_sped() {
  if ! copia_do_sped_ligada; then printf 'null'; return 0; fi
  if [[ -s "$ESTADO_DO_SPED" ]]; then json_do_arquivo "$ESTADO_DO_SPED"; else json_da_copia "${SPED_COPIA_BUCKET:-}" null; fi
}

# Grava o resultado com a hora e o motivo, trocando o arquivo de uma vez.
guardar_estado_do_sped() {
  local json="$1" motivo="${2:-}" quando m=null
  quando="$(date +%s)"
  [[ -n "$motivo" ]] && m="$(json_texto "$motivo")"
  printf '%s,"em":%s,"motivo":%s}\n' "${json%\}}" "$quando" "$m" >"$ESTADO_DO_SPED.novo" 2>/dev/null \
    && mv -f "$ESTADO_DO_SPED.novo" "$ESTADO_DO_SPED" \
    || log "não consegui guardar o resultado da cópia do SPED em $ESTADO_DO_SPED"
}

# A trava de uma por vez. A imagem não tem flock: a pasta é criada de uma vez
# só, e guarda o processo. Trava de processo que morreu (restart) é descartada.
TRAVA_DO_SPED="${TMPDIR:-/tmp}/copia-do-sped.trava"
pegar_a_trava_do_sped() {
  local tentativa pid
  for tentativa in 1 2; do
    if mkdir "$TRAVA_DO_SPED" 2>/dev/null; then echo "$$" >"$TRAVA_DO_SPED/pid"; return 0; fi
    sleep 1 # dá tempo de o dono escrever o número dele
    pid="$(cat "$TRAVA_DO_SPED/pid" 2>/dev/null || true)"
    if [[ "$pid" =~ ^[0-9]+$ && "$pid" != "$$" ]] && grep -qa "copiar-sped.sh" "/proc/$pid/cmdline" 2>/dev/null; then
      return 1
    fi
    log "trava antiga da cópia do SPED descartada (processo ${pid:-?} não está mais rodando)"
    rm -rf "$TRAVA_DO_SPED"
  done
  return 1
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  set -Eeuo pipefail
  source /opt/backup/comum.sh
  source /opt/backup/copiar-arquivos.sh
  copia_do_sped_ligada || { log "SPED_ORIGEM_BUCKET vazia: a cópia do bucket do SPED está desligada"; exit 2; }
  export SPED_S3_ENDPOINT="${SPED_S3_ENDPOINT:-${ARQUIVOS_S3_ENDPOINT:-}}"

  # ok e início só vão ao check próprio: no do backup, um "ok" daqui taparia a
  # falha do backup do banco.
  avisar_do_sped() {
    if [[ -n "${SPED_PING_URL:-}" ]]; then PING_URL="$SPED_PING_URL" pingar "$@"; elif [[ "$1" == falha ]]; then pingar "$@"; fi
  }

  if ! pegar_a_trava_do_sped; then
    log "cópia do SPED: já há uma em andamento (processo $(cat "$TRAVA_DO_SPED/pid" 2>/dev/null || echo '?')); esta não faz nada"
    # A do dia anterior ainda rodando: na primeira cópia é esperado, mas alguém precisa saber.
    desde="$(stat -c %Y "$TRAVA_DO_SPED/pid" 2>/dev/null || date +%s)"
    if (( $(date +%s) - desde > 20 * 3600 )); then
      avisar_do_sped falha "a cópia do bucket do SPED está rodando há mais de 20 horas (ver log do serviço)"
    fi
    exit 0
  fi
  TMP_DO_SPED="$(mktemp -d)"
  trap 'rm -rf "$TMP_DO_SPED" "$TRAVA_DO_SPED"' EXIT
  trap 'exit 143' TERM INT

  reter="${SPED_RETER_APAGADOS_DIAS:-0}"
  [[ "$reter" =~ ^[0-9]+$ ]] && (( reter == 0 || reter >= 30 )) || reter=0
  maximo="${SPED_MAX_APAGAR:-20}"
  [[ "$maximo" =~ ^[0-9]+$ ]] || maximo=20

  log "cópia do SPED: $SPED_ORIGEM_BUCKET → ${SPED_COPIA_BUCKET:-?}"
  avisar_do_sped inicio "cópia do bucket do SPED"
  # O andamento do rclone vai ao log a cada 10 minutos; a frase do motivo, ao arquivo.
  exec {LOG_DO_RCLONE}>&2
  if resultado="$(copiar_um_bucket SPED "do SPED" "$maximo" "$reter" "$TMP_DO_SPED/numeros.json" \
      --transfers 4 --checkers 8 --bwlimit "${SPED_LIMITE_DE_BANDA:-30M}" \
      --stats 10m --stats-one-line --stats-log-level NOTICE --log-level NOTICE 2>"$TMP_DO_SPED/erro.txt")"; then
    guardar_estado_do_sped "$(cat "$TMP_DO_SPED/numeros.json")"
    log "cópia do SPED ok: $resultado"
    avisar_do_sped ok "cópia do bucket do SPED ok: $resultado"
  else
    motivo="$(head -c 500 "$TMP_DO_SPED/erro.txt" | tr '\n' ' ')"
    guardar_estado_do_sped "$(json_da_copia "${SPED_COPIA_BUCKET:-}" false)" "$motivo"
    log "cópia do SPED falhou: $motivo"
    avisar_do_sped falha "cópia do SPED falhou: $motivo"
    exit 1
  fi
fi
