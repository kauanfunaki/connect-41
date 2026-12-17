import Link from "next/link";
import { Calculator } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { Selo } from "@/components/ui/Selo";
import { EmptyState } from "@/components/ui/EmptyState";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { CampoForm, AjudaDoCampo } from "@/components/ui/CampoForm";
import { Textarea } from "@/components/ui/Textarea";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { COLUNA_PELO_CONTEUDO, TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { FormularioDoDp2 } from "@/components/dp2/Formulario";
import { nomeExibicao } from "@/lib/companyName";
import { formatCpf } from "@/lib/format";
import { brl } from "@/lib/dp2/tela";
import { TIPOS_DE_INFORMACAO, ehTipoDeInformacao } from "@/lib/dp2/apuracao";
import { RETENCAO_CESSAO } from "@/lib/dp2/alocacao";
import type { Diferenca } from "@/lib/dp2/esocial/totalizadores";
import { importarComparativoAction, importarTotalizadoresAction } from "../../../actions";
import type { DadosDaFolha } from "../_dados";

const n = (v: unknown) => Number(v ?? 0);
const BLOCO = "bg-surface shadow-xs";
type Href = (extra: Record<string, string | null | undefined>) => string;

/**
 * A etapa Conferir (09/12/2026, MEL-1280, escolhas CF1, CF2, CF4, X7, X8): as
 * pessoas abertas, numa lista em que a linha abre o holerite no painel ao
 * lado; o resto (apuração, totalizadores do eSocial, recortes, vale-transporte,
 * DAE, comparar com a Domínio) em blocos recolhidos, com o resumo na linha.
 * Eram até 9 cartões empilhados sem ordem. A Apuração só lê: retenções e
 * compensações se informam no Lançar (CF3).
 */
export function EtapaConferir({ d, podeAgir, holeriteAberto, href }: { d: DadosDaFolha; podeAgir: boolean; holeriteAberto?: string; href: Href }) {
  if (!d.calculada) {
    return (
      <div className="rounded-lg border border-border bg-surface shadow-xs">
        <EmptyState icon={<Calculator />} title="A folha ainda não foi calculada" description="Calcule a folha no alto da tela para ver o resultado de cada pessoa." />
      </div>
    );
  }
  const ajustadas = new Set(d.ajustes.map((a) => a.personId));
  const batem = d.comparativos.length - d.divergentes;
  return (
    <div className="flex flex-col gap-5">
      <section aria-label="Pessoas">
        <h2 className="sr-only">Pessoas</h2>
        <CascoDaTabela
          contagem={contarItens(d.calculos.length, "pessoa", "pessoas")}
          fora={
            d.comparativos.length > 0 ? (
              <span className="text-helper text-fg-muted">· {d.divergentes === 0 ? "todas batem com a Domínio" : `${contarItens(d.divergentes, "difere", "diferem")} da Domínio`}</span>
            ) : undefined
          }
        >
          <TabelaPadrao>
            <table className="w-full min-w-200">
              <thead>
                <tr>
                  <th>Colaborador</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Proventos</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Descontos</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Líquido</th>
                  <th className={COLUNA_PELO_CONTEUDO}>INSS</th>
                  <th className={COLUNA_PELO_CONTEUDO}>IRRF</th>
                  <th className={COLUNA_PELO_CONTEUDO}>FGTS</th>
                  <th>Conferência</th>
                </tr>
              </thead>
              <tbody>
                {d.calculos.map((c) => {
                  const alertas = (c.alertas as string[]) ?? [];
                  const dif = d.diferencaDe.get(c.personId);
                  return (
                    // A linha inteira abre o holerite no painel ao lado (CF1); o link é o nome.
                    <tr key={c.id} className={`relative ${c.personId === holeriteAberto ? "bg-surface-hover" : ""}`.trim()}>
                      <td>
                        <Link
                          href={href({ holerite: c.personId })}
                          scroll={false}
                          aria-label={`Abrir o holerite de ${c.person.name}`}
                          className="font-medium text-fg hover:underline after:absolute after:inset-0 after:content-['']"
                        >
                          {c.person.name}
                        </Link>
                      </td>
                      <td className="tabular-nums whitespace-nowrap">{brl(n(c.proventos))}</td>
                      <td className="tabular-nums whitespace-nowrap">{brl(n(c.descontos))}</td>
                      <td className="tabular-nums whitespace-nowrap font-medium">{brl(n(c.liquido))}</td>
                      <td className="tabular-nums whitespace-nowrap">{brl(n(c.inss))}</td>
                      <td className="tabular-nums whitespace-nowrap">{brl(n(c.irrf))}</td>
                      <td className="tabular-nums whitespace-nowrap">{brl(n(c.fgts))}</td>
                      <td>
                        <span className="inline-flex flex-wrap gap-1">
                          {alertas.length > 0 && <Selo tom="atencao">{contarItens(alertas.length, "alerta", "alertas")}</Selo>}
                          {ajustadas.has(c.personId) && <Selo tom="marca">Ajustado</Selo>}
                          {dif && (dif.diverge ? <Selo tom="perigo">Difere da Domínio</Selo> : <span className="text-helper text-fg-muted">Bate com a Domínio</span>)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TabelaPadrao>
        </CascoDaTabela>
      </section>

      <Apuracao d={d} />

      {d.calculos.length > 0 && (d.mensal || d.comp.tipo === "DECIMO_2") && <Totalizadores d={d} podeAgir={podeAgir} />}

      {d.porCentro.length > 0 && (
        <BlocoRecolhivel className={BLOCO} titulo="Folha por centro de custo" resumo={contarItens(d.porCentro.length, "centro", "centros")}>
          <p className="mb-2 text-helper text-fg-muted">Pelo centro de custo do contrato de cada pessoa. A contabilização sai separada do mesmo jeito.</p>
          <TabelaPadrao>
            <table className="w-full min-w-180">
              <thead>
                <tr>
                  <th>Centro de custo</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Pessoas</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Proventos</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Líquido</th>
                  <th className={COLUNA_PELO_CONTEUDO}>FGTS</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Encargos</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Provisões</th>
                </tr>
              </thead>
              <tbody>
                {d.porCentro.map((r) => (
                  <tr key={r.centro}>
                    <td>{r.centro}</td>
                    <td className="tabular-nums">{r.pessoas}</td>
                    <td className="tabular-nums whitespace-nowrap">{brl(r.proventos)}</td>
                    <td className="tabular-nums whitespace-nowrap">{brl(r.liquido)}</td>
                    <td className="tabular-nums whitespace-nowrap">{brl(r.fgts)}</td>
                    <td className="tabular-nums whitespace-nowrap">{brl(r.encargos)}</td>
                    <td className="tabular-nums whitespace-nowrap">{brl(r.provisoes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
        </BlocoRecolhivel>
      )}

      {d.porTomador.length > 0 && (
        <BlocoRecolhivel className={BLOCO} titulo="Folha por tomador" resumo={contarItens(d.porTomador.length, "tomador", "tomadores")}>
          <p className="mb-2 text-helper text-fg-muted">
            Quem está alocado em cessão de mão de obra ou trabalho temporário no mês. O tomador retém {RETENCAO_CESSAO}% do INSS sobre o valor da nota; a referência é{" "}
            {RETENCAO_CESSAO}% dos proventos, para comparar com a retenção. A retenção na nota se informa no Lançar.
          </p>
          <TabelaPadrao>
            <table className="w-full min-w-180">
              <thead>
                <tr>
                  <th>Tomador</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Pessoas</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Proventos</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Líquido</th>
                  <th className={COLUNA_PELO_CONTEUDO}>FGTS</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Encargos</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Referência {RETENCAO_CESSAO}%</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Retenção lançada</th>
                </tr>
              </thead>
              <tbody>
                {d.porTomador.map((r) => (
                  <tr key={r.centro}>
                    <td>{r.centro}</td>
                    <td className="tabular-nums">{r.pessoas}</td>
                    <td className="tabular-nums whitespace-nowrap">{brl(r.proventos)}</td>
                    <td className="tabular-nums whitespace-nowrap">{brl(r.liquido)}</td>
                    <td className="tabular-nums whitespace-nowrap">{brl(r.fgts)}</td>
                    <td className="tabular-nums whitespace-nowrap">{brl(r.encargos)}</td>
                    <td className="tabular-nums whitespace-nowrap">{brl(Math.round(r.proventos * RETENCAO_CESSAO) / 100)}</td>
                    <td className="tabular-nums whitespace-nowrap">{brl(d.retidoDe(d.cnpjDoRotulo.get(r.centro)))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
        </BlocoRecolhivel>
      )}

      {d.pedidoDeVt.length > 0 && (
        <BlocoRecolhivel
          className={BLOCO}
          titulo="Vale-transporte do mês"
          resumo={`${contarItens(d.pedidoDeVt.length, "pessoa", "pessoas")} · pedido ${brl(d.pedidoDeVt.reduce((x, l) => x + (l.compra ?? 0), 0))}`}
        >
          <p className="mb-2 text-helper text-fg-muted">
            O pedido é o custo diário × os dias úteis do desconto na folha ({d.diasUteisDoMes} no mês cheio; férias e afastamento tiram dias). O desconto é o que a folha fez (6% do salário,
            limitado ao custo); a diferença é o custo da empresa.
          </p>
          <TabelaPadrao>
            <table className="w-full min-w-160">
              <thead>
                <tr>
                  <th>Colaborador</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Custo diário</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Dias úteis</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Pedido do mês</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Desconto na folha</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Custo da empresa</th>
                </tr>
              </thead>
              <tbody>
                {d.pedidoDeVt.map((l) => (
                  <tr key={l.personId}>
                    <td>{l.nome}</td>
                    <td className="tabular-nums whitespace-nowrap">{l.custoDiario !== null ? brl(l.custoDiario) : <span className="text-fg-muted">sem custo no contrato</span>}</td>
                    <td className="tabular-nums">{l.dias}</td>
                    <td className="tabular-nums whitespace-nowrap">{l.compra !== null ? brl(l.compra) : "—"}</td>
                    <td className="tabular-nums whitespace-nowrap">{l.desconto !== null ? brl(l.desconto) : "—"}</td>
                    <td className="tabular-nums whitespace-nowrap">{l.custoDaEmpresa !== null ? brl(l.custoDaEmpresa) : "—"}</td>
                  </tr>
                ))}
                <tr className="font-semibold">
                  <td>Total</td>
                  <td />
                  <td />
                  <td className="tabular-nums whitespace-nowrap">{brl(d.pedidoDeVt.reduce((x, l) => x + (l.compra ?? 0), 0))}</td>
                  <td className="tabular-nums whitespace-nowrap">{brl(d.pedidoDeVt.reduce((x, l) => x + (l.desconto ?? 0), 0))}</td>
                  <td className="tabular-nums whitespace-nowrap">{brl(d.pedidoDeVt.reduce((x, l) => x + (l.custoDaEmpresa ?? 0), 0))}</td>
                </tr>
              </tbody>
            </table>
          </TabelaPadrao>
        </BlocoRecolhivel>
      )}

      {d.dae && (
        <BlocoRecolhivel className={BLOCO} titulo="DAE do Simples Doméstico" resumo={`${contarItens(d.dosDomesticos.length, "empregado doméstico", "empregados domésticos")} · ${brl(d.dae.total)}`}>
          <p className="mb-2 text-helper text-fg-muted">O DAE sai do eSocial Doméstico com a folha fechada; confira o total da guia com o cálculo.</p>
          <TabelaPadrao>
            <table className="w-full min-w-100">
              <thead>
                <tr>
                  <th>Parcela</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Valor</th>
                </tr>
              </thead>
              <tbody>
                {d.dae.linhas.map((l) => (
                  <tr key={l.rotulo}>
                    <td>{l.rotulo}</td>
                    <td className="tabular-nums whitespace-nowrap">{brl(l.valor)}</td>
                  </tr>
                ))}
                <tr className="font-semibold">
                  <td>Total do DAE</td>
                  <td className="tabular-nums whitespace-nowrap">{brl(d.dae.total)}</td>
                </tr>
              </tbody>
            </table>
          </TabelaPadrao>
        </BlocoRecolhivel>
      )}

      <BlocoRecolhivel
        className={BLOCO}
        titulo="Comparar com a Domínio"
        resumo={d.comparativos.length === 0 ? "Sem valores da Domínio" : `${batem} de ${d.comparativos.length} batem`}
      >
        {podeAgir ? (
          <FormularioDoDp2 acao={importarComparativoAction} rotulo="Comparar" rotuloEnviando="Lendo…" variante="secondary">
            <input type="hidden" name="competenciaId" value={d.comp.id} />
            <CampoForm label="Valores da Domínio" htmlFor="comparar-dominio" dica="Uma linha por pessoa, nesta ordem: CPF; proventos; descontos; líquido; INSS; IRRF; FGTS. Comparar de novo troca os valores da mesma pessoa.">
              <Textarea
                id="comparar-dominio"
                name="texto"
                rows={4}
                placeholder={"CPF; proventos; descontos; líquido; INSS; IRRF; FGTS\n123.456.789-09; 3.243,89; 277,87; 2.966,02; 277,87; 0,00; 259,51"}
              />
            </CampoForm>
          </FormularioDoDp2>
        ) : (
          <p className="text-helper text-fg-muted">{contarItens(d.comparativos.length, "pessoa com valores da Domínio", "pessoas com valores da Domínio")}.</p>
        )}
      </BlocoRecolhivel>
    </div>
  );
}

/**
 * A Apuração da competência, recolhida (CF2, CD3): os totais que saíram da
 * faixa do topo (INSS, IRRF, FGTS e provisões) e, na folha mensal, o que se
 * recolhe no mês, com as retenções e compensações informadas no Lançar.
 */
function Apuracao({ d }: { d: DadosDaFolha }) {
  const a = d.apuracao;
  const t = d.totais;
  const resumo = a ? `INSS ${brl(a.inssARecolher)} · IRRF ${brl(a.irrfARecolher)}` : t ? `INSS ${brl(t.inss)} · IRRF ${brl(t.irrf)}` : "—";
  const linha = (rotulo: React.ReactNode, valor: number, forte = false) => (
    <tr className={forte ? "font-semibold" : ""}>
      <td>{rotulo}</td>
      <td className="tabular-nums whitespace-nowrap">{brl(valor)}</td>
    </tr>
  );
  return (
    <BlocoRecolhivel className={BLOCO} titulo="Apuração" resumo={resumo}>
      <div className="flex flex-col gap-4">
        {t && (
          <TabelaPadrao>
            <table className="w-full min-w-120">
              <thead>
                <tr>
                  <th>Da folha</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Valor</th>
                </tr>
              </thead>
              <tbody>
                {linha("INSS descontado dos trabalhadores", t.inss)}
                {linha("IRRF retido", t.irrf)}
                {linha("FGTS do mês", t.fgts)}
                {linha(
                  <span className="inline-flex items-center gap-1.5">
                    Encargos da empresa <AjudaDoCampo rotulo="Encargos da empresa" texto="INSS patronal, RAT, terceiros e FGTS." />
                  </span>,
                  t.encargos
                )}
                {linha(
                  <span className="inline-flex items-center gap-1.5">
                    Provisões do mês <AjudaDoCampo rotulo="Provisões do mês" texto="Férias, 1/3, 13º e os encargos sobre eles." />
                  </span>,
                  t.provisoes
                )}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
        {d.rescisoesDoMes && (
          <>
            <TabelaPadrao>
              <table className="w-full min-w-120">
                <thead>
                  <tr>
                    <th>
                      <span className="inline-flex items-center gap-1.5">
                        {d.rescisoesDoMes.pessoas.length === 1 ? "Da rescisão do mês" : `Das ${d.rescisoesDoMes.pessoas.length} rescisões do mês`}
                        <AjudaDoCampo rotulo="Rescisões do mês" texto={`${d.rescisoesDoMes.pessoas.join(", ")}. Saem da folha, mas o INSS e o IRRF vão no mesmo DARF: já estão somados no que se recolhe, abaixo.`} />
                      </span>
                    </th>
                    <th className={COLUNA_PELO_CONTEUDO}>Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {linha("INSS descontado (saldo de salário e 13º)", d.rescisoesDoMes.inss)}
                  {linha("IRRF retido", d.rescisoesDoMes.irrf)}
                  {linha("Encargos da empresa, sem o FGTS", d.rescisoesDoMes.encargos)}
                  {linha("FGTS das verbas (guia rescisória, fora da guia do mês)", d.rescisoesDoMes.fgts)}
                </tbody>
              </table>
            </TabelaPadrao>
            {d.rescisoesDoMes.pagasEmOutroMes.length > 0 && d.rescisoesDoMes.irrf > 0 && (
              <Aviso tom="info">Paga em outro mês: {d.rescisoesDoMes.pagasEmOutroMes.join(", ")}. O IRRF é recolhido pelo mês do pagamento; aqui ele está no mês do desligamento.</Aviso>
            )}
          </>
        )}
        {a && (
          <>
            <TabelaPadrao>
              <table className="w-full min-w-130">
                <thead>
                  <tr>
                    <th>O que se recolhe no mês</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {linha("INSS dos segurados", a.segurados)}
                  {linha(
                    <>
                      INSS da empresa (patronal) + RAT
                      {a.fatorMes !== null && <span className="text-fg-muted"> (Simples com anexo IV: fator {String(a.fatorMes).replace(".", ",")}%)</span>}
                    </>,
                    a.patronal + a.rat
                  )}
                  {linha("(−) Salário-família, retenções e compensações de INSS", -a.deducoesUsadas)}
                  {linha("Terceiros (outras entidades)", a.terceiros)}
                  {linha(
                    <span className="inline-flex items-center gap-1.5">
                      INSS a recolher (DCTFWeb) <AjudaDoCampo rotulo="DCTFWeb" texto="A declaração dos débitos previdenciários do mês; o DARF dela recolhe o INSS e o IRRF." />
                    </span>,
                    a.inssARecolher,
                    true
                  )}
                  {linha(
                    <>
                      IRRF a recolher{" "}
                      {a.compensacoesIrrf > 0 && <span className="font-normal text-fg-muted">(retido {brl(a.irrfRetido)} − compensações {brl(a.compensacoesIrrf)})</span>}
                    </>,
                    a.irrfARecolher,
                    true
                  )}
                  {d.cfgDaEmpresa.empresa.cprbAliquota &&
                    linha(
                      <>
                        CPRB a recolher (desoneração){" "}
                        <span className="font-normal text-fg-muted">
                          {a.receitaBruta > 0 ? `(${String(a.cprbAliquotaEfetiva).replace(".", ",")}% de ${brl(a.receitaBruta)})` : "(informe a receita bruta do mês no Lançar)"}
                        </span>
                      </>,
                      a.cprb,
                      true
                    )}
                  {a.pisSobreFolha &&
                    linha(
                      <>
                        PIS sobre a folha a recolher <span className="font-normal text-fg-muted">(1% de {brl(a.basePis)})</span>
                      </>,
                      a.pisARecolher,
                      true
                    )}
                </tbody>
              </table>
            </TabelaPadrao>
            {(a.saldoCp > 0 || a.saldoIrrf > 0 || a.saldoPis > 0) && (
              <Aviso tom="info">
                Sobrou crédito para o mês seguinte ou restituição:
                {a.saldoCp > 0 && ` INSS ${brl(a.saldoCp)}.`}
                {a.saldoIrrf > 0 && ` IRRF ${brl(a.saldoIrrf)}.`}
                {a.saldoPis > 0 && ` PIS ${brl(a.saldoPis)}.`}
              </Aviso>
            )}
            <BlocoRecolhivel titulo="Memória da apuração" resumo={contarItens(a.memoria.length, "linha", "linhas")} className="bg-surface-2">
              <ul className="space-y-0.5 text-helper text-fg-muted">
                {a.memoria.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            </BlocoRecolhivel>
            {d.informacoes.length > 0 && (
              <TabelaPadrao>
                <table className="w-full min-w-140">
                  <thead>
                    <tr>
                      <th>Retenções e compensações informadas</th>
                      <th>Origem</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.informacoes.map((i) => (
                      <tr key={i.id}>
                        <td>{ehTipoDeInformacao(i.tipo) ? TIPOS_DE_INFORMACAO[i.tipo].curto : i.tipo}</td>
                        <td className="tabular-nums">{i.referencia ?? "—"}</td>
                        <td className="tabular-nums whitespace-nowrap">{brl(n(i.valor))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TabelaPadrao>
            )}
            {d.centralizadora && (
              <Aviso tom="info">Esta empresa é centralizada em {nomeExibicao(d.centralizadora)}: a DCTFWeb do CNPJ raiz sai consolidada lá, com esta apuração somada.</Aviso>
            )}
            {d.centralizadas.length > 0 && d.consolidado && (
              <TabelaPadrao>
                <table className="w-full min-w-160">
                  <thead>
                    <tr>
                      <th>Apuração centralizada (CNPJ raiz)</th>
                      <th className={COLUNA_PELO_CONTEUDO}>INSS e CPRB</th>
                      <th className={COLUNA_PELO_CONTEUDO}>IRRF</th>
                      <th className={COLUNA_PELO_CONTEUDO}>FGTS</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Esta empresa</td>
                      <td className="tabular-nums whitespace-nowrap">{brl(a.inssARecolher + a.cprb)}</td>
                      <td className="tabular-nums whitespace-nowrap">{brl(a.irrfARecolher)}</td>
                      <td className="tabular-nums whitespace-nowrap">{brl(d.calculos.reduce((s, c) => s + n(c.fgts), 0))}</td>
                    </tr>
                    {d.centralizadas.map((c) => (
                      <tr key={c.companyId}>
                        <td>
                          {c.nome}
                          {c.situacao !== "CALCULADA" && c.situacao !== "FECHADA" && (
                            <Selo tom="atencao" className="ml-2">
                              {c.situacao ? "Não calculada" : "Sem competência"}
                            </Selo>
                          )}
                        </td>
                        <td className="tabular-nums whitespace-nowrap">{brl(c.inssARecolher + c.cprb)}</td>
                        <td className="tabular-nums whitespace-nowrap">{brl(c.irrfARecolher)}</td>
                        <td className="tabular-nums whitespace-nowrap">{brl(c.fgts)}</td>
                      </tr>
                    ))}
                    <tr className="font-semibold">
                      <td>Total do CNPJ raiz</td>
                      <td className="tabular-nums whitespace-nowrap">{brl(d.consolidado.inss)}</td>
                      <td className="tabular-nums whitespace-nowrap">{brl(d.consolidado.irrf)}</td>
                      <td className="tabular-nums whitespace-nowrap">{brl(d.consolidado.fgts)}</td>
                    </tr>
                  </tbody>
                </table>
              </TabelaPadrao>
            )}
          </>
        )}
      </div>
    </BlocoRecolhivel>
  );
}

/** Os totalizadores do eSocial (funcionalidade-755) contra o cálculo, recolhidos com quantos diferem. */
function Totalizadores({ d, podeAgir }: { d: DadosDaFolha; podeAgir: boolean }) {
  const c = d.conferenciaEsocial;
  const resumo = c ? (c.divergentes ? `${contarItens(c.divergentes, "pessoa com diferença", "pessoas com diferença")}` : "O cálculo bate com o eSocial") : "Sem totalizadores";
  return (
    <BlocoRecolhivel className={BLOCO} titulo="Comparar com o eSocial" resumo={resumo}>
      <div className="flex flex-col gap-4">
        {podeAgir && (
          <FormularioDoDp2 acao={importarTotalizadoresAction} rotulo="Importar totalizadores" rotuloEnviando="Lendo…" variante="secondary">
            <input type="hidden" name="competenciaId" value={d.comp.id} />
            <CampoForm
              label="XML de retorno ou .zip do eSocial"
              htmlFor="arquivo-totalizadores"
              dica="Os totalizadores (S-5001 INSS, S-5002 IRRF, S-5003 FGTS, S-5011 e S-5013 da empresa) chegam sozinhos quando o Connect consulta o lote enviado pelo Assinador. Os do portal (eSocial Download) ou de outro sistema se importam aqui; importar de novo troca os do mesmo tipo e CPF."
            >
              <input id="arquivo-totalizadores" name="arquivo" type="file" multiple accept=".xml,.zip" required className="text-helper" />
            </CampoForm>
          </FormularioDoDp2>
        )}
        {c && (
          <>
            <TabelaPadrao>
              <table className="w-full min-w-190">
                <thead>
                  <tr>
                    <th>Colaborador</th>
                    <th className={COLUNA_PELO_CONTEUDO}>INSS (S-5001)</th>
                    <th className={COLUNA_PELO_CONTEUDO}>IRRF (S-5002)</th>
                    <th className={COLUNA_PELO_CONTEUDO}>FGTS (S-5003)</th>
                    <th>Conferência</th>
                  </tr>
                </thead>
                <tbody>
                  {c.linhas.map((l) => (
                    <tr key={l.cpf ?? l.personId ?? l.nome}>
                      <td>
                        {l.nome}
                        {l.cpf && <span className="block text-helper text-fg-muted">{formatCpf(l.cpf)}</span>}
                      </td>
                      <td className="tabular-nums">
                        <CelulaDoTotalizador d={l.inss} />
                      </td>
                      <td className="tabular-nums">
                        <CelulaDoTotalizador d={l.irrf} />
                      </td>
                      <td className="tabular-nums">
                        <CelulaDoTotalizador d={l.fgts} />
                      </td>
                      <td>
                        {l.diverge ? (
                          <Selo tom="perigo">Difere do eSocial</Selo>
                        ) : l.inss.esocial === null && l.irrf.esocial === null && l.fgts.esocial === null ? (
                          <span className="text-fg-muted">Sem totalizador</span>
                        ) : (
                          <span className="text-fg-muted">Bate</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  <tr className="font-semibold">
                    <td>Empresa (S-5011 e S-5013)</td>
                    <td className="tabular-nums">
                      <CelulaDoTotalizador d={c.total.inss} />
                    </td>
                    <td className="tabular-nums">
                      <CelulaDoTotalizador d={c.total.irrf} />
                    </td>
                    <td className="tabular-nums">
                      <CelulaDoTotalizador d={c.total.fgts} />
                    </td>
                    <td />
                  </tr>
                </tbody>
              </table>
            </TabelaPadrao>
            <p className="text-helper text-fg-muted">Em cada célula: o valor do cálculo, o do eSocial e a diferença (cálculo − eSocial). INSS é o descontado do trabalhador; no total, o do S-5011.</p>
          </>
        )}
      </div>
    </BlocoRecolhivel>
  );
}

/** Cálculo, eSocial e a diferença numa célula (funcionalidade-755). */
function CelulaDoTotalizador({ d }: { d: Diferenca }) {
  if (d.esocial === null) return <span className="text-fg-muted">{brl(d.calculo)} · —</span>;
  const difere = d.diferenca !== null && Math.abs(d.diferenca) > 0.01;
  return (
    <span className="whitespace-nowrap">
      {brl(d.calculo)} · {brl(d.esocial)}
      {difere && (
        <span className="block font-medium text-danger">
          {d.diferenca! > 0 ? "+" : ""}
          {brl(d.diferenca)}
        </span>
      )}
    </span>
  );
}
