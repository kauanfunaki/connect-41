#!/usr/bin/env bash
# Backup do banco do SPED (o MySQL xml_vault do motor, 16/12/2026), num
# repositório restic SÓ dele: outro bucket, outra chave e outra senha.
# Ver docs/BACKUP.md, "Backup do banco do SPED".
#
# O que vai, e quando:
#   banco.estrutura.sql   o CREATE de todas as tabelas                     todo dia
#   banco.pequenas.sql    todas as tabelas, menos as citadas abaixo         todo dia
#   banco.manifesto.json  as contagens das pequenas                         todo dia
#   indice.<tab>.<AAMM>   xml_no_bucket, um mês por arquivo    quando o mês ganha pacote
#   pesadas.<tabela>.sql  SPEDs gerados, documentos de apoio…  SPED_BANCO_DIAS_DAS_PESADAS
#   linhas.<tab>.<AAMM>   cte_documentos e nfe_documentos SEM o xml_raw: os dois
#                         meses mais novos nos dias das pesadas; os outros, 1 vez por mês
# Tabela nova do motor cai nas pequenas sozinha. O XML em si não vai: está no
# bucket sped-xml-vault e na cópia dele (copiar-sped.sh).
#
# Cada arquivo é uma cópia à parte, feita por uma consulta à parte: nenhuma
# transação dura mais que SPED_BANCO_LIMITE_POR_PARTE. A cópia só passa a
# existir se a consulta terminou (--stdin-from-command): queda no meio não deixa
# cópia pela metade, e a próxima rodada faz o que falta.
#
# Variáveis (sem SPED_BANCO_MYSQL_HOST, desligado):
#   SPED_BANCO_MYSQL_HOST, _PORT=3350, _DATABASE=xml_vault, _USER, _PASSWORD
#   SPED_BANCO_RESTIC_REPOSITORY, SPED_BANCO_RESTIC_PASSWORD
#   SPED_BANCO_AWS_ACCESS_KEY_ID, SPED_BANCO_AWS_SECRET_ACCESS_KEY
#   SPED_BANCO_PING_URL            check próprio no Healthchecks (recomendado)
#   SPED_BANCO_DIAS_DAS_PESADAS="3 7"   1 = segunda … 7 = domingo
#   SPED_BANCO_DESDE=2412          o primeiro mês de documentos do banco (AAMM)
#   SPED_BANCO_LIMITE_MIN=240      não começa parte nova depois disso
#   SPED_BANCO_LIMITE_POR_PARTE=2h
#   SPED_BANCO_LIMITE_DE_ENVIO=30720    KiB por segundo
#   SPED_BANCO_RETER_DIARIOS=14  _SEMANAIS=8  _MENSAIS=12
#
# Uso: agendar.sh sped-banco           a rodada do dia
#      agendar.sh sped-banco tudo      também as pesadas e as linhas recentes, sem limite de tempo
#      agendar.sh sped-banco teste     o teste de restauração
#      agendar.sh sped-banco lista     as cópias guardadas
set -Eeuo pipefail
source /opt/backup/comum.sh
source /opt/backup/copiar-sped.sh
source /opt/backup/comum-sped-banco.sh

DOCUMENTOS="cte_documentos nfe_documentos"
PESADAS="speds_gerados speds_dominio documentos_apoio paginas_documento_apoio"
FORA_DAS_PEQUENAS="$DOCUMENTOS $PESADAS xml_no_bucket"

