import { BookOpen, FileSpreadsheet, Search } from "lucide-react";
import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { SecaoDaTela } from "@/components/ui/SecaoDaTela";
import { ParesRotuloValor } from "@/components/ui/ParesRotuloValor";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { DebouncedSearchInput } from "@/components/shared/DebouncedSearchInput";
import { Pagination } from "@/components/shared/Pagination";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { FiltroDePeriodo } from "@/components/financeiro/FiltroDePeriodo";
import { ImportarDaDominio } from "@/components/contabil/ImportarDaDominio";
import { escolherEmpresaDaTela } from "@/lib/empresas/ultimaEmpresa";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { competenciaDoInstante, competenciaValida, somarMeses } from "@/lib/financeiro/periodo";
import { formatarNumero, formatInstantDateTime } from "@/lib/format";
import {
  CAMINHO_DO_BALANCETE,
  chaveDaConta,
  competenciaBR,
  filtrarContas,
  MODULO_DO_BALANCETE,
  nivelDaClassificacao,
  ROTULO_DO_TIPO,
  saldoComLado,
  valorBR,
  type ContaDoBalancete,
} from "@/lib/contabil/dominio/regras";
import {
  contasDoBalancete,
  contasDoRazaoComoBalancete,
  importacoesDaCompetencia,
  razaoDaConta,
  type ImportacaoDaTela,
} from "@/lib/contabil/dominio/servidor";

export const dynamic = "force-dynamic";

const POR_PAGINA = 200;
type Params = Record<string, string | undefined>;

// O recuo da conta pelo nível da classificação (a classe inteira, para o Tailwind achar).
const RECUO = ["", "pl-3", "pl-6", "pl-9", "pl-12", "pl-14", "pl-16"];
const recuo = (c: ContaDoBalancete) => (c.classificacao ? RECUO[Math.min(nivelDaClassificacao(c.classificacao) - 1, RECUO.length - 1)] : "");

const Vazio = () => <span className="text-fg-muted">—</span>;
const Valor = ({ centavos }: { centavos: number }) => (centavos ? <>{valorBR(centavos)}</> : <span className="text-fg-muted">0,00</span>);

/**
 * Balancete e razão da Domínio (18/12/2026, FUN-1463). A Domínio continua o livro oficial; o Contábil
 * importa o balancete e o razão do mês e consulta aqui o saldo e o razão de uma conta sem abrir a
 * Domínio. Receita "Lista" no balancete e "Detalhe em seções" + lista no razão de uma conta.
 */
