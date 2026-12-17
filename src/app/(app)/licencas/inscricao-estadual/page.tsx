import { notFound } from "next/navigation";
import { AlertTriangle, CircleCheck, FileQuestion, Landmark, PencilLine, Search, SearchX } from "lucide-react";
import { getAuthContext } from "@/lib/auth/context";
import { scopedCompanyWhere } from "@/lib/auth/scope";
import { PageContainer } from "@/components/shared/PageContainer";
import { Pagination } from "@/components/shared/Pagination";
import { DebouncedSearchInput } from "@/components/shared/DebouncedSearchInput";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import {
  CabecalhoDeAcoes,
  Cartao,
  CartoesNoCelular,
  COLUNA_PELO_CONTEUDO,
  InfoDoCartao,
  PeDoCartao,
  TabelaNoDesktop,
  TextoDaCelula,
  TopoDoCartao,
} from "@/components/shared/ListaResponsiva";
import { EmpresaNaCelula } from "@/components/shared/EmpresaNaCelula";
import { NotaDeFonte } from "@/components/shared/NotaDeFonte";
import { PageHeader } from "@/components/ui/PageHeader";
import { Aviso } from "@/components/ui/Aviso";
import { EmptyState } from "@/components/ui/EmptyState";
import { FaixaDeTotais, type ItemDeTotal } from "@/components/ui/FaixaDeTotais";
import { Selo } from "@/components/ui/Selo";
import { AbasDasLicencas } from "@/components/societario/AbasDasLicencas";
import { AcoesDaConferencia, AplicarAssimMesmo, LigarConferencia, UsarSugestao } from "@/components/societario/AcoesDaInscricaoEstadual";
import { enderecoDe } from "@/lib/enderecoCurto";
import { formatarNumero, formatInstantDateTime } from "@/lib/format";
import { acessoAsInscricoes } from "@/lib/societario/ieDoPr/acesso";
import { painelDasIEs } from "@/lib/societario/ieDoPr/painel";
import { arquivoVelho, formatarIE } from "@/lib/societario/ieDoPr/regras";
import { lerRecorte, ROTULO_DO_RECORTE, type Recorte } from "@/lib/societario/ieDoPr/tela";
import { Card } from "@/components/ui/Card";

export const dynamic = "force-dynamic";
// Ligar e "Atualizar agora" baixam os dois arquivos da Receita antes de responder.
export const maxDuration = 300;

const TELA = "/licencas/inscricao-estadual";

/**
 * As inscrições estaduais da carteira pelo arquivo diário da Receita do PR
 * (16/12/2026, MEL-1371). Receita "Painel com faixa de totais": a data do
 * arquivo, os números que recortam e a lista, que abre no que pede atenção.
 * É uma aba de Licenças desde 17/12/2026 (MEL-1416).
 */