# ─── O lado que o restic chama: escreve UMA parte no stdout ───────────────────
# Sai com código ≠ 0 se a consulta não chegou ao fim, e o restic não guarda.
if [[ "${1:-}" == _fluxo ]]; then
  tipo="$2"; shift 2
  POR_PARTE="${SPED_BANCO_LIMITE_POR_PARTE:-2h}"
  case "$tipo" in
    dump) # opções e tabelas do mysqldump
      fim="$(mktemp)"
      timeout "$POR_PARTE" mysqldump --defaults-extra-file="$OPCOES" \
        --single-transaction --skip-lock-tables --quick --hex-blob --triggers --order-by-primary \
        --no-tablespaces --set-gtid-purged=OFF --max-allowed-packet=1G \
        "$@" | tee >(tail -c 200 >"$fim")
      sleep 1 # o tail roda num subprocesso; dá tempo de ele gravar
      grep -q "Dump completed" "$fim" || { rm -f "$fim"; echo "o dump não terminou" >&2; exit 1; }
      rm -f "$fim"
      ;;
    linhas) # <consulta> <mínimo de linhas>
      timeout "$POR_PARTE" mysql --defaults-extra-file="$OPCOES" --batch --quick -N "$MYSQL_DATABASE" -e "$1" \
        | awk -v minimo="$2" '{ print } END { if (NR < minimo) { print "vieram " NR " linhas, esperava " minimo > "/dev/stderr"; exit 1 } }'
      ;;
    *) exit 2 ;;
  esac
  exit 0
fi

MODO="${1:-dia}"
case "$MODO" in
  dia | tudo) ;;
  teste) exec /opt/backup/restaurar-sped-banco.sh teste ;;
  lista) configurar_o_banco_do_sped; exec restic snapshots --host sped ;;
  *) echo "uso: agendar.sh sped-banco [tudo|teste|lista]"; exit 2 ;;
esac

backup_do_banco_do_sped_ligado || { log "SPED_BANCO_MYSQL_HOST vazia: o backup do banco do SPED está desligado"; exit 2; }
configurar_o_banco_do_sped

# Uma por vez (a imagem não tem flock; a mesma trava da cópia do bucket).
TRAVA="${TMPDIR:-/tmp}/backup-sped-banco.trava"
trava_viva() { # <pasta> <script>
  local pid
  pid="$(cat "$1/pid" 2>/dev/null || true)"
  [[ "$pid" =~ ^[0-9]+$ && "$pid" != "$$" ]] && grep -qa "$2" "/proc/$pid/cmdline" 2>/dev/null
}
if ! mkdir "$TRAVA" 2>/dev/null; then
  sleep 1
  if trava_viva "$TRAVA" backup-sped-banco.sh; then
    log "banco do SPED: já há um backup em andamento; este não faz nada"
    exit 0
  fi
  log "trava antiga do backup do banco do SPED descartada"
  rm -rf "$TRAVA"
  mkdir "$TRAVA"
fi
echo "$$" >"$TRAVA/pid"

RODADA="$(date -u +%Y%m%dT%H%M%SZ)"
INICIO="$(date +%s)"
TMP="$(mktemp -d)"
OPCOES=""
trap 'rm -rf "$TMP" "$TRAVA" ${OPCOES:+"$OPCOES"}' EXIT
trap 'exit 143' TERM INT

desistir() { # a falha que encerra a rodada
  log "banco do SPED: $*"
  avisar_do_banco_do_sped falha "backup do banco do SPED $RODADA falhou: $*"
  trap - ERR
  exit 1
}
trap 'desistir "parou na linha $LINENO (ver log do serviço)"' ERR

avisar_do_banco_do_sped inicio "backup do banco do SPED $RODADA"
log "banco do SPED: rodada $RODADA ($MODO)"

OPCOES="$(arquivo_do_mysql)"
# TLS obrigatório, como no motor (db.py, _ssl_kwargs): o tráfego sai pela internet.
echo "ssl-mode=REQUIRED" >>"$OPCOES"
export OPCOES
consultar() { mysql --defaults-extra-file="$OPCOES" -N "$MYSQL_DATABASE" -e "$1"; }

if ! consultar "SELECT 1" >/dev/null 2>"$TMP/erro"; then
  erro="$(head -c 400 "$TMP/erro" | tr '\n' ' ')"
  desistir "não conectou no MySQL ($MYSQL_HOST:$MYSQL_PORT): ${erro//"$MYSQL_PASSWORD"/***}"
fi

