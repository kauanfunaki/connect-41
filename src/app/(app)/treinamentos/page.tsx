import Link from "next/link";
import { AlertTriangle, BookOpen, CircleDashed, Clock, GraduationCap, Plus, Users } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { getPrisma } from "@/lib/prisma";
import { canManageSector } from "@/lib/auth/context";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { PageContainer } from "@/components/shared/PageContainer";
import { EmptyState } from "@/components/ui/EmptyState";
import { JanelaDeCadastro } from "@/components/shared/JanelaDeCadastro";
import { TrainingForm } from "@/components/treinamentos/TrainingForm";
import { TabelaDeParticipacoes } from "@/components/treinamentos/TabelaDeParticipacoes";
import { criarTreinamento } from "./actions";
import { CartoesNoCelular, TabelaNoDesktop, Cartao, TopoDoCartao, InfoDoCartao, TextoDaCelula, COLUNA_PELO_CONTEUDO } from "@/components/shared/ListaResponsiva";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { DebouncedSearchInput } from "@/components/shared/DebouncedSearchInput";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { horasDoDP } from "@/components/pessoas/rotulosDoDP";
import { getRelatorioTreinamentos } from "@/lib/relatoriosRH";
import { filtrarParticipacoes, PRAZOS_DA_PARTICIPACAO, totaisDasParticipacoes } from "@/lib/desenvolvimento/participacoes";
import { campoDaEmpresa, empresasDasLinhas } from "@/lib/desenvolvimento/empresaDaLista";
import { empresaDaLista } from "@/lib/desenvolvimento/empresaDaListaServidor";
import { situacaoDaPessoa, SITUACAO_INATIVOS, SITUACAO_TODOS } from "@/lib/personActiveFilter";
import { normalizar } from "@/lib/buscaDeTelas";
import { formatarNumero } from "@/lib/format";
import { Card } from "@/components/ui/Card";

type Parametros = Record<string, string | string[] | undefined>;
const umSo = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** O endereço da tela com os parâmetros de agora, trocando os de `troca` (vazio tira). */
function endereco(params: Parametros, troca: Record<string, string>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (typeof v === "string" && v && k !== "novo") q.set(k, v);
  for (const [k, v] of Object.entries(troca)) {
    if (v) q.set(k, v);
    else q.delete(k);
  }
  const s = q.toString();
  return s ? `/treinamentos?${s}` : "/treinamentos";
}

/**
 * Treinamentos (09/12/2026, MEL-1280): abas Catálogo · Participações (D-TRE-1).
 * O "quem está vencido" era só o Relatório de treinamentos da Gestão, num setor
 * que o DP não vê; agora é a aba Participações, com os três números do que
 * pede ação acima das abas. O catálogo foi para o casco (busca, Filtros com a
 * situação Ativos/Inativos, contagem), e a linha inteira abre o treinamento.
 */
