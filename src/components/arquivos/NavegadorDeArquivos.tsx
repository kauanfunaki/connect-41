"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  Blocks,
  CalendarClock,
  Download,
  Eye,
  Folder,
  FolderDown,
  FolderInput,
  FolderLock,
  FolderOpen,
  FolderPlus,
  KeyRound,
  Lock,
  MoveRight,
  Pencil,
  RotateCcw,
  Search,
  Share2,
  Trash2,
  Upload,
  Wand2,
} from "lucide-react";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { BulkActionBar } from "@/components/shared/BulkActionBar";
import { ListaComTitulo } from "@/components/shared/ListaComTitulo";
import { Pagination } from "@/components/shared/Pagination";
import { useSelecaoDasLinhas } from "@/components/shared/useSelecaoDasLinhas";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Contador } from "@/components/ui/Contador";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { Selo } from "@/components/ui/Selo";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ItemDoMenu } from "@/components/ui/Popover";
import { useToast } from "@/components/ui/Toast";
import { useConfirm } from "@/components/ui/useConfirm";
import { formatarBytes } from "@/lib/fileSize";
import { formatCalendarDate, formatInstantDateTime } from "@/lib/format";
import type { LoteFeito, TipoDaAcao } from "@/lib/drive/lote";
import { situacaoDoVencimento } from "@/lib/drive/regras";
import {
  enderecoDaPasta,
  rotuloDeItens,
  seloDosSetores,
  totalDePaginas,
  trilhaDaPasta,
  type ArquivoNaTela,
  type NavegadorNaTela,
  type PastaNaTela,
  type ResultadoDaBusca,
} from "@/lib/drive/tela";
import {
  compartilharPasta,
  criarPasta,
  definirVencimento,
  excluirArquivo,
  excluirPasta,
  moverArquivo,
  moverPasta,
  renomearArquivo,
  renomearPasta,
  type ResultadoDaAcao,
} from "@/app/(app)/arquivos/actions";
import { DialogoDoLote, FaixaDoLote } from "./AcoesEmLote";
import { IconeDoArquivo } from "./IconeDoArquivo";
import { EnvioDeArquivos } from "./EnvioDeArquivos";
import { useBaixarPastaEmZip } from "./BaixarPastaEmZip";
import { BuscaDaPasta } from "./BuscaDaPasta";
import { DialogoDeCompartilhar, DialogoDeMover, DialogoDeNome, DialogoDeVencimento } from "./DialogosDoDrive";
import { SeloDeQuemVe, type PastaDoQuemVe } from "./QuemVeAPasta";
import { DialogoDaNotaSigilosa } from "./NotaSigilosa";
import { RegrasDaPasta, SeloDaSituacao } from "./RegrasDaPasta";
import { tentarDeNovoNaRegra } from "@/app/(app)/arquivos/regrasActions";

type Props = {
  dados: NavegadorNaTela;
  /** A tela onde o navegador está montado, sem `pasta` — "/arquivos/empresa/x" ou "/empresas/x?tab=arquivos". */
  base: string;
  /** O primeiro item da trilha: "Pastas da empresa", "Pastas do escritório". */
  rotuloDaRaiz: string;
  /** As telas dos Arquivos: a trilha fica acima do título, e a busca e o uso no
   *  cabeçalho da tela (06/12/2026, MEL-1139) — aqui fica só a pasta aberta,
   *  com as ações dela, e a lista. Na ficha da empresa, que abre sempre na
   *  raiz, o rótulo da raiz é o título do bloco, com o uso e a busca ao lado
   *  (16/11/2026, melhoria-713). */
  noCabecalhoDaTela?: boolean;
  busca?: { termo: string; resultados: ResultadoDaBusca[] } | null;
};

type Dialogo =
  | { tipo: "novaPasta" }
  | { tipo: "renomearPasta"; pasta: PastaNaTela }
  | { tipo: "moverPasta"; pasta: { id: string; parentId: string | null } }
  | { tipo: "compartilhar"; pasta: PastaDoQuemVe; hrefDaPastaDeCima: string | null }
  | { tipo: "renomearArquivo"; arquivo: ArquivoNaTela }
  | { tipo: "vencimento"; arquivo: ArquivoNaTela }
  | { tipo: "moverArquivo"; arquivo: ArquivoNaTela & { pastaId: string } }
  | { tipo: "notaSigilosa"; arquivo: ArquivoNaTela; modo: "ver" | "editar" }
  | { tipo: "regras"; pastaId: string }
  | { tipo: "lote"; acao: TipoDaAcao; pastaId: string; ids: string[] };

const QUANDO: Intl.DateTimeFormatOptions = { dateStyle: "short", timeStyle: "short" };

/** Onde se troca quem vê, para a dica do selo dentro da pasta. */
const ONDE_TROCAR = "Para trocar, use “⋯ › Compartilhar”.";

/** Abrir no navegador (PDF, imagem) ou baixar. */
function enderecoDoArquivo(a: { id: string; previa: boolean }, baixar = false): string {
  return `/api/arquivos/${a.id}${a.previa && !baixar ? "?ver=1" : ""}`;
}

