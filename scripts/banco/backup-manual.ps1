# Backup manual do banco de produção do Connect, com teste de restauração.
#
# Rodar na pasta do connect-41 (onde está o .env que aponta para a produção),
# no PowerShell, com o Docker Desktop aberto:
#
#   powershell -ExecutionPolicy Bypass -File scripts\banco\backup-manual.ps1
#
# O que faz:
#   1. lê a DATABASE_URL do .env (a senha vai para um arquivo temporário, apagado no fim; nada é impresso);
#   2. conta as linhas de 7 tabelas na produção e anota a última migration (só leitura);
#   3. tira o dump completo e consistente (mysqldump --single-transaction, sem travar a app), comprimido;
#   4. confere que o dump chegou ao fim e calcula o SHA-256;
#   5. restaura num MySQL descartável (contêiner temporário, mesma versão 9 da produção)
#      no banco connect41_verificacao e compara as contagens; depois apaga o contêiner.
#
# Não grava nada na produção. Tempo esperado: de 10 a 40 minutos, conforme a internet.

param(
  [string]$Destino = (Join-Path $env:USERPROFILE "Documents\Backups-Connect"),
  [switch]$SemRestauracao,
  [string]$ArquivoEnv = ".env"
)

$ErrorActionPreference = "Stop"
$imagem = "mysql:9"
$tabelas = @("companies", "users", "fiscal_documents", "drive_files", "audit_logs", "notifications", "_prisma_migrations")

# Comando que pode escrever no stderr sem ser erro (ping, stop): no PowerShell 5.1, stderr
# redirecionado vira erro fatal com ErrorActionPreference = Stop.
function Invoke-DockerQuieto {
  param([string[]]$Argumentos)
  $antes = $ErrorActionPreference; $ErrorActionPreference = "Continue"
  try { & docker @Argumentos *> $null; return $LASTEXITCODE } finally { $ErrorActionPreference = $antes }
}

function Invoke-Docker {
  param([string[]]$Argumentos)
  & docker @Argumentos
  if ($LASTEXITCODE -ne 0) { throw "docker falhou (código $LASTEXITCODE): docker $($Argumentos[0]) ..." }
}

# --- 1. Credenciais do .env ---------------------------------------------------
if (-not (Test-Path $ArquivoEnv)) { throw "Rode na pasta do connect-41: não achei o $ArquivoEnv aqui." }
$linha = Get-Content $ArquivoEnv | Where-Object { $_ -match '^\s*DATABASE_URL\s*=' } | Select-Object -First 1
if (-not $linha) { throw "O .env não tem DATABASE_URL." }
$valor = ($linha -replace '^\s*DATABASE_URL\s*=\s*', '').Trim().Trim('"').Trim("'")
try { $u = [System.Uri]$valor } catch { throw "A DATABASE_URL do .env não é uma URL válida (o valor não é mostrado)." }
$partes = $u.UserInfo.Split(":", 2)
$usuario = [uri]::UnescapeDataString($partes[0])
$senha = [uri]::UnescapeDataString($partes[1])
$hostDb = $u.Host
$porta = if ($u.Port -gt 0) { $u.Port } else { 3306 }
$banco = $u.AbsolutePath.TrimStart("/")
if ($banco -ne "connect41") { throw "A DATABASE_URL aponta para o banco '$banco', não para connect41." }

