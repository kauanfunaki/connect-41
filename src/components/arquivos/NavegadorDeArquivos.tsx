"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Download, Eye, FolderDown, FolderOpen, FolderPlus, Lock, MoveRight, Pencil, Search, Share2, Trash2, Upload, Wand2 } from "lucide-react";
import type { BreadcrumbItem } from "@/components/shared/Breadcrumb";
import { BotaoDeOrdenar, CabecalhoQueOrdena } from "@/components/shared/CabecalhoQueOrdena";
import { BarraDoCasco } from "@/components/shared/CascoDaTabela";
import { BulkActionBar } from "@/components/shared/BulkActionBar";
import { CabecalhoDeAcoes, TabelaNoDesktop } from "@/components/shared/ListaResponsiva";
import { Pagination } from "@/components/shared/Pagination";
import { useSelecaoDasLinhas } from "@/components/shared/useSelecaoDasLinhas";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { Selo } from "@/components/ui/Selo";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ItemDoMenu } from "@/components/ui/Popover";
import { useToast } from "@/components/ui/Toast";
import { useConfirm } from "@/components/ui/useConfirm";
import { formatarBytes } from "@/lib/fileSize";
import { formatInstantDateTime } from "@/lib/format";
import type { LoteFeito, TipoDaAcao } from "@/lib/drive/lote";
import { ORDEM_DE_SEMPRE, parametrosDaOrdem, proximaOrdem, type ColunaDaPasta } from "@/lib/drive/ordem";
import {
  enderecoDaPasta,
  pastaDeCima,
  rotuloDaLista,
  rotuloDeArquivos,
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
import { BarraDeEndereco } from "./BarraDeEndereco";
import { AtalhosDasPastas } from "./AtalhosDasPastas";
import { IconeDoArquivo } from "@/components/shared/IconeDoArquivo";
import { COLUNA_CURTA, COLUNA_DO_NOME, COLUNA_DO_TAMANHO, LinhaDaPasta, LinhaDaPastaNoCelular, LinhaDoArquivo, LinhaDoArquivoNoCelular, LinhaDoConnect, LinhaDoConnectNoCelular, enderecoDoArquivo } from "./LinhasDoNavegador";
import { EnvioDeArquivos } from "./EnvioDeArquivos";
import { useBaixarPastaEmZip } from "./BaixarPastaEmZip";
import { BuscaDaPasta } from "./BuscaDaPasta";
import { DialogoDeCompartilhar, DialogoDeMover, DialogoDeNome, DialogoDeVencimento } from "./DialogosDoDrive";
import { SeloDeQuemVe, type PastaDoQuemVe } from "./QuemVeAPasta";
import { DialogoDaNotaSigilosa } from "./NotaSigilosa";
import { RegrasDaPasta } from "./RegrasDaPasta";
import { tentarDeNovoNaRegra } from "@/app/(app)/arquivos/regrasActions";

type Props = {
  dados: NavegadorNaTela;
  /** A tela onde o navegador está montado, sem `pasta` — "/arquivos/empresa/x" ou "/empresas/x?tab=arquivos". */
  base: string;
  /** O primeiro item da trilha: "Pastas da empresa", "Pastas do escritório". */
  rotuloDaRaiz: string;
  /** O que vem antes da raiz no caminho ("Arquivos"), nas telas do módulo. Na
   *  ficha da empresa, que abre sempre na raiz, não vem nada. */
  antes?: { rotulo: string; href: string };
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
  | { tipo: "lote"; acao: TipoDaAcao; pastaId: string; ids: string[]; pastaIds: string[] };

const QUANDO: Intl.DateTimeFormatOptions = { dateStyle: "short", timeStyle: "short" };

/** As colunas da pasta, para o cabeçalho e para o "Ordenar" do celular. */
const COLUNAS: { chave: ColunaDaPasta; rotulo: string }[] = [
  { chave: "nome", rotulo: "Nome" },
  { chave: "data", rotulo: "Data de modificação" },
  { chave: "tipo", rotulo: "Tipo" },
  { chave: "tamanho", rotulo: "Tamanho" },
  { chave: "enviadoPor", rotulo: "Enviado por" },
];

/** Na seleção, a pasta e o arquivo se distinguem pela letra: "p:<id>", "a:<id>". */
const DA_PASTA = "p:";
const DO_ARQUIVO = "a:";
const idsDe = (escolhidos: ReadonlySet<string>, prefixo: string) => [...escolhidos].filter((k) => k.startsWith(prefixo)).map((k) => k.slice(prefixo.length));

/** Onde se troca quem vê, para a dica do selo dentro da pasta. */
const ONDE_TROCAR = "Para trocar, use “⋯ › Compartilhar”.";

/**
 * As pastas e os arquivos de uma empresa ou do escritório.
 *
 * Desde 06/12/2026 (MEL-1139, alternativa A dos Ajustes Connect, ponto 9, com
 * as observações do Kauan):
 * - a lista tem a linha de título (`ListaComTitulo`) com a contagem e o
 *   "+ Nova pasta", que saiu da barra do alto;
 * - itens, "vazia", quem vê e "Cliente abriu" são `Selo`, não texto
 *   solto;
 * - dentro da pasta, quem vê é um selo (a troca é no "⋯ › Compartilhar", na
 *   linha da pasta e, desde 16/12/2026, MEL-1394, também dentro dela), o .zip foi para o "⋯" da pasta — para não confundir com o
 *   "Enviar arquivos" — e o envio abre numa janela no centro.
 *
 * Desde 16/12/2026 (FUN-1400, R7) quem mexe na pasta escolhe vários arquivos da
 * página e age neles de uma vez, com prévia e "Desfazer" (./AcoesEmLote.tsx).
 * As pastas ficam de fora da seleção.
 *
 * Desde 17/12/2026 (MEL-1418) é a janela do Explorador do Windows: em cima, a
 * barra de endereço com o "Voltar", a busca e as ações da pasta; embaixo, as
 * colunas Nome, Data de modificação, Tipo e Tamanho, que ordenam no clique. A
 * ordem fica na URL e segue ao abrir outra pasta.
 *
 * Desde 18/12/2026 (MEL-1476):
 * - C1: todas as colunas ordenam ("Enviado por" também), a seta fica à vista,
 *   a ordem é lembrada por pessoa e o celular tem o botão "Ordenar";
 * - D3: "Voltar" virou "Subir", e com uma pasta aberta os atalhos das pastas do
 *   primeiro nível ficam embaixo do caminho;
 * - F1: as pastas também se marcam (para mover e baixar em .zip), a barra do
 *   lote toma o lugar da barra do casco enquanto há seleção, e cada linha tem
 *   "Baixar" e "⋯" ao passar o mouse.
 */
export function NavegadorDeArquivos({ dados, base, rotuloDaRaiz, antes, busca }: Props) {
  const router = useRouter();
  const toast = useToast();
  const { dialog: confirmacao, requestConfirm } = useConfirm();
  const [dialogo, setDialogo] = useState<Dialogo | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();
  const [enviando, setEnviando] = useState(false);
  const [subindo, setSubindo] = useState(false);

  const { pasta, podeMexer } = dados;
  // As ações em lote (FUN-1400): a seleção é das pastas e dos arquivos desta
  // página (as pastas desde 18/12/2026, MEL-1476, F1). Baixar a seleção em .zip
  // vale para quem vê; mover, renomear e a lixeira, para quem mexe.
  const comSelecao = !busca && pasta !== null && dados.subpastas.length + dados.arquivos.length > 0;
  const idsDaPagina = comSelecao ? [...dados.subpastas.map((p) => DA_PASTA + p.id), ...dados.arquivos.map((a) => DO_ARQUIVO + a.id)] : [];
  const [escolhidos, setEscolhidos] = useSelecaoDasLinhas(idsDaPagina);
  const pastasEscolhidas = idsDe(escolhidos, DA_PASTA);
  const arquivosEscolhidos = idsDe(escolhidos, DO_ARQUIVO);
  const [lote, setLote] = useState<{ feito: LoteFeito; frase: string } | null>(null);
  const notaSigilosa = dados.notaSigilosa ?? null;
  const naEmpresa = dados.empresa !== null;
  const zip = useBaixarPastaEmZip(pasta ? `/api/arquivos/pasta/${pasta.id}/zip` : "");
  const doZipDaSelecao = new URLSearchParams({
    ...(pastasEscolhidas.length ? { pastas: pastasEscolhidas.join(",") } : {}),
    ...(arquivosEscolhidos.length ? { arquivos: arquivosEscolhidos.join(",") } : {}),
  }).toString();
  const zipDaSelecao = useBaixarPastaEmZip(pasta ? `/api/arquivos/pasta/${pasta.id}/zip?${doZipDaSelecao}` : "");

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

  const daOrdem = parametrosDaOrdem(dados.ordem);
  const trilha: BreadcrumbItem[] = [...(antes ? [{ label: antes.rotulo, href: antes.href }] : []), ...trilhaDaPasta(dados, base, rotuloDaRaiz, daOrdem)];
  const cima = pastaDeCima(dados, rotuloDaRaiz);
  const subir = busca
    ? { href: enderecoDaPasta(base, null, daOrdem), para: rotuloDaRaiz }
    : pasta
      ? { href: enderecoDaPasta(base, cima.id, daOrdem), para: cima.nome }
      : antes
        ? { href: antes.href, para: antes.rotulo }
        : null;
  const paiDaAtual = dados.caminho.length > 1 ? dados.caminho[dados.caminho.length - 2].id : null;

  // Pelo total da pasta, não pelos arquivos desta página (10/11/2026).
  const vazio = dados.subpastas.length === 0 && dados.paginacao.total === 0;
  const aPastaNoPortal = !!(pasta?.compartilhada || pasta?.compartilhadaPor);
  // A pasta que leva as subpastas ao portal: a aberta, ou a de cima dela.
  const portalPor = pasta?.compartilhada ? pasta.nome : pasta?.compartilhadaPor ?? null;

  const comPastaAberta = !busca && pasta !== null;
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
    <Button type="button" variant="secondary" size="sm" onClick={() => abrir({ tipo: "novaPasta" })}>
      <FolderPlus size={14} aria-hidden /> Nova pasta
    </Button>
  );

  function alternarEscolha(id: string) {
    setEscolhidos((antes) => {
      const agora = new Set(antes);
      if (!agora.delete(id)) agora.add(id);
      return agora;
    });
  }
  const abrirLote = (acao: TipoDaAcao) => pasta && abrir({ tipo: "lote", acao, pastaId: pasta.id, ids: arquivosEscolhidos, pastaIds: pastasEscolhidas });
  const todosEscolhidos = comSelecao && escolhidos.size === idsDaPagina.length;
  const escolherTodos = (id: string, rotulo: { label: string } | { "aria-label": string }) => (
    <Checkbox
      id={id}
      ref={(el) => {
        if (el) el.indeterminate = escolhidos.size > 0 && !todosEscolhidos;
      }}
      checked={todosEscolhidos}
      onChange={() => setEscolhidos(todosEscolhidos ? new Set() : new Set(idsDaPagina))}
      {...rotulo}
    />
  );
  const nomeDaSelecao = totalDePaginas(dados.paginacao) > 1 ? "Selecionar tudo da página" : "Selecionar tudo";
  // "Renomear pelo padrão" e a lixeira em lote valem só para arquivos.
  const soArquivos = pastasEscolhidas.length > 0 ? { disabled: true, "data-dica": "Só para arquivos: desmarque as pastas." } : {};

  const hrefDaOrdem = (chave: ColunaDaPasta) => enderecoDaPasta(base, pasta?.id ?? null, parametrosDaOrdem(proximaOrdem(dados.ordem, chave)));
  const sentidoDa = (chave: ColunaDaPasta) => (dados.ordem?.por === chave ? dados.ordem.sentido : null);
  const coluna = (chave: ColunaDaPasta, rotulo: string, className: string) => (
    <CabecalhoQueOrdena rotulo={rotulo} className={className} sentido={sentidoDa(chave)} href={hrefDaOrdem(chave)} />
  );

  const daPasta = (p: PastaNaTela) => ({
    pasta: p,
    href: enderecoDaPasta(base, p.id, daOrdem),
    hoje: dados.hoje,
    podeMexer,
    naEmpresa,
    escolhido: comSelecao ? escolhidos.has(DA_PASTA + p.id) : null,
    onEscolher: () => alternarEscolha(DA_PASTA + p.id),
    portalPor,
    onRenomear: () => abrir({ tipo: "renomearPasta", pasta: p }),
    onMover: () => abrir({ tipo: "moverPasta", pasta: { id: p.id, parentId: pasta?.id ?? null } }),
    // A pasta aberta leva a subpasta ao portal quando ela mesma está lá, ou quando a de cima dela está.
    onCompartilhar: () => abrirCompartilhar(p, portalPor, pasta?.compartilhada ? pasta.id : pasta?.compartilhadaPorId ?? null),
    onExcluir: () => confirmarExclusao("pasta", p.id, p.nome),
  });
  const doArquivo = (a: ArquivoNaTela) => ({
    arquivo: a,
    hoje: dados.hoje,
    podeMexer,
    escolhido: comSelecao ? escolhidos.has(DO_ARQUIVO + a.id) : null,
    onEscolher: () => alternarEscolha(DO_ARQUIVO + a.id),
    mostrarCliente: naEmpresa && aPastaNoPortal,
    notaSigilosa,
    onNotaSigilosa: (modo: "ver" | "editar") => abrir({ tipo: "notaSigilosa", arquivo: a, modo }),
    onRenomear: () => abrir({ tipo: "renomearArquivo", arquivo: a }),
    onVencimento: () => abrir({ tipo: "vencimento", arquivo: a }),
    onMover: () => pasta && abrir({ tipo: "moverArquivo", arquivo: { ...a, pastaId: pasta.id } }),
    onExcluir: () => confirmarExclusao("arquivo", a.id, a.nome),
    onTentarDeNovo: a.regra
      ? () =>
          startTransition(async () => {
            const r = await tentarDeNovoNaRegra(a.regra!.execucaoId);
            if ("error" in r) toast.error(r.error);
            else {
              toast.success("O arquivo voltou para a fila. Em até um minuto a regra lê de novo.");
              router.refresh();
            }
          })
      : undefined,
  });
  const doConnect = naEmpresa && !pasta ? enderecoDaPasta(base, "do-connect") : null;

  return (
    <div className="flex flex-col gap-4">
      {!busca && (
        <FaixaDoLote
          lote={lote}
          onFechar={() => setLote(null)}
          onDesfeito={() => {
            setLote(null);
            router.refresh();
          }}
        />
      )}
      <section className="c41-casco" aria-label={pasta ? `Pasta ${pasta.nome}` : rotuloDaRaiz}>
        <BarraDoCasco className="flex-col justify-center">
          {escolhidos.size > 0 ? (
            <BulkActionBar
              noTopo
              count={escolhidos.size}
              alcance={totalDePaginas(dados.paginacao) > 1 ? "nesta página" : undefined}
              onClear={() => setEscolhidos(new Set())}
              antes={<span className="max-md:hidden">{escolherTodos("arquivos-escolher-todos-barra", { "aria-label": nomeDaSelecao })}</span>}
            >
              <Button type="button" variant="secondary" size="sm" onClick={zipDaSelecao.baixar} loading={zipDaSelecao.conferindo} loadingLabel="Preparando…">
                <Download size={14} aria-hidden /> Baixar (.zip)
              </Button>
              {podeMexer && (
                <>
                  <Button type="button" variant="secondary" size="sm" onClick={() => abrirLote("mover")}>
                    <MoveRight size={14} aria-hidden /> Mover
                  </Button>
                  {regras && (
                    <Button type="button" variant="secondary" size="sm" onClick={() => abrirLote("renomear")} {...soArquivos}>
                      <Wand2 size={14} aria-hidden /> Renomear pelo padrão
                    </Button>
                  )}
                  <Button type="button" variant="danger" size="sm" onClick={() => abrirLote("lixeira")} {...soArquivos}>
                    <Trash2 size={14} aria-hidden /> Mandar para a lixeira
                  </Button>
                </>
              )}
            </BulkActionBar>
          ) : (
          <>
          <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
            <BarraDeEndereco subir={subir} itens={trilha} />
            <div className="flex flex-wrap items-center justify-end gap-2 max-sm:w-full">
              {/* `key`: a caixa recomeça com o termo da tela quando a busca muda por um link ("Voltar"). */}
              <BuscaDaPasta
                key={busca?.termo ?? ""}
                base={base}
                pastaId={pasta?.id ?? null}
                termo={busca?.termo ?? null}
                placeholder={naEmpresa ? "Buscar na empresa" : "Buscar arquivo"}
                className="min-w-0 grow basis-40 sm:w-56 sm:flex-none"
              />
              {novaPasta}
              {comPastaAberta && podeMexer && (
                <Button type="button" size="sm" onClick={() => setEnviando(true)}>
                  <Upload size={14} aria-hidden /> Enviar arquivos
                </Button>
              )}
              {temMenuDaPasta && (
                // O download da pasta mora aqui (observação do Kauan, 06/12/2026):
                // como botão solto, ao lado do "Enviar arquivos", confundia.
                // `sempreMenu`: mesmo sozinho, o "Baixar" fica no "⋯".
                <MenuDeMaisAcoes fechaAoEscolher rotulo="Mais ações da pasta" size="md" width={210} sempreMenu>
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
                      <ItemDoMenu icone={<Pencil size={14} />} onClick={() => abrir({ tipo: "renomearPasta", pasta: { id: pasta.id, nome: pasta.nome, setores: pasta.setores, daCasa: false, enviados: false, compartilhada: pasta.compartilhada, conteudo: { arquivos: 0, pastas: 0 }, modificadoEm: null } })}>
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
          </div>
          {comPastaAberta && dados.atalhos && (
            <AtalhosDasPastas
              atalhos={dados.atalhos}
              ativa={dados.caminho[0]?.id ?? null}
              hrefDe={(id) => enderecoDaPasta(base, id, daOrdem)}
              rotulo={naEmpresa ? "Pastas da empresa" : "Pastas do escritório"}
            />
          )}
          {!busca && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-ui text-fg-secondary tabular-nums">{rotuloDaLista(dados.subpastas.length, dados.paginacao.total)}</span>
              {!pasta && (
                <span className="text-ui text-fg-muted tabular-nums">
                  {naEmpresa ? "Na empresa toda" : "Em todas as pastas"}: {rotuloDeArquivos(dados.uso.arquivos)} · {formatarBytes(dados.uso.bytes)}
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
              {!vazio && (
                <BotaoDeOrdenar
                  className="ml-auto md:hidden"
                  opcoes={COLUNAS.map((c) => ({ chave: c.chave, rotulo: c.rotulo, sentido: sentidoDa(c.chave), href: hrefDaOrdem(c.chave) }))}
                  deSempre={dados.ordem ? { href: enderecoDaPasta(base, pasta?.id ?? null, { ordem: ORDEM_DE_SEMPRE }) } : undefined}
                />
              )}
              {comSelecao && <span className="md:hidden">{escolherTodos("arquivos-escolher-todos-celular", { label: nomeDaSelecao })}</span>}
            </div>
          )}
          </>
          )}
        </BarraDoCasco>

        {busca ? (
          <ResultadosDaBusca busca={busca} base={base} />
        ) : vazio && !doConnect ? (
          <EmptyState
            icon={<FolderOpen />}
            title={pasta ? "Pasta vazia" : "Nenhuma pasta ainda"}
            description={!podeMexer ? "Nada por aqui ainda." : pasta ? "Use “Enviar arquivos” ou “Nova pasta”, aqui em cima, para encher esta pasta." : "Use “Nova pasta”, aqui em cima, para criar a primeira e organizar os arquivos."}
          />
        ) : (
          <>
            <TabelaNoDesktop padrao>
              <table className="w-full">
                <thead>
                  <tr>
                    {comSelecao && <th className={COLUNA_CURTA}>{escolherTodos("arquivos-escolher-todos", { "aria-label": nomeDaSelecao })}</th>}
                    {coluna("nome", "Nome", COLUNA_DO_NOME)}
                    {coluna("data", "Data de modificação", COLUNA_CURTA)}
                    {coluna("tipo", "Tipo", COLUNA_CURTA)}
                    {coluna("tamanho", "Tamanho", COLUNA_DO_TAMANHO)}
                    {coluna("enviadoPor", "Enviado por", `${COLUNA_CURTA} max-xl:hidden`)}
                    <CabecalhoDeAcoes />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {dados.subpastas.map((p) => (
                    <LinhaDaPasta key={p.id} {...daPasta(p)} />
                  ))}
                  {doConnect && <LinhaDoConnect href={doConnect} />}
                  {dados.arquivos.map((a) => (
                    <LinhaDoArquivo key={a.id} {...doArquivo(a)} />
                  ))}
                </tbody>
              </table>
            </TabelaNoDesktop>
            <ul className="divide-y divide-border rounded-lg border border-border bg-surface shadow-xs md:hidden" aria-label="Pastas e arquivos">
              {dados.subpastas.map((p) => (
                <LinhaDaPastaNoCelular key={p.id} {...daPasta(p)} />
              ))}
              {doConnect && <LinhaDoConnectNoCelular href={doConnect} />}
              {dados.arquivos.map((a) => (
                <LinhaDoArquivoNoCelular key={a.id} {...doArquivo(a)} />
              ))}
            </ul>
          </>
        )}
      </section>

      {/* Os arquivos vêm por página (10/11/2026); as pastas, todas, no topo de cada uma.
          Abrir outra pasta é um link sem `pagina`: começa na primeira. */}
      {!busca && pasta && (
        <Pagination
          page={dados.paginacao.pagina}
          totalPages={totalDePaginas(dados.paginacao)}
          total={dados.paginacao.total}
          rotulo="arquivos"
          buildHref={(n) => enderecoDaPasta(base, pasta.id, { ...daOrdem, ...(n > 1 ? { pagina: String(n) } : {}) })}
        />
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
          pastaIds={dialogo.pastaIds}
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
      {confirmacao}
    </div>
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
    <>
      <TabelaNoDesktop padrao>
        <table className="w-full">
          <thead>
            <tr>
              <th className={COLUNA_DO_NOME}>Nome</th>
              <th className={COLUNA_DO_NOME}>Pasta</th>
              <th className={COLUNA_CURTA}>Data de modificação</th>
              <th className={COLUNA_CURTA}>Tamanho</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {busca.resultados.map((a) => (
              <tr key={a.id}>
                <td className={COLUNA_DO_NOME}>
                  <div className="flex min-w-0 items-center gap-2">
                    <IconeDoArquivo nome={a.nome} />
                    <a href={enderecoDoArquivo(a)} target={a.previa ? "_blank" : undefined} rel="noreferrer" aria-label={`${a.previa ? "Abrir" : "Baixar"} ${a.nome}`} className="min-w-0 font-medium text-fg hover:text-brand">
                      {a.nome}
                    </a>
                  </div>
                </td>
                <td className={COLUNA_DO_NOME}>
                  <Link href={enderecoDaPasta(base, a.pastaId)} className="text-fg-secondary hover:text-brand hover:underline">
                    {a.pastaRotulo}
                  </Link>
                </td>
                <td className={`${COLUNA_CURTA} text-fg-secondary`}>{formatInstantDateTime(new Date(a.modificadoEm), QUANDO)}</td>
                <td className={`${COLUNA_CURTA} text-fg-secondary`}>{formatarBytes(a.tamanho)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TabelaNoDesktop>
      <ul className="divide-y divide-border rounded-lg border border-border bg-surface shadow-xs md:hidden" aria-label="Arquivos encontrados">
        {busca.resultados.map((a) => (
          <li key={a.id} className="flex items-center gap-3 px-3 py-2.5">
            <IconeDoArquivo nome={a.nome} />
            <div className="min-w-0 flex-1">
              <a href={enderecoDoArquivo(a)} target={a.previa ? "_blank" : undefined} rel="noreferrer" className="block wrap-anywhere text-ui font-medium text-fg">
                {a.nome}
              </a>
              <Link href={enderecoDaPasta(base, a.pastaId)} className="block wrap-anywhere text-helper text-fg-secondary">
                {a.pastaRotulo} · {formatarBytes(a.tamanho)}
              </Link>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
