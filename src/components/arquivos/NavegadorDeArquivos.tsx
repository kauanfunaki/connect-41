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
  FolderInput,
  FolderLock,
  FolderOpen,
  FolderPlus,
  Lock,
  MoveRight,
  Pencil,
  Search,
  Share2,
  Trash2,
  Upload,
  Users,
} from "lucide-react";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { Pagination } from "@/components/shared/Pagination";
import { Button } from "@/components/ui/Button";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Selo } from "@/components/ui/Selo";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ItemDoMenu } from "@/components/ui/Popover";
import { useToast } from "@/components/ui/Toast";
import { useConfirm } from "@/components/ui/useConfirm";
import { formatarBytes } from "@/lib/fileSize";
import { formatCalendarDate, formatInstantDateTime } from "@/lib/format";
import { situacaoDoVencimento } from "@/lib/drive/regras";
import { enderecoDaPasta, rotuloDeItens, totalDePaginas, trilhaDaPasta, type ArquivoNaTela, type NavegadorNaTela, type PastaNaTela, type ResultadoDaBusca } from "@/lib/drive/tela";
import {
  alterarSetorDaPasta,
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
import { IconeDoArquivo } from "./IconeDoArquivo";
import { EnvioDeArquivos } from "./EnvioDeArquivos";
import { BaixarPastaEmZip } from "./BaixarPastaEmZip";
import { DialogoDeCompartilhar, DialogoDeMover, DialogoDeNome, DialogoDeSetor, DialogoDeVencimento } from "./DialogosDoDrive";
import { BotaoDeQuemVe, type PastaDoQuemVe } from "./QuemVeAPasta";

type Props = {
  dados: NavegadorNaTela;
  /** A tela onde o navegador está montado, sem `pasta` — "/arquivos/empresa/x" ou "/empresas/x?tab=arquivos". */
  base: string;
  /** O primeiro item da trilha: "Pastas da empresa", "Pastas do escritório". */
  rotuloDaRaiz: string;
  /** A tela já mostra a trilha acima do título (as telas de Arquivos): aqui fica
   *  só o uso, a busca e as ações. Na ficha da empresa, que abre sempre na raiz,
   *  o rótulo da raiz é o título do bloco (16/11/2026, melhoria-713). */
  trilhaNoCabecalho?: boolean;
  busca?: { termo: string; resultados: ResultadoDaBusca[] } | null;
};

type Dialogo =
  | { tipo: "novaPasta" }
  | { tipo: "renomearPasta"; pasta: PastaNaTela }
  | { tipo: "setorPasta"; pasta: { id: string; setorCode: string | null } }
  | { tipo: "moverPasta"; pasta: { id: string; parentId: string | null } }
  | { tipo: "compartilhar"; pasta: PastaDoQuemVe; hrefDaPastaDeCima: string | null }
  | { tipo: "renomearArquivo"; arquivo: ArquivoNaTela }
  | { tipo: "vencimento"; arquivo: ArquivoNaTela }
  | { tipo: "moverArquivo"; arquivo: ArquivoNaTela & { pastaId: string } };

const QUANDO: Intl.DateTimeFormatOptions = { dateStyle: "short", timeStyle: "short" };

/** Abrir no navegador (PDF, imagem) ou baixar. */
function enderecoDoArquivo(a: { id: string; previa: boolean }, baixar = false): string {
  return `/api/arquivos/${a.id}${a.previa && !baixar ? "?ver=1" : ""}`;
}

export function NavegadorDeArquivos({ dados, base, rotuloDaRaiz, trilhaNoCabecalho = false, busca }: Props) {
  const router = useRouter();
  const toast = useToast();
  const { dialog: confirmacao, requestConfirm } = useConfirm();
  const [dialogo, setDialogo] = useState<Dialogo | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();
  const [enviando, setEnviando] = useState(false);
  const [termo, setTermo] = useState(busca?.termo ?? "");

  const { pasta, podeMexer } = dados;
  const naEmpresa = dados.empresa !== null;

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

  // Na raiz, sem a trilha no topo da tela (a aba Arquivos da ficha), a trilha
  // teria um item só: ele vira o título do bloco, com o peso dos títulos das
  // outras abas da ficha (16/11/2026, melhoria-713).
  const tituloDaRaiz = !trilhaNoCabecalho && !pasta;
  // Quem vê a pasta da empresa (04/12/2026, MEL-1065): o botão diz o estado, e
  // aparece também para quem só lê — era o selo da esquerda, que saiu.
  const mostrarQuemVe = !busca && pasta !== null && naEmpresa;
  const pastaDeCimaNoPortal = pasta?.compartilhadaPorId ? enderecoDaPasta(base, pasta.compartilhadaPorId) : null;
  // Com uma busca na tela as ações saem, como antes; e quem só lê, na raiz, não tem nenhuma.
  const temAcoes = !busca && (podeMexer || (pasta !== null && !vazio) || mostrarQuemVe);

  return (
    <div className="flex flex-col gap-4">
      {/* Uma linha só (16/11/2026, melhoria-713): à esquerda o título ou a trilha,
          o uso e o que a pasta aberta é; à direita a busca e as ações. Quem vê
          a pasta saiu da esquerda em 04/12/2026 (MEL-1065): é o botão "Quem vê". Eram duas
          linhas, e na raiz a de baixo ficava só com o "Nova pasta". O bloco da
          esquerda cresce e empurra o resto; quando as ações não cabem, descem
          juntas e ficam encostadas à direita (`justify-end`). */}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <div className={`flex min-w-0 flex-auto flex-wrap gap-x-3 gap-y-1 ${tituloDaRaiz ? "items-baseline" : "items-center"}`}>
          {tituloDaRaiz ? (
            <h2 className="min-w-0 break-words text-section font-semibold text-fg">{rotuloDaRaiz}</h2>
          ) : !trilhaNoCabecalho ? (
            // O Breadcrumb traz margem de cabeçalho de página; aqui ele divide a linha com a busca.
            <div className="min-w-0 [&>nav]:mb-0">
              <Breadcrumb items={trilha} />
            </div>
          ) : null}
          <span className="text-micro text-fg-muted tabular-nums whitespace-nowrap">
            {dados.uso.arquivos === 1 ? "1 arquivo" : `${dados.uso.arquivos} arquivos`} · {formatarBytes(dados.uso.bytes)}
          </span>
          {/* A pasta aberta: do que ela é. Quem do cliente vê está no botão "Quem vê";
              o selo do setor fica, porque fala da equipe, não do cliente. */}
          {!busca && pasta?.enviados && <p className="text-fs-3 text-fg-secondary">O que o cliente envia pelo portal cai aqui.</p>}
          {!busca && pasta && !pasta.enviados && pasta.setor && (
            <Selo tom="atencao">
              <Lock size={11} aria-hidden /> Só {pasta.setor}
            </Selo>
          )}
        </div>
        {/* No celular a busca divide a linha com o botão que couber ao lado e
            cresce até a borda; sozinha, ocupa a largura toda, como antes. */}
        <form
          role="search"
          className="min-w-0 grow basis-48 sm:w-64 sm:flex-none"
          onSubmit={(e) => {
            e.preventDefault();
            // Do formulário, e não do estado: no "limpar" o envio vem antes
            // de `termo` ser atualizado.
            const t = String(new FormData(e.currentTarget).get("busca") ?? "").trim();
            router.push(t ? enderecoDaPasta(base, null, { busca: t }) : enderecoDaPasta(base, pasta?.id ?? null));
          }}
        >
          {/* A caixa de busca do Connect (15/10/2026): o "limpar" próprio, que
              com uma busca na tela volta às pastas. */}
          <CampoDeBusca
            id="drive-busca"
            name="busca"
            compact
            placeholder={naEmpresa ? "Buscar arquivo na empresa" : "Buscar arquivo"}
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            enviarAoLimpar={Boolean(busca)}
            aria-label="Buscar arquivo pelo nome"
          />
        </form>
        {/* As ações da pasta, depois da busca, na ordem de sempre. */}
        {temAcoes && (
          <div className="flex flex-wrap items-center justify-end gap-2">
            {/* Baixar vale para quem vê a pasta, como o "Baixar" de cada arquivo — inclusive o só leitura. */}
            {pasta && !vazio && <BaixarPastaEmZip url={`/api/arquivos/pasta/${pasta.id}/zip`} />}

            {podeMexer && (
              <Button type="button" variant="secondary" size="sm" onClick={() => abrir({ tipo: "novaPasta" })}>
                <FolderPlus size={14} /> Nova pasta
              </Button>
            )}
            {/* No lugar do "Compartilhar" (04/12/2026, MEL-1065): o botão diz quem vê. */}
            {mostrarQuemVe && pasta && (
              <BotaoDeQuemVe
                pasta={{ id: pasta.id, nome: pasta.nome, compartilhada: pasta.compartilhada, compartilhadaPor: pasta.compartilhadaPor, enviados: pasta.enviados }}
                hrefDaPastaDeCima={pastaDeCimaNoPortal}
                abertos={{ abertos: pasta.abertosPeloCliente, total: dados.paginacao.total }}
                podeMexer={podeMexer}
                salvar={(compartilhar, avisar) => compartilharPasta(pasta.id, compartilhar, avisar)}
              />
            )}
            {podeMexer && (
              <>
                {pasta && (
                  <Button type="button" size="sm" onClick={() => setEnviando(true)}>
                    <Upload size={14} /> Enviar arquivos
                  </Button>
                )}
                {pasta && !pasta.daCasa && (
                  <MenuDeMaisAcoes rotulo="Mais ações da pasta" size="md">
                    <ItemDoMenu icone={<Pencil size={14} />} onClick={() => abrir({ tipo: "renomearPasta", pasta: { id: pasta.id, nome: pasta.nome, setor: pasta.setor, setorCode: pasta.setorCode, daCasa: false, enviados: false, compartilhada: pasta.compartilhada, itens: 0 } })}>
                      Renomear
                    </ItemDoMenu>
                    <ItemDoMenu icone={<MoveRight size={14} />} onClick={() => abrir({ tipo: "moverPasta", pasta: { id: pasta.id, parentId: paiDaAtual } })}>
                      Mover
                    </ItemDoMenu>
                    {dados.setores.length > 0 && (
                      <ItemDoMenu icone={<FolderLock size={14} />} onClick={() => abrir({ tipo: "setorPasta", pasta: { id: pasta.id, setorCode: pasta.setorCode } })}>
                        Quem vê
                      </ItemDoMenu>
                    )}
                    <ItemDoMenu
                      icone={<Trash2 size={14} />}
                      danger
                      onClick={() => confirmarExclusao("pasta", pasta.id, pasta.nome, () => router.push(enderecoDaPasta(base, paiDaAtual)))}
                    >
                      Mandar para a lixeira
                    </ItemDoMenu>
                  </MenuDeMaisAcoes>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {busca ? (
        <ResultadosDaBusca busca={busca} base={base} />
      ) : (
        <>
          {enviando && pasta && podeMexer && (
            <div className="bg-surface border border-border rounded-lg p-4">
              <EnvioDeArquivos
                url="/api/arquivos/enviar"
                campos={{ pastaId: pasta.id }}
                dica={
                  pasta.compartilhada || pasta.compartilhadaPor
                    ? "Esta pasta está no portal: o cliente vê o que você enviar."
                    : undefined
                }
                onCancelar={() => setEnviando(false)}
                onTerminou={(ids) => {
                  if (ids.length > 0) toast.success(ids.length === 1 ? "Arquivo enviado." : `${ids.length} arquivos enviados.`);
                  router.refresh();
                }}
              />
            </div>
          )}

          {vazio ? (
            // Sem repetir os botões da barra logo acima: o texto diz onde estão (P19, 15/10/2026).
            // Num Card, como nos Chamados (04/12/2026, MEL-1065): a pasta vazia ocupa
            // o lugar da lista, com o mesmo contorno, e não fica solta sobre o fundo.
            <Card>
              <EmptyState
                icon={<FolderOpen />}
                title={pasta ? "Pasta vazia" : "Nenhuma pasta ainda"}
                description={
                  !podeMexer
                    ? "Nada por aqui ainda."
                    : pasta
                      ? "Use “Enviar arquivos” ou “Nova pasta”, logo acima, para encher esta pasta."
                      : "Use “Nova pasta”, logo acima, para criar a primeira e organizar os arquivos."
                }
              />
            </Card>
          ) : (
            <ul className="bg-surface border border-border rounded-lg divide-y divide-border" aria-label="Pastas e arquivos">
              {dados.subpastas.map((p) => (
                <LinhaDaPasta
                  key={p.id}
                  pasta={p}
                  href={enderecoDaPasta(base, p.id)}
                  podeMexer={podeMexer}
                  naEmpresa={naEmpresa}
                  temSetores={dados.setores.length > 0}
                  onRenomear={() => abrir({ tipo: "renomearPasta", pasta: p })}
                  onMover={() => abrir({ tipo: "moverPasta", pasta: { id: p.id, parentId: pasta?.id ?? null } })}
                  onSetor={() => abrir({ tipo: "setorPasta", pasta: { id: p.id, setorCode: p.setorCode } })}
                  onCompartilhar={() => {
                    // A pasta aberta leva a subpasta ao portal quando ela mesma está lá,
                    // ou quando a de cima dela está.
                    const deCimaId = pasta?.compartilhada ? pasta.id : pasta?.compartilhadaPorId ?? null;
                    abrir({
                      tipo: "compartilhar",
                      pasta: {
                        id: p.id,
                        nome: p.nome,
                        compartilhada: p.compartilhada,
                        compartilhadaPor: pasta?.compartilhada ? pasta.nome : pasta?.compartilhadaPor ?? null,
                        enviados: p.enviados,
                      },
                      hrefDaPastaDeCima: deCimaId ? enderecoDaPasta(base, deCimaId) : null,
                    });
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
                  mostrarCliente={naEmpresa && !!(pasta?.compartilhada || pasta?.compartilhadaPor)}
                  onRenomear={() => abrir({ tipo: "renomearArquivo", arquivo: a })}
                  onVencimento={() => abrir({ tipo: "vencimento", arquivo: a })}
                  onMover={() => pasta && abrir({ tipo: "moverArquivo", arquivo: { ...a, pastaId: pasta.id } })}
                  onExcluir={() => confirmarExclusao("arquivo", a.id, a.nome)}
                />
              ))}
            </ul>
          )}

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
          onSalvar={(nome, setor) =>
            executar(() => criarPasta({ companyId: dados.empresa?.id ?? null, parentId: pasta?.id ?? null, nome, setor }), "Pasta criada.")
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
      {dialogo?.tipo === "setorPasta" && (
        <DialogoDeSetor
          open
          onClose={() => setDialogo(null)}
          setores={dados.setores}
          atual={dialogo.pasta.setorCode}
          erro={erro}
          pendente={pendente}
          onSalvar={(setor) => executar(() => alterarSetorDaPasta(dialogo.pasta.id, setor), "Pronto.")}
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
          salvar={(compartilhar, avisar) => compartilharPasta(dialogo.pasta.id, compartilhar, avisar)}
        />
      )}
      {confirmacao}
    </div>
  );
}

function LinhaDaPasta({
  pasta,
  href,
  podeMexer,
  naEmpresa,
  temSetores,
  onRenomear,
  onMover,
  onSetor,
  onCompartilhar,
  onExcluir,
}: {
  pasta: PastaNaTela;
  href: string;
  podeMexer: boolean;
  naEmpresa: boolean;
  temSetores: boolean;
  onRenomear: () => void;
  onMover: () => void;
  onSetor: () => void;
  onCompartilhar: () => void;
  onExcluir: () => void;
}) {
  const Icone = pasta.enviados ? FolderInput : pasta.setor ? FolderLock : Folder;
  return (
    <li className="flex items-center gap-3 px-3 py-2.5 hover:bg-surface-hover transition-colors">
      <Icone size={18} className={pasta.enviados ? "text-brand shrink-0" : "text-fg-muted shrink-0"} aria-hidden />
      <div className="min-w-0 flex-1 flex flex-wrap items-center gap-x-2 gap-y-1">
        <Link href={href} data-dica={pasta.nome} className="text-fs-3 font-medium text-fg hover:text-brand transition-colors truncate">
          {pasta.nome}
        </Link>
        {pasta.setor && (
          <Selo tom="atencao">
            <Lock size={10} aria-hidden /> Só {pasta.setor}
          </Selo>
        )}
        {pasta.compartilhada && !pasta.enviados && (
          <Selo tom="marca">
            <Users size={10} aria-hidden /> No portal
          </Selo>
        )}
      </div>
      <span className="text-micro text-fg-muted tabular-nums shrink-0">{rotuloDeItens(pasta.itens)}</span>
      {podeMexer && (
        <MenuDeMaisAcoes rotulo={`Ações da pasta ${pasta.nome}`}>
          {naEmpresa && (
            <ItemDoMenu icone={<Share2 size={14} />} onClick={onCompartilhar}>
              Compartilhar
            </ItemDoMenu>
          )}
          {!pasta.daCasa && (
            <>
              <ItemDoMenu icone={<Pencil size={14} />} onClick={onRenomear}>
                Renomear
              </ItemDoMenu>
              <ItemDoMenu icone={<MoveRight size={14} />} onClick={onMover}>
                Mover
              </ItemDoMenu>
              {temSetores && (
                <ItemDoMenu icone={<FolderLock size={14} />} onClick={onSetor}>
                  Quem vê
                </ItemDoMenu>
              )}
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
  mostrarCliente,
  onRenomear,
  onVencimento,
  onMover,
  onExcluir,
}: {
  arquivo: ArquivoNaTela;
  hoje: string;
  podeMexer: boolean;
  /** A pasta está no portal: vale mostrar se o cliente abriu. */
  mostrarCliente: boolean;
  onRenomear: () => void;
  onVencimento: () => void;
  onMover: () => void;
  onExcluir: () => void;
}) {
  const vencimento = situacaoDoVencimento(arquivo.venceEm, hoje);
  const dataDoVencimento = arquivo.venceEm ? formatCalendarDate(new Date(`${arquivo.venceEm}T00:00:00Z`)) : null;
  return (
    <li className="flex items-center gap-3 px-3 py-2.5 hover:bg-surface-hover transition-colors">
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
      {mostrarCliente && (
        <span
          className="hidden sm:inline text-micro text-fg-muted tabular-nums shrink-0"
          title="Quantas vezes alguém do cliente abriu ou baixou pelo portal"
        >
          {arquivo.acessosDoCliente === 0
            ? "Cliente não abriu"
            : `Cliente abriu ${arquivo.acessosDoCliente}× · ${formatInstantDateTime(new Date(arquivo.ultimoAcessoDoCliente!), QUANDO)}`}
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
                className="block text-fs-3 font-medium text-fg hover:text-brand transition-colors truncate"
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