export default async function TreinamentosPage({ searchParams }: { searchParams: Promise<Parametros> }) {
  const params = await searchParams;
  const { ctx, setor } = await abrirTelaDoModulo("dp_treinamentos");
  const canManage = canManageSector(ctx, setor);
  const aba = umSo(params.aba) === "participacoes" ? "participacoes" : "catalogo";
  const busca = umSo(params.search);

  const prisma = getPrisma();
  const [treinamentos, todas, { foco, companyId }] = await Promise.all([
    prisma.training.findMany({
      where: { tenantId: ctx.tenantId },
      orderBy: { name: "asc" },
      include: { _count: { select: { classes: true } } },
    }),
    getRelatorioTreinamentos(ctx),
    empresaDaLista(ctx, params.empresa),
  ]);

  // As participações seguem a empresa do Filtros (começa pela empresa em foco, X13).
  const daEmpresa = companyId ? todas.filter((l) => l.companyId === companyId) : todas;
  const totais = totaisDasParticipacoes(daEmpresa);
  const participacoes = filtrarParticipacoes(daEmpresa, { busca, prazo: umSo(params.prazo), treinamento: umSo(params.treinamento) });

  // O catálogo: ativos por padrão; "inativos" e "todos" na situação do Filtros.
  const situacao = umSo(params.situacao);
  const ativos = treinamentos.filter((t) => t.active).length;
  const termo = normalizar(busca.trim());
  const catalogo = treinamentos.filter(
    (t) =>
      (situacao === SITUACAO_TODOS ? true : situacao === SITUACAO_INATIVOS ? !t.active : t.active) &&
      (!termo || normalizar(t.name).includes(termo))
  );
  const linhas = catalogo.map((t) => ({
    id: t.id,
    nome: t.name,
    ativo: t.active,
    carga: t.workloadHours ? horasDoDP(t.workloadHours) : "",
    validade: t.validityMonths != null && t.validityMonths > 0 ? `${t.validityMonths} ${t.validityMonths === 1 ? "mês" : "meses"}` : "Sem validade",
    turmas: `${t._count.classes} turma${t._count.classes !== 1 ? "s" : ""}`,
  }));

  const novo = canManage && (
    <Button href="/treinamentos?novo=1" scroll={false} variant="primary">
      <Plus size={14} />
      Novo treinamento
    </Button>
  );

  const abas = [
    { chave: "catalogo", rotulo: "Catálogo", href: endereco(params, { aba: "", prazo: "", treinamento: "", search: "" }), icone: <BookOpen />, contagem: ativos },
    { chave: "participacoes", rotulo: "Participações", href: endereco(params, { aba: "participacoes", situacao: "", search: "" }), icone: <Users />, contagem: daEmpresa.length },
  ];
  const atalho = (prazo: string) => endereco(params, { aba: "participacoes", prazo, situacao: "", search: "" });

  return (
    <PageContainer>
      <PageHeader title="Treinamentos" action={novo || undefined} />

      {/* O que pede ação, acima das abas (D-TRE-1): cada número abre a aba
          Participações já no recorte. */}
      <FaixaDeTotais
        destaque={false}
        itens={[
          { rotulo: "Vencidos", valor: formatarNumero(totais.vencidos, 0), icone: <AlertTriangle />, tom: totais.vencidos > 0 ? "text-danger" : undefined, href: atalho("vencidos") },
          { rotulo: "A vencer (60 dias)", valor: formatarNumero(totais.aVencer, 0), icone: <Clock />, tom: totais.aVencer > 0 ? "text-warning-fg" : undefined, href: atalho("a-vencer") },
          { rotulo: "Não realizados", valor: formatarNumero(totais.naoRealizados, 0), icone: <CircleDashed />, href: atalho("nao-realizados") },
        ]}
      />

      <AbasDeLink abas={abas} ativa={aba} />

      {aba === "participacoes" ? (
        <CascoDaTabela
          contagem={contarItens(participacoes.length, "participação", "participações")}
          busca={<DebouncedSearchInput placeholder="Colaborador ou treinamento" className="w-72 max-w-full" />}
          filtros={
            <FiltrosDaTela
              naBarra
              campos={[
                campoDaEmpresa(empresasDasLinhas(todas), foco),
                { chave: "prazo", rotulo: "Prazo", vazioLabel: "Todos", opcoes: PRAZOS_DA_PARTICIPACAO.map((p) => ({ value: p.value, label: p.label })) },
                { chave: "treinamento", rotulo: "Treinamento", vazioLabel: "Todos", opcoes: treinamentos.map((t) => ({ value: t.id, label: t.name })) },
              ]}
            />
          }
        >
          <TabelaDeParticipacoes
            linhas={participacoes}
            abreATurma
            vazio={
              daEmpresa.length === 0
                ? { titulo: "Nenhuma participação registrada", descricao: "Crie uma turma num treinamento do Catálogo e adicione os participantes." }
                : { titulo: "Ninguém neste recorte", descricao: "Tire um filtro na barra para ver as outras participações." }
            }
          />
        </CascoDaTabela>
      ) : treinamentos.length === 0 ? (
        <Card>
          <EmptyState
            icon={<GraduationCap />}
            title="Nenhum treinamento cadastrado"
            description={
              canManage
                ? "Use “+ Novo treinamento”, no alto da tela, para cadastrar o primeiro e organizar as turmas."
                : "Os treinamentos e as turmas dos colaboradores aparecem aqui quando forem cadastrados."
            }
          />
        </Card>
      ) : (
        <CascoDaTabela
          contagem={contarItens(linhas.length, "treinamento", "treinamentos")}
          busca={<DebouncedSearchInput placeholder="Nome do treinamento" className="w-72 max-w-full" />}
          filtros={<FiltrosDaTela naBarra situacao={situacaoDaPessoa({ ativos, inativos: treinamentos.length - ativos })} campos={[]} />}
        >
          {linhas.length === 0 ? (
            <EmptyState icon={<GraduationCap />} title="Nenhum treinamento neste recorte" description="Tire a busca ou troque a situação no Filtros." />
          ) : (
            <>
              <CartoesNoCelular>
                {linhas.map((l) => (
                  <Cartao key={l.id} className="relative">
                    <TopoDoCartao
                      nome={
                        <Link href={`/treinamentos/${l.id}`} aria-label={`Abrir ${l.nome}`} className="text-fg after:absolute after:inset-0 after:content-['']">
                          {l.nome}
                        </Link>
                      }
                      valor={l.turmas}
                    />
                    <InfoDoCartao>{[l.carga && `${l.carga} de carga horária`, l.validade, !l.ativo && "Inativo"].filter(Boolean).join(" · ")}</InfoDoCartao>
                  </Cartao>
                ))}
              </CartoesNoCelular>
              <TabelaNoDesktop padrao>
                <table className="w-full">
                  <thead>
                    <tr>
                      <th>Treinamento</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Carga horária</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Validade</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Turmas</th>
                      {situacao && <th className={COLUNA_PELO_CONTEUDO}>Situação</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {linhas.map((l) => (
                      <tr key={l.id} className="relative">
                        <td>
                          <Link
                            href={`/treinamentos/${l.id}`}
                            aria-label={`Abrir ${l.nome}`}
                            className="font-semibold text-fg hover:text-brand transition-colors after:absolute after:inset-0 after:content-['']"
                          >
                            <TextoDaCelula>{l.nome}</TextoDaCelula>
                          </Link>
                        </td>
                        <td className={`${COLUNA_PELO_CONTEUDO} text-fg-secondary`}>{l.carga || <span className="text-fg-muted">—</span>}</td>
                        <td className={`${COLUNA_PELO_CONTEUDO} text-fg-secondary`}>{l.validade}</td>
                        <td className={`${COLUNA_PELO_CONTEUDO} text-fg-muted`}>{l.turmas}</td>
                        {situacao && <td className={`${COLUNA_PELO_CONTEUDO} ${l.ativo ? "text-fg-secondary" : "text-fg-muted"}`}>{l.ativo ? "Ativo" : "Inativo"}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TabelaNoDesktop>
            </>
          )}
        </CascoDaTabela>
      )}

      {/* Criar numa janela com o rodapé padrão (X10): era o painel ao lado. */}
      {canManage && umSo(params.novo) === "1" && (
        <JanelaDeCadastro titulo="Novo treinamento" voltarPara="/treinamentos" lugar="centro">
          <TrainingForm action={criarTreinamento} cancelHref="/treinamentos" />
        </JanelaDeCadastro>
      )}
    </PageContainer>
  );
}
