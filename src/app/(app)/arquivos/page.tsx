import { redirect } from "next/navigation";
import { Building2, CircleAlert, FileSearch, FolderTree, HardDrive, Trash2, Wand2 } from "lucide-react";
import { Pagination } from "@/components/shared/Pagination";
import { BarraDoCasco, BuscaEFiltros, contarItens } from "@/components/shared/CascoDaTabela";
import { canWrite, isFullWrite, type AuthContext } from "@/lib/auth/context";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ItemDoMenu } from "@/components/ui/Popover";
import { ListaDeEmpresas } from "@/components/arquivos/ListaDeEmpresas";
import { AtalhosDoInicio } from "@/components/arquivos/AtalhosDoInicio";
import { atalhosDosArquivos } from "@/lib/drive/atalhosServidor";
import { SeloSemExClientes } from "@/components/arquivos/SeloSemExClientes";
import { CampoDaBuscaNosArquivos } from "@/components/arquivos/BuscaEmTodasAsEmpresas";
import { arquivosDoEscritorio, empresasDosArquivos, type EmpresaDosArquivos } from "@/lib/drive/empresas";
import { ENDERECO_DA_PROCURA, MINIMO_DO_TERMO, enderecoDaProcura, urlDaBuscaAntigaDeEmpresa } from "@/lib/drive/busca";
import { COLUNAS_DAS_EMPRESAS, type ColunaDasEmpresas } from "@/lib/drive/listaDeEmpresas";
import { NOME_DOS_ARQUIVOS } from "@/lib/drive/nome";
import { ORDEM_DE_SEMPRE, parametrosDaOrdem, proximaOrdem, type Ordem } from "@/lib/drive/ordem";
import { ordemLembrada } from "@/lib/drive/ordemServidor";
import { CHAVES_DE_PREFERENCIA } from "@/lib/preferencias/servidor";
import { saoPauloParts } from "@/lib/agenda";
import type { EmpresaNaTela } from "@/lib/drive/tela";
import { abrirArquivos } from "./acesso";

/** Só o que a linha mostra vai para o navegador (o resto é da ordenação). */
function naTela(e: EmpresaDosArquivos): EmpresaNaTela {
  return { id: e.id, nome: e.nome, cnpj: e.cnpj, documentos: e.documentos, novos: e.novos, ultimoEm: e.ultimoMovimento?.toISOString() ?? null };
}

type Parametros = {
  empresa?: string | string[];
  lista?: string;
  q?: string;
  tipo?: string;
  ordem?: string | string[];
  sentido?: string | string[];
};

/**
 * Início dos Arquivos (09/10/2026): a lista das empresas, com as pastas do
 * escritório em cima.
 *
 * Desde 17/12/2026 (MEL-1418, pedido do Kauan) é a lista de pastas do
 * Explorador: uma coluna só na largura da tela, com CNPJ, último arquivo e
 * quantidade, e o cabeçalho ordena. A empresa com envio que ninguém abriu fica
 * em cima, com a marca na linha, e o clique cai direto em "Enviados pelo
 * cliente".
 *
 * Desde 18/12/2026 (MEL-1476, decisão B1) a caixa da lista filtra só empresas
 * — pelo nome, apelido, nome fantasia ou CNPJ, na hora, sem procurar arquivo.
 * Achar um arquivo sem saber a empresa é na página própria,
 * `/arquivos/procurar`, que só procura quando a pessoa pede. A ordem da lista é
 * lembrada por pessoa (C1), e a quantidade é sempre "N arquivos" (A1).
 *
 * `?lista=` é a página da lista; `?q=` o texto da caixa. O `?tipo=` de antes
 * (filtro dos arquivos) leva à procura, com o texto junto.
 *
 * Desde 18/12/2026 (MEL-1477, decisão H1), em cima da lista, as faixas
 * "Fixadas" e "Abertas por você" de cada pessoa — fora da busca, que é para
 * achar empresa.
 */
