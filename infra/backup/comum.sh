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
    # O MySQL da produção não usa TLS e o usuário é caching_sha2_password: com o
    # cache do servidor vazio (logo depois de um restart do MySQL), o primeiro
    # login sem TLS só passa se o cliente pedir a chave pública do servidor.
    # Sem isto, a cópia da madrugada depois de um restart falhava com "não
    # conectou no MySQL". Vale para o mysql e o mysqldump, que leem o [client]
    # (os dois do MySQL 9.7 da imagem aceitam a opção).
    echo "get-server-public-key=1"
  } >"$arq"
  echo "$arq"
}

# Tabelas cuja contagem vai no manifesto e é conferida na restauração.
TABELAS_CONFERIDAS="${TABELAS_CONFERIDAS:-companies users fiscal_documents drive_folders drive_files audit_logs notifications _prisma_migrations}"

# ─── A conversa com o Connect (09/12/2026, FUN-1296) ─────────────────────────
#
# O serviço manda um relatório JSON ao Connect no fim de cada backup e de cada
# teste, e o agendador pergunta a cada 5 minutos se há pedido ("Fazer cópia
# agora", "Teste de restauração agora"). As duas variáveis são opcionais: sem
# elas, o serviço funciona como antes, só sem falar com o Connect. O relatório
# leva datas, tamanhos, códigos de cópia, pastas, nomes de tabela e contagens:
# nunca a senha do restic, a chave do R2 nem dado de cliente.
#   CONNECT_URL    ex.: http://connect41_app:3000 (rede interna do EasyPanel) ou https://app.<domínio>
#   CONNECT_TOKEN  a chave bkp_… criada em Configurações › Plataforma › Backup

falar_com_o_connect() { [[ -n "${CONNECT_URL:-}" && -n "${CONNECT_TOKEN:-}" ]]; }

# Texto como string JSON, entre aspas: corta em 500 letras, escapa \ e " e tira
# os caracteres de controle.
json_texto() {
  local s="${1:0:500}"
  s="${s//\\/\\\\}"
  s="${s//\"/\\\"}"
  s="$(printf '%s' "$s" | tr -d '\000-\037')" || true
  printf '"%s"' "$s"
}

# O conteúdo de um arquivo que deve ser JSON (objeto ou lista); senão, null.
json_do_arquivo() {
  local arq="$1" primeiro=""
  if [[ -s "$arq" ]]; then primeiro="$(tr -d ' \t\r\n' <"$arq" | head -c 1)" || true; fi
  if [[ "$primeiro" == "{" || "$primeiro" == "[" ]]; then cat "$arq"; else printf 'null'; fi
}

# O destino sem o endereço da conta: "R2/S3 · connect41-backup/connect41" ou "pasta local /repositorio".
destino_do_repositorio() {
  local r="${RESTIC_REPOSITORY:-}" resto
  case "$r" in
    s3:*) resto="${r#s3:}"; resto="${resto#*://}"; printf 'R2/S3 · %s' "${resto#*/}" ;;
    /*) printf 'pasta local %s' "$r" ;;
    *) printf '%s' "${r%%:*}" ;;
  esac
}

# A configuração que a tela mostra em "Como está configurado".
json_da_configuracao() {
  local aviso=false versao
  if [[ -n "${PING_URL:-}" ]]; then aviso=true; fi
  versao="$(restic version 2>/dev/null | awk '{print $2}')" || true
  printf '{"hora":%s,"dia_do_teste":%s,"reter":{"diarios":%s,"semanais":%s,"mensais":%s},"destino":%s,"aviso_externo":%s,"versao_restic":%s,"fuso":%s}' \
    "$(json_texto "${HORA_DO_BACKUP:-03:15}")" "${DIA_DO_TESTE_DE_RESTAURACAO:-1}" \
    "${RETER_DIARIOS:-14}" "${RETER_SEMANAIS:-8}" "${RETER_MENSAIS:-12}" \
    "$(json_texto "$(destino_do_repositorio)")" "$aviso" "$(json_texto "${versao:-?}")" "$(json_texto "$(date +%Z)")"
}

# POST autenticado ao Connect. A chave vai por arquivo de cabeçalho (chmod 600),
# para não aparecer no `ps`. Imprime a resposta; falha devolve código ≠ 0.
#   chamar_o_connect <caminho> [arquivo-do-corpo]
chamar_o_connect() {
  local caminho="$1" corpo="${2:-}" cab saida=0
  cab="$(mktemp)"
  chmod 600 "$cab"
  printf 'Authorization: Bearer %s\n' "$CONNECT_TOKEN" >"$cab"
  if [[ -n "$corpo" ]]; then
    curl -fsS -m 30 -H @"$cab" -H "Content-Type: application/json" --data-binary @"$corpo" "${CONNECT_URL%/}$caminho" || saida=$?
  else
    curl -fsS -m 30 -H @"$cab" -X POST "${CONNECT_URL%/}$caminho" || saida=$?
  fi
  rm -f "$cab"
  return "$saida"
}

# Manda o relatório (o arquivo JSON). Nunca derruba a rodada: sem as variáveis,
# ou com o Connect fora do ar, só fica no log — o Healthchecks segue avisando.
relatar() {
  local arq="$1"
  if ! falar_com_o_connect; then
    log "CONNECT_URL/CONNECT_TOKEN vazias: o Connect não recebe este relatório"
    return 0
  fi
  local tentativa
  for tentativa in 1 2 3; do
    if chamar_o_connect /api/plataforma/backup/relatorio "$arq" >/dev/null; then
      log "relatório entregue ao Connect"
      return 0
    fi
    sleep $((tentativa * 10))
  done
  log "não consegui mandar o relatório ao Connect"
  return 0
}

# Pergunta ao Connect se há pedido. Imprime "<id> <backup|teste>" ou nada.
buscar_pedido() {
  falar_com_o_connect || return 0
  local resposta id tipo
  resposta="$(chamar_o_connect /api/plataforma/backup/pedidos 2>/dev/null)" || { log "não consegui perguntar ao Connect se há pedido"; return 0; }
  id="$(printf '%s' "$resposta" | grep -o '"id":"[0-9a-f-]\{36\}"' | head -n1 | cut -d'"' -f4)" || true
  tipo="$(printf '%s' "$resposta" | grep -o '"tipo":"\(backup\|teste\)"' | head -n1 | cut -d'"' -f4)" || true
  if [[ -n "$id" && -n "$tipo" ]]; then printf '%s %s\n' "$id" "$tipo"; fi
  return 0
}
