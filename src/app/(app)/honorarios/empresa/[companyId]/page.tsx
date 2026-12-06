import { notFound } from "next/navigation";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { getPrisma } from "@/lib/prisma";
import { noEscritorioDe, permissoesNosHonorarios } from "@/lib/honorarios/acesso";
import { contratoDaEmpresa } from "@/lib/honorarios/contrato/servidor";
import { hojeEmBrasilia } from "@/lib/honorarios/contrato/regras";
import { montarRelatorioHonorarios } from "@/lib/honorarios/servidor/honorariosService";
import { dataCurta, moeda } from "@/lib/honorarios/rotulos";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { ContratoDaEmpresa, type SugestaoDoContrato } from "@/components/honorarios/ContratoDaEmpresa";
import { formatCnpj } from "@/lib/format";

// O contrato do honorário de uma empresa (06/12/2026, MEL-1149): o honorário
// como cadastro do Connect. Abre da tela Honorários ("Abrir contrato" ou
// "Contrato do honorário" no ⋯ da linha).

export default async function ContratoDoHonorarioPage({ params }: { params: Promise<{ companyId: string }> }) {
  const { ctx } = await abrirTelaDoModulo("controladoria_honorarios");
  const { companyId } = await params;
  const empresa = await getPrisma().company.findFirst({
    where: { id: companyId, tenantId: ctx.tenantId },
    select: { id: true, name: true, cnpj: true },
  });
  if (!empresa) notFound();

  const hoje = hojeEmBrasilia();
  const [{ podeAgir }, contrato] = await Promise.all([permissoesNosHonorarios(ctx), noEscritorioDe(ctx, () => contratoDaEmpresa(companyId, hoje))]);

  // Sem contrato, o cadastro começa pelo valor que a auditoria já tem (o que vale hoje).
  let sugestao: SugestaoDoContrato = { valor: null, desde: null, origem: null };
  if (!contrato) {
    const relatorio = await noEscritorioDe(ctx, () => montarRelatorioHonorarios());
    const linha = relatorio.empresas.find((e) => e.empresa.id === companyId);
    if (linha && linha.valor !== null) {
      const desde = linha.fonte === "documento" ? (linha.documento?.data ?? null) : null;
      sugestao = {
        valor: linha.valor,
        desde,
        origem:
          linha.fonte === "manual"
            ? `${moeda(linha.valor)}, informado à mão`
            : linha.documento
              ? `${moeda(linha.valor)}, lido em ${linha.documento.nome}${desde ? ` (${dataCurta(desde)})` : ""}`
              : moeda(linha.valor),
      };
    }
  }

  return (
    <PageContainer>
      <PageHeader
        voltar={{ rotulo: "Honorários", href: "/honorarios" }}
        title={empresa.name}
        subtitle={`Contrato do honorário${empresa.cnpj ? ` · CNPJ ${formatCnpj(empresa.cnpj)}` : ""}`}
      />
      <ContratoDaEmpresa
        companyId={empresa.id}
        contrato={contrato}
        sugestao={sugestao}
        podeAgir={podeAgir}
        hoje={hoje}
        hrefDoAcessorias={`/honorarios?situacao=todas&busca=${encodeURIComponent(empresa.cnpj ?? empresa.name)}`}
      />
      <p className="text-label text-fg-muted">
        O valor do contrato vence o informado à mão e o lido da pasta. Enquanto o Acessórias for usado, ele recebe este valor pelo “Atualizar” da tela Honorários.
      </p>
    </PageContainer>
  );
}
