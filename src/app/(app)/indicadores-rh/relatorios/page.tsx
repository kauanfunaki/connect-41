import Link from "next/link";
import { AlertTriangle, CalendarClock, CalendarCheck, CircleDashed, ClipboardList, Clock, FileWarning, GraduationCap, Palmtree, Scale, Stethoscope, TrendingDown, TrendingUp, UserPlus } from "lucide-react";
import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import { canViewSensitiveField } from "@/lib/auth/sensitiveFields";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { EmptyState } from "@/components/ui/EmptyState";
import { Selo } from "@/components/ui/Selo";
import { AjudaDoCampo } from "@/components/ui/CampoForm";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { FiltrosDaTela, type CampoDeFiltro } from "@/components/shared/FiltrosDaTela";
import { DebouncedSearchInput } from "@/components/shared/DebouncedSearchInput";
import { BotaoDeExportar } from "@/components/shared/BotaoDeExportar";
import { PrazoDaLinha } from "@/components/shared/PrazoDaLinha";
import { CartoesNoCelular, TabelaNoDesktop, Cartao, TopoDoCartao, InfoDoCartao, PeDoCartao, TextoDaCelula, TabelaPadrao, COLUNA_PELO_CONTEUDO } from "@/components/shared/ListaResponsiva";
import { TabelaDeParticipacoes } from "@/components/treinamentos/TabelaDeParticipacoes";
import { empresasDosIndicadores } from "@/lib/indicadoresRH";
import { recorteDaEmpresaPedida } from "@/lib/indicadoresRHRecorte";
import { getRelatorioDistorcoes, getRelatorioFerias, getRelatorioPendencias, getRelatorioTreinamentos } from "@/lib/relatoriosRH";
import { Pagination } from "@/components/shared/Pagination";
import { paginaDaUrl } from "@/lib/dp2/colaboradoresDaLista";
import { totaisDasParticipacoes } from "@/lib/desenvolvimento/participacoes";
import {
  DIAS_DE_ATENCAO,
  filtrarDistorcoes,
  filtrarFerias,
  filtrarPendencias,
  filtrarTreinamentos,
  NOME_DA_PENDENCIA,
  prazoDaPendencia,
  prazoDasFerias,
  PRAZOS_DA_PARTICIPACAO,
  relatorioPedido,
  SITUACOES_DAS_DISTORCOES,
  SITUACOES_DAS_FERIAS,
  TIPOS_DE_PENDENCIA,
  type RelatorioDePessoas,
} from "@/lib/desenvolvimento/relatoriosDePessoas";
import { formatCalendarDate, formatarNumero, formatarReais } from "@/lib/format";

export const metadata = { title: "Relatórios de pessoas" };

type Parametros = Record<string, string | string[] | undefined>;

/** Linhas por página nas tabelas dos relatórios (18/12/2026, MEL-1480). */
const LINHAS_POR_PAGINA = 50;
const umSo = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const n0 = (n: number) => formatarNumero(n, 0);

const DICAS = {
  aquisitivo: "Os 12 meses de trabalho que dão direito às férias.",
  limite: "O fim do período concessivo: as férias têm de começar até aqui, ou vencem (pagas em dobro).",
  aso: "ASO é o Atestado de Saúde Ocupacional, do exame periódico. A data é a do próximo exame.",
  desvio: "Quanto o salário está fora da faixa do cargo, em relação ao limite mais próximo.",
};

/**
 * Relatórios de pessoas (09/12/2026, MEL-1280, D-IRH-1 escolha A): os quatro
 * relatórios da Gestão — Férias, Treinamentos, Pendências e Distorções
 * salariais — numa tela só, com abas pelo endereço (`?aba=`). A empresa
 * escolhida na tela de cima chega aqui (`?empresa=`, no Filtros); a tabela é a
 * padrão no casco, com busca e contagem; o prazo pela peça de prazo (selo só
 * no que pede atenção, X20); um "Exportar ▾" por tela (X18). Eram quatro
 * páginas com a tabela própria, sem empresa nem exportar.
 */
