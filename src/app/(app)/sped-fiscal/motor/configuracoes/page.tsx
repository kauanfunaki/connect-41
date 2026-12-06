import { Suspense } from "react";
import { redirect } from "next/navigation";
import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import { FiscalPagina } from "@/components/fiscal/previa/FiscalPagina";
import { modoDoFiscal } from "@/lib/fiscal/motor/servidor";
import { prepararTelaDoMotor } from "@/lib/fiscal/motor/tela";
import { CascoDoMotor } from "@/components/fiscal/motor/CascoDoMotor";
import { EmpresasMotor } from "@/components/fiscal/motor/EmpresasMotor";
import { hrefDaAbaDasRegras } from "@/lib/fiscal/sped/regras";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo("fiscal_configuracoes");
  const params = await searchParams;
  const aba = typeof params.aba === "string" ? params.aba : undefined;
  // De-Para CFOP e Regras ganharam tela própria (04/12/2026, MIG-1056 fase 4), com a fonte da escrituração local.
  if (aba === "depara") redirect(hrefDaAbaDasRegras("depara"));
  if (aba === "regras" || aba === "cfop") redirect(hrefDaAbaDasRegras("regras"));
  if (await modoDoFiscal(ctx) === "motor") {
    // A raiz inteira, pela URL, também para quem usa a faixa: é aqui que se resolve a empresa que não está no motor (06/12/2026).
    const tela = await prepararTelaDoMotor(params, { comFaixa: false });
    // De-Para e Regras não têm fonte no motor: qualquer aba abre as empresas, a única tela com dados (26/10/2026).
    if (tela) return <CascoDoMotor tela={tela} caminho="/sped-fiscal/motor/configuracoes" titulo="Empresas no motor">
      <EmpresasMotor tela={tela} permiteGerir={await podeNoModulo(ctx, "fiscal_configuracoes", "gerir")} />
    </CascoDoMotor>;
  }
  if (aba === "empresas") redirect("/sped-fiscal/motor/configuracoes?aba=parametros");
  return <Suspense fallback={<p className="text-ui text-fg-secondary">Carregando prévia fiscal…</p>}><FiscalPagina pagina="configuracoes" /></Suspense>;
}
