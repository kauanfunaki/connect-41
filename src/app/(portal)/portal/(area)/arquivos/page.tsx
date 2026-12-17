import Link from "next/link";
import { notFound } from "next/navigation";
import { Download, Eye, Folder, FolderInput, FolderOpen } from "lucide-react";
import { PageContainer } from "@/components/shared/PageContainer";
import { Card } from "@/components/ui/Card";
import { IconButton } from "@/components/ui/IconButton";
import { EmptyState } from "@/components/ui/EmptyState";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { PortalCabecalho } from "@/components/portal/PortalCabecalho";
import { SeletorDeEmpresaQueNavega } from "@/components/shared/SeletorDeEmpresaQueNavega";
import { SemEmpresaNoAcesso } from "@/components/portal/SemEmpresaNoAcesso";
import { empresaDaTela } from "@/lib/portal/empresaEscolhida";
import { empresaGuardadaDoPortal } from "@/lib/portal/empresaEscolhidaServidor";
import { IconeDoArquivo } from "@/components/arquivos/IconeDoArquivo";
import { EnviarArquivosDoCliente } from "@/components/arquivos/EnviarArquivosDoCliente";
import { BaixarPastaEmZip } from "@/components/arquivos/BaixarPastaEmZip";
import { clienteAtivoDoPortal } from "@/app/(portal)/usuario";
import { telaBloqueadaNoPortal } from "@/lib/portal/telasBloqueadas";
import { TelaIndisponivel } from "@/components/portal/TelaIndisponivel";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { formatarBytes } from "@/lib/fileSize";
import { formatInstantDateTime } from "@/lib/format";
import { paginaPedida, rotuloDoConteudo, totalDePaginas } from "@/lib/drive/tela";
import { Pagination } from "@/components/shared/Pagination";
import { MODULO_ARQUIVOS } from "@/lib/drive/regras";
import { navegadorDoCliente } from "@/lib/drive/servidor";

export const dynamic = "force-dynamic";

const QUANDO: Intl.DateTimeFormatOptions = { dateStyle: "short", timeStyle: "short" };

/**
 * O nome de pasta ou arquivo sem sumir (11/11/2026, P25): era `truncate` puro,
 * e "Contrato social consolidado 2026…" não se lia inteiro em lugar nenhum. No
 * celular quebra em até duas linhas (nome de arquivo sem espaço quebra no meio);
 * do `sm` em diante fica numa linha, e o que cortar abre a dica com o nome todo.
 */
const NOME_INTEIRO = "truncate c41-cortavel max-sm:whitespace-normal max-sm:break-words max-sm:line-clamp-2";

/**
 * Arquivos no portal do cliente (09/10/2026): as pastas que o escritório
 * compartilhou com ele, por empresa, e o envio para "Enviados pelo cliente".
 * O cliente vê e baixa (um arquivo, ou a pasta inteira num zip — desde 13/10);
 * não muda nem apaga nada do que o escritório organizou. `?pagina=` é a página
 * dos arquivos da pasta aberta (50 por vez, desde 10/11/2026).
 */
