#!/usr/bin/env bash
# Backup diário do Connect 41: dump do MySQL + volumes de arquivos → restic (R2).
#
# Variáveis (no serviço do EasyPanel; nunca no repositório):
#   MYSQL_HOST, MYSQL_PORT=3306, MYSQL_DATABASE=connect41
#   MYSQL_USER, MYSQL_PASSWORD (ou MYSQL_PASSWORD_FILE) — conta só de leitura
#   RESTIC_REPOSITORY  ex.: s3:https://<conta>.r2.cloudflarestorage.com/<bucket>/connect41
#   RESTIC_PASSWORD    senha do repositório (guardar também FORA da VPS)
#   AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY — token do R2 com escrita só neste bucket
#   VOLUMES            pastas montadas a copiar, separadas por espaço — as seis do
#                      Connect: "/volumes/storage /volumes/documents /volumes/avatars
#                      /volumes/companies /volumes/workspaces /volumes/manual-covers"
#   PING_URL           opcional, mas sem ele ninguém fica sabendo da falha
#   RETER_DIARIOS=14  RETER_SEMANAIS=8  RETER_MENSAIS=12
#   ARQUIVOS_ORIGEM_BUCKET e as ARQUIVOS_* — opcionais: a cópia diária do bucket dos
#                      Arquivos para o bucket de cópia (ver copiar-arquivos.sh)
#   CONNECT_URL, CONNECT_TOKEN — opcionais: o relatório da rodada para a tela de
#                      backup do Connect (ver comum.sh)
#   PEDIDO_DO_CONNECT  posto pelo agendador quando a rodada atende um pedido da tela
set -Eeuo pipefail
source /opt/backup/comum.sh
source /opt/backup/copiar-arquivos.sh
source /opt/backup/copiar-sped.sh

exigir RESTIC_REPOSITORY
[[ -n "${RESTIC_PASSWORD:-}${RESTIC_PASSWORD_FILE:-}" ]] || { log "defina RESTIC_PASSWORD"; exit 2; }
# Sem MYSQL_HOST, a instância só copia os volumes (a da máquina da app).
[[ -n "${MYSQL_HOST:-}${VOLUMES:-}" ]] || { log "nada a copiar: defina MYSQL_HOST e/ou VOLUMES"; exit 2; }

RODADA="$(date -u +%Y%m%dT%H%M%SZ)"
INICIO="$(date +%s)"
TMP="$(mktemp -d)"
OPCOES=""
MOTIVO=""
pastas=()
trap 'rm -rf "$TMP" ${OPCOES:+"$OPCOES"}' EXIT

# A falha: guarda o motivo para o aviso e o relatório, e derruba a rodada.
falhar() { MOTIVO="$*"; log "$*"; return 1; }

# O relatório da rodada ao Connect (FUN-1296). Na falha, sem a lista das cópias.
relatorio_do_backup() {
  local ok="$1" arq="$TMP/relatorio.json" pedido=null motivo=null snapshots=null estatisticas=null volumes="" p
  [[ -n "${PEDIDO_DO_CONNECT:-}" ]] && pedido="$(json_texto "$PEDIDO_DO_CONNECT")"
  [[ -n "$MOTIVO" ]] && motivo="$(json_texto "$MOTIVO")"
  if [[ "$ok" == true ]]; then
    restic snapshots --host connect41 --json >"$TMP/snapshots.json" 2>/dev/null || true
    restic stats --mode raw-data --json >"$TMP/stats.json" 2>/dev/null || true
    snapshots="$(json_do_arquivo "$TMP/snapshots.json")"
    estatisticas="$(json_do_arquivo "$TMP/stats.json")"
  fi
  for p in "${pastas[@]}"; do volumes+="${volumes:+,}$(json_texto "$p")"; done
  {
    printf '{"versao":1,"tipo":"backup","rodada":"%s","inicio":%s,"fim":%s,"ok":%s' "$RODADA" "$INICIO" "$(date +%s)" "$ok"
    printf ',"motivo":%s,"pedido":%s' "$motivo" "$pedido"
    printf ',"manifesto":%s' "$(json_do_arquivo "$TMP/manifesto.json")"
    printf ',"resumos":{"mysql":%s,"volumes":%s}' "$(json_do_arquivo "$TMP/resumo-mysql.json")" "$(json_do_arquivo "$TMP/resumo-volumes.json")"
    printf ',"volumes":[%s],"snapshots":%s,"estatisticas":%s' "$volumes" "$snapshots" "$estatisticas"
    printf ',"arquivos":%s' "$(json_da_copia_dos_arquivos)"
    # A do SPED roda depois desta rodada: vai o resultado da última que terminou.
    printf ',"sped":%s' "$(json_da_copia_do_sped)"
    printf ',"configuracao":%s}\n' "$(json_da_configuracao)"
  } >"$arq"
  relatar "$arq"
}

# O campo "arquivos" do relatório: null com a cópia do bucket desligada; com
# ela ligada, o que o passo 3b gravou ou, se a rodada parou antes, ok=null.
json_da_copia_dos_arquivos() {
  if ! copia_dos_arquivos_ligada; then printf 'null'; return 0; fi
  if [[ -s "$TMP/arquivos.json" ]]; then json_do_arquivo "$TMP/arquivos.json"; else json_dos_arquivos null; fi
}