export default async function InscricaoEstadualPage({ searchParams }: { searchParams: Promise<{ recorte?: string; busca?: string; pagina?: string }> }) {
  const ctx = await getAuthContext();
  const acesso = await acessoAsInscricoes(ctx);
  if (!acesso) notFound();

  const params = await searchParams;
  const recorte = lerRecorte(params.recorte);
  const busca = (params.busca ?? "").slice(0, 100).trim();
  const pagina = Math.max(1, Math.min(1000, Number.parseInt(params.pagina ?? "1", 10) || 1));
  const agora = new Date();
  const p = await painelDasIEs(acesso.tenantId, await scopedCompanyWhere(ctx), { busca, recorte, pagina, agora });

  const href = (x: { recorte?: Recorte; pagina?: number }) => {
    const q = new URLSearchParams();
    if (busca) q.set("busca", busca);
    const r = x.recorte ?? recorte;
    if (r !== "atencao") q.set("recorte", r);
    if (x.pagina && x.pagina > 1) q.set("pagina", String(x.pagina));
    const t = q.toString();
    return t ? `${TELA}?${t}` : TELA;
  };

  // O cartão do recorte aberto volta ao padrão, com tudo o que pede atenção.
  const cartao = (r: Recorte, icone: React.ReactNode, tom: string, detalhe: string): ItemDeTotal => ({
    rotulo: ROTULO_DO_RECORTE[r],
    valor: formatarNumero(p.contagens[r], 0),
    detalhe: recorte === r ? "mostrando agora" : detalhe,
    tom: p.contagens[r] > 0 ? tom : "text-fg-muted",
    icone,
    ativo: recorte === r,
    href: href({ recorte: recorte === r ? "atencao" : r }),
  });

  return (
    <PageContainer>
      <PageHeader
        title="Licenças"
        // De quando é o dado, ao lado do botão que o atualiza (docs/DESIGN-SYSTEM-CABECALHO.md).
        action={
          (p.boa || (acesso.coordena && p.ligada)) && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              {p.boa && <span className="text-helper text-fg-secondary">Arquivo da Receita do PR de {formatInstantDateTime(p.boa.arquivoDe)}</span>}
              {acesso.coordena && p.ligada && <AcoesDaConferencia andando={p.andando} />}
            </div>
          )
        }
      />
      <AbasDasLicencas ativa="inscricao" />

      {p.andando && (
        <Aviso tom="info" className="mb-4">
          A conferência está em andamento. Recarregue a página em alguns minutos.
        </Aviso>
      )}
      {p.falha && (
        <Aviso tom="atencao" icone={<AlertTriangle />} className="mb-4">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <span>
              A conferência de {formatInstantDateTime(p.falha.em)} não foi aplicada. {p.falha.motivo}
            </span>
            {acesso.coordena && p.falha.podeAplicar && <AplicarAssimMesmo />}
          </div>
        </Aviso>
      )}
      {p.boa && p.ligada && arquivoVelho(p.boa.arquivoDe, agora) && (
        <Aviso tom="atencao" className="mb-4">
          O arquivo da Receita do PR está parado há dias. A situação pode ter mudado desde então.
        </Aviso>
      )}
      {p.boa && !p.ligada && (
        <Aviso tom="neutro" className="mb-4">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <span>A conferência diária está desligada. A lista é a da última leitura.</span>
            {acesso.coordena && <LigarConferencia />}
          </div>
        </Aviso>
      )}

      {!p.boa ? (
        <Card>
          <EmptyState
            icon={<Landmark />}
            title={p.ligada ? "A primeira conferência ainda não saiu" : "Confira as inscrições estaduais todo dia"}
            description={
              p.ligada
                ? "O Connect tenta de novo sozinho, a partir das 7h. A coordenação também pode pedir em “Atualizar agora”."
                : `A Receita do PR publica todo dia a situação de cada inscrição. O Connect confere as ${formatarNumero(p.carteira, 0)} empresas do Paraná e avisa o Societário quando alguma muda.${acesso.coordena ? "" : " Quem liga é a coordenação do setor."}`
            }
            action={!p.ligada && acesso.coordena ? <LigarConferencia /> : undefined}
          />
        </Card>
      ) : (
        <>
          <FaixaDeTotais
            className="mb-4"
            itens={[
              cartao("irregulares", <AlertTriangle />, "text-danger", "canceladas, paralisadas"),
              cartao("ausentes", <SearchX />, "text-warning-fg", "pode ser baixa a pedido"),
              cartao("conferir", <PencilLine />, "text-warning-fg", "inscrição ou CNPJ errado"),
              cartao("sem_inscricao", <FileQuestion />, "text-brand", "a Receita tem uma ativa"),
              cartao("ativas", <CircleCheck />, "text-success-fg", `de ${formatarNumero(p.carteira, 0)} empresas do PR`),
            ]}
          />

          <CascoDaTabela
            contagem={contarItens(p.total, "empresa", "empresas")}
            busca={
              <DebouncedSearchInput paramName="busca" placeholder="Buscar empresa por nome ou CNPJ" aria-label="Buscar empresa por nome ou CNPJ" className="w-80 max-w-full" />
            }
          >
            {p.linhas.length === 0 ? (
              busca ? (
                <EmptyState
                  icon={<Search />}
                  title={`Nenhuma empresa com “${busca}”`}
                  description={`A busca é em “${ROTULO_DO_RECORTE[recorte]}”. Confira o nome ou abra outro cartão acima.`}
                />
              ) : (
                <EmptyState
                  icon={<CircleCheck />}
                  title={recorte === "atencao" ? "Nenhuma inscrição pede atenção" : "Nenhuma empresa aqui"}
                  description={`${formatarNumero(p.contagens.ativas, 0)} inscrições da carteira estão ativas.`}
                />
              )
            ) : (
              <>
                <CartoesNoCelular>
                  {p.linhas.map((l) => (
                    <Cartao key={l.companyId}>
                      <TopoDoCartao
                        nome={<EmpresaNaCelula nome={l.empresa} logoUrl={l.logoUrl} href={enderecoDe("empresa", { id: l.companyId, number: l.number })} />}
                        valor={<Selo tom={l.tom}>{l.selo}</Selo>}
                      />
                      {l.inscricao && (
                        <InfoDoCartao>
                          <span className="tnum">{l.inscricao}</span>
                        </InfoDoCartao>
                      )}
                      {l.frase && <InfoDoCartao>{l.frase}</InfoDoCartao>}
                      {acesso.podeAgir && l.sugestao && (
                        <PeDoCartao>
                          <UsarSugestao companyId={l.companyId} empresa={l.empresa} sugestao={l.sugestao} formatada={formatarIE(l.sugestao)} atual={l.inscricao} />
                        </PeDoCartao>
                      )}
                    </Cartao>
                  ))}
                </CartoesNoCelular>
                <TabelaNoDesktop padrao>
                  <table className="w-full">
                    <thead>
                      <tr>
                        <th>Empresa</th>
                        <th className={COLUNA_PELO_CONTEUDO}>CNPJ</th>
                        <th className={COLUNA_PELO_CONTEUDO}>Inscrição</th>
                        <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
                        <th>O que a Receita diz</th>
                        {acesso.podeAgir && <CabecalhoDeAcoes />}
                      </tr>
                    </thead>
                    <tbody>
                      {p.linhas.map((l) => (
                        <tr key={l.companyId}>
                          <td>
                            <EmpresaNaCelula nome={l.empresa} logoUrl={l.logoUrl} href={enderecoDe("empresa", { id: l.companyId, number: l.number })} />
                          </td>
                          <td className={`${COLUNA_PELO_CONTEUDO} tnum`}>{l.cnpj}</td>
                          <td className={`${COLUNA_PELO_CONTEUDO} tnum`}>{l.inscricao ?? <span className="text-fg-muted">—</span>}</td>
                          <td className={COLUNA_PELO_CONTEUDO}>
                            <Selo tom={l.tom}>{l.selo}</Selo>
                          </td>
                          <td>{l.frase ? <TextoDaCelula>{l.frase}</TextoDaCelula> : <span className="text-fg-muted">—</span>}</td>
                          {acesso.podeAgir && (
                            <td className={COLUNA_PELO_CONTEUDO}>
                              {l.sugestao ? (
                                <UsarSugestao companyId={l.companyId} empresa={l.empresa} sugestao={l.sugestao} formatada={formatarIE(l.sugestao)} atual={l.inscricao} />
                              ) : (
                                <span className="text-fg-muted">—</span>
                              )}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TabelaNoDesktop>
              </>
            )}
          </CascoDaTabela>
          <Pagination page={p.pagina} totalPages={p.totalDePaginas} buildHref={(n) => href({ pagina: n })} total={p.total} rotulo="empresas" />
          <NotaDeFonte>
            Fonte: arquivos públicos do CAD/ICMS da Receita do Paraná. Entram as empresas ativas do estado. O mês é o que vem no arquivo; parece ser o da mudança de situação, o que ainda não
            foi confirmado com a Receita.
          </NotaDeFonte>
        </>
      )}
    </PageContainer>
  );
}
