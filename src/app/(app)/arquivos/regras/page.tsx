import { Search, Wand2 } from "lucide-react";
import { PageContainer } from "@/components/shared/PageContainer";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { DebouncedSearchInput } from "@/components/shared/DebouncedSearchInput";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { Pagination } from "@/components/shared/Pagination";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { NovaRegraDePasta } from "@/components/arquivos/NovaRegraDePasta";
import { TabelaDeRegras } from "@/components/arquivos/TabelaDeRegras";
import { canWrite } from "@/lib/auth/papeis";
import { opcoesDeEmpresa } from "@/lib/empresas/opcoesDoSeletor";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { DO_ESCRITORIO, contarSituacoes, filtrarRegras, lerFiltroDasRegras, tiposComRegra } from "@/lib/drive/regrasDaPasta/listaDasRegras";
import { regrasDoEscritorio } from "@/lib/drive/regrasDaPasta/listaServidor";
import { NOME_DOS_ARQUIVOS } from "@/lib/drive/nome";
import { abrirArquivos } from "../acesso";

const POR_PAGINA = 30;

/**
 * "Regras das pastas" (17/12/2026, FUN-1420): todas as regras automáticas das
 * pastas que a pessoa alcança, num lugar só. Até aqui, para saber onde havia
 * regra e o que tinha parado, era preciso abrir pasta por pasta. Receita 1
 * (lista), como Contatos. A linha abre a mesma janela do "⋯" da pasta, e "Nova
 * regra" escolhe a pasta antes.
 */
export default async function RegrasDasPastasPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await abrirArquivos();
  const params = await searchParams;
  const podeCriar = !ctx.subscriptionReadOnly && canWrite(ctx.role);
  const [todas, empresas] = await Promise.all([regrasDoEscritorio(ctx), podeCriar ? empresasDoSeletor(ctx.tenantId) : Promise.resolve([])]);

  const filtro = lerFiltroDasRegras(params);
  const regras = filtrarRegras(todas, filtro);
  const totalDePaginas = Math.max(1, Math.ceil(regras.length / POR_PAGINA));
  const pagina = Math.min(Math.max(1, Number(params.page) || 1), totalDePaginas);
  const contagem = contarSituacoes(todas, filtro);
  const porEmpresa = [...new Map(todas.flatMap((r) => (r.empresa ? [[r.empresa.id, r.empresa.nome]] : []))).entries()].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));

  const href = (n: number) => {
    const q = new URLSearchParams();
    for (const [chave, v] of Object.entries(params)) if (typeof v === "string" && v && chave !== "page") q.set(chave, v);
    if (n > 1) q.set("page", String(n));
    const s = q.toString();
    return s ? `/arquivos/regras?${s}` : "/arquivos/regras";
  };
  const novaRegra = podeCriar ? <NovaRegraDePasta empresas={opcoesDeEmpresa(empresas)} /> : undefined;

  return (
    <PageContainer>
      <Breadcrumb items={[{ label: NOME_DOS_ARQUIVOS, href: "/arquivos" }, { label: "Regras das pastas" }]} />
      <PageHeader title="Regras das pastas" action={novaRegra} />
      <CascoDaTabela
        contagem={contarItens(regras.length, "regra", "regras")}
        busca={<DebouncedSearchInput placeholder="Empresa, pasta ou o que a regra faz" className="w-72 max-w-full" />}
        filtros={
          <FiltrosDaTela
            naBarra
            situacao={{
              chave: "situacao",
              rotulo: "Situação",
              abas: [
                { value: "", label: "Todas", n: contagem.todas },
                { value: "revisao", label: "Para revisar", n: contagem.revisao },
                { value: "ligadas", label: "Ligadas", n: contagem.ligadas },
                { value: "desligadas", label: "Desligadas", n: contagem.desligadas },
              ],
            }}
            campos={[
              { chave: "tipo", rotulo: "O que a regra faz", vazioLabel: "Todos os tipos", opcoes: tiposComRegra(todas) },
              { chave: "empresa", rotulo: "Empresa", vazioLabel: "Todas", opcoes: [{ value: DO_ESCRITORIO, label: "Pastas do escritório" }, ...porEmpresa.map(([value, label]) => ({ value, label }))] },
            ]}
          />
        }
      >
        {regras.length > 0 ? (
          <TabelaDeRegras regras={regras.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA)} />
        ) : todas.length > 0 ? (
          <EmptyState icon={<Search />} title="Nenhuma regra encontrada" description="Tente outra busca ou tire um filtro." />
        ) : (
          <EmptyState
            icon={<Wand2 />}
            title="Nenhuma pasta com regra ainda"
            description={`Com uma regra, o que chega na pasta é renomeado, guardado no lugar certo, convertido ou lido sozinho.${podeCriar ? " Use “Nova regra”, no alto da tela." : ""}`}
          />
        )}
      </CascoDaTabela>
      <Pagination page={pagina} totalPages={totalDePaginas} buildHref={href} total={regras.length} rotulo="regras" />
    </PageContainer>
  );
}