/**
 * As pastas e os arquivos de uma empresa ou do escritório.
 *
 * Desde 06/12/2026 (MEL-1139, alternativa A dos Ajustes Connect, ponto 9, com
 * as observações do Kauan):
 * - a lista tem a linha de título (`ListaComTitulo`) com a contagem e o
 *   "+ Nova pasta", que saiu da barra do alto;
 * - itens, "vazia", quem vê e "Cliente abriu" são `Contador` e `Selo`, não texto
 *   solto;
 * - dentro da pasta, quem vê é um selo (a troca é no "⋯ › Compartilhar", na
 *   linha da pasta e, desde 16/12/2026, MEL-1394, também dentro dela), o .zip foi para o "⋯" da pasta — para não confundir com o
 *   "Enviar arquivos" — e o envio abre numa janela no centro.
 *
 * Desde 16/12/2026 (FUN-1400, R7) quem mexe na pasta escolhe vários arquivos da
 * página e age neles de uma vez, com prévia e "Desfazer" (./AcoesEmLote.tsx).
 * As pastas ficam de fora da seleção.
 */
export function NavegadorDeArquivos({ dados, base, rotuloDaRaiz, noCabecalhoDaTela = false, busca }: Props) {
  const router = useRouter();
  const toast = useToast();
  const { dialog: confirmacao, requestConfirm } = useConfirm();
  const [dialogo, setDialogo] = useState<Dialogo | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();
  const [enviando, setEnviando] = useState(false);
  const [subindo, setSubindo] = useState(false);

  const { pasta, podeMexer } = dados;
  // As ações em lote (FUN-1400): a seleção é dos arquivos desta página.
  const comSelecao = podeMexer && !busca && pasta !== null && dados.arquivos.length > 0;
  const idsDaPagina = comSelecao ? dados.arquivos.map((a) => a.id) : [];
  const [escolhidos, setEscolhidos] = useSelecaoDasLinhas(idsDaPagina);
  const [lote, setLote] = useState<{ feito: LoteFeito; frase: string } | null>(null);
  const notaSigilosa = dados.notaSigilosa ?? null;
  const naEmpresa = dados.empresa !== null;
  const zip = useBaixarPastaEmZip(pasta ? `/api/arquivos/pasta/${pasta.id}/zip` : "");

  function abrir(d: Dialogo) {
    setErro(null);
    setDialogo(d);
  }

  /** Roda a ação; com erro, fica no diálogo mostrando a frase; com sucesso, fecha e avisa. */
  function executar(acao: () => Promise<ResultadoDaAcao>, sucesso: string) {
    setErro(null);
    startTransition(async () => {
      const r = await acao();
      if ("error" in r) {
        setErro(r.error);
        return;
      }
      setDialogo(null);
      toast.success(r.aviso ? `${sucesso} ${r.aviso}` : sucesso);
      router.refresh();
    });
  }

  /** Exclusão pede confirmação; o erro da action vira o erro do diálogo de confirmação. */
  function confirmarExclusao(oQue: "pasta" | "arquivo", id: string, nome: string, depois?: () => void) {
    requestConfirm(
      {
        title: `Mandar “${nome}” para a lixeira?`,
        description:
          oQue === "pasta"
            ? "A pasta e tudo que está dentro dela saem da tela e do portal. Fica 30 dias na lixeira, e dá para restaurar."
            : "O arquivo sai da tela e do portal. Fica 30 dias na lixeira, e dá para restaurar.",
        confirmLabel: "Mandar para a lixeira",
        destructive: true,
      },
      async () => {
        const r = oQue === "pasta" ? await excluirPasta(id) : await excluirArquivo(id);
        if ("error" in r) throw new Error(r.error);
        toast.success(oQue === "pasta" ? "Pasta na lixeira." : "Arquivo na lixeira.");
        if (depois) depois();
        else router.refresh();
      }
    );
  }

  const trilha = trilhaDaPasta(dados, base, rotuloDaRaiz);
  const paiDaAtual = dados.caminho.length > 1 ? dados.caminho[dados.caminho.length - 2].id : null;

  // Pelo total da pasta, não pelos arquivos desta página (10/11/2026).
  const vazio = dados.subpastas.length === 0 && dados.paginacao.total === 0;
  const aPastaNoPortal = !!(pasta?.compartilhada || pasta?.compartilhadaPor);
  // A pasta que leva as subpastas ao portal: a aberta, ou a de cima dela.
  const portalPor = pasta?.compartilhada ? pasta.nome : pasta?.compartilhadaPor ?? null;

  // A linha do alto: na ficha, o título do bloco (ou a trilha), o uso e a busca;
  // nos Arquivos, só com uma pasta aberta — o nome dela, os selos e as ações.
  const comPastaAberta = !busca && pasta !== null;
  const mostrarLinhaDoAlto = !noCabecalhoDaTela || comPastaAberta;
  // As regras automáticas (15/12/2026, FUN-1335): o "Regras desta pasta" no "⋯" para quem as vê.
  const regras = dados.regras ?? null;
  const verRegras = comPastaAberta && regras !== null && (regras.podeConfigurar || regras.daPasta !== null || regras.herdada !== null);
  const temMenuDaPasta = comPastaAberta && (!vazio || podeMexer || verRegras);

  /** O "Compartilhar" de uma pasta: a aberta ou uma da lista. */
  function abrirCompartilhar(p: Pick<PastaNaTela, "id" | "nome" | "setores" | "daCasa" | "enviados" | "compartilhada">, levadaPor: string | null, levadaPorId: string | null) {
    abrir({
      tipo: "compartilhar",
      pasta: {
        id: p.id,
        nome: p.nome,
        compartilhada: p.compartilhada,
        compartilhadaPor: levadaPor,
        enviados: p.enviados,
        daEmpresa: naEmpresa,
        setores: p.setores,
        opcoesDeSetor: dados.setores,
        podeTirar: dados.setoresQuePodeTirar,
        podeTrocarSetores: !p.enviados && (!p.daCasa || dados.podeSetorDaCasa),
        deCima: dados.listasDoCaminho.filter((l) => l.id !== p.id),
      },
      hrefDaPastaDeCima: levadaPorId ? enderecoDaPasta(base, levadaPorId) : null,
    });
  }

  const novaPasta = podeMexer && !busca && (
    <Button type="button" variant="secondary" size="xs" onClick={() => abrir({ tipo: "novaPasta" })}>
      <FolderPlus size={13} aria-hidden /> Nova pasta
    </Button>
  );
  const itensNaLista = dados.subpastas.length + dados.paginacao.total;

  function alternarEscolha(id: string) {
    setEscolhidos((antes) => {
      const agora = new Set(antes);
      if (!agora.delete(id)) agora.add(id);
      return agora;
    });
  }
  const abrirLote = (acao: TipoDaAcao) => pasta && abrir({ tipo: "lote", acao, pastaId: pasta.id, ids: [...escolhidos] });
  const todosEscolhidos = comSelecao && escolhidos.size === idsDaPagina.length;

  return (
    <div className="flex flex-col gap-4">
      {mostrarLinhaDoAlto && (
        // Uma linha só: à esquerda o que está aberto, à direita a busca (na
        // ficha) e as ações da pasta. Quando as ações não cabem, descem juntas
        // e ficam encostadas à direita (`justify-end`).
        <div className="flex flex-wrap items-center justify-end gap-2">
          <div className="flex min-w-0 flex-auto flex-wrap items-center gap-x-3 gap-y-1">
            {noCabecalhoDaTela ? (
              pasta && <h2 className="min-w-0 break-words text-section font-semibold text-fg">{pasta.nome}</h2>
            ) : pasta ? (
              // O Breadcrumb traz margem de cabeçalho de página; aqui ele divide a linha com a busca.
              <div className="min-w-0 [&>nav]:mb-0">
                <Breadcrumb items={trilha} />
              </div>
            ) : (
              <h2 className="min-w-0 break-words text-section font-semibold text-fg">{rotuloDaRaiz}</h2>
            )}
            {!noCabecalhoDaTela && (
              <span className="text-micro text-fg-muted tabular-nums whitespace-nowrap">
                {dados.uso.arquivos === 1 ? "1 arquivo" : `${dados.uso.arquivos} arquivos`} · {formatarBytes(dados.uso.bytes)}
              </span>
            )}
            {/* Quem vê é rótulo (06/12/2026, MEL-1139): a troca é no “⋯ › Compartilhar”. */}
            {comPastaAberta && naEmpresa && !(pasta.setores.length > 0 && !aPastaNoPortal && !pasta.enviados) && (
              <SeloDeQuemVe
                longo
                pasta={pasta}
                abertos={{ abertos: pasta.abertosPeloCliente, total: dados.paginacao.total }}
                ondeTrocar={pasta.enviados ? undefined : ONDE_TROCAR}
              />
            )}
            {comPastaAberta && !pasta.enviados && pasta.setores.length > 0 && (
              <Selo tom="atencao" icone={<Lock />}>
                {seloDosSetores(pasta.setores)}
              </Selo>
            )}
            {comPastaAberta && regras?.daPasta?.ativa && (
              <Selo tom="marca" icone={<Wand2 />} dica="O que chegar aqui é lido, renomeado e guardado pela regra desta pasta.">
                Com regra
              </Selo>
            )}
            {comPastaAberta && !regras?.daPasta?.ativa && regras?.herdada && (
              <Selo tom="marca" icone={<Wand2 />} dica={`A regra de “${regras.herdada.pastaNome}” vale também aqui.`}>
                Regra de {regras.herdada.pastaNome}
              </Selo>
            )}
          </div>
          {!noCabecalhoDaTela && (
            // No celular a busca divide a linha com o botão que couber ao lado e
            // cresce até a borda; sozinha, ocupa a largura toda, como antes.
            <BuscaDaPasta
              base={base}
              pastaId={pasta?.id ?? null}
              termo={busca?.termo ?? null}
              placeholder={naEmpresa ? "Buscar arquivo na empresa" : "Buscar arquivo"}
              className="min-w-0 grow basis-48 sm:w-64 sm:flex-none"
            />
          )}
          {comPastaAberta && (podeMexer || temMenuDaPasta) && (
            <div className="flex flex-wrap items-center justify-end gap-2">
              {podeMexer && (
                <Button type="button" size="sm" onClick={() => setEnviando(true)}>
                  <Upload size={14} aria-hidden /> Enviar arquivos
                </Button>
              )}
              {temMenuDaPasta && (
                // O download da pasta mora aqui (observação do Kauan, 06/12/2026):
                // como botão solto, ao lado do "Enviar arquivos", confundia.
                // `sempreMenu`: mesmo sozinho, o "Baixar" fica no "⋯".
                <MenuDeMaisAcoes rotulo="Mais ações da pasta" size="md" width={210} sempreMenu>
                  {!vazio && (
                    <ItemDoMenu icone={<FolderDown size={14} />} disabled={zip.conferindo} onClick={zip.baixar}>
                      Baixar pasta (.zip)
                    </ItemDoMenu>
                  )}
                  {verRegras && (
                    <ItemDoMenu icone={<Wand2 size={14} />} onClick={() => abrir({ tipo: "regras", pastaId: pasta.id })}>
                      Regras desta pasta
                    </ItemDoMenu>
                  )}
                  {podeMexer && (
                    <ItemDoMenu
                      icone={<Share2 size={14} />}
                      onClick={() => abrirCompartilhar(pasta, pasta.compartilhadaPor, pasta.compartilhadaPorId)}
                    >
                      Compartilhar
                    </ItemDoMenu>
                  )}
                  {podeMexer && !pasta.daCasa && (
                    <>
                      <ItemDoMenu icone={<Pencil size={14} />} onClick={() => abrir({ tipo: "renomearPasta", pasta: { id: pasta.id, nome: pasta.nome, setores: pasta.setores, daCasa: false, enviados: false, compartilhada: pasta.compartilhada, itens: 0 } })}>
                        Renomear
                      </ItemDoMenu>
                      <ItemDoMenu icone={<MoveRight size={14} />} onClick={() => abrir({ tipo: "moverPasta", pasta: { id: pasta.id, parentId: paiDaAtual } })}>
                        Mover
                      </ItemDoMenu>
                      <ItemDoMenu
                        icone={<Trash2 size={14} />}
                        danger
                        onClick={() => confirmarExclusao("pasta", pasta.id, pasta.nome, () => router.push(enderecoDaPasta(base, paiDaAtual)))}
                      >
                        Mandar para a lixeira
                      </ItemDoMenu>
                    </>
                  )}
                </MenuDeMaisAcoes>
              )}
            </div>
          )}
        </div>
      )}

      {busca ? (
        <ResultadosDaBusca busca={busca} base={base} />
      ) : (
        <>
          <FaixaDoLote
            lote={lote}
            onFechar={() => setLote(null)}
            onDesfeito={() => {
              setLote(null);
              router.refresh();
            }}
          />
          <ListaComTitulo
            titulo={!pasta ? "Pastas" : dados.subpastas.length > 0 ? "Pastas e documentos" : "Documentos"}
            contagem={itensNaLista}
            rotuloDaContagem={rotuloDeItens(itensNaLista)}
            acao={
              (comSelecao || novaPasta) && (
                <>
                  {comSelecao && (
                    <Checkbox
                      id="arquivos-escolher-todos"
                      ref={(el) => {
                        if (el) el.indeterminate = escolhidos.size > 0 && !todosEscolhidos;
                      }}
                      checked={todosEscolhidos}
                      onChange={() => setEscolhidos(todosEscolhidos ? new Set() : new Set(idsDaPagina))}
                      label={totalDePaginas(dados.paginacao) > 1 ? "Selecionar os arquivos da página" : "Selecionar os arquivos"}
                    />
                  )}
                  {novaPasta}
                </>
              )
            }
          >
            {vazio ? (
              // O vazio na moldura da lista, embaixo do título com o "Nova pasta" (P19, 15/10/2026; MEL-1065).
              <EmptyState
                icon={<FolderOpen />}
                title={pasta ? "Pasta vazia" : "Nenhuma pasta ainda"}
                description={
                  !podeMexer
                    ? "Nada por aqui ainda."
                    : pasta
                      ? "Use “Enviar arquivos”, no alto, ou “Nova pasta”, aqui em cima, para encher esta pasta."
                      : "Use “Nova pasta”, aqui em cima, para criar a primeira e organizar os arquivos."
                }
              />
            ) : (
              <ul className="divide-y divide-border" aria-label="Pastas e arquivos">
                {dados.subpastas.map((p) => (
                  <LinhaDaPasta
                    key={p.id}
                    pasta={p}
                    href={enderecoDaPasta(base, p.id)}
                    podeMexer={podeMexer}
                    naEmpresa={naEmpresa}
                    recuo={comSelecao}
                    portalPor={portalPor}
                    onRenomear={() => abrir({ tipo: "renomearPasta", pasta: p })}
                    onMover={() => abrir({ tipo: "moverPasta", pasta: { id: p.id, parentId: pasta?.id ?? null } })}
                    onCompartilhar={() => {
                      // A pasta aberta leva a subpasta ao portal quando ela mesma está lá,
                      // ou quando a de cima dela está.
                      abrirCompartilhar(p, portalPor, pasta?.compartilhada ? pasta.id : pasta?.compartilhadaPorId ?? null);
                    }}
                    onExcluir={() => confirmarExclusao("pasta", p.id, p.nome)}
                  />
                ))}
                {naEmpresa && !pasta && (
                  <li>
                    <Link
                      href={enderecoDaPasta(base, "do-connect")}
                      className="flex items-center gap-3 px-3 py-2.5 hover:bg-surface-hover transition-colors"
                    >
                      <Blocks size={18} className="text-fg-muted shrink-0" aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block text-fs-3 font-medium text-fg">Do Connect</span>
                        <span className="block text-micro text-fg-muted truncate">
                          Os anexos que já estão nas solicitações, pendências, processos, envios e na ficha. Só leitura.
                        </span>
                      </span>
                    </Link>
                  </li>
                )}
                {dados.arquivos.map((a) => (
                  <LinhaDoArquivo
                    key={a.id}
                    arquivo={a}
                    hoje={dados.hoje}
                    podeMexer={podeMexer}
                    escolhido={comSelecao ? escolhidos.has(a.id) : null}
                    onEscolher={() => alternarEscolha(a.id)}
                    mostrarCliente={naEmpresa && aPastaNoPortal}
                    notaSigilosa={notaSigilosa}
                    onNotaSigilosa={(modo) => abrir({ tipo: "notaSigilosa", arquivo: a, modo })}
                    onRenomear={() => abrir({ tipo: "renomearArquivo", arquivo: a })}
                    onVencimento={() => abrir({ tipo: "vencimento", arquivo: a })}
                    onMover={() => pasta && abrir({ tipo: "moverArquivo", arquivo: { ...a, pastaId: pasta.id } })}
                    onExcluir={() => confirmarExclusao("arquivo", a.id, a.nome)}
                    onTentarDeNovo={
                      a.regra
                        ? () =>
                            startTransition(async () => {
                              const r = await tentarDeNovoNaRegra(a.regra!.execucaoId);
                              if ("error" in r) toast.error(r.error);
                              else {
                                toast.success("O arquivo voltou para a fila. Em até um minuto a regra lê de novo.");
                                router.refresh();
                              }
                            })
                        : undefined
                    }
                  />
                ))}
              </ul>
            )}
          </ListaComTitulo>

          {/* Os arquivos vêm por página (10/11/2026); as pastas, todas, no topo de cada uma.
              Abrir outra pasta é um link sem `pagina`: começa na primeira. */}
          {pasta && (
            <Pagination
              page={dados.paginacao.pagina}
              totalPages={totalDePaginas(dados.paginacao)}
              total={dados.paginacao.total}
              rotulo="arquivos"
              buildHref={(n) => enderecoDaPasta(base, pasta.id, n > 1 ? { pagina: String(n) } : undefined)}
            />
          )}
        </>
      )}

      {/* Enviar arquivos numa janela no centro (06/12/2026, MEL-1139): era uma
          seção que abria entre a barra e a lista. Não fecha no meio do envio. */}
      {pasta && podeMexer && (
        <Modal
          open={enviando}
          onClose={() => {
            if (!subindo) setEnviando(false);
          }}
          title={`Enviar arquivos para “${pasta.nome}”`}
          maxWidth="max-w-lg"
        >
          <div className="flex flex-col gap-3">
            {aPastaNoPortal && (
              <span className="self-start">
                <Selo tom="marca" icone={<Eye />}>
                  O cliente vê o que for enviado aqui
                </Selo>
              </span>
            )}
            <EnvioDeArquivos
              url="/api/arquivos/enviar"
              campos={{ pastaId: pasta.id }}
              tamanhoMaximo={dados.tamanhoMaximo}
              rotuloDoCancelar="Cancelar"
              onEnviando={setSubindo}
              onCancelar={() => setEnviando(false)}
              onTerminou={(ids, falhas) => {
                if (ids.length > 0) toast.success(ids.length === 1 ? "Arquivo enviado." : `${ids.length} arquivos enviados.`);
                // Com falha, a janela fica aberta mostrando qual arquivo deu erro.
                if (falhas === 0) setEnviando(false);
                router.refresh();
              }}
            />
          </div>
        </Modal>
      )}

      {/* Diálogos: um por vez, montados só quando abertos para começar limpos */}
      {dialogo?.tipo === "novaPasta" && (
        <DialogoDeNome
          open
          onClose={() => setDialogo(null)}
          titulo={pasta ? `Nova pasta em “${pasta.nome}”` : "Nova pasta"}
          rotulo="Criar"
          setores={dados.setores}
          erro={erro}
          pendente={pendente}
          onSalvar={(nome, setores) =>
            executar(() => criarPasta({ companyId: dados.empresa?.id ?? null, parentId: pasta?.id ?? null, nome, setores }), "Pasta criada.")
          }
        />
      )}
      {dialogo?.tipo === "renomearPasta" && (
        <DialogoDeNome
          open
          onClose={() => setDialogo(null)}
          titulo="Renomear pasta"
          rotulo="Salvar"
          inicial={dialogo.pasta.nome}
          erro={erro}
          pendente={pendente}
          onSalvar={(nome) => executar(() => renomearPasta(dialogo.pasta.id, nome), "Pasta renomeada.")}
        />
      )}
      {dialogo?.tipo === "renomearArquivo" && (
        <DialogoDeNome
          open
          onClose={() => setDialogo(null)}
          titulo="Renomear arquivo"
          rotulo="Salvar"
          inicial={dialogo.arquivo.nome}
          erro={erro}
          pendente={pendente}
          onSalvar={(nome) => executar(() => renomearArquivo(dialogo.arquivo.id, nome), "Arquivo renomeado.")}
        />
      )}
      {dialogo?.tipo === "vencimento" && (
        <DialogoDeVencimento
          open
          onClose={() => setDialogo(null)}
          arquivoNome={dialogo.arquivo.nome}
          atual={dialogo.arquivo.venceEm}
          erro={erro}
          pendente={pendente}
          onSalvar={(data) => executar(() => definirVencimento(dialogo.arquivo.id, data), data ? "Vencimento salvo." : "Vencimento retirado.")}
        />
      )}
      {dialogo?.tipo === "moverPasta" && (
        <DialogoDeMover
          open
          onClose={() => setDialogo(null)}
          oQue="pasta"
          destinos={dados.destinos}
          pastaMovida={dialogo.pasta.id}
          atual={dialogo.pasta.parentId}
          erro={erro}
          pendente={pendente}
          onSalvar={(destino) => executar(() => moverPasta(dialogo.pasta.id, destino), "Pasta movida.")}
        />
      )}
      {dialogo?.tipo === "moverArquivo" && (
        <DialogoDeMover
          open
          onClose={() => setDialogo(null)}
          oQue="arquivo"
          destinos={dados.destinos}
          atual={dialogo.arquivo.pastaId}
          erro={erro}
          pendente={pendente}
          onSalvar={(destino) => destino && executar(() => moverArquivo(dialogo.arquivo.id, destino), "Arquivo movido.")}
        />
      )}
      {dialogo?.tipo === "compartilhar" && (
        <DialogoDeCompartilhar
          open
          onClose={() => setDialogo(null)}
          pasta={dialogo.pasta}
          hrefDaPastaDeCima={dialogo.hrefDaPastaDeCima}
          salvar={(escolha) => compartilharPasta(dialogo.pasta.id, escolha)}
        />
      )}
      {dialogo?.tipo === "notaSigilosa" && notaSigilosa && (
        <DialogoDaNotaSigilosa
          arquivo={dialogo.arquivo}
          modo={dialogo.modo}
          podeEditar={notaSigilosa.podeEditar}
          onClose={() => setDialogo(null)}
        />
      )}
      {dialogo?.tipo === "regras" && <RegrasDaPasta pastaId={dialogo.pastaId} onClose={() => setDialogo(null)} />}
      {dialogo?.tipo === "lote" && (
        <DialogoDoLote
          tipo={dialogo.acao}
          pastaId={dialogo.pastaId}
          ids={dialogo.ids}
          destinos={dados.destinos}
          onClose={() => setDialogo(null)}
          onFeito={(feito, frase) => {
            setDialogo(null);
            setEscolhidos(new Set());
            setLote({ feito, frase });
            router.refresh();
          }}
        />
      )}
      <BulkActionBar count={escolhidos.size} alcance={totalDePaginas(dados.paginacao) > 1 ? "nesta página" : undefined} onClear={() => setEscolhidos(new Set())}>
        <Button type="button" variant="secondary" size="sm" onClick={() => abrirLote("mover")}>
          <MoveRight size={14} aria-hidden /> Mover
        </Button>
        {/* Lê as notas como as regras da pasta: enquanto elas estão em teste, só quem as vê tem o botão. */}
        {regras && (
          <Button type="button" variant="secondary" size="sm" onClick={() => abrirLote("renomear")}>
            <Wand2 size={14} aria-hidden /> Renomear pelo padrão
          </Button>
        )}
        <Button type="button" variant="danger" size="sm" onClick={() => abrirLote("lixeira")}>
          <Trash2 size={14} aria-hidden /> Mandar para a lixeira
        </Button>
      </BulkActionBar>
      {confirmacao}
    </div>
  );
}

