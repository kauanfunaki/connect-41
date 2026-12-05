import { Suspense } from "react";
import { redirect } from "next/navigation";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { FiscalPagina } from "@/components/fiscal/previa/FiscalPagina";
import { modoDoFiscal } from "@/lib/fiscal/motor/servidor";
import { prepararTelaDoMotor } from "@/lib/fiscal/motor/tela";
import { hrefComParams } from "@/lib/fiscal/motor/url";
import { CAMINHO_DA_DCIP } from "@/lib/fiscal/motor/dcipDime";
import { CascoDoMotor } from "@/components/fiscal/motor/CascoDoMotor";
import { ApuracaoIcmsMotor, DemonstrativoIcmsMotor } from "@/components/fiscal/motor/IcmsIpiMotor";
import { DecisoesMotor } from "@/components/fiscal/motor/DecisoesMotor";
import { permissoesDeDecisao } from "@/lib/fiscal/motor/permissoes";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo("fiscal_icms_ipi");
  const params = await searchParams;
  if (await modoDoFiscal(ctx) === "motor") {
    // DCIP e DIME virou tela própria (fase 3 do MIG-1056, desenho C), com o mesmo recorte.
    if (params.aba === "dcip-dime") redirect(hrefComParams(CAMINHO_DA_DCIP, params, { aba: null }));
    const tela = await prepararTelaDoMotor(params);
    if (tela) {
      // Ajustes: `/decisoes/ajuste_apuracao` (§5). Apuração e Demonstrativo:
      // as leituras de §11.2, pesadas, só com a aba aberta. A aba padrão
      // continua a leve (Ajustes).
      const aba = params.aba === "apuracao" || params.aba === "demonstrativo" ? params.aba : "ajustes";
      return <CascoDoMotor tela={tela} caminho="/sped-fiscal/motor/icms-ipi" abas={[{ chave: "apuracao", rotulo: "Apuração" }, { chave: "demonstrativo", rotulo: "Demonstrativo" }, { chave: "ajustes", rotulo: "Ajustes" }]} aba={aba} titulo="Apuração">
        {aba === "apuracao" ? <ApuracaoIcmsMotor tela={tela} params={params} />
          : aba === "demonstrativo" ? <DemonstrativoIcmsMotor tela={tela} params={params} />
            : <DecisoesMotor tela={tela} caminho="/sped-fiscal/motor/icms-ipi" aba={aba} tipos={["ajuste_apuracao"]} params={params} permissoes={await permissoesDeDecisao(ctx, ["ajuste_apuracao"])} />}
      </CascoDoMotor>;
    }
  }
  return <Suspense fallback={<p className="text-ui text-fg-secondary">Carregando prévia fiscal…</p>}><FiscalPagina pagina="icms-ipi" /></Suspense>;
}
