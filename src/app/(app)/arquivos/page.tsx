import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Building2, CircleAlert, FolderTree, HardDrive, SearchX, Trash2, Wand2 } from "lucide-react";
import { getPrisma } from "@/lib/prisma";
import { Pagination } from "@/components/shared/Pagination";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { BarraDoCasco, BuscaEFiltros, contarItens } from "@/components/shared/CascoDaTabela";
import { canWrite, isFullWrite, type AuthContext } from "@/lib/auth/context";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ItemDoMenu } from "@/components/ui/Popover";
import { ListaDeEmpresas } from "@/components/arquivos/ListaDeEmpresas";
import { SeloSemExClientes } from "@/components/arquivos/SeloSemExClientes";
import { AnexosDasTelasAchados, ArquivosAchados, CampoDaBuscaNosArquivos, EmpresasAchadas, ProcurandoNosArquivos } from "@/components/arquivos/BuscaEmTodasAsEmpresas";
import { empresasDaBusca, empresasDosArquivos, type EmpresaDosArquivos } from "@/lib/drive/empresas";
import { buscaAtiva, lerFiltroDaBusca, urlDaBuscaAntigaDeEmpresa, type FiltroDaBusca } from "@/lib/drive/busca";
import { buscarEmTodasAsEmpresas, opcoesDoTipoDoEscritorio } from "@/lib/drive/buscaServidor";
import { ROTULO_DA_ORIGEM, buscarNoDoConnect } from "@/lib/drive/doConnect";
import { COLUNAS_DAS_EMPRESAS, type ColunaDasEmpresas } from "@/lib/drive/listaDeEmpresas";
import { NOME_DOS_ARQUIVOS } from "@/lib/drive/nome";
import { lerOrdem, parametrosDaOrdem, proximaOrdem, type Ordem } from "@/lib/drive/ordem";
import type { EmpresaNaTela } from "@/lib/drive/tela";
import { abrirArquivos } from "./acesso";

/** Só o que a linha mostra vai para o navegador (o resto é da ordenação). */
function naTela(e: EmpresaDosArquivos): EmpresaNaTela {
  return { id: e.id, nome: e.nome, cnpj: e.cnpj, documentos: e.documentos, novos: e.novos, ultimoEm: e.ultimoMovimento?.toISOString() ?? null };
}

type Parametros = {
  empresa?: string | string[];
  lista?: string;
  pagina?: string;
  q?: string;
  tipo?: string;
  maisEmpresas?: string;
  ordem?: string | string[];
  sentido?: string | string[];
};

/**
 * Início dos Arquivos (09/10/2026): a lista das empresas, com as pastas do
 * escritório em cima, e a busca.
 *
 * Desde 17/12/2026 (MEL-1418, pedido do Kauan) é a lista de pastas do
 * Explorador: uma coluna só na largura da tela, com CNPJ, último arquivo e
 * quantidade, e o cabeçalho ordena. O bloco "Chegou do cliente" saiu: a
 * empresa com envio que ninguém abriu fica em cima, com a marca na linha, e
 * o clique cai direto em "Enviados pelo cliente".
 *
 * A busca (src/lib/drive/busca.ts): `?q=` (nome do arquivo, nome ou CNPJ da
 * empresa) e `?tipo=` (pasta do modelo, guia ou certidão). As empresas vêm
 * primeiro, e os arquivos chegam depois, sem segurar a tela (BUG-1419): quem
 * digita o nome da empresa quer abrir a pasta dela.
 *
 * Os parâmetros de página são três, para um não apagar o outro: `?lista=` é a
 * página da lista de empresas do início — fica na URL durante a busca, e quem
 * busca e limpa volta para a página em que estava —; `?pagina=` conta as levas
 * de 50 arquivos do resultado e `?maisEmpresas=` as de 8 empresas.
 */
