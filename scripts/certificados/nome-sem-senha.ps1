<#
.SYNOPSIS
  Tira a senha do nome de um arquivo de certificado (MEL-370, 04/12/2026).

.DESCRIPTION
  Na pasta dos certificados da 41 o nome do .pfx traz a senha, em geral entre
  parênteses: EMPRESA (senha) 08.06.2027.pfx. O conferir-certificados.ps1 usa estas
  duas funções para que nenhum nome com senha saia do processo — nem no relatório,
  nem na barra de progresso, nem nas Notas do cofre — e para renomear o arquivo
  (opção -Renomear).

  Carregado com ". .\nome-sem-senha.ps1" (o conferir-certificados.ps1 já faz isso).
#>

# O nome para mostrar: sem o trecho entre parênteses e sem a senha onde ela aparecer.
function MascararNome([string] $nome, [string] $senha) {
  if (-not $nome) { return $nome }
  $saida = $nome
  if ($senha -and $senha.Length -ge 3) { $saida = $saida.Replace($senha, '…') }
  $saida -replace '\([^)]*\)', '(…)'
}

# O nome novo, sem a senha: $null quando a senha não está no nome.
function NomeSemASenha([string] $nome, [string] $senha) {
  if (-not $nome -or -not $senha -or $senha.Length -lt 3) { return $null }
  $ext = [IO.Path]::GetExtension($nome)
  $base = [IO.Path]::GetFileNameWithoutExtension($nome)
  if ($base.IndexOf($senha, [StringComparison]::Ordinal) -lt 0) { return $null }
  $novo = $base.Replace("($senha)", ' ').Replace("[$senha]", ' ').Replace($senha, ' ')
  $novo = (($novo -replace '\(\s*\)', ' ') -replace '\s{2,}', ' ').Trim(' ', '-', '_', '.')
  if (-not $novo) { $novo = 'certificado' }
  "$novo$ext"
}