ao_falhar() {
  local linha="$1"
  [[ -n "$MOTIVO" ]] || MOTIVO="o backup parou na linha $linha (ver log do serviço)"
  pingar falha "backup $RODADA falhou: $MOTIVO"
  relatorio_do_backup false || true
}
trap 'ao_falhar $LINENO' ERR

# A linha de resumo do `restic backup --json` (message_type "summary").
guardar_resumo() { grep '"message_type":"summary"' | tail -n1 >"$1" || true; }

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
# A primeira consulta guarda o erro do mysql: sem ele, o "não conectou" não
# dizia se foi a rede, a senha, a permissão ou a chave pública. A mensagem do
# cliente não traz a senha (vem do arquivo de opções); mesmo assim, qualquer
# trecho igual a ela sai trocado por "***" antes de ir ao log.
ERRO_DO_MYSQL="$TMP/erro_do_mysql.txt"
VERSAO="$(mysql --defaults-extra-file="$OPCOES" -N -e 'SELECT VERSION()' 2>"$ERRO_DO_MYSQL" || true)"
if [[ -z "$VERSAO" ]]; then
  ERRO="$(head -c 500 "$ERRO_DO_MYSQL" | tr '\n' ' ')"
  SENHA_LIDA="${MYSQL_PASSWORD:-}"
  [[ -z "$SENHA_LIDA" && -n "${MYSQL_PASSWORD_FILE:-}" ]] && SENHA_LIDA="$(cat "$MYSQL_PASSWORD_FILE" 2>/dev/null || true)"
  [[ -n "$SENHA_LIDA" ]] && ERRO="${ERRO//"$SENHA_LIDA"/***}"
  unset SENHA_LIDA
  # O falhar() já escreve a frase no log e a leva ao relatório e ao PING_URL.
  falhar "não conectou no MySQL ($MYSQL_HOST:$MYSQL_PORT): ${ERRO:-sem mensagem do cliente}"
fi
rm -f "$ERRO_DO_MYSQL"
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
#    --json: a linha de resumo (tamanho, o que entrou de novo) vai no relatório.
log "dump do banco $MYSQL_DATABASE"
mysqldump --defaults-extra-file="$OPCOES" \
  --single-transaction --quick --hex-blob \
  --routines --triggers --events \
  --no-tablespaces --set-gtid-purged=OFF \
  --databases "$MYSQL_DATABASE" \
  | tee >(tail -c 200 >"$TMP/fim-do-dump") \
  | restic backup --stdin --stdin-filename "$MYSQL_DATABASE.sql" \
      --tag mysql --tag "rodada:$RODADA" --host connect41 --quiet --json \
  | guardar_resumo "$TMP/resumo-mysql.json"
sleep 1 # o tail roda num subprocesso; dá tempo de ele gravar
grep -q "Dump completed" "$TMP/fim-do-dump" || falhar "o dump não terminou (sem 'Dump completed')"

restic backup --stdin --stdin-filename manifesto.json --tag manifesto --tag "rodada:$RODADA" \
  --host connect41 --quiet <"$TMP/manifesto.json"
else
  log "MYSQL_HOST vazia: esta instância não copia o banco"
fi

# 3) Volumes de arquivos (storage/, documents/, uploads/). O restic guarda só o que mudou.
if [[ -n "${VOLUMES:-}" ]]; then
  read -r -a pastas <<<"$VOLUMES"
  for p in "${pastas[@]}"; do [[ -d "$p" ]] || falhar "volume não montado: $p"; done
  log "volumes: ${pastas[*]}"
  restic backup "${pastas[@]}" --tag volumes --tag "rodada:$RODADA" --host connect41 --quiet --json \
    | guardar_resumo "$TMP/resumo-volumes.json"
else
  log "VOLUMES vazia: os arquivos (storage/, uploads/) NÃO estão sendo copiados"
fi

# 3b) Bucket dos Arquivos (MIG-1120): cópia para o bucket de cópia, com o que
#     sai guardado em apagados/<data>. Desligada sem ARQUIVOS_ORIGEM_BUCKET.
RESULTADO_ARQUIVOS=""
if copia_dos_arquivos_ligada; then
  log "cópia dos Arquivos: $ARQUIVOS_ORIGEM_BUCKET → ${ARQUIVOS_COPIA_BUCKET:-?}"
  # Os números vão também em $TMP/arquivos.json, para o relatório ao Connect.
  # Na falha, o relatório leva ok=false e o motivo vai no "motivo" da rodada.
  RESULTADO_ARQUIVOS="$(copiar_os_arquivos "$TMP/arquivos.json" 2>"$TMP/erro-arquivos.txt")" \
    || { json_dos_arquivos false >"$TMP/arquivos.json"; falhar "$(head -c 500 "$TMP/erro-arquivos.txt" | tr '\n' ' ')"; }
  log "cópia dos Arquivos ok: $RESULTADO_ARQUIVOS"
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

TAMANHO="$(restic stats --mode raw-data --quiet 2>/dev/null | awk '/Total Size/ {print $3, $4}')" || true
log "ok — repositório com ${TAMANHO:-?}"
pingar ok "backup $RODADA ok; repositório ${TAMANHO:-?};${RESULTADO_ARQUIVOS:+ arquivos: $RESULTADO_ARQUIVOS;} $(tr -d '\n ' <"$TMP/manifesto.json" 2>/dev/null || true)"
trap - ERR
relatorio_do_backup true