function LinhaDaPasta({
  pasta,
  href,
  podeMexer,
  naEmpresa,
  recuo,
  portalPor,
  onRenomear,
  onMover,
  onCompartilhar,
  onExcluir,
}: {
  pasta: PastaNaTela;
  href: string;
  podeMexer: boolean;
  naEmpresa: boolean;
  /** Os arquivos da lista têm a caixa de escolher: a pasta guarda o lugar dela, e os ícones alinham. */
  recuo: boolean;
  /** A pasta de cima que já leva esta ao portal, quando há. */
  portalPor: string | null;
  onRenomear: () => void;
  onMover: () => void;
  onCompartilhar: () => void;
  onExcluir: () => void;
}) {
  const comSetores = pasta.setores.length > 0;
  const Icone = pasta.enviados ? FolderInput : comSetores ? FolderLock : Folder;
  const quemVe = { compartilhada: pasta.compartilhada, compartilhadaPor: pasta.compartilhada ? null : portalPor, enviados: pasta.enviados };
  // Pasta de setor que o cliente não vê: o "Só Fiscal" já diz que é da equipe.
  const mostrarQuemVe = naEmpresa && !(comSetores && !quemVe.compartilhada && !quemVe.compartilhadaPor && !pasta.enviados);
  return (
    <li className="flex items-center gap-3 px-3 py-2.5 hover:bg-surface-hover transition-colors">
      {recuo && <span className="w-4.5 shrink-0" aria-hidden />}
      <Icone size={18} className={pasta.enviados ? "text-brand shrink-0" : "text-fg-muted shrink-0"} aria-hidden />
      <div className="min-w-0 flex-1 flex flex-wrap items-center gap-x-2 gap-y-1">
        <Link href={href} data-dica={pasta.nome} className="text-fs-3 font-medium text-fg hover:text-brand transition-colors truncate">
          {pasta.nome}
        </Link>
        {mostrarQuemVe && <SeloDeQuemVe pasta={quemVe} />}
        {pasta.comRegra && (
          <Selo tom="marca" icone={<Wand2 />} dica="O que chegar nesta pasta passa pela regra automática dela.">
            Com regra
          </Selo>
        )}
        {comSetores && (
          <Selo tom="atencao" icone={<Lock />}>
            {seloDosSetores(pasta.setores)}
          </Selo>
        )}
      </div>
      {/* Quantos itens, no Contador; a vazia, no selo neutro (06/12/2026, MEL-1139: eram texto solto). */}
      {pasta.itens === 0 ? (
        <Selo tom="neutro" className="shrink-0">
          Vazia
        </Selo>
      ) : (
        <span className="inline-flex shrink-0">
          <span aria-hidden className="inline-flex">
            <Contador valor={pasta.itens} teto={Number.MAX_SAFE_INTEGER} />
          </span>
          <span className="sr-only">{rotuloDeItens(pasta.itens)}</span>
        </span>
      )}
      {podeMexer && (
        <MenuDeMaisAcoes rotulo={`Ações da pasta ${pasta.nome}`}>
          <ItemDoMenu icone={<Share2 size={14} />} onClick={onCompartilhar}>
            Compartilhar
          </ItemDoMenu>
          {!pasta.daCasa && (
            <>
              <ItemDoMenu icone={<Pencil size={14} />} onClick={onRenomear}>
                Renomear
              </ItemDoMenu>
              <ItemDoMenu icone={<MoveRight size={14} />} onClick={onMover}>
                Mover
              </ItemDoMenu>
              <ItemDoMenu icone={<Trash2 size={14} />} danger onClick={onExcluir}>
                Mandar para a lixeira
              </ItemDoMenu>
            </>
          )}
        </MenuDeMaisAcoes>
      )}
    </li>
  );
}

