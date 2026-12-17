import { CircleCheck, Clock, ClipboardCheck, Hourglass, TriangleAlert } from "lucide-react";
import { PageContainer } from "@/components/shared/PageContainer";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { ColunasDeSituacao } from "@/components/shared/Graficos";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { ListaComTitulo } from "@/components/shared/ListaComTitulo";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { SecaoDaTela } from "@/components/ui/SecaoDaTela";
import { Selo } from "@/components/ui/Selo";
import { CabecalhoDaControladoria } from "@/components/controladoria/CabecalhoDaControladoria";
import { campoDeMes } from "@/components/controladoria/filtroDeMes";
import { abrirControladoria } from "@/lib/controladoria/acesso";
import { diaBR, ehMes, mesCurto, mesLongo, primeiroDia, ultimoDia, ultimosMeses } from "@/lib/controladoria/datas";
import { contarEntregas, entregasPorSetor, ROTULO_DA_ENTREGA, situacaoDaEntrega, type ContaDasEntregas } from "@/lib/controladoria/entregas";
import { entregasDoPeriodo } from "@/lib/controladoria/entregasServidor";
import { porcento } from "@/lib/controladoria/relatorio";
import { mesCurtoDe } from "@/components/shared/ColunasDoPeriodo";
import { formatarNumero } from "@/lib/format";
import { hojeEmBrasilia } from "@/lib/honorarios/contrato/regras";
import { getSectorMaps, sectorLabel } from "@/lib/sectors";

export const dynamic = "force-dynamic";

const n0 = (n: number) => formatarNumero(n, 0);
const ATRASADAS_A_VISTA = 30;

function Porcentagem({ c }: { c: ContaDasEntregas }) {
  if (c.pct === null) return <span className="text-fg-muted">—</span>;
  return <Selo tom={c.pct >= 95 ? "sucesso" : c.pct >= 80 ? "atencao" : "perigo"}>{porcento(c.pct)}</Selo>;
}

