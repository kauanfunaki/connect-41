import { notFound } from "next/navigation";
import { SearchX } from "lucide-react";
import { isFullWrite } from "@/lib/auth/context";
import { EmpresasDaPastaDeRede } from "@/components/arquivos/EmpresasDaPastaDeRede";
import { LigarVariasNaRede } from "@/components/arquivos/LigarVariasNaRede";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { DebouncedSearchInput } from "@/components/shared/DebouncedSearchInput";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { PageContainer } from "@/components/shared/PageContainer";
import { Pagination } from "@/components/shared/Pagination";
import { Aviso } from "@/components/ui/Aviso";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { NOME_DOS_ARQUIVOS } from "@/lib/drive/nome";
import { FALTA_ATUALIZAR_O_BANCO_DA_REDE } from "@/lib/drive/pastaDeRede";
import { empresasDaPastaDeRede } from "@/lib/drive/pastaDeRedeServidor";
import { abrirArquivos } from "../acesso";

/**
 * De quais empresas o robô traz a pasta de rede (21/10/2026). Ficava embaixo do
 * Modelo de pastas até 17/12/2026 (BUG-1419), com todas as empresas de uma vez.
 * Como o robô lê a rede está no artigo de ajuda e em docs/PASTA-DE-REDE.md.
 */
export default async function PastaDeRedePage({ searchParams }: { searchParams: Promise<{ q?: string; situacao?: string; pagina?: string }> }) {
  const ctx = await abrirArquivos();
  if (!isFullWrite(ctx.role)) notFound();
  const { q, situacao, pagina } = await searchParams;
  const recorte = situacao === "ligadas" || situacao === "desligadas" ? situacao : undefined;
  const lista = await empresasDaPastaDeRede(ctx.tenantId, { termo: q, situacao: recorte, pagina: Number(pagina) || 1 });

  return (
    <PageContainer>
      <Breadcrumb items={[{ label: NOME_DOS_ARQUIVOS, href: "/arquivos" }, { label: "Pasta de rede" }]} />
      <PageHeader
        title="Pasta de rede"
        subtitle={lista ? `${contarItens(lista.ligadas, "empresa ligada", "empresas ligadas")}, ${lista.desligadas} de fora` : undefined}
        action={lista && !ctx.subscriptionReadOnly ? <LigarVariasNaRede haDesligadas={lista.desligadas > 0} /> : undefined}
      />
      {lista === null ? (
        <Aviso tom="atencao">{FALTA_ATUALIZAR_O_BANCO_DA_REDE}</Aviso>
      ) : (
        <>
          <CascoDaTabela
            busca={<DebouncedSearchInput paramName="q" placeholder="Empresa ou CNPJ" aria-label="Buscar empresa pelo nome ou CNPJ" />}
            filtros={
              <FiltrosDaTela
                naBarra
                campos={[
                  {
                    chave: "situacao",
                    rotulo: "Pasta de rede",
                    vazioLabel: "Todas",
                    opcoes: [
                      { value: "ligadas", label: "Ligadas" },
                      { value: "desligadas", label: "Desligadas" },
                    ],
                  },
                ]}
              />
            }
            contagem={contarItens(lista.total, "empresa", "empresas")}
          >
            {lista.itens.length === 0 ? (
              <EmptyState icon={<SearchX />} title="Nenhuma empresa com esse recorte" />
            ) : (
              // `key`: os interruptores trocados na tela são desta página da lista.
              <EmpresasDaPastaDeRede key={`${q ?? ""}|${recorte ?? ""}|${lista.pagina}`} empresas={lista.itens} somenteLeitura={ctx.subscriptionReadOnly} />
            )}
          </CascoDaTabela>
          <Pagination
            page={lista.pagina}
            totalPages={lista.paginas}
            total={lista.total}
            rotulo="empresas"
            buildHref={(n) => {
              const s = new URLSearchParams({ ...(q ? { q } : {}), ...(recorte ? { situacao: recorte } : {}), ...(n > 1 ? { pagina: String(n) } : {}) }).toString();
              return `/arquivos/pasta-de-rede${s ? `?${s}` : ""}`;
            }}
          />
        </>
      )}
    </PageContainer>
  );
}