function LinhaDoArquivo({
  arquivo,
  hoje,
  podeMexer,
  escolhido,
  onEscolher,
  mostrarCliente,
  notaSigilosa,
  onNotaSigilosa,
  onRenomear,
  onVencimento,
  onMover,
  onExcluir,
  onTentarDeNovo,
}: {
  arquivo: ArquivoNaTela;
  hoje: string;
  podeMexer: boolean;
  /** Na seleção das ações em lote; `null` quando a lista não tem seleção. */
  escolhido: boolean | null;
  onEscolher: () => void;
  /** A pasta está no portal: vale mostrar se o cliente abriu. */
  mostrarCliente: boolean;
  /** Só para a Controladoria (MIG-1120, passo C); `null` para os outros setores, e nada da nota aparece. */
  notaSigilosa: { podeEditar: boolean } | null;
  onNotaSigilosa: (modo: "ver" | "editar") => void;
  onRenomear: () => void;
  onVencimento: () => void;
  onMover: () => void;
  onExcluir: () => void;
  /** A regra da pasta deixou o arquivo para revisão ou como duplicado: põe de novo na fila. */
  onTentarDeNovo?: () => void;
}) {
  const vencimento = situacaoDoVencimento(arquivo.venceEm, hoje);
  const dataDoVencimento = arquivo.venceEm ? formatCalendarDate(new Date(`${arquivo.venceEm}T00:00:00Z`)) : null;
  return (
    <li className={`flex items-center gap-3 px-3 py-2.5 transition-colors ${escolhido ? "bg-brand/8" : "hover:bg-surface-hover"}`}>
      {escolhido !== null && <Checkbox checked={escolhido} onChange={onEscolher} aria-label={`Selecionar ${arquivo.nome}`} className="shrink-0" />}
      <IconeDoArquivo nome={arquivo.nome} />
      <div className="min-w-0 flex-1">
        <a
          href={enderecoDoArquivo(arquivo)}
          target={arquivo.previa ? "_blank" : undefined}
          rel="noreferrer"
          className="block text-fs-3 font-medium text-fg hover:text-brand transition-colors truncate"
          // A dica é o nome inteiro, não "Abrir"/"Baixar" — o `title` virava a
          // dica da `DicaFlutuante` e o nome cortado ficava ilegível (auditoria
          // de UX, 30/10/2026). O que o clique faz vai no nome acessível.
          data-dica={arquivo.nome}
          aria-label={`${arquivo.previa ? "Abrir" : "Baixar"} ${arquivo.nome}`}
        >
          {arquivo.nome}
        </a>
        <p className="text-micro text-fg-muted truncate">
          {formatarBytes(arquivo.tamanho)} · {arquivo.peloCliente ? "enviado pelo cliente" : arquivo.enviadoPor ?? "—"} ·{" "}
          {formatInstantDateTime(new Date(arquivo.enviadoEm), QUANDO)}
        </p>
      </div>
      {vencimento && (
        <Selo tom={vencimento === "vencido" ? "perigo" : vencimento === "vence-logo" ? "atencao" : "neutro"} className="shrink-0">
          <CalendarClock size={10} aria-hidden /> {vencimento === "vencido" ? `Venceu ${dataDoVencimento}` : `Vence ${dataDoVencimento}`}
        </Selo>
      )}
      {/* A regra da pasta (FUN-1335): só o que pede atenção, com o motivo na dica. */}
      {arquivo.regra && <SeloDaSituacao situacao={arquivo.regra.situacao} motivo={arquivo.regra.motivo} />}
      {/* A nota sigilosa (MIG-1120, passo C): o indicador discreto, só para a Controladoria. */}
      {notaSigilosa && arquivo.temNotaSigilosa && (
        <Selo tom="neutro" icone={<KeyRound />} className="shrink-0" dica="O nome original deste arquivo está guardado como nota sigilosa. Só a Controladoria vê.">
          Tem nota sigilosa
        </Selo>
      )}
      {/* Se o cliente abriu, em selo (06/12/2026, MEL-1139): âmbar quando ainda
          não abriu, verde quando abriu, com a última vez na dica. */}
      {mostrarCliente && (
        <span className="hidden sm:inline-flex shrink-0">
          {arquivo.acessosDoCliente === 0 ? (
            <Selo tom="atencao" dica="Ninguém do cliente abriu ou baixou este arquivo pelo portal ainda.">
              Cliente não abriu
            </Selo>
          ) : (
            <Selo
              tom="sucesso"
              className="tabular-nums"
              dica={
                arquivo.ultimoAcessoDoCliente
                  ? `Última vez em ${formatInstantDateTime(new Date(arquivo.ultimoAcessoDoCliente), QUANDO)}, pelo portal.`
                  : undefined
              }
            >
              Cliente abriu {arquivo.acessosDoCliente}×
            </Selo>
          )}
        </span>
      )}
      <MenuDeMaisAcoes rotulo={`Ações do arquivo ${arquivo.nome}`}>
        {arquivo.previa && (
          <ItemDoMenu icone={<Eye size={14} />} href={enderecoDoArquivo(arquivo)}>
            Abrir
          </ItemDoMenu>
        )}
        <ItemDoMenu icone={<Download size={14} />} href={enderecoDoArquivo(arquivo, true)}>
          Baixar
        </ItemDoMenu>
        {notaSigilosa && arquivo.temNotaSigilosa && (
          <ItemDoMenu icone={<KeyRound size={14} />} onClick={() => onNotaSigilosa("ver")}>
            Ver nota sigilosa
          </ItemDoMenu>
        )}
        {notaSigilosa?.podeEditar && (
          <ItemDoMenu icone={<Pencil size={14} />} onClick={() => onNotaSigilosa("editar")}>
            {arquivo.temNotaSigilosa ? "Editar nota sigilosa" : "Adicionar nota sigilosa"}
          </ItemDoMenu>
        )}
        {podeMexer && (
          <>
            <ItemDoMenu icone={<Pencil size={14} />} onClick={onRenomear}>
              Renomear
            </ItemDoMenu>
            <ItemDoMenu icone={<CalendarClock size={14} />} onClick={onVencimento}>
              Vencimento
            </ItemDoMenu>
            <ItemDoMenu icone={<MoveRight size={14} />} onClick={onMover}>
              Mover
            </ItemDoMenu>
            {onTentarDeNovo && (
              <ItemDoMenu icone={<RotateCcw size={14} />} onClick={onTentarDeNovo}>
                Tentar de novo na regra
              </ItemDoMenu>
            )}
            <ItemDoMenu icone={<Trash2 size={14} />} danger onClick={onExcluir}>
              Mandar para a lixeira
            </ItemDoMenu>
          </>
        )}
      </MenuDeMaisAcoes>
    </li>
  );
}

