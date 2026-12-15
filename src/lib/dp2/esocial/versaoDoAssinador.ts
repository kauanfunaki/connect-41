// A versão do Assinador do Connect que este deploy entrega para download
// (15/12/2026, FUN-1353). O exe é compilado no Docker do Connect, a partir de
// `ferramentas/assinador`; a versão tem de ser a do `<Version>` do
// Assinador.csproj (o teste versaoDoAssinador.test.ts confere).

export const VERSAO_DO_ASSINADOR = "1.3.0";

/** A rota que entrega o AssinadorDoConnect.exe (src/app/api/dp/assinador/route.ts). */
export const ENDERECO_DO_DOWNLOAD_DO_ASSINADOR = "/api/dp/assinador";

/** A versão "1.2.3" em números; o que não for número conta 0. */
const partes = (v: string) => v.split(".").map((p) => Number.parseInt(p, 10) || 0);

/** O Assinador da máquina é mais antigo que o deste deploy (ou não disse a versão). */
export function assinadorDesatualizado(versao: string | null | undefined, atual = VERSAO_DO_ASSINADOR): boolean {
  if (!versao) return true;
  const a = partes(versao);
  const b = partes(atual);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d < 0;
  }
  return false;
}
