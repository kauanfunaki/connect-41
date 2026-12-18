import { notFound } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { Button } from "@/components/ui/Button";
import { ParesRotuloValor } from "@/components/ui/ParesRotuloValor";
import { SecaoDaTela } from "@/components/ui/SecaoDaTela";
import { MemoriaDaApuracao } from "@/components/apuracaoIrpjCsll/MemoriaDaApuracao";
import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import { formatCnpj, formatInstantDateTime } from "@/lib/format";
import { pct, reais } from "@/lib/apuracao-irpj-csll/calculo";
import { MODULO_DA_APURACAO, ROTA_DA_APURACAO, ROTULO_DO_ENQUADRAMENTO, ROTULO_DO_REGIME, rotuloDoPeriodo } from "@/lib/apuracao-irpj-csll/parametros";
import { apuracaoPorId } from "@/lib/apuracao-irpj-csll/servidor";

export const dynamic = "force-dynamic";

/** Uma apuração salva (18/12/2026, FUN-900): quem apurou, o que foi informado e a memória de cálculo como saiu. */
export default async function ApuracaoSalvaPage({ params }: { params: Promise<{ id: string }> }) {
  const { ctx } = await abrirTelaDoModulo(MODULO_DA_APURACAO);
  const { id } = await params;
  const [apuracao, podeAgir] = await Promise.all([apuracaoPorId(ctx.tenantId, id), podeNoModulo(ctx, MODULO_DA_APURACAO, "agir")]);
  if (!apuracao) notFound();
  const e = apuracao.entrada;

  return (
    <PageContainer>
      <PageHeader
        title={`${apuracao.empresa} — ${rotuloDoPeriodo(apuracao.ano, apuracao.trimestre)}`}
        subtitle={ROTULO_DO_REGIME[apuracao.regime]}
        voltar={{ rotulo: "Apurações", href: ROTA_DA_APURACAO }}
        action={
          podeAgir ? (
            <Button variant="secondary" href={`${ROTA_DA_APURACAO}/nova?empresa=${apuracao.companyId}&ano=${apuracao.ano}&trimestre=${apuracao.trimestre}`}>
              <RefreshCw size={16} aria-hidden /> Refazer
            </Button>
          ) : undefined
        }
      />
      <div className="flex flex-col gap-4">
        <SecaoDaTela titulo="Dados da apuração">
          <ParesRotuloValor
            disposicao="grade"
            pares={[
              { rotulo: "CNPJ", valor: apuracao.cnpj ? formatCnpj(apuracao.cnpj) : "—" },
              { rotulo: "Apurada em", valor: formatInstantDateTime(apuracao.updatedAt) },
              { rotulo: "Apurada por", valor: apuracao.apuradoPorNome ?? "—" },
              { rotulo: "Revisão", valor: String(apuracao.revisao) },
              { rotulo: "Alíquota da CSLL", valor: pct(e.aliquotaCsll) },
              { rotulo: "Meses do período", valor: String(e.meses) },
              { rotulo: "Retenções", valor: `IRRF ${reais(e.retencoes.irrf)} · CSLL ${reais(e.retencoes.csll)}` },
              e.regime === "REAL"
                ? { rotulo: "Enquadramento", valor: ROTULO_DO_ENQUADRAMENTO[e.enquadramento] }
                : { rotulo: "Acréscimo da LC 224/2025", valor: e.lc224.aplicar ? "Aplicado quando vigente" : "Desmarcado (exceção do § 8º)" },
            ]}
          />
        </SecaoDaTela>
        <MemoriaDaApuracao resultado={apuracao.resultado} />
      </div>
    </PageContainer>
  );
}