/** Quantas entregas saíram no prazo, por setor e mês a mês (17/12/2026, FUN-1430). O mês é o do prazo. */
export default async function EntregasNoPrazoPage({ searchParams }: { searchParams: Promise<{ mes?: string; setor?: string }> }) {
  const { tenantId, poderes } = await abrirControladoria();
  const q = await searchParams;
  const hoje = hojeEmBrasilia();
  const mesDeHoje = hoje.slice(0, 7);
  const mes = ehMes(q.mes) && q.mes <= mesDeHoje ? q.mes : mesDeHoje;
  const janela = ultimosMeses(mes, 6);
  const [todas, mapas] = await Promise.all([entregasDoPeriodo(tenantId, primeiroDia(janela[0]), ultimoDia(mes)), getSectorMaps(tenantId)]);
  const rotulo = (s: string) => sectorLabel(mapas.labels, s);
  const setor = q.setor && mapas.options.some((o) => o.value === q.setor) ? q.setor : null;
  const lista = setor ? todas.filter((e) => e.setor === setor) : todas;
  const doMes = lista.filter((e) => e.prazo.startsWith(mes));
  const conta = contarEntregas(doMes, hoje);
  const setores = entregasPorSetor(doMes, hoje);
  const atrasadas = doMes.filter((e) => ["vencida", "com_atraso"].includes(situacaoDaEntrega(e, hoje))).sort((a, b) => Number(!!a.concluida) - Number(!!b.concluida) || a.prazo.localeCompare(b.prazo));

  return (
    <PageContainer>
      <CabecalhoDaControladoria ativa="entregas" verHonorarios={poderes.verHonorarios} />
      <FiltrosDaTela campos={[campoDeMes(mesDeHoje), { chave: "setor", rotulo: "Setor", vazioLabel: "Todos os setores", opcoes: mapas.options }]} />
      <FaixaDeTotais
        className="my-5"
        itens={[
          { rotulo: `No prazo em ${mesCurto(mes)}`, valor: porcento(conta.pct), icone: <ClipboardCheck />, detalhe: `${n0(conta.no_prazo)} de ${n0(conta.total - conta.a_vencer)}` },
          { rotulo: "Entregues com atraso", valor: n0(conta.com_atraso), icone: <Clock />, tom: conta.com_atraso > 0 ? "text-warning-fg" : undefined },
          { rotulo: "Vencidas em aberto", valor: n0(conta.vencida), icone: <TriangleAlert />, tom: conta.vencida > 0 ? "text-danger" : undefined },
          { rotulo: "A vencer", valor: n0(conta.a_vencer), icone: <Hourglass />, detalhe: "não entram na porcentagem" },
        ]}
      />
      <SecaoDaTela className="mb-5" titulo="Mês a mês" descricao="Cada entrega conta no mês do prazo dela, mesmo que tenha saído depois.">
        <ColunasDeSituacao
          titulo="As entregas de cada mês"
          legendaDosValores={mesCurto(mes)}
          vazio="Nenhuma entrega com prazo nestes meses."
          colunas={janela.map((m) => {
            const c = contarEntregas(lista.filter((e) => e.prazo.startsWith(m)), hoje);
            return {
              chave: m,
              rotulo: mesCurtoDe(m),
              rotuloLongo: mesLongo(m),
              segmentos: [
                { chave: "no_prazo", rotulo: "No prazo", valor: c.no_prazo, tom: "ok" as const },
                { chave: "com_atraso", rotulo: "Com atraso", valor: c.com_atraso, tom: "atencao" as const },
                { chave: "vencida", rotulo: "Vencidas", valor: c.vencida, tom: "critico" as const },
                { chave: "a_vencer", rotulo: "A vencer", valor: c.a_vencer, tom: "neutro" as const },
              ],
            };
          })}
        />
      </SecaoDaTela>
      <CascoDaTabela contagem={contarItens(setores.length, "setor", "setores")}>
        {setores.length === 0 ? (
          <EmptyState icon={<ClipboardCheck />} title="Nenhuma entrega com prazo neste mês" description="Entram as obrigações, as tarefas do quadro com prazo, os processos e as transferências." />
        ) : (
          <TabelaPadrao>
            <table className="w-full min-w-3xl">
              <thead>
                <tr>
                  <th>Setor</th>
                  <th>No prazo</th>
                  <th>Obrigações no prazo</th>
                  <th>Outras no prazo</th>
                  <th>Com atraso</th>
                  <th>Vencidas</th>
                  <th>A vencer</th>
                </tr>
              </thead>
              <tbody>
                {setores.map((s) => (
                  <tr key={s.setor}>
                    <td className="font-medium text-fg">{rotulo(s.setor)}</td>
                    <td>
                      <Porcentagem c={s.todas} />
                    </td>
                    <td className="tabular-nums">{s.obrigacoes.total > 0 ? `${porcento(s.obrigacoes.pct)} de ${n0(s.obrigacoes.total)}` : <span className="text-fg-muted">—</span>}</td>
                    <td className="tabular-nums">{s.outras.total > 0 ? `${porcento(s.outras.pct)} de ${n0(s.outras.total)}` : <span className="text-fg-muted">—</span>}</td>
                    <td className="tabular-nums">{n0(s.todas.com_atraso)}</td>
                    <td className="tabular-nums">{n0(s.todas.vencida)}</td>
                    <td className="tabular-nums">{n0(s.todas.a_vencer)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
      </CascoDaTabela>
      <ListaComTitulo
        className="mt-5"
        titulo="O que atrasou"
        contagem={atrasadas.length}
        rotuloDaContagem={`${atrasadas.length} ${atrasadas.length === 1 ? "entrega" : "entregas"}`}
        dica="As que ainda estão abertas vêm primeiro. A obrigação conta pelo prazo legal; as outras, pelo prazo delas."
        detalhe={atrasadas.length > ATRASADAS_A_VISTA ? `as ${ATRASADAS_A_VISTA} primeiras` : undefined}
      >
        {atrasadas.length === 0 ? (
          <EmptyState icon={<CircleCheck />} title="Nada atrasou" description={`Todas as entregas de ${mesLongo(mes)} que já venceram saíram no prazo.`} />
        ) : (
          <TabelaPadrao>
            <table className="w-full min-w-3xl">
              <thead>
                <tr>
                  <th>Entrega</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Tipo</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Setor</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Prazo</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
                  <CabecalhoDeAcoes />
                </tr>
              </thead>
              <tbody>
                {atrasadas.slice(0, ATRASADAS_A_VISTA).map((e) => (
                  <tr key={`${e.tipo}-${e.id}`}>
                    <td className="font-medium text-fg">{e.titulo}</td>
                    <td className={COLUNA_PELO_CONTEUDO}>{ROTULO_DA_ENTREGA[e.tipo]}</td>
                    <td className={COLUNA_PELO_CONTEUDO}>{rotulo(e.setor)}</td>
                    <td className={COLUNA_PELO_CONTEUDO}>{diaBR(e.prazo)}</td>
                    <td className={COLUNA_PELO_CONTEUDO}>{e.concluida ? <Selo tom="atencao">Entregue em {diaBR(e.concluida)}</Selo> : <Selo tom="perigo">Aberta</Selo>}</td>
                    <td className={COLUNA_PELO_CONTEUDO}>
                      <Button href={e.href} variant="secondary" size="xs" aria-label={`Abrir ${e.titulo}`}>
                        Abrir
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
      </ListaComTitulo>
    </PageContainer>
  );
}