export default async function ArquivosPage({ searchParams }: { searchParams: Promise<Parametros> }) {
  const ctx = await abrirArquivos();
  const { empresa, lista, q, tipo, ordem: ordemDaUrl, sentido } = await searchParams;
  if (empresa !== undefined) redirect(urlDaBuscaAntigaDeEmpresa("/arquivos", { empresa: [empresa].flat()[0] ?? "", q, tipo }));
  if (tipo?.trim()) {
    const p = new URLSearchParams({ tipo: tipo.trim(), procurar: "1" });
    if (q?.trim()) p.set("q", q.trim());
    redirect(`${ENDERECO_DA_PROCURA}?${p.toString()}`);
  }

  // A palavra de uma letra não filtra: acharia meio escritório.
  const texto = (q ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  const termo = [...texto].length >= MINIMO_DO_TERMO ? texto : "";
  const [ordem, atalhos] = await Promise.all([
    ordemLembrada(ctx, CHAVES_DE_PREFERENCIA.ordemDasEmpresas, COLUNAS_DAS_EMPRESAS, { ordem: ordemDaUrl, sentido }),
    termo ? null : atalhosDosArquivos(ctx),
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

      {atalhos && <AtalhosDoInicio {...atalhos} hoje={saoPauloParts(new Date()).dateKey} />}
      <ListaDoInicio ctx={ctx} pagina={Number(lista) || 1} ordem={ordem} termo={termo} />
    </PageContainer>
  );
}

/** A lista das empresas, com a linha das pastas do escritório na primeira página sem filtro. */
async function ListaDoInicio({ ctx, pagina, ordem, termo }: { ctx: AuthContext; pagina: number; ordem: Ordem<ColunaDasEmpresas> | null; termo: string }) {
  const [escritorio, lista] = await Promise.all([
    termo ? Promise.resolve(null) : arquivosDoEscritorio(ctx),
    empresasDosArquivos(ctx, { pagina, ordem, termo }),
  ]);
  const comTermo: Record<string, string> = termo ? { q: termo } : {};
  const endereco = (params: Record<string, string>) => {
    const s = new URLSearchParams({ ...comTermo, ...params }).toString();
    return s ? `/arquivos?${s}` : "/arquivos";
  };
  const hoje = saoPauloParts(new Date()).dateKey;

  return (
    // A caixa fica sempre neste lugar da árvore: a lista troca enquanto a
    // pessoa digita, e a caixa não pode remontar — perderia o foco.
    <section aria-label="Empresas" className="c41-casco">
      <BarraDoCasco className="flex-wrap items-center">
        <BuscaEFiltros busca={<CampoDaBuscaNosArquivos />} />
        <SeloSemExClientes />
        <Button href={ENDERECO_DA_PROCURA} variant="ghost" size="sm">
          <FileSearch size={14} aria-hidden /> Procurar arquivo em todas as empresas
        </Button>
        {/* Sempre montado, para o leitor de tela ouvir a contagem nova a cada busca (`aria-live`). */}
        <p aria-live="polite" className="ml-auto min-w-0 text-ui font-semibold text-fg">
          {contarItens(lista.total, "empresa", "empresas")}
        </p>
      </BarraDoCasco>
      {!termo && lista.comNovidade > 0 && (
        <div className="flex items-center gap-1.5 text-ui text-fg-secondary max-md:mb-2 md:border-b md:border-border md:px-4 md:py-2.5">
          <CircleAlert size={14} className="shrink-0 text-warning-fg" aria-hidden />
          {lista.comNovidade === 1 ? "1 empresa mandou" : `${lista.comNovidade} empresas mandaram`} arquivos que ninguém abriu ainda
          {ordem ? "." : ". Aparecem primeiro."}
        </div>
      )}
      {lista.itens.length === 0 ? (
        termo ? (
          <EmptyState
            icon={<Building2 />}
            title={`Nenhuma empresa com “${termo}”`}
            description="A caixa procura empresa pelo nome, apelido ou CNPJ. Para achar um arquivo pelo nome, procure em todas as empresas."
            action={
              <Button href={enderecoDaProcura(termo)} variant="secondary" size="sm">
                <FileSearch size={14} aria-hidden /> Procurar “{termo}” nos arquivos
              </Button>
            }
          />
        ) : (
          <EmptyState icon={<Building2 />} title="Nenhuma empresa ativa" />
        )
      ) : (
        <ListaDeEmpresas
          empresas={lista.itens.map(naTela)}
          ordem={ordem}
          hrefDaOrdem={Object.fromEntries(COLUNAS_DAS_EMPRESAS.map((c) => [c, endereco(parametrosDaOrdem(proximaOrdem(ordem, c)))]))}
          hrefDeSempre={ordem ? endereco({ ordem: ORDEM_DE_SEMPRE }) : undefined}
          doEscritorio={escritorio && lista.pagina === 1 ? { arquivos: escritorio.arquivos, ultimoEm: escritorio.ultimo?.toISOString() ?? null } : null}
          hoje={hoje}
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
    </section>
  );
}
