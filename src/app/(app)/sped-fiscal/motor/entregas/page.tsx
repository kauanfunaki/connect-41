import { Suspense } from "react";
import { redirect } from "next/navigation";
import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import { FiscalPagina } from "@/components/fiscal/previa/FiscalPagina";
import { modoDoFiscal } from "@/lib/fiscal/motor/servidor";
import { prepararTelaDoMotor } from "@/lib/fiscal/motor/tela";
import { escritaNaTela } from "@/lib/fiscal/motor/permissoes";
import { CascoDoMotor } from "@/components/fiscal/motor/CascoDoMotor";
import { CAMINHO_DA_ENTREGA, OQueFoiEntregueMotor, SpedGeradosMotor } from "@/components/fiscal/motor/EntregaMotor";
import { CarregandoLeitura } from "@/components/fiscal/motor/LeituraDoMotor";

/**
 * Entrega do Fiscal (04/12/2026, MIG-1056, desenho B): uma tela com as abas
 * SPED gerados e O que foi entregue (`?aba=entregas`, o endereço de antes).
 * As abas Validação e SPED da Domínio chegam na fase 4.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo("fiscal_entregas");
  const params = await searchParams;
  if (await modoDoFiscal(ctx) === "motor") {
    const tela = await prepararTelaDoMotor(params);
    if (tela) {
      const aba = params.aba === "entregas" ? "entregas" : "arquivos";
      const [regerar, entregas, escrita] = await Promise.all([podeNoModulo(ctx, "fiscal_operacao", "agir"), podeNoModulo(ctx, "fiscal_entregas", "agir"), escritaNaTela(ctx, tela.motor, "fiscal_entregas")]);
      return <CascoDoMotor tela={tela} caminho={CAMINHO_DA_ENTREGA} abas={[{ chave: "arquivos", rotulo: "SPED gerados" }, { chave: "entregas", rotulo: "O que foi entregue" }]} aba={aba} titulo="SPED gerados">
        <Suspense key={JSON.stringify(params)} fallback={<CarregandoLeitura oQue={aba === "entregas" ? "o que foi entregue" : "os SPED gerados"} />}>
          {aba === "entregas" ? <OQueFoiEntregueMotor tela={tela} params={params} escrita={escrita} />
            : <SpedGeradosMotor tela={tela} params={params} permiteRegerar={regerar && tela.motor.escrita} permiteEntregas={entregas && tela.motor.escrita} validar={escrita} />}
        </Suspense>
      </CascoDoMotor>;
    }
  }
  if (params.aba === "dominio") redirect("/sped-fiscal/motor/entregas?aba=entregas");
  return <Suspense fallback={<p className="text-ui text-fg-secondary">Carregando prévia fiscal…</p>}><FiscalPagina pagina="entregas" /></Suspense>;
}