# A trava de uma rodada que morreu (redeploy no meio da limpeza) barraria todas as
# seguintes. O unlock só tira as de processo morto ou com mais de 30 minutos.
restic unlock --quiet >/dev/null 2>&1 || true
if ! restic --no-lock cat config >/dev/null 2>"$TMP/erro"; then
  # Só cria se o repositório não existe: chave ou senha errada não é repositório novo.
  if grep -qiE "does not exist|no such file|unable to open config file|NoSuchKey" "$TMP/erro"; then
    log "banco do SPED: repositório restic ainda não existe — criando"
    restic init >/dev/null 2>"$TMP/erro" || desistir "não criou o repositório: $(head -c 300 "$TMP/erro" | tr '\n' ' ')"
  else
    desistir "não abriu o repositório: $(head -c 300 "$TMP/erro" | tr '\n' ' ')"
  fi
fi

# Guarda uma parte. O restic só cria a cópia se o comando saiu com 0.
#   guardar <caminho> <tags separadas por espaço> <argumentos do _fluxo…>
guardar() {
  local caminho="$1" t tags=()
  for t in $2; do tags+=(--tag "$t"); done
  shift 2
  restic backup --host sped --quiet --limit-upload "$RESTIC_LIMIT" --tag "rodada:$RODADA" "${tags[@]}" \
    --stdin-filename "$caminho" --stdin-from-command -- /opt/backup/backup-sped-banco.sh _fluxo "$@" \
    2>"$TMP/erro" || { log "banco do SPED: $caminho falhou: $(tail -c 400 "$TMP/erro" | tr '\n' ' ')"; return 1; }
}

# 1) Todo dia: a estrutura, as pequenas e o manifesto. Sem isto, a rodada falha.
TABELAS="$(consultar "SELECT table_name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE' ORDER BY table_name")"
[[ -n "$TABELAS" ]] || desistir "o banco $MYSQL_DATABASE não tem tabela nenhuma à vista do usuário $MYSQL_USER"
tem_tabela() { grep -qx "$1" <<<"$TABELAS"; }
pequenas=()
while read -r t; do
  [[ " $FORA_DAS_PEQUENAS " == *" $t "* ]] || pequenas+=("$t")