function ResultadosDaBusca({ busca, base }: { busca: { termo: string; resultados: ResultadoDaBusca[] }; base: string }) {
  if (busca.resultados.length === 0) {
    return (
      <EmptyState
        icon={<Search />}
        title={busca.termo.trim().length < 2 ? "Digite pelo menos 2 letras" : "Nenhum arquivo com esse nome"}
        description="A busca olha o nome dos arquivos em todas as pastas que você vê aqui."
        action={
          <Button href={enderecoDaPasta(base, null)} variant="secondary" size="sm">
            Voltar às pastas
          </Button>
        }
      />
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-fs-3 text-fg-secondary">
          {busca.resultados.length === 1 ? "1 arquivo" : `${busca.resultados.length} arquivos`} com “{busca.termo}”
        </p>
        <Button href={enderecoDaPasta(base, null)} variant="ghost" size="sm">
          Limpar busca
        </Button>
      </div>
      <ul className="bg-surface border border-border rounded-lg divide-y divide-border">
        {busca.resultados.map((a) => (
          <li key={a.id} className="flex items-center gap-3 px-3 py-2.5 hover:bg-surface-hover transition-colors">
            <IconeDoArquivo nome={a.nome} />
            <div className="min-w-0 flex-1">
              <a
                href={enderecoDoArquivo(a)}
                target={a.previa ? "_blank" : undefined}
                rel="noreferrer"
                className="block text-fs-3 font-medium text-fg hover:text-brand transition-colors truncate c41-cortavel"
              >
                {a.nome}
              </a>
              <Link href={enderecoDaPasta(base, a.pastaId)} className="text-micro text-fg-muted hover:text-brand truncate block">
                {a.pastaRotulo}
              </Link>
            </div>
            <span className="text-micro text-fg-muted tabular-nums shrink-0">{formatarBytes(a.tamanho)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
