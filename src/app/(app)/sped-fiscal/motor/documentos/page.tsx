import { Suspense } from "react";
import { redirect } from "next/navigation";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { FiscalPagina } from "@/components/fiscal/previa/FiscalPagina";
import { modoDoFiscal } from "@/lib/fiscal/motor/servidor";
import { prepararTelaDoMotor } from "@/lib/fiscal/motor/tela";
import { hrefComParams } from "@/lib/fiscal/motor/url";
import { CAMINHO_DO_ENVIO } from "@/lib/fiscal/motor/enviarEEntrega";
import { CascoDoMotor } from "@/components/fiscal/motor/CascoDoMotor";
import { AcervoMotor } from "@/components/fiscal/motor/DocumentosMotor";
import { CAMINHO_DA_COBERTURA } from "@/lib/fiscal/motor/cobertura";
import { CarregandoLeitura } from "@/components/fiscal/motor/LeituraDoMotor";

/** As antigas abas que recortavam o acervo viraram o filtro Grupo (15/10/2026). */
const GRUPOS_ANTIGOS = ["nfse", "apoio", "quarentena"];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo("fiscal_acervo");
  const params = await searchParams;
  // Modo motor (API-CONNECT §11.1): Acervo pela projeção `FiscalDocument`.
  if (await modoDoFiscal(ctx) === "motor") {
    // A aba Importações virou a tela Enviar documentos (04/12/2026, MIG-1056):
    // a lista e a quarentena (aba Recusados) moram lá, com o mesmo recorte.
    if (params.aba === "importacoes") redirect(hrefComParams(CAMINHO_DO_ENVIO, params, { aba: params.importacao ? "recusados" : "importacoes" }));
    // A aba Cobertura virou tela própria (fase 3, desenho A), com o mesmo recorte.
    if (params.aba === "cobertura") redirect(hrefComParams(CAMINHO_DA_COBERTURA, params, { aba: null }));
    const tela = await prepararTelaDoMotor(params);
    if (tela) {
      const chave = JSON.stringify(params);
      return <CascoDoMotor tela={tela} caminho="/sped-fiscal/motor/documentos" aba="acervo" titulo="Documentos e importações">
        <Suspense key={chave} fallback={<CarregandoLeitura oQue="o acervo" />}>
          <AcervoMotor tela={tela} params={params} />
        </Suspense>
      </CascoDoMotor>;
    }
  }
  const aba = typeof params.aba === "string" ? params.aba : undefined;
  if (aba && GRUPOS_ANTIGOS.includes(aba)) redirect(`/sped-fiscal/motor/documentos?aba=acervo&grupo=${aba}`);
  return <Suspense fallback={<p className="text-ui text-fg-secondary">Carregando prévia fiscal…</p>}><FiscalPagina pagina="documentos" /></Suspense>;
}