done <<<"$TABELAS"
((${#pequenas[@]})) || desistir "nenhuma tabela pequena para copiar"

guardar banco.estrutura.sql "estrutura" dump --no-data "$MYSQL_DATABASE" || desistir "a estrutura não foi copiada"
{
  printf '{\n  "rodada": "%s",\n  "contagens": {' "$RODADA"
  virgula=""
  for t in "${pequenas[@]}"; do
    printf '%s\n    "%s": %s' "$virgula" "$t" "$(consultar "SELECT COUNT(*) FROM \`$t\`")"
    virgula=","
  done
  printf '\n  }\n}\n'
} >"$TMP/manifesto.json"
guardar banco.pequenas.sql "pequenas" dump "$MYSQL_DATABASE" "${pequenas[@]}" || desistir "as tabelas pequenas não foram copiadas"
restic backup --host sped --quiet --tag manifesto --tag "rodada:$RODADA" --stdin --stdin-filename banco.manifesto.json <"$TMP/manifesto.json"
log "banco do SPED: ${#pequenas[@]} tabelas pequenas guardadas"

# 2) O resto, parte a parte. Falha de uma não impede as outras, mas avisa no fim.
falhas=()
feitas=0
adiadas=0
copias_guardadas >"$TMP/guardadas"
ultima() { awk -v p="/$1" '$2 == p' "$TMP/guardadas" | sort | tail -n1; }
idade_h() { # horas desde a última cópia; vazio se não há
  local linha; linha="$(ultima "$1")"
  [[ -n "$linha" ]] || return 0
  echo $(( ($(date +%s) - $(date -d "${linha%% *}" +%s)) / 3600 ))
}
LIMITE_MIN="${SPED_BANCO_LIMITE_MIN:-240}"
[[ "$LIMITE_MIN" =~ ^[0-9]+$ ]] || LIMITE_MIN=240
ha_tempo() { [[ "$MODO" == tudo ]] || (( $(date +%s) - INICIO < LIMITE_MIN * 60 )); }
parte() { # como o guardar, mas conta, respeita o limite e não derruba a rodada
  if ! ha_tempo; then adiadas=$((adiadas + 1)); return 0; fi
  if guardar "$@"; then feitas=$((feitas + 1)); log "banco do SPED: $1 ok"; else falhas+=("$1"); fi
  return 0
}

dia="$(date +%u)"
E_DIA=0
[[ "$MODO" == tudo || " ${SPED_BANCO_DIAS_DAS_PESADAS:-3 7} " == *" $dia "* ]] && E_DIA=1

meses=()
m="${SPED_BANCO_DESDE:-2412}"
[[ "$m" =~ ^[0-9]{2}(0[1-9]|1[0-2])$ ]] || desistir "SPED_BANCO_DESDE inválida: $m (use AAMM)"
agora_aamm="$(date +%y%m)"
while (( 10#$m <= 10#$agora_aamm )); do
  meses+=("$m")
  m="$(printf '%04d' $(( 10#${m:2} == 12 ? (10#${m:0:2} + 1) * 100 + 1 : 10#$m + 1 )))"
done
recente() { [[ "$1" == "${meses[-1]}" || ( ${#meses[@]} -gt 1 && "$1" == "${meses[-2]}" ) ]]; }

# A cópia do bucket do SPED ainda rodando: as partes grandes ficam para amanhã.
if trava_viva "$TRAVA_DO_SPED" copiar-sped.sh; then
  log "banco do SPED: a cópia do bucket do SPED está rodando; as partes grandes ficam para a próxima rodada"
  adiadas=-1
else
  # 2a) O índice do bucket: o mês volta quando ganha pacote. Vem primeiro porque,
  #     sem ele, o XML que já saiu do banco não abre.
  if tem_tabela xml_pacotes && tem_tabela xml_no_bucket; then
    for t in $DOCUMENTOS; do
      for m in "${meses[@]}"; do
        marca="$(consultar "SELECT CONCAT(COUNT(*), '-', COALESCE(SUM(documentos), 0)) FROM xml_pacotes WHERE objeto LIKE '$t/$m/%'")"
        [[ "$marca" == 0-0 ]] && continue
        [[ ",$(ultima "indice.$t.$m.tsv" | cut -d' ' -f3)," == *",pacotes:$marca,"* ]] && continue
        parte "indice.$t.$m.tsv" "indice pacotes:$marca" linhas \
          "SELECT $COLUNAS_DO_INDICE FROM xml_no_bucket FORCE INDEX (PRIMARY) WHERE tabela = $(codigo_da_tabela "$t") AND $(faixas_do_mes "$m") ORDER BY chave" "${marca#*-}"
      done
    done
  fi

  # 2b) As pesadas: nos dias delas, ou se nunca foram.
  for t in $PESADAS; do
    tem_tabela "$t" || continue
    h="$(idade_h "pesadas.$t.sql")"
    [[ -z "$h" || "$MODO" == tudo ]] || (( E_DIA && h >= 20 )) || continue
    parte "pesadas.$t.sql" "pesada" dump "$MYSQL_DATABASE" "$t"
  done

  # 2c) As linhas dos documentos: as que faltam, as recentes e, das antigas, até
  #     quatro por noite das que passaram de 28 dias. Do mês mais novo para trás.
  antigas=0
  for (( i = ${#meses[@]} - 1; i >= 0; i-- )); do
    m="${meses[i]}"
    for t in $DOCUMENTOS; do
      tem_tabela "$t" || continue
      h="$(idade_h "linhas.$t.$m.tsv")"
      if [[ -n "$h" ]]; then
        if recente "$m"; then
          [[ "$MODO" == tudo ]] || (( E_DIA && h >= 20 )) || continue
        else
          (( h >= 28 * 24 && antigas < 4 )) || continue
          antigas=$((antigas + 1))
        fi
      fi
      if ! ha_tempo; then adiadas=$((adiadas + 1)); continue; fi
      onde="$(faixas_do_mes "$m")"
      n="$(consultar "SELECT COUNT(*) FROM \`$t\` FORCE INDEX (PRIMARY) WHERE $onde")"
      (( n > 0 )) || continue
      colunas="COLUNAS_$t"
      # Documento pode ser excluído no meio: aceita 0,5% a menos, nunca metade.
      parte "linhas.$t.$m.tsv" "linhas n:$n" linhas \
        "SELECT ${!colunas} FROM \`$t\` FORCE INDEX (PRIMARY) WHERE $onde ORDER BY chave" $(( n - n / 200 - (n > 200 ? 50 : 0) ))
    done
  done
fi

# 2d) Aos domingos: a soma das linhas guardadas contra o total de cada tabela. Um
#     documento de mês fora da lista (SPED_BANCO_DESDE) ficaria sem cópia em silêncio.
if [[ "$(date +%u)" == 7 || "$MODO" == tudo ]] && (( adiadas == 0 && ${#falhas[@]} == 0 )); then
  copias_guardadas --tag linhas >"$TMP/guardadas"
  for t in $DOCUMENTOS; do
    tem_tabela "$t" || continue
    total="$(consultar "SELECT COUNT(*) FROM \`$t\`")"
    soma="$(sort "$TMP/guardadas" | awk -v p="/linhas.$t." 'index($2, p) == 1 { if (match($3, /n:[0-9]+/)) n[$2] = substr($3, RSTART + 2, RLENGTH - 2) } END { for (k in n) s += n[k]; printf "%d", s }')"
    log "banco do SPED: $t tem $total linhas, e as cópias somam $soma"
    (( total - soma <= total / 50 + 1000 )) || falhas+=("$t: $((total - soma)) linhas fora dos meses copiados")
  done
fi

# 3) Retenção, por arquivo. Só mexe no que tem cópia nova: o último nunca sai.
D="${SPED_BANCO_RETER_DIARIOS:-14}" S="${SPED_BANCO_RETER_SEMANAIS:-8}" M="${SPED_BANCO_RETER_MENSAIS:-12}"
for t in estrutura pequenas manifesto; do
  restic forget --quiet --host sped --group-by host,paths --tag "$t" --keep-daily "$D" --keep-weekly "$S" --keep-monthly "$M"
done
restic forget --quiet --host sped --group-by host,paths --tag pesada --keep-last 3 --keep-monthly 3
restic forget --quiet --host sped --group-by host,paths --tag linhas --keep-last 2
restic forget --quiet --host sped --group-by host,paths --tag indice --keep-last 3
if [[ "$(date -u +%u)" == 7 ]]; then
  log "banco do SPED: domingo, prune e check"
  restic prune --quiet
  restic check --read-data-subset=5% --quiet
fi

TAMANHO="$(restic stats --mode raw-data --quiet 2>/dev/null | awk '/Total Size/ {print $3, $4}')" || true
RESUMO="${#pequenas[@]} tabelas pequenas, $feitas parte(s) grandes$( ((adiadas > 0)) && echo ", $adiadas para a próxima rodada" || true )$( ((adiadas < 0)) && echo ", partes grandes adiadas (cópia do bucket em andamento)" || true ); repositório ${TAMANHO:-?}; $(( ($(date +%s) - INICIO) / 60 )) min"
trap - ERR
if ((${#falhas[@]})); then
  log "banco do SPED: terminou com falhas: ${falhas[*]}; $RESUMO"
  avisar_do_banco_do_sped falha "backup do banco do SPED $RODADA: falharam ${falhas[*]}; $RESUMO"
  exit 1
fi
log "banco do SPED ok: $RESUMO"
avisar_do_banco_do_sped ok "backup do banco do SPED $RODADA ok: $RESUMO"