export default async function BalanceteERazaoPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo(MODULO_DO_BALANCETE);
  const params: Params = Object.fromEntries(Object.entries(await searchParams).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  const mes = competenciaValida(params.mes) ?? somarMeses(competenciaDoInstante(new Date()), -1);
  const empresas = await empresasDoSeletor(ctx.tenantId);
  const { escolha, empresa, foco } = await escolherEmpresaDaTela(ctx, params.empresa, empresas, { comFoco: true });
  const companyId = empresa?.id;
  const conta = params.conta?.trim() || null;
  const pagina = Math.max(1, parseInt(params.page ?? "1") || 1);
  const podeAgir = await podeNoModulo(ctx, MODULO_DO_BALANCETE, "agir");

  const href = (mudar: Params) =>
    CAMINHO_DO_BALANCETE +
    "?" +
    new URLSearchParams(Object.fromEntries(Object.entries({ empresa: companyId, mes, conta: conta ?? undefined, search: params.search, ...mudar }).filter(([, v]) => v)) as Record<string, string>);

  const importacoes = companyId ? await importacoesDaCompetencia(ctx.tenantId, companyId, mes) : {};
  const acao = companyId && podeAgir ? <ImportarDaDominio empresaId={companyId} competencia={mes} /> : undefined;
  const filtros = (
    <FiltroDaEmpresa foco={foco}>
      {companyId && <FiltroDePeriodo acao={CAMINHO_DO_BALANCETE} mes={mes} extras={{ empresa: companyId }} naFileira />}
    </FiltroDaEmpresa>
  );

  if (!companyId) {
    return (
      <PageContainer>
        <PageHeader title="Balancete e razão" />
        {filtros}
        {empresas.length === 0 ? <EmptyState title="Nenhuma empresa ativa" /> : <EscolhaAEmpresa escolha={escolha} porQue="Selecione a empresa para consultar o balancete e o razão." />}
      </PageContainer>
    );
  }

  if (conta) {
    return (
      <PageContainer>
        <PageHeader title="Razão da conta" voltar={{ rotulo: `Balancete de ${competenciaBR(mes)}`, href: href({ conta: undefined, page: undefined }) }} action={acao} />
        {filtros}
        <RazaoDaConta importacoes={importacoes} mes={mes} chave={conta} pagina={pagina} href={href} />
      </PageContainer>
    );
  }

  const { balancete, razao } = importacoes;
  const todas = balancete ? await contasDoBalancete(balancete.id) : razao ? await contasDoRazaoComoBalancete(razao.id) : [];
  const busca = params.search?.trim() || null;
  const contas = filtrarContas(todas, busca);
  const naPagina = contas.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);
  const classificacoes = todas.map((c) => c.classificacao).filter(Boolean);
  const sintetica = (c: ContaDoBalancete) => !!c.classificacao && classificacoes.some((o) => o !== c.classificacao && o.startsWith(c.classificacao + "."));

  return (
    <PageContainer>
      <PageHeader title="Balancete e razão" meta={`Importado da Domínio · ${competenciaBR(mes)}`} action={acao} />
      {filtros}
      <div className="flex flex-col gap-4">
        <Importacoes importacoes={importacoes} mes={mes} />
        {!balancete && razao && <Aviso tom="info">Sem balancete importado em {competenciaBR(mes)}: as contas e os saldos abaixo vêm do razão.</Aviso>}
        {todas.length === 0 ? (
          <EmptyState
            icon={<FileSpreadsheet />}
            title={`Nada importado em ${competenciaBR(mes)}`}
            description={
              podeAgir
                ? "Exporte da Domínio o balancete e o razão do mês e use “Importar da Domínio”, no alto da tela."
                : "Quem trabalha no Contábil importa aqui o balancete e o razão exportados da Domínio."
            }
          />
        ) : (
          <div>
            <CascoDaTabela
              contagem={contarItens(contas.length, "conta", "contas")}
              busca={<DebouncedSearchInput placeholder="Classificação, código ou descrição" className="w-72 max-w-full" />}
            >
              {contas.length === 0 ? (
                <EmptyState icon={<Search />} title="Nenhuma conta encontrada" description="Tente outra classificação, código ou parte da descrição." />
              ) : (
                <TabelaPadrao>
                  <table className="w-full min-w-3xl">
                    <thead>
                      <tr>
                        <th className={COLUNA_PELO_CONTEUDO}>Classificação</th>
                        <th className={COLUNA_PELO_CONTEUDO}>Código</th>
                        <th>Descrição</th>
                        <th className={`${COLUNA_PELO_CONTEUDO} text-right`}>Saldo anterior</th>
                        <th className={`${COLUNA_PELO_CONTEUDO} text-right`}>Débito</th>
                        <th className={`${COLUNA_PELO_CONTEUDO} text-right`}>Crédito</th>
                        <th className={`${COLUNA_PELO_CONTEUDO} text-right`}>Saldo atual</th>
                        <CabecalhoDeAcoes />
                      </tr>
                    </thead>
                    <tbody>
                      {naPagina.map((c, i) => {
                        const forte = sintetica(c) ? "font-semibold text-fg" : "";
                        return (
                          <tr key={`${chaveDaConta(c)}-${i}`}>
                            <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums ${forte}`.trim()}>{c.classificacao || <Vazio />}</td>
                            <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{c.codigo ?? <Vazio />}</td>
                            <td className={`${recuo(c)} ${forte}`.trim()}>
                              <TextoDaCelula linhas={2} largura="max-w-md">{c.descricao || "—"}</TextoDaCelula>
                            </td>
                            <td className={`${COLUNA_PELO_CONTEUDO} text-right tabular-nums`}>{saldoComLado(c.saldoAnterior)}</td>
                            <td className={`${COLUNA_PELO_CONTEUDO} text-right tabular-nums`}>
                              <Valor centavos={c.debito} />
                            </td>
                            <td className={`${COLUNA_PELO_CONTEUDO} text-right tabular-nums`}>
                              <Valor centavos={c.credito} />
                            </td>
                            <td className={`${COLUNA_PELO_CONTEUDO} text-right tabular-nums ${forte}`.trim()}>{saldoComLado(c.saldoAtual)}</td>
                            <td className={COLUNA_PELO_CONTEUDO}>
                              <Button href={href({ conta: chaveDaConta(c), page: undefined, search: undefined })} variant="link" size="sm" aria-label={`Ver o razão de ${c.descricao}`}>
                                Ver razão
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </TabelaPadrao>
              )}
            </CascoDaTabela>
            <Pagination page={pagina} totalPages={Math.ceil(contas.length / POR_PAGINA)} buildHref={(n) => href({ page: String(n) })} total={contas.length} rotulo="contas" />
          </div>
        )}
      </div>
    </PageContainer>
  );
}

/** O que foi importado na competência e o que ficou de fora, por arquivo. */
function Importacoes({ importacoes, mes }: { importacoes: Partial<Record<"balancete" | "razao", ImportacaoDaTela>>; mes: string }) {
  const linha = (i: ImportacaoDaTela | undefined, unidade: [string, string]) =>
    i ? `${formatarNumero(i.linhasLidas, 0)} ${i.linhasLidas === 1 ? unidade[0] : unidade[1]} · ${i.arquivoNome} · ${formatInstantDateTime(i.quando)}${i.quem ? ` por ${i.quem}` : ""}` : "Não importado";
  const comFalta = (["balancete", "razao"] as const).flatMap((t) => (importacoes[t] ? [importacoes[t]!] : [])).filter((i) => i.ignoradas.length || i.avisos.length);
  if (!importacoes.balancete && !importacoes.razao) return null;
  const totalDeFora = comFalta.reduce((s, i) => s + i.ignoradas.filter((x) => x.onde !== "e mais").length, 0);
  return (
    <SecaoDaTela titulo={`Importações de ${competenciaBR(mes)}`}>
      <ParesRotuloValor
        disposicao="grade"
        pares={[
          { rotulo: "Balancete", valor: linha(importacoes.balancete, ["conta", "contas"]) },
          { rotulo: "Razão", valor: linha(importacoes.razao, ["lançamento", "lançamentos"]) },
          { rotulo: "Período do balancete", valor: importacoes.balancete?.periodo ?? null },
          { rotulo: "Período do razão", valor: importacoes.razao?.periodo ?? null },
        ]}
      />
      {comFalta.length > 0 && (
        <BlocoRecolhivel titulo="Linhas não lidas" resumo={totalDeFora ? `${formatarNumero(totalDeFora, 0)} fora da importação` : "avisos da leitura"}>
          <div className="flex flex-col gap-3">
            {comFalta.map((i) => (
              <div key={i.id} className="flex flex-col gap-1">
                <p className="text-label font-medium text-fg">{ROTULO_DO_TIPO[i.tipo]}</p>
                <ul className="list-disc space-y-0.5 pl-5 text-ui text-fg-secondary">
                  {i.ignoradas.map((x, k) => (
                    <li key={`i${k}`}>
                      <span className="font-medium text-fg">{x.onde}</span>: {x.motivo}
                    </li>
                  ))}
                  {i.avisos.map((a, k) => (
                    <li key={`a${k}`}>{a}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </BlocoRecolhivel>
      )}
    </SecaoDaTela>
  );
}

/** O razão de uma conta na competência: os números da conta em cima e os lançamentos embaixo. */
async function RazaoDaConta({
  importacoes,
  mes,
  chave,
  pagina,
  href,
}: {
  importacoes: Partial<Record<"balancete" | "razao", ImportacaoDaTela>>;
  mes: string;
  chave: string;
  pagina: number;
  href: (mudar: Params) => string;
}) {
  const { balancete, razao } = importacoes;
  const [doRazao, contasDoMes] = await Promise.all([
    razao ? razaoDaConta(razao.id, balancete?.id ?? null, chave) : null,
    balancete ? contasDoBalancete(balancete.id) : [],
  ]);
  const doBalancete = contasDoMes.find((c) => chaveDaConta(c) === chave || c.classificacao === chave || c.codigo === chave) ?? null;
  const descricao = doRazao?.descricao ?? doBalancete?.descricao ?? chave;
  const classificacao = doRazao?.classificacao || doBalancete?.classificacao || null;
  const lancamentos = doRazao?.lancamentos ?? [];
  const debitos = lancamentos.reduce((s, l) => s + l.debito, 0);
  const creditos = lancamentos.reduce((s, l) => s + l.credito, 0);
  const anterior = doRazao?.saldoAnterior ?? doBalancete?.saldoAnterior ?? null;
  const ultimoSaldo = [...lancamentos].reverse().find((l) => l.saldo !== null)?.saldo ?? null;
  const atual = doBalancete?.saldoAtual ?? ultimoSaldo ?? (anterior !== null ? anterior + debitos - creditos : null);
  const naPagina = lancamentos.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);

  return (
    <div className="flex flex-col gap-4">
      <SecaoDaTela titulo={[classificacao, descricao].filter(Boolean).join(" · ")}>
        <ParesRotuloValor
          disposicao="grade"
          pares={[
            { rotulo: "Código reduzido", valor: doRazao?.codigo ?? doBalancete?.codigo ?? null },
            { rotulo: "Classificação", valor: classificacao },
            { rotulo: "Saldo anterior", valor: anterior === null ? "—" : saldoComLado(anterior) },
            { rotulo: "Débitos no mês", valor: valorBR(doRazao ? debitos : (doBalancete?.debito ?? 0)) },
            { rotulo: "Créditos no mês", valor: valorBR(doRazao ? creditos : (doBalancete?.credito ?? 0)) },
            { rotulo: "Saldo atual", valor: atual === null ? "—" : saldoComLado(atual) },
          ]}
        />
        {doBalancete && doRazao && (doBalancete.debito !== debitos || doBalancete.credito !== creditos) && (
          <Aviso tom="atencao">
            Os débitos e créditos do razão ({valorBR(debitos)} e {valorBR(creditos)}) não batem com os do balancete ({valorBR(doBalancete.debito)} e {valorBR(doBalancete.credito)}). Confira se os dois
            arquivos são da mesma exportação e se alguma linha do razão ficou de fora.
          </Aviso>
        )}
      </SecaoDaTela>
      {!razao ? (
        <EmptyState
          icon={<BookOpen />}
          title={`Razão de ${competenciaBR(mes)} não importado`}
          description="Exporte da Domínio o razão do mês e use “Importar da Domínio”, no alto da tela, escolhendo “Razão”."
        />
      ) : (
        <div>
          <CascoDaTabela contagem={contarItens(lancamentos.length, "lançamento", "lançamentos")}>
            {lancamentos.length === 0 ? (
              <EmptyState icon={<BookOpen />} title="Nenhum lançamento desta conta" description={`O razão importado de ${competenciaBR(mes)} não tem lançamentos nesta conta.`} />
            ) : (
              <TabelaPadrao>
                <table className="w-full min-w-3xl">
                  <thead>
                    <tr>
                      <th className={COLUNA_PELO_CONTEUDO}>Data</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Lote</th>
                      <th>Histórico</th>
                      <th>Contrapartida</th>
                      <th className={`${COLUNA_PELO_CONTEUDO} text-right`}>Débito</th>
                      <th className={`${COLUNA_PELO_CONTEUDO} text-right`}>Crédito</th>
                      <th className={`${COLUNA_PELO_CONTEUDO} text-right`}>Saldo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {naPagina.map((l, i) => (
                      <tr key={i}>
                        <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{`${l.data.slice(8, 10)}/${l.data.slice(5, 7)}/${l.data.slice(0, 4)}`}</td>
                        <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{l.lote ?? <Vazio />}</td>
                        <td>
                          <TextoDaCelula linhas={2} largura="max-w-md">{l.historico || "—"}</TextoDaCelula>
                        </td>
                        <td>
                          {l.contrapartida ? (
                            <Button href={href({ conta: l.contrapartida, page: undefined })} variant="link" size="sm" aria-label={`Ver o razão da contrapartida ${l.contrapartidaDescricao ?? l.contrapartida}`}>
                              <TextoDaCelula largura="max-w-56">{l.contrapartidaDescricao ? `${l.contrapartida} · ${l.contrapartidaDescricao}` : l.contrapartida}</TextoDaCelula>
                            </Button>
                          ) : (
                            <Vazio />
                          )}
                        </td>
                        <td className={`${COLUNA_PELO_CONTEUDO} text-right tabular-nums`}>
                          <Valor centavos={l.debito} />
                        </td>
                        <td className={`${COLUNA_PELO_CONTEUDO} text-right tabular-nums`}>
                          <Valor centavos={l.credito} />
                        </td>
                        <td className={`${COLUNA_PELO_CONTEUDO} text-right tabular-nums`}>{l.saldo === null ? <Vazio /> : saldoComLado(l.saldo)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TabelaPadrao>
            )}
          </CascoDaTabela>
          <Pagination page={pagina} totalPages={Math.ceil(lancamentos.length / POR_PAGINA)} buildHref={(n) => href({ page: String(n) })} total={lancamentos.length} rotulo="lançamentos" />
        </div>
      )}
    </div>
  );
}