export default async function ArquivosPage({ searchParams }: { searchParams: Promise<Parametros> }) {
  const ctx = await abrirArquivos();
  const { empresa, lista, pagina, q, tipo, maisEmpresas, ordem, sentido } = await searchParams;
  if (empresa !== undefined) redirect(urlDaBuscaAntigaDeEmpresa("/arquivos", { empresa: [empresa].flat()[0] ?? "", q, tipo }));

  const filtro = lerFiltroDaBusca({ q, tipo, pagina, maisEmpresas });
  const buscando = buscaAtiva(filtro);
  // O texto da busca que vale (a palavra de uma letra só não busca): é ele que
  // procura empresa. Só com o tipo escolhido, o grupo "Empresas" não existe.
  const termo = filtro.palavras.length > 0 ? filtro.termo : "";
  const [opcoesDoTipo, empresas] = await Promise.all([
    opcoesDoTipoDoEscritorio(ctx),
    buscando && termo ? empresasDaBusca(ctx, { termo, limite: filtro.limiteDeEmpresas }) : Promise.resolve(null),
  ]);
  const administra = isFullWrite(ctx.role);

  return (
    <PageContainer>
      <PageHeader
        title={NOME_DOS_ARQUIVOS}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {canWrite(ctx.role) && (
              <Button href="/arquivos/regras" variant="secondary" size="sm">
                <Wand2 size={14} /> Regras das pastas
              </Button>
            )}
            {administra ? (
            <MenuDeMaisAcoes rotulo={`Mais ações dos ${NOME_DOS_ARQUIVOS}`} size="md" width={210} sempreMenu>
              <ItemDoMenu icone={<FolderTree size={14} />} href="/arquivos/modelo">
                Modelo de pastas
              </ItemDoMenu>
              <ItemDoMenu icone={<HardDrive size={14} />} href="/arquivos/pasta-de-rede">
                Pasta de rede
              </ItemDoMenu>
              <ItemDoMenu icone={<Trash2 size={14} />} href="/arquivos/lixeira">
                Lixeira
              </ItemDoMenu>
            </MenuDeMaisAcoes>
          ) : (
            <Button href="/arquivos/lixeira" variant="secondary" size="sm">
              <Trash2 size={14} /> Lixeira
            </Button>
          )}
          </div>
        }
      />

      {/* A barra da busca fica sempre neste lugar da árvore: a tela troca do
          início para o resultado enquanto a pessoa digita, e a caixa não pode
          remontar — perderia o foco no meio da palavra. */}
      <section aria-label="Buscar empresa ou arquivo" className="c41-casco">
        <BarraDoCasco className="flex-wrap items-center">
          <BuscaEFiltros busca={<CampoDaBuscaNosArquivos />}>
            <FiltrosDaTela naBarra campos={[{ chave: "tipo", rotulo: "Tipo", vazioLabel: "Todos", opcoes: opcoesDoTipo }]} />
          </BuscaEFiltros>
          <SeloSemExClientes />
          {/* Sempre montado, para o leitor de tela ouvir a contagem nova a cada busca (`aria-live`). */}
          <p aria-live="polite" className="ml-auto min-w-0 text-ui font-semibold text-fg">
            {empresas ? contarItens(empresas.total, "empresa", "empresas") : ""}
          </p>
        </BarraDoCasco>
        {buscando ? (
          <>
            {empresas && (
              <EmpresasAchadas empresas={empresas.itens.map(naTela)} total={empresas.total} levas={filtro.levasDeEmpresas} termo={termo} />
            )}
            {/* `key`: cada busca mostra o "Procurando…" em vez de segurar o resultado da anterior. */}
            <Suspense key={`${termo}|${tipo ?? ""}`} fallback={<ProcurandoNosArquivos />}>
              <ResultadoDosArquivos ctx={ctx} filtro={filtro} termo={termo} rotuloDoTipo={opcoesDoTipo.find((o) => o.value === tipo?.trim())?.label ?? null} />
            </Suspense>
          </>
        ) : (
          <InicioDosArquivos ctx={ctx} pagina={Number(lista) || 1} ordem={lerOrdem(COLUNAS_DAS_EMPRESAS, { ordem, sentido })} />
        )}
      </section>
    </PageContainer>
  );
}

async function ResultadoDosArquivos({ ctx, filtro, termo, rotuloDoTipo }: { ctx: AuthContext; filtro: FiltroDaBusca; termo: string; rotuloDoTipo: string | null }) {
  // Os anexos das outras telas entram na busca pelo nome (17/12/2026); com um tipo escolhido, não: o tipo é de pasta.
  const [{ itens, temMais }, nasTelas] = await Promise.all([
    buscarEmTodasAsEmpresas(ctx, filtro),
    termo && !filtro.tipo ? buscarNoDoConnect(ctx, filtro.palavras, 20) : Promise.resolve({ itens: [], temMais: false }),
  ]);
  if (itens.length === 0 && !termo) return <EmptyState icon={<SearchX />} title="Nenhum arquivo deste tipo" />;
  return (
    <>
      <ArquivosAchados itens={itens} temMais={temMais} pagina={filtro.pagina} termo={termo} comTipo={filtro.tipo !== null} rotuloDoTipo={rotuloDoTipo} />
      <AnexosDasTelasAchados
        itens={nasTelas.itens.map((a) => ({ ...a, origem: ROTULO_DA_ORIGEM[a.origem] }))}
        temMais={nasTelas.temMais}
        termo={termo}
      />
    </>
  );
}

/** O início, sem busca: as pastas do escritório e as empresas. */
async function InicioDosArquivos({ ctx, pagina, ordem }: { ctx: AuthContext; pagina: number; ordem: Ordem<ColunaDasEmpresas> | null }) {
  const [internas, lista] = await Promise.all([
    getPrisma().driveFolder.count({ where: { tenantId: ctx.tenantId, companyId: null, parentId: null, deletedAt: null } }),
    empresasDosArquivos(ctx, { pagina, ordem }),
  ]);
  const endereco = (params: Record<string, string>) => {
    const s = new URLSearchParams(params).toString();
    return s ? `/arquivos?${s}` : "/arquivos";
  };

  return (
    <>
      {lista.comNovidade > 0 && (
        <div className="flex items-center gap-1.5 text-ui text-fg-secondary max-md:mb-2 md:border-b md:border-border md:px-4 md:py-2.5">
          <CircleAlert size={14} className="shrink-0 text-warning-fg" aria-hidden />
          {lista.comNovidade === 1 ? "1 empresa mandou" : `${lista.comNovidade} empresas mandaram`} arquivos que ninguém abriu ainda
          {ordem ? "." : ". Aparecem primeiro."}
        </div>
      )}
      {lista.itens.length === 0 ? (
        <EmptyState icon={<Building2 />} title="Nenhuma empresa ativa" />
      ) : (
        <ListaDeEmpresas
          empresas={lista.itens.map(naTela)}
          ordem={ordem}
          hrefDaOrdem={Object.fromEntries(
            COLUNAS_DAS_EMPRESAS.map((c) => [c, endereco(parametrosDaOrdem(proximaOrdem(ordem, c)))])
          )}
          doEscritorio={lista.pagina === 1 ? { pastas: internas } : null}
        />
      )}
      <div className="px-4 pb-3 empty:hidden max-md:px-0">
        <Pagination
          page={lista.pagina}
          totalPages={lista.paginas}
          total={lista.total}
          rotulo="empresas"
          buildHref={(n) => endereco({ ...parametrosDaOrdem(ordem), ...(n > 1 ? { lista: String(n) } : {}) })}
        />
      </div>
    </>
  );
}