export default async function PortalArquivosPage({ searchParams }: { searchParams: Promise<{ empresa?: string; pasta?: string; pagina?: string }> }) {
  const cliente = await clienteAtivoDoPortal();
  if (!cliente || !cliente.modulos.has(MODULO_ARQUIVOS)) notFound();
  if (await telaBloqueadaNoPortal(cliente.tenantId, "/portal/arquivos", { conta: cliente.usuario.id })) return <TelaIndisponivel />;

  const empresas = await empresasDoSeletor(cliente.tenantId, cliente.companyIds);
  const { empresa: pedida, pasta, pagina } = await searchParams;
  // A da URL, ou a guardada da última escolha no portal (11/11/2026, P12). Com
  // uma empresa só, não há o que escolher: abre direto as pastas dela.
  const escolhida = empresaDaTela(pedida, await empresaGuardadaDoPortal(), empresas.map((e) => e.id));
  const selecionada = empresas.find((e) => e.id === escolhida) ?? (empresas.length === 1 ? empresas[0] : null);
  const dados = selecionada ? await navegadorDoCliente(cliente.tenantId, selecionada.id, pasta || null, cliente.usuario.id, paginaPedida(pagina)) : null;
  if (selecionada && !dados) notFound();

  // Sem `pagina`, a pasta abre na primeira: trocar de pasta zera a página.
  const endereco = (pastaId: string | null, pagina = 1) =>
    `/portal/arquivos?empresa=${selecionada?.id ?? ""}${pastaId ? `&pasta=${pastaId}` : ""}${pagina > 1 ? `&pagina=${pagina}` : ""}`;

  return (
    <PageContainer>
      <PortalCabecalho
        titulo="Arquivos"
        descricao="Pastas que o escritório compartilhou com você, e onde você manda os seus arquivos."
        somenteLeitura={false}
      />

      {empresas.length === 0 ? (
        <SemEmpresaNoAcesso tenantId={cliente.tenantId} modulos={cliente.modulos} icone={<FolderOpen />} />
      ) : (
        <div className="flex flex-col gap-4">
          {empresas.length > 1 && (
            <SeletorDeEmpresaQueNavega empresas={empresas} empresaId={selecionada?.id ?? null} acao="/portal/arquivos" className="" />
          )}

          {!selecionada || !dados ? (
            <Card>
              <EmptyState icon={<FolderOpen />} title="Escolha a empresa" description="As pastas são de cada empresa: escolha uma no campo Empresa, acima." />
            </Card>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1 [&>nav]:mb-0">
                  <Breadcrumb
                    items={[
                      { label: dados.empresa.nome, href: dados.pasta ? endereco(null) : undefined, truncate: true },
                      ...dados.caminho.map((p, i) => ({
                        label: p.nome,
                        href: i < dados.caminho.length - 1 ? endereco(p.id) : undefined,
                        truncate: true,
                      })),
                    ]}
                  />
                </div>
                {dados.pasta && (dados.subpastas.length > 0 || dados.paginacao.total > 0) && (
                  <BaixarPastaEmZip url={`/portal/arquivos/pasta/${dados.pasta.id}/zip`} />
                )}
                {/* `key` pela empresa: a troca de empresa não remonta a página
                    (navega sem recarregar), e o envio não pode ficar com a fila
                    de arquivos escolhidos para a anterior. */}
                <EnviarArquivosDoCliente key={dados.empresa.id} companyId={dados.empresa.id} empresaNome={dados.empresa.nome} tamanhoMaximo={dados.tamanhoMaximo} />
              </div>

              {dados.pasta?.enviados && (
                <p className="text-fs-3 text-fg-secondary">O que você envia para o escritório fica aqui.</p>
              )}

              {dados.subpastas.length === 0 && dados.paginacao.total === 0 ? (
                <Card>
                  <EmptyState
                    icon={<FolderOpen />}
                    title={dados.pasta ? "Pasta vazia" : "Nenhuma pasta compartilhada ainda"}
                    description={
                      dados.pasta
                        ? dados.pasta.enviados
                          ? "Use Enviar arquivos para mandar o primeiro."
                          : "Quando o escritório puser arquivos aqui, eles aparecem nesta tela."
                        : "Quando o escritório compartilhar uma pasta com você, ela aparece aqui."
                    }
                  />
                </Card>
              ) : (
                <ul className="bg-surface border border-border rounded-lg shadow-xs divide-y divide-border">
                  {dados.subpastas.map((p) => {
                    const Icone = p.enviados ? FolderInput : Folder;
                    return (
                      <li key={p.id}>
                        <Link href={endereco(p.id)} className="flex items-center gap-3 px-3 py-3 hover:bg-surface-hover transition-colors">
                          <Icone size={18} className={p.enviados ? "text-brand shrink-0" : "text-fg-muted shrink-0"} aria-hidden />
                          {/* Nome inteiro (P25): no celular quebra em até duas
                              linhas; do `sm` em diante numa linha, e o que
                              cortar ganha a dica com o nome todo
                              (`c41-cortavel`, o jeito do `MetricCard`). */}
                          <span className={`min-w-0 flex-1 text-fs-3 font-medium text-fg ${NOME_INTEIRO}`}>
                            {p.nome}
                          </span>
                          <span className="text-micro text-fg-muted tabular-nums shrink-0">{rotuloDoConteudo(p.conteudo)}</span>
                        </Link>
                      </li>
                    );
                  })}
                  {dados.arquivos.map((a) => (
                    <li key={a.id} className="flex items-center gap-3 px-3 py-3">
                      <IconeDoArquivo nome={a.nome} />
                      <div className="min-w-0 flex-1">
                        <a
                          href={`/portal/arquivos/${a.id}${a.previa ? "?ver=1" : ""}`}
                          target={a.previa ? "_blank" : undefined}
                          rel="noreferrer"
                          className={`block text-fs-3 font-medium text-fg hover:text-brand transition-colors ${NOME_INTEIRO}`}
                        >
                          {a.nome}
                        </a>
                        <p className="text-micro text-fg-muted">
                          {formatarBytes(a.tamanho)} · {a.seu ? "enviado por você" : "do escritório"} · {formatInstantDateTime(new Date(a.enviadoEm), QUANDO)}
                        </p>
                      </div>
                      {/* O `IconButton` (15/10/2026), num `<a>` simples (`nativo`):
                          são rotas de arquivo, que o `<Link>` pré-carregaria.
                          Tinham um hover azul próprio. */}
                      {/* `gap-2` (P45): a 4px, "Abrir" e "Baixar" ficavam
                          colados, e o dedo acertava o vizinho. */}
                      <div className="flex items-center gap-2 shrink-0">
                        {a.previa && (
                          <IconButton
                            href={`/portal/arquivos/${a.id}?ver=1`}
                            nativo
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`Abrir ${a.nome}`}
                            title="Abrir"
                          >
                            <Eye size={16} />
                          </IconButton>
                        )}
                        <IconButton href={`/portal/arquivos/${a.id}`} nativo aria-label={`Baixar ${a.nome}`} title="Baixar">
                          <Download size={16} />
                        </IconButton>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {dados.pasta && (
                <Pagination
                  page={dados.paginacao.pagina}
                  totalPages={totalDePaginas(dados.paginacao)}
                  total={dados.paginacao.total}
                  rotulo="arquivos"
                  buildHref={(n) => endereco(dados.pasta!.id, n)}
                />
              )}
            </>
          )}
        </div>
      )}
    </PageContainer>
  );
}