New-Item -ItemType Directory -Force $Destino | Out-Null
$tmp = Join-Path $env:TEMP ("connect41-backup-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory $tmp | Out-Null
$restauracao = "connect41-restauracao-" + (Get-Date -Format "HHmmss")
$restauracaoSubiu = $false

try {
  # O MySQL ignora arquivo de opções gravável por todos (como aparece um bind mount do Windows):
  # cada comando copia para /tmp dentro do contêiner e faz chmod 600 antes de usar.
  $senhaCnf = $senha.Replace('\', '\\').Replace('"', '\"')
  $cnf = "[client]`nhost=$hostDb`nport=$porta`nuser=$usuario`npassword=`"$senhaCnf`"`ndefault-character-set=utf8mb4`nget-server-public-key=1`n"
  [IO.File]::WriteAllText((Join-Path $tmp "my.cnf"), $cnf)
  $senha = $null; $senhaCnf = $null; $cnf = $null
  $prep = "cp /cnf/my.cnf /tmp/c && chmod 600 /tmp/c"

  $carimbo = Get-Date -Format "yyyy-MM-dd_HHmm"
  $arquivo = "connect41_$carimbo.sql.gz"
  Write-Host "Destino: $Destino\$arquivo"
  Write-Host "Servidor: o da DATABASE_URL do .env, porta $porta (só leitura)"

  # --- 2. Contagens e última migration na produção ---------------------------
  # O SQL vai por arquivo: o PowerShell 5.1 não escapa aspas dentro de argumento de programa externo.
  Write-Host "`n[1/4] Contando as linhas na produção..."
  $lista = ($tabelas | ForEach-Object { "'$_'" }) -join ","
  [IO.File]::WriteAllText((Join-Path $tmp "info.sql"), "SELECT VERSION(); SELECT IFNULL((SELECT variable_value FROM performance_schema.session_status WHERE variable_name = 'Ssl_cipher'), ''); SELECT table_name FROM information_schema.tables WHERE table_schema = 'connect41' AND table_name IN ($lista);")
  $saidaInfo = @(Invoke-Docker @("run", "--rm", "-v", "${tmp}:/cnf:ro", $imagem, "bash", "-c", "$prep && mysql --defaults-extra-file=/tmp/c -N connect41 < /cnf/info.sql"))
  $versao = $saidaInfo[0]
  $tls = if ($saidaInfo[1]) { "sim ($($saidaInfo[1]))" } else { "não" }
  $existentes = @($saidaInfo | Select-Object -Skip 2 | Where-Object { $tabelas -contains $_ })
  $faltando = @($tabelas | Where-Object { $existentes -notcontains $_ })
  if ($faltando.Count) { Write-Host "   (não existem neste banco: $($faltando -join ', '))" }
  $sqlContagem = (($existentes | ForEach-Object { "SELECT '$_', COUNT(*) FROM $_" }) -join " UNION ALL ") + ";"
  [IO.File]::WriteAllText((Join-Path $tmp "contagem.sql"), $sqlContagem)
  $saidaContagem = @(Invoke-Docker @("run", "--rm", "-v", "${tmp}:/cnf:ro", $imagem, "bash", "-c", "$prep && mysql --defaults-extra-file=/tmp/c -N connect41 < /cnf/contagem.sql"))
  $ultimaMigration = ""
  if ($existentes -contains "_prisma_migrations") {
    [IO.File]::WriteAllText((Join-Path $tmp "ultima.sql"), "SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 1;")
    $ultimaMigration = "$(Invoke-Docker @("run", "--rm", "-v", "${tmp}:/cnf:ro", $imagem, "bash", "-c", "$prep && mysql --defaults-extra-file=/tmp/c -N connect41 < /cnf/ultima.sql"))".Trim()
  }
  $producao = @{}
  foreach ($l in $saidaContagem) { $c = $l -split "`t"; $producao[$c[0]] = [int64]$c[1] }
  Write-Host "   MySQL $versao; TLS nesta conexão do cliente mysql: $tls"
  Write-Host "   Última migration aplicada: $ultimaMigration"
  $existentes | ForEach-Object { Write-Host ("   {0,-20} {1,12:N0}" -f $_, $producao[$_]) }

  # --- 3. Dump ---------------------------------------------------------------
  # Sem --databases: o arquivo não traz CREATE DATABASE/USE e pode ser restaurado em qualquer banco.
  Write-Host "`n[2/4] Dump em andamento (não feche esta janela)..."
  $dump = "set -o pipefail; $prep && mysqldump --defaults-extra-file=/tmp/c --single-transaction --quick --hex-blob --routines --triggers --events --no-tablespaces --set-gtid-purged=OFF connect41 | gzip -6 > /out/$arquivo.parcial && mv /out/$arquivo.parcial /out/$arquivo"
  $inicio = Get-Date
  Invoke-Docker @("run", "--rm", "-v", "${tmp}:/cnf:ro", "-v", "${Destino}:/out", $imagem, "bash", "-c", $dump) | Out-Null
  $caminho = Join-Path $Destino $arquivo
  $tamanho = (Get-Item $caminho).Length
  Write-Host ("   Pronto em {0:N0} min: {1:N1} MB comprimidos" -f ((Get-Date) - $inicio).TotalMinutes, ($tamanho / 1MB))

  # --- 4. Conferência do arquivo ---------------------------------------------
  Write-Host "`n[3/4] Conferindo o arquivo..."
  $fim = Invoke-Docker @("run", "--rm", "-v", "${Destino}:/out:ro", $imagem, "bash", "-c", "zcat /out/$arquivo | tail -n 1")
  if (-not ($fim -match "Dump completed")) { throw "O dump não terminou: falta a linha 'Dump completed'. Rode de novo." }
  $hash = (Get-FileHash $caminho -Algorithm SHA256).Hash.ToLower()
  "$hash  $arquivo" | Set-Content -Encoding ascii "$caminho.sha256"
  # O .json ao lado do arquivo é o que se registra na tela Configurações › Plataforma › Backup
  # (09/12/2026, FUN-1296): o nome, o SHA-256, o tamanho, as contagens e o resultado final.
  # Nasce "INCOMPLETO" e é regravado no fim com "BACKUP OK", "FALHOU" ou "SEM RESTAURACAO".
  $manifesto = [ordered]@{ arquivo = $arquivo; sha256 = $hash; tamanho_bytes = $tamanho; mysql = $versao; ultima_migration = $ultimaMigration; contagens_producao = $producao; feito_em = (Get-Date).ToString("s"); resultado = "INCOMPLETO" }
  $gravarManifesto = { param($resultado) $manifesto.resultado = $resultado; $manifesto | ConvertTo-Json | Set-Content -Encoding utf8 "$caminho.json" }
  & $gravarManifesto "INCOMPLETO"
  Write-Host "   'Dump completed' presente; SHA-256 em $arquivo.sha256"

  if ($SemRestauracao) { & $gravarManifesto "SEM RESTAURACAO"; Write-Host "`nRestauração pulada (-SemRestauracao)."; return }

  # --- 5. Restauração num MySQL descartável ----------------------------------
  Write-Host "`n[4/4] Restaurando num MySQL descartável para conferir (connect41_verificacao)..."
  $senhaLocal = [guid]::NewGuid().ToString("N")
  $restauracaoSubiu = $true
  Invoke-Docker @("run", "-d", "--rm", "--name", $restauracao, "-e", "MYSQL_ROOT_PASSWORD=$senhaLocal", "-e", "MYSQL_DATABASE=connect41_verificacao", "-v", "${Destino}:/in:ro", "-v", "${tmp}:/cnf:ro", $imagem) | Out-Null
  $pronto = $false
  for ($i = 0; $i -lt 90 -and -not $pronto; $i++) {
    Start-Sleep -Seconds 2
    if ((Invoke-DockerQuieto @("exec", $restauracao, "mysql", "-uroot", "-p$senhaLocal", "-e", "SELECT 1", "connect41_verificacao")) -eq 0) { $pronto = $true }
  }
  if (-not $pronto) { throw "O MySQL descartável não subiu." }
  $inicio = Get-Date
  Invoke-Docker @("exec", $restauracao, "bash", "-c", "set -o pipefail; zcat /in/$arquivo | mysql -uroot -p$senhaLocal connect41_verificacao") | Out-Null
  Write-Host ("   Restaurado em {0:N0} min" -f ((Get-Date) - $inicio).TotalMinutes)
  $saidaR = Invoke-Docker @("exec", $restauracao, "bash", "-c", "mysql -uroot -p$senhaLocal -N connect41_verificacao < /cnf/contagem.sql")
  $ok = $true
  Write-Host ("`n   {0,-20} {1,12} {2,12}" -f "tabela", "produção", "restaurado")
  foreach ($l in $saidaR) {
    $c = $l -split "`t"; $t = $c[0]; $r = [int64]$c[1]; $p = $producao[$t]
    # A produção foi contada segundos antes do dump: aceita o que entrou nesse meio-tempo.
    $margem = [math]::Max(50, [math]::Floor($p * 0.005))
    $marca = if ([math]::Abs($r - $p) -le $margem) { "ok" } else { $ok = $false; "CONFERIR" }
    Write-Host ("   {0,-20} {1,12:N0} {2,12:N0}  {3}" -f $t, $p, $r, $marca)
  }
  if ($ultimaMigration) {
  [IO.File]::WriteAllText((Join-Path $tmp "migration.sql"), "SELECT COUNT(*) FROM _prisma_migrations WHERE migration_name = '$($ultimaMigration -replace "'", '')';")
  $temMigration = Invoke-Docker @("exec", $restauracao, "bash", "-c", "mysql -uroot -p$senhaLocal -N connect41_verificacao < /cnf/migration.sql")
  if ("$temMigration".Trim() -ne "1") { $ok = $false; Write-Host "   CONFERIR: a última migration não está no banco restaurado" }
  }
  if ($ok) {
    & $gravarManifesto "BACKUP OK"
    Write-Host "`nBACKUP OK: o dump abre e as contagens batem. Arquivo: $caminho" -ForegroundColor Green
  }
  else {
    & $gravarManifesto "FALHOU"
    Write-Host "`nATENÇÃO: alguma conferência falhou. Não conte com este arquivo; rode de novo." -ForegroundColor Yellow
  }
  Write-Host "Registre o backup em Configurações › Plataforma › Backup › Backup manual, com o arquivo $arquivo.json."
}
finally {
  if ($restauracaoSubiu) { Invoke-DockerQuieto @("stop", $restauracao) | Out-Null }
  Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
}
