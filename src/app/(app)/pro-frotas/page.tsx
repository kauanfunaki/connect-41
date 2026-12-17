import { Archive, FileSearch, Fuel } from "lucide-react";
import { EmpresaDaTela } from "@/components/empresas/EmpresaDaTela";
import { EscolhaAEmpresa, FiltroDaEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { ResultadoProFrotas } from "@/components/bpo/proFrotas/ResultadoProFrotas";
import { ValidacaoProFrotas } from "@/components/bpo/proFrotas/ValidacaoProFrotas";
import { ValidacoesSalvas } from "@/components/bpo/proFrotas/ValidacoesSalvas";
import { PageContainer } from "@/components/shared/PageContainer";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { Aviso } from "@/components/ui/Aviso";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import { normalizeCnpj } from "@/lib/bpo/proFrotas/cnpj";
import { abrirValidacao, listarValidacoes } from "@/lib/bpo/proFrotas/servidor";
import { escolherEmpresaDaTela } from "@/lib/empresas/ultimaEmpresa";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { podeVerOAcervo } from "@/lib/fiscal/chavesServidor";
import { formatInstantDateTime } from "@/lib/format";
import { hojeEmBrasilia } from "@/lib/honorarios/contrato/regras";

export const dynamic = "force-dynamic";

const MODULO = "bpo_pro_frotas";

/**
 * Validação Pro Frotas (17/12/2026, FUN-1437): a planilha de cobrança da Pro
 * Frotas contra as NF-e dos postos que o Connect já tem. Receita 2 (seções) na
 * validação nova, 4 (totais e abas) no resultado e 1 (lista) nas salvas.
 */
export default async function ProFrotasPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo(MODULO);
  const params = await searchParams;
  const empresas = await empresasDoSeletor(ctx.tenantId);
  const { escolha, empresa, foco } = await escolherEmpresaDaTela(ctx, params.empresa, empresas, { comFoco: true });

  if (!empresa) {
    return (
      <PageContainer>
        <PageHeader title="Validação Pro Frotas" />
        {empresas.length === 0 ? (
          <EmptyState title="Nenhuma empresa ativa" icon={<Fuel />} />
        ) : (
          <>
            <FiltroDaEmpresa foco={foco} />
            <EscolhaAEmpresa escolha={escolha} porQue="A cobrança e as notas conferidas são de uma empresa por vez." />
          </>
        )}
      </PageContainer>
    );
  }

  const base = `/pro-frotas?empresa=${empresa.id}`;
  const baixarXml = await podeVerOAcervo(ctx);

  if (params.validacao) {
    const aberta = await abrirValidacao(ctx.tenantId, params.validacao);
    return (
      <PageContainer>
        <PageHeader title="Validação salva" meta={empresa.nome} voltar={{ href: `${base}&aba=salvas`, rotulo: "Validações salvas" }} />
        <FiltroDaEmpresa foco={foco} />
        {aberta && aberta.companyId === empresa.id ? (
          <ResultadoProFrotas resultado={aberta.resultado} empresaId={empresa.id} poderes={{ salvar: false, baixarXml }} />
        ) : (
          <Aviso tom="atencao">Esta validação não existe mais, é de outra empresa ou foi salva num formato antigo.</Aviso>
        )}
      </PageContainer>
    );
  }

  const [salvar, podeExcluir, validacoes] = await Promise.all([podeNoModulo(ctx, MODULO, "agir"), podeNoModulo(ctx, MODULO, "gerir"), listarValidacoes(ctx.tenantId, empresa.id)]);
  const aba = params.aba === "salvas" ? "salvas" : "nova";
  const cnpj = normalizeCnpj(empresa.cnpj ?? "");

  return (
    <PageContainer>
      <PageHeader title="Validação Pro Frotas" />
      <FiltroDaEmpresa foco={foco} />
      <AbasDeLink
        ativa={aba}
        aria-label="Partes da validação Pro Frotas"
        className="mb-4"
        abas={[
          { chave: "nova", rotulo: "Nova validação", href: base, icone: <FileSearch size={16} /> },
          { chave: "salvas", rotulo: "Salvas", href: `${base}&aba=salvas`, icone: <Archive size={16} />, contagem: validacoes.length },
        ]}
      />
      {aba === "salvas" ? (
        <ValidacoesSalvas hrefBase={base} podeExcluir={podeExcluir} validacoes={validacoes.map((v) => ({ ...v, salvaEm: formatInstantDateTime(v.salvaEm) }))} />
      ) : cnpj.length !== 14 ? (
        <Aviso tom="atencao">O cadastro desta empresa está sem CNPJ. Complete o cadastro para comparar a cobrança com as notas dela.</Aviso>
      ) : (
        <EmpresaDaTela empresa={{ nome: empresa.nome, cnpj: empresa.cnpj }}>
          <ValidacaoProFrotas
            key={empresa.id}
            empresa={{ id: empresa.id, nome: empresa.nome, cnpj }}
            outrasEmpresas={empresas.filter((e) => e.id !== empresa.id).map((e) => ({ value: e.id, label: e.nome }))}
            salvas={validacoes.map((v) => v.periodEnd)}
            hoje={hojeEmBrasilia()}
            poderes={{ salvar, baixarXml }}
          />
        </EmpresaDaTela>
      )}
    </PageContainer>
  );
}