export default async function RelatoriosDePessoasPage({ searchParams }: { searchParams: Promise<Parametros> }) {
  const params = await searchParams;
  const { ctx } = await abrirTelaDoModulo("gestao_indicadores_rh");
  const [empresas, veSalario] = await Promise.all([empresasDosIndicadores(ctx.tenantId), canViewSensitiveField(ctx, "SALARIO")]);
  const { empresaId } = recorteDaEmpresaPedida(params.empresa, empresas.map((e) => e.id));
  const filtro = empresaId ? { companyIds: [empresaId] } : {};
  // Distorções é salário: sem a permissão sensível, a aba não aparece.
  const pedida = relatorioPedido(params.aba);
  const aba: RelatorioDePessoas = pedida === "distorcoes" && !veSalario ? "ferias" : pedida;
  const recorte = { busca: umSo(params.search), situacao: umSo(params.situacao) };

  // O endereço com a empresa de agora; trocar de aba tira a busca e a situação (cada aba tem as suas).
  const comEmpresa = (extra: Record<string, string>) => {
    const q = new URLSearchParams(extra);
    if (empresaId) q.set("empresa", empresaId);
    return q.toString();
  };
  const abas = [
    { chave: "ferias", rotulo: "Férias", href: `/indicadores-rh/relatorios?${comEmpresa({ aba: "ferias" })}`, icone: <Palmtree /> },
    { chave: "treinamentos", rotulo: "Treinamentos", href: `/indicadores-rh/relatorios?${comEmpresa({ aba: "treinamentos" })}`, icone: <GraduationCap /> },
    { chave: "pendencias", rotulo: "Pendências", href: `/indicadores-rh/relatorios?${comEmpresa({ aba: "pendencias" })}`, icone: <ClipboardList /> },
    ...(veSalario ? [{ chave: "distorcoes", rotulo: "Distorções salariais", href: `/indicadores-rh/relatorios?${comEmpresa({ aba: "distorcoes" })}`, icone: <Scale /> }] : []),
  ];
  const daTela = new URLSearchParams({ relatorio: aba });
  if (empresaId) daTela.set("empresa", empresaId);
  if (recorte.busca) daTela.set("search", recorte.busca);
  if (recorte.situacao) daTela.set("situacao", recorte.situacao);

  const campoDaEmpresa: CampoDeFiltro = { chave: "empresa", rotulo: "Empresa", vazioLabel: "Todas as empresas", opcoes: empresas.map((e) => ({ value: e.id, label: e.nome })) };
  const situacao = (rotulo: string, opcoes: readonly { value: string; label: string }[]): CampoDeFiltro => ({ chave: "situacao", rotulo, vazioLabel: "Todas", opcoes: opcoes.map((o) => ({ value: o.value, label: o.label })) });
  const busca = (placeholder: string) => <DebouncedSearchInput placeholder={placeholder} className="w-72 max-w-full" />;
  // As listas mostram 50 de cada vez (18/12/2026, MEL-1480): a busca, a situação
  // e os totais da faixa valem para o relatório inteiro, a tabela é a página.
  const paginar = <T,>(filtradas: T[]) => {
    const paginas = Math.max(1, Math.ceil(filtradas.length / LINHAS_POR_PAGINA));
    const pagina = Math.min(paginaDaUrl(umSo(params.pagina)), paginas);
    const hrefDaPagina = (n: number) => {
      const q = new URLSearchParams();
      for (const [k, v] of Object.entries(params)) if (k !== "pagina" && typeof v === "string" && v) q.set(k, v);
      if (n > 1) q.set("pagina", String(n));
      return `/indicadores-rh/relatorios?${q.toString()}`;
    };
    return {
      linhas: filtradas.slice((pagina - 1) * LINHAS_POR_PAGINA, pagina * LINHAS_POR_PAGINA),
      paginacao: <Pagination page={pagina} totalPages={paginas} total={filtradas.length} rotulo="linhas" buildHref={hrefDaPagina} />,
    };
  };
  const voltar = empresaId ? `/indicadores-rh?empresa=${encodeURIComponent(empresaId)}` : "/indicadores-rh";

  let corpo: React.ReactNode;
  if (aba === "treinamentos") {
    const [todas, abreATurma] = await Promise.all([getRelatorioTreinamentos(ctx, new Date(), filtro), podeNoModulo(ctx, "dp_treinamentos", "ver")]);
    const filtradas = filtrarTreinamentos(todas, recorte);
    const { linhas, paginacao } = paginar(filtradas);
    const t = totaisDasParticipacoes(todas);
    corpo = (
      <>
        <FaixaDeTotais
          destaque={false}
          itens={[
            { rotulo: "Vencidos", valor: n0(t.vencidos), icone: <AlertTriangle />, tom: t.vencidos > 0 ? "text-danger" : undefined },
            { rotulo: "A vencer (60 dias)", valor: n0(t.aVencer), icone: <Clock />, tom: t.aVencer > 0 ? "text-warning-fg" : undefined },
            { rotulo: "Não realizados", valor: n0(t.naoRealizados), icone: <CircleDashed /> },
          ]}
        />
        <CascoDaTabela
          contagem={contarItens(filtradas.length, "participação", "participações")}
          busca={busca("Colaborador ou treinamento")}
          filtros={<FiltrosDaTela naBarra campos={[campoDaEmpresa, situacao("Prazo", PRAZOS_DA_PARTICIPACAO)]} />}
        >
          {/* A mesma tabela da aba Participações de Treinamentos (X2: uma fonte só); a linha abre a turma para quem tem o módulo. */}
          <TabelaDeParticipacoes
            linhas={linhas}
            abreATurma={abreATurma}
            vazio={
              todas.length === 0
                ? { titulo: "Nenhuma participação em treinamento registrada", descricao: "Cadastre turmas e participantes no módulo de Treinamentos." }
                : { titulo: "Ninguém neste recorte", descricao: "Tire um filtro na barra para ver as outras participações." }
            }
          />
        </CascoDaTabela>
        {paginacao}
      </>
    );
  } else if (aba === "pendencias") {
    const todas = await getRelatorioPendencias(ctx, new Date(), filtro);
    const filtradas = filtrarPendencias(todas, recorte);
    const { linhas, paginacao } = paginar(filtradas);
    const conta = (t: (typeof todas)[number]["tipo"]) => todas.filter((r) => r.tipo === t).length;
    corpo = (
      <>
        <FaixaDeTotais
          destaque={false}
          itens={[
            { rotulo: "Documentos vencidos", valor: n0(conta("DOCUMENTO_VENCIDO")), icone: <FileWarning />, tom: conta("DOCUMENTO_VENCIDO") > 0 ? "text-danger" : undefined },
            { rotulo: "ASO periódico vencendo", valor: n0(conta("EXAME_PENDENTE")), icone: <Stethoscope />, tom: conta("EXAME_PENDENTE") > 0 ? "text-warning-fg" : undefined },
            { rotulo: "Admissões incompletas", valor: n0(conta("ADMISSAO_INCOMPLETA")), icone: <UserPlus />, tom: conta("ADMISSAO_INCOMPLETA") > 0 ? "text-warning-fg" : undefined },
            { rotulo: "Vencendo em 30 dias", valor: n0(conta("DOCUMENTO_VENCENDO")), icone: <CalendarClock /> },
          ]}
        />
        <CascoDaTabela
          contagem={contarItens(filtradas.length, "pendência", "pendências")}
          busca={busca("Colaborador ou documento")}
          filtros={<FiltrosDaTela naBarra campos={[campoDaEmpresa, situacao("Pendência", TIPOS_DE_PENDENCIA)]} />}
        >
          {linhas.length === 0 ? (
            <EmptyState
              icon={<ClipboardList />}
              title={todas.length === 0 ? "Nenhuma pendência em aberto" : "Nenhuma pendência neste recorte"}
              description={todas.length === 0 ? "Documentos, admissões e exames estão todos em dia." : "Tire um filtro na barra para ver as outras pendências."}
            />
          ) : (
            <>
              <CartoesNoCelular>
                {linhas.map((r) => (
                  <Cartao key={r.key} className="relative">
                    <TopoDoCartao
                      nome={
                        <Link href={`/pessoas/${r.personId}`} className="text-fg after:absolute after:inset-0 after:content-['']">
                          {r.personName}
                        </Link>
                      }
                    />
                    <InfoDoCartao>{`${NOME_DA_PENDENCIA[r.tipo]} · ${r.descricao}`}</InfoDoCartao>
                    <PeDoCartao>
                      <PrazoDaLinha situacao={prazoDaPendencia(r)} rotulos={{ vencido: "Vencido", longe: "No prazo", semData: "Sem data" }} />
                    </PeDoCartao>
                  </Cartao>
                ))}
              </CartoesNoCelular>
              <TabelaNoDesktop padrao>
                <table className="w-full">
                  <thead>
                    <tr>
                      <th>Colaborador</th>
                      <th className={COLUNA_PELO_CONTEUDO}>
                        <span className="inline-flex items-center gap-1">
                          Pendência <AjudaDoCampo texto={DICAS.aso} rotulo="ASO" />
                        </span>
                      </th>
                      <th>Detalhe</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Referência</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Prazo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {linhas.map((r) => (
                      <tr key={r.key} className="relative">
                        <td>
                          <Link href={`/pessoas/${r.personId}`} aria-label={`Abrir a ficha de ${r.personName}`} className="font-semibold text-fg hover:text-brand transition-colors after:absolute after:inset-0 after:content-['']">
                            <TextoDaCelula>{r.personName}</TextoDaCelula>
                          </Link>
                        </td>
                        <td className={`${COLUNA_PELO_CONTEUDO} text-fg-secondary`}>{NOME_DA_PENDENCIA[r.tipo]}</td>
                        <td>
                          <TextoDaCelula className="text-fg-secondary" largura="max-w-96">
                            {r.descricao}
                          </TextoDaCelula>
                        </td>
                        <td className={`${COLUNA_PELO_CONTEUDO} text-fg-secondary`}>{r.referencia ? formatCalendarDate(r.referencia) : "—"}</td>
                        <td className={COLUNA_PELO_CONTEUDO}>
                          <PrazoDaLinha situacao={prazoDaPendencia(r)} rotulos={{ vencido: "Vencido", longe: "No prazo", semData: "Sem data" }} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TabelaNoDesktop>
            </>
          )}
        </CascoDaTabela>
        {paginacao}
      </>
    );
  } else if (aba === "distorcoes") {
    const [{ rows: todas }, abreOContrato] = await Promise.all([getRelatorioDistorcoes(ctx, filtro), podeNoModulo(ctx, "dp2_colaboradores", "ver")]);
    const filtradas = filtrarDistorcoes(todas, recorte);
    const { linhas, paginacao } = paginar(filtradas);
    const abaixo = todas.filter((r) => r.tipo === "ABAIXO_FAIXA").length;
    const acima = todas.filter((r) => r.tipo === "ACIMA_FAIXA").length;
    // A linha leva ao contrato e salário no DP, que abre pelo módulo de
    // Colaboradores: quem é só da Gestão fica sem o link (08/12/2026, BUG-1273).
    const contrato = (personId: string) => (abreOContrato ? `/pessoas/${personId}/salario` : null);
    corpo = (
      <>
        <FaixaDeTotais
          destaque={false}
          itens={[
            { rotulo: "Abaixo da faixa", valor: n0(abaixo), icone: <TrendingDown />, tom: abaixo > 0 ? "text-warning-fg" : undefined },
            { rotulo: "Acima da faixa", valor: n0(acima), icone: <TrendingUp /> },
          ]}
        />
        <CascoDaTabela
          contagem={contarItens(filtradas.length, "colaborador", "colaboradores")}
          busca={busca("Colaborador ou cargo")}
          filtros={<FiltrosDaTela naBarra campos={[campoDaEmpresa, situacao("Situação", SITUACOES_DAS_DISTORCOES)]} />}
        >
          {linhas.length === 0 ? (
            <EmptyState
              icon={<Scale />}
              title={todas.length === 0 ? "Nenhuma distorção encontrada" : "Ninguém neste recorte"}
              description={
                todas.length === 0
                  ? "Todos os colaboradores com cargo e faixa cadastrados estão dentro do intervalo. Cargos sem faixa definida não entram nesta análise."
                  : "Tire um filtro na barra para ver os outros colaboradores."
              }
            />
          ) : (
            <TabelaPadrao>
              <table className="w-full">
                <thead>
                  <tr>
                    <th>Colaborador</th>
                    <th>Cargo</th>
                    <th>Empresa</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Salário</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Faixa do cargo</th>
                    <th className={COLUNA_PELO_CONTEUDO}>
                      <span className="inline-flex items-center gap-1">
                        Desvio <AjudaDoCampo texto={DICAS.desvio} rotulo="Desvio" />
                      </span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {linhas.map((r) => {
                    const href = contrato(r.personId);
                    return (
                      <tr key={r.personId} className={href ? "relative" : ""}>
                        <td>
                          {href ? (
                            <Link href={href} aria-label={`Abrir o contrato de ${r.personName}`} className="font-semibold text-fg hover:text-brand transition-colors after:absolute after:inset-0 after:content-['']">
                              <TextoDaCelula>{r.personName}</TextoDaCelula>
                            </Link>
                          ) : (
                            <TextoDaCelula className="font-semibold text-fg">{r.personName}</TextoDaCelula>
                          )}
                        </td>
                        <td>
                          <TextoDaCelula className="text-fg-secondary">{r.cargoName ?? "—"}</TextoDaCelula>
                        </td>
                        <td>
                          <TextoDaCelula className="text-fg-secondary">{r.companyName ?? "—"}</TextoDaCelula>
                        </td>
                        {/* Selo só no que pede atenção (X20): abaixo da faixa; acima em texto. */}
                        <td className={COLUNA_PELO_CONTEUDO}>{r.tipo === "ABAIXO_FAIXA" ? <Selo tom="atencao">Abaixo da faixa</Selo> : <span className="text-fg-secondary">Acima da faixa</span>}</td>
                        <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{formatarReais(r.salary)}</td>
                        <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums text-fg-secondary`}>{`${formatarReais(r.rangeMin)} – ${formatarReais(r.rangeMax)}`}</td>
                        <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{r.desvioPct != null ? `${r.desvioPct > 0 ? "+" : ""}${formatarNumero(r.desvioPct, 1)}%` : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
        </CascoDaTabela>
        {paginacao}
      </>
    );
  } else {
    const [todas, abreAsFerias] = await Promise.all([getRelatorioFerias(ctx, new Date(), filtro), podeNoModulo(ctx, "dp2_ferias", "ver")]);
    const filtradas = filtrarFerias(todas, recorte);
    const { linhas, paginacao } = paginar(filtradas);
    const conta = (s: (typeof todas)[number]["situacao"]) => todas.filter((r) => r.situacao === s).length;
    // A linha leva às férias da pessoa no DP, que abrem pelo módulo de Férias:
    // quem é só da Gestão fica sem o link, em vez de cair num 404 (08/12/2026, BUG-1273).
    const ferias = (personId: string) => (abreAsFerias ? `/pessoas/${personId}/ferias` : null);
    const prazo = (r: (typeof todas)[number]) => <PrazoDaLinha situacao={prazoDasFerias(r)} rotulos={{ vencido: "Vencida", longe: r.situacao === "PROGRAMADA" ? "Programada" : "Em dia", semData: "Sem data" }} />;
    corpo = (
      <>
        <FaixaDeTotais
          destaque={false}
          itens={[
            { rotulo: "Vencidas", valor: n0(conta("VENCIDA")), icone: <AlertTriangle />, tom: conta("VENCIDA") > 0 ? "text-danger" : undefined },
            { rotulo: `A vencer (${DIAS_DE_ATENCAO.ferias} dias)`, valor: n0(conta("A_VENCER")), icone: <Clock />, tom: conta("A_VENCER") > 0 ? "text-warning-fg" : undefined },
            { rotulo: "Programadas", valor: n0(conta("PROGRAMADA")), icone: <CalendarCheck /> },
            { rotulo: "Em dia", valor: n0(conta("EM_DIA")), icone: <Palmtree /> },
          ]}
        />
        <CascoDaTabela
          contagem={contarItens(filtradas.length, "período", "períodos")}
          busca={busca("Nome do colaborador")}
          filtros={<FiltrosDaTela naBarra campos={[campoDaEmpresa, situacao("Situação", SITUACOES_DAS_FERIAS)]} />}
        >
          {linhas.length === 0 ? (
            <EmptyState
              icon={<Palmtree />}
              title={todas.length === 0 ? "Nenhum período de férias em aberto" : "Nenhum período neste recorte"}
              description={todas.length === 0 ? "Todos os períodos estão concluídos ou cancelados." : "Tire um filtro na barra para ver os outros períodos."}
            />
          ) : (
            <>
              <CartoesNoCelular>
                {linhas.map((r) => {
                  const href = ferias(r.personId);
                  return (
                    <Cartao key={r.id} className={href ? "relative" : ""}>
                      <TopoDoCartao
                        nome={
                          href ? (
                            <Link href={href} className="text-fg after:absolute after:inset-0 after:content-['']">
                              {r.personName}
                            </Link>
                          ) : (
                            r.personName
                          )
                        }
                      />
                      <InfoDoCartao>{[r.companyName, r.acquisitiveLabel].filter(Boolean).join(" · ")}</InfoDoCartao>
                      <PeDoCartao>{prazo(r)}</PeDoCartao>
                    </Cartao>
                  );
                })}
              </CartoesNoCelular>
              <TabelaNoDesktop padrao>
                <table className="w-full">
                  <thead>
                    <tr>
                      <th>Colaborador</th>
                      <th>Empresa</th>
                      <th className={COLUNA_PELO_CONTEUDO}>
                        <span className="inline-flex items-center gap-1">
                          Período aquisitivo <AjudaDoCampo texto={DICAS.aquisitivo} rotulo="Período aquisitivo" />
                        </span>
                      </th>
                      <th className={COLUNA_PELO_CONTEUDO}>
                        <span className="inline-flex items-center gap-1">
                          Limite para o gozo <AjudaDoCampo texto={DICAS.limite} rotulo="Limite para o gozo" />
                        </span>
                      </th>
                      <th className={COLUNA_PELO_CONTEUDO}>Início marcado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {linhas.map((r) => {
                      const href = ferias(r.personId);
                      return (
                        <tr key={r.id} className={href ? "relative" : ""}>
                          <td>
                            {href ? (
                              <Link href={href} aria-label={`Abrir as férias de ${r.personName}`} className="font-semibold text-fg hover:text-brand transition-colors after:absolute after:inset-0 after:content-['']">
                                <TextoDaCelula>{r.personName}</TextoDaCelula>
                              </Link>
                            ) : (
                              <TextoDaCelula className="font-semibold text-fg">{r.personName}</TextoDaCelula>
                            )}
                          </td>
                          <td>
                            <TextoDaCelula className="text-fg-secondary">{r.companyName ?? "—"}</TextoDaCelula>
                          </td>
                          <td className={`${COLUNA_PELO_CONTEUDO} text-fg-secondary`}>{r.acquisitiveLabel}</td>
                          <td className={COLUNA_PELO_CONTEUDO}>
                            <span className="inline-flex items-center gap-2">
                              {r.concessiveEnd && <span className="text-fg-secondary">{formatCalendarDate(r.concessiveEnd)}</span>}
                              {prazo(r)}
                            </span>
                          </td>
                          <td className={`${COLUNA_PELO_CONTEUDO} text-fg-secondary`}>{r.startDate ? formatCalendarDate(r.startDate) : "—"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </TabelaNoDesktop>
            </>
          )}
        </CascoDaTabela>
        {paginacao}
      </>
    );
  }

  return (
    <PageContainer>
      <PageHeader
        title="Relatórios de pessoas"
        subtitle={empresaId ? (empresas.find((e) => e.id === empresaId)?.nome ?? undefined) : "Todas as empresas"}
        voltar={{ rotulo: "Indicadores de RH", href: voltar }}
        action={<BotaoDeExportar href={`/indicadores-rh/exportar?${daTela.toString()}`} dica="Sai o recorte da tela: a empresa, a busca e a situação." />}
      />
      <AbasDeLink abas={abas} ativa={aba} />
      {corpo}
    </PageContainer>
  );
}
