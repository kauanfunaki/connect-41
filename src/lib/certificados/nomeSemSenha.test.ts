import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

// O nome do .pfx sem a senha (MEL-370, 04/12/2026): as funções de
// scripts/certificados/nome-sem-senha.ps1, que o conferir-certificados.ps1 usa no
// relatório, na barra de progresso, nas Notas do cofre e no -Renomear. Roda no
// PowerShell da máquina (pwsh no CI, powershell no Windows); sem nenhum, pula.

const SCRIPT = path.resolve(__dirname, "..", "..", "..", "scripts", "certificados", "nome-sem-senha.ps1");

function shell(): string | null {
  for (const exe of ["pwsh", "powershell"]) {
    const r = spawnSync(exe, ["-NoProfile", "-Command", "$PSVersionTable.PSVersion.Major"], { encoding: "utf8" });
    if (r.status === 0) return exe;
  }
  return null;
}
const EXE = shell();

/** Chama as duas funções para cada par (nome, senha) e devolve o que cada uma deu. */
function rodar(pares: [string, string][]): { mascarado: string; novo: string | null }[] {
  // Os pares vão dentro de um objeto: com um par só, o ConvertFrom-Json do pwsh 7 desembrulha o array externo.
  const entrada = Buffer.from(JSON.stringify({ pares }), "utf8").toString("base64");
  const comando = [
    "[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false",
    `. '${SCRIPT.replace(/'/g, "''")}'`,
    `$pares = ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${entrada}')) | ConvertFrom-Json).pares`,
    "$saida = foreach ($p in $pares) { [pscustomobject]@{ mascarado = (MascararNome $p[0] $p[1]); novo = (NomeSemASenha $p[0] $p[1]) } }",
    "ConvertTo-Json -InputObject @($saida) -Compress",
  ].join("; ");
  const r = spawnSync(EXE!, ["-NoProfile", "-NonInteractive", "-Command", comando], { encoding: "utf8" });
  expect(r.status, r.stderr).toBe(0);
  return JSON.parse(r.stdout.trim());
}

describe.skipIf(!EXE)("nome do certificado sem a senha", () => {
  it("tira a senha entre parênteses e onde mais ela aparecer", () => {
    const [entreParenteses, solta, semSenha, curta] = rodar([
      ["PADARIA MODELO LTDA (Teste1234) 08.06.2027.pfx", "Teste1234"],
      ["MODELO Teste1234 2027.p12", "Teste1234"],
      ["TRANSPORTES MODELO 2027.pfx", "Teste1234"],
      ["MODELO (ab) 2027.pfx", "ab"],
    ]);
    expect(entreParenteses).toEqual({ mascarado: "PADARIA MODELO LTDA (…) 08.06.2027.pfx", novo: "PADARIA MODELO LTDA 08.06.2027.pfx" });
    expect(solta).toEqual({ mascarado: "MODELO … 2027.p12", novo: "MODELO 2027.p12" });
    expect(semSenha).toEqual({ mascarado: "TRANSPORTES MODELO 2027.pfx", novo: null });
    // Senha curta demais para procurar no nome: não renomeia, mas o parêntese some do que se mostra.
    expect(curta).toEqual({ mascarado: "MODELO (…) 2027.pfx", novo: null });
  });

  it("nome que era só a senha vira 'certificado', com a extensão", () => {
    const [so] = rodar([["(Teste1234).pfx", "Teste1234"]]);
    expect(so).toEqual({ mascarado: "(…).pfx", novo: "certificado.pfx" });
  });
});
