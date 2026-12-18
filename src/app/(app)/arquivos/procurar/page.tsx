import { Suspense } from "react";
import { ArrowLeft, Clock, FileSearch, Search, SearchX } from "lucide-react";
import type { AuthContext } from "@/lib/auth/context";
import { BarraDoCasco } from "@/components/shared/CascoDaTabela";
import { FormularioDeFiltro } from "@/components/shared/NavegacaoSemRecarregar";
import { PageContainer } from "@/components/shared/PageContainer";
import { Button } from "@/components/ui/Button";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { CampoForm } from "@/components/ui/CampoForm";
import { Carregando } from "@/components/ui/Carregando";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Select } from "@/components/ui/Select";
import { AnexosDasTelasAchados, ArquivosAchados } from "@/components/arquivos/BuscaEmTodasAsEmpresas";
import { ENDERECO_DA_PROCURA, OPCOES_DO_CHEGOU, buscaAtiva, lerFiltroDaBusca, type FiltroDaBusca } from "@/lib/drive/busca";
import { buscarEmTodasAsEmpresas, opcoesDoTipoDoEscritorio } from "@/lib/drive/buscaServidor";
import { ROTULO_DA_ORIGEM, buscarNoDoConnect } from "@/lib/drive/doConnect";
import { saoPauloParts } from "@/lib/agenda";
import { abrirArquivos } from "../acesso";

type Parametros = { q?: string; tipo?: string; chegou?: string; pagina?: string; procurar?: string };

/** O título da página, também no botão da lista de empresas. */
const TITULO = "Procurar arquivo em todas as empresas";

/**
 * Achar um arquivo sem saber a empresa (18/12/2026, MEL-1476, decisão B1). Até
 * aqui a caixa do início dos Arquivos procurava empresa e arquivo ao mesmo
 * tempo, a cada tecla: a lista se enchia de arquivos de quem só queria abrir
 * uma empresa, e a procura nos 250 mil arquivos demorava. Agora a caixa do
 * início filtra só empresas, e esta página procura arquivo pelo nome, pela
 * pasta do modelo e pelo período — só quando a pessoa clica em "Procurar"
 * (`?procurar=1`), com o aviso de que leva alguns segundos.
 *
 * Quem vê o quê é a régua de sempre (`buscarEmTodasAsEmpresas`): o caminho
 * inteiro da pasta, setor por setor, fora da lixeira. Os anexos das outras
 * telas entram pelo nome, sem pasta nem período (são da tela de origem).
 */
export default async function ProcurarArquivoPage({ searchParams }: { searchParams: Promise<Parametros> }) {
  const ctx = await abrirArquivos();
  const { q, tipo, chegou, pagina, procurar } = await searchParams;
  const filtro = lerFiltroDaBusca({ q, tipo, pagina, chegou });
  const pediu = procurar === "1";
  const opcoesDoTipo = await opcoesDoTipoDoEscritorio(ctx);
  const tipoEscolhido = opcoesDoTipo.some((o) => o.value === tipo?.trim()) ? (tipo?.trim() ?? "") : "";

  return (
    <PageContainer>
      <PageHeader
        title={TITULO}
        action={
          <Button href="/arquivos" variant="secondary" size="sm">
            <ArrowLeft size={14} aria-hidden /> Voltar às empresas
          </Button>
        }
      />
      <section aria-label={TITULO} className="c41-casco">
        <BarraDoCasco className="flex-col items-stretch gap-2">
          <FormularioDeFiltro action={ENDERECO_DA_PROCURA} role="search" className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="procurar" value="1" />
            <CampoForm label="Nome do arquivo" htmlFor="procurar-nome" className="min-w-0 grow basis-64">
              <CampoDeBusca id="procurar-nome" name="q" defaultValue={filtro.termo} maxLength={120} placeholder="Ex.: nota fiscal 12-2026" enviarAoLimpar={false} />
            </CampoForm>
            <CampoForm label="Pasta" htmlFor="procurar-pasta" className="min-w-0 basis-56">
              <Select id="procurar-pasta" name="tipo" compact defaultValue={tipoEscolhido}>
                <option value="">Todas as pastas</option>
                {opcoesDoTipo.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </CampoForm>
            <CampoForm label="Chegou" htmlFor="procurar-chegou" className="min-w-0 basis-44">
              <Select id="procurar-chegou" name="chegou" compact defaultValue={filtro.chegou ? String(filtro.chegou) : ""}>
                <option value="">Qualquer data</option>
                {OPCOES_DO_CHEGOU.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </CampoForm>
            <Button type="submit" size="sm">
              <Search size={14} aria-hidden /> Procurar
            </Button>
          </FormularioDeFiltro>
          <p className="flex items-center gap-1.5 text-helper text-fg-muted">
            <Clock size={13} aria-hidden className="shrink-0" />
            Procura em todas as empresas que você vê e nas pastas do escritório. Pode levar alguns segundos.
          </p>
        </BarraDoCasco>

        {!pediu ? (
          <EmptyState icon={<FileSearch />} title="Diga o que procurar" description="Escreva parte do nome do arquivo, escolha a pasta ou o período e clique em “Procurar”." />
        ) : !buscaAtiva(filtro) ? (
          <EmptyState
            icon={<FileSearch />}
            title="Falta o que procurar"
            description="Escreva pelo menos 2 letras do nome do arquivo, ou escolha a pasta ou o período."
          />
        ) : (
          // `key`: cada procura mostra o "Procurando…" em vez de segurar o resultado da anterior.
          <Suspense key={`${filtro.termo}|${tipoEscolhido}|${filtro.chegou ?? ""}`} fallback={<Carregando aparencia="bloco" className="m-4">Procurando nos arquivos de todas as empresas…</Carregando>}>
            <Resultado ctx={ctx} filtro={filtro} />
          </Suspense>
        )}
      </section>
    </PageContainer>
  );
}

async function Resultado({ ctx, filtro }: { ctx: AuthContext; filtro: FiltroDaBusca }) {
  const comAnexos = filtro.palavras.length > 0 && !filtro.tipo && !filtro.chegou;
  const [{ itens, temMais }, nasTelas] = await Promise.all([
    buscarEmTodasAsEmpresas(ctx, filtro),
    comAnexos ? buscarNoDoConnect(ctx, filtro.palavras, 20) : Promise.resolve({ itens: [], temMais: false }),
  ]);
  if (itens.length === 0 && nasTelas.itens.length === 0) {
    return (
      <EmptyState
        icon={<SearchX />}
        title="Nenhum arquivo achado"
        description="Confira o nome, tire uma palavra ou aumente o período. A procura olha só as pastas que você vê."
      />
    );
  }
  return (
    <>
      {itens.length > 0 && <ArquivosAchados itens={itens} temMais={temMais} pagina={filtro.pagina} hoje={saoPauloParts(new Date()).dateKey} />}
      <AnexosDasTelasAchados itens={nasTelas.itens.map((a) => ({ ...a, origem: ROTULO_DA_ORIGEM[a.origem] }))} temMais={nasTelas.temMais} termo={filtro.termo} />
    </>
  );
}
