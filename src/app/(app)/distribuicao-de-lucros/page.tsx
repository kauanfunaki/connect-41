import { Download, FileText, HandCoins, Landmark, TriangleAlert } from "lucide-react";
import { PageContainer } from "@/components/shared/PageContainer";
import { FormularioDeFiltro } from "@/components/shared/NavegacaoSemRecarregar";
import { CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { ListaComTitulo } from "@/components/shared/ListaComTitulo";
import { EscolhaAEmpresa, FiltroDaEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Selo } from "@/components/ui/Selo";
import { Aviso } from "@/components/ui/Aviso";
import { EnviarInforme, ExcluirPagamento, LimiteDoAno, NovoPagamento, ParametrosDaRetencao } from "@/components/contabil/onda2/Lucros";
import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import { escolherEmpresaDaTela } from "@/lib/empresas/ultimaEmpresa";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { formatarCompetencia, formatarNumero, formatarReaisDeCentavos } from "@/lib/format";
import { saoPauloParts } from "@/lib/agenda";
import { avisoDoLimiteIsento, BASES_DO_LIMITE, informeDoSocio, MODULO_LUCROS, resumoPorMesESocio } from "@/lib/contabil/lucros/regras";
import { limiteDoAno, pagamentosDoAno, parametrosDaRetencao, sociosDaEmpresa } from "@/lib/contabil/lucros/servidor";
import { enviarInforme, excluirPagamento, registrarPagamento, salvarLimite, salvarParametros } from "./actions";

export const dynamic = "force-dynamic";

const reaisNoCampo = (centavos: number) => formatarNumero(centavos / 100, 2);

/**
 * Distribuição de lucros (18/12/2026, FUN-1470): os pagamentos por sócio e
 * mês, a retenção da Lei 15.270/2025, o aviso do limite isento e o informe
 * anual. Receita 4 (faixa de totais) no topo e 1 (lista) nas tabelas.
 */
export default async function DistribuicaoDeLucrosPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo(MODULO_LUCROS);
  const params = await searchParams;
  const empresas = await empresasDoSeletor(ctx.tenantId!);
  const { escolha, empresa, foco } = await escolherEmpresaDaTela(ctx, params.empresa, empresas, { comFoco: true });

  if (!empresa) {
    return (
      <PageContainer>
        <PageHeader title="Distribuição de lucros" />
        {empresas.length === 0 ? (
          <EmptyState title="Nenhuma empresa ativa" icon={<HandCoins />} />
        ) : (
          <>
            <FiltroDaEmpresa foco={foco} />
            <EscolhaAEmpresa escolha={escolha} porQue="Os sócios e os pagamentos são de uma empresa por vez." />
          </>
        )}
      </PageContainer>
    );
  }

  const hoje = saoPauloParts(new Date());
  const pedido = Number(params.ano);
  const ano = Number.isInteger(pedido) && pedido >= 2000 && pedido <= 2100 ? pedido : hoje.year;
  const tenantId = ctx.tenantId!;
  const [pagamentos, parametros, limite, socios, podeAgir, podeGerir, podeExportar] = await Promise.all([
    pagamentosDoAno(tenantId, empresa.id, ano),
    parametrosDaRetencao(tenantId),
    limiteDoAno(tenantId, empresa.id, ano),
    sociosDaEmpresa(tenantId, empresa.id, ano),
    podeNoModulo(ctx, MODULO_LUCROS, "agir"),
    podeNoModulo(ctx, MODULO_LUCROS, "gerir"),
    podeNoModulo(ctx, MODULO_LUCROS, "exportar"),
  ]);
  const resumo = resumoPorMesESocio(pagamentos, parametros);
  const aviso = avisoDoLimiteIsento(pagamentos, ano, limite);
  const totalIrrf = resumo.reduce((s, r) => s + r.irrfCentavos, 0);
  const totalPago = pagamentos.reduce((s, p) => s + p.valorCentavos, 0);
  const acima = resumo.filter((r) => r.passouDoLimite).length;
  const sociosDoAno = [...new Map(pagamentos.map((p) => [p.socioChave, p])).values()];
  const mesPadrao = ano === hoje.year ? hoje.dateKey.slice(0, 7) : `${ano}-12`;
  const anos = Array.from({ length: 6 }, (_, i) => hoje.year + 1 - i);

  return (
    <PageContainer>
      <PageHeader
        title="Distribuição de lucros"
        meta={empresa.nome}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {podeGerir && (
              <ParametrosDaRetencao limite={reaisNoCampo(parametros.limiteMensalCentavos)} aliquota={formatarNumero(parametros.aliquota, 2)} action={salvarParametros} />
            )}
            {podeAgir && <NovoPagamento companyId={empresa.id} socios={socios.map((s) => ({ id: s.id, nome: s.name }))} mesPadrao={mesPadrao} action={registrarPagamento} />}
          </div>
        }
      />
      <FiltroDaEmpresa foco={foco}>
        <FormularioDeFiltro action="/distribuicao-de-lucros" className="flex items-center gap-2">
          <input type="hidden" name="empresa" value={empresa.id} />
          <Select name="ano" defaultValue={String(ano)} compact aria-label="Ano" className="w-28">
            {anos.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </Select>
          <Button type="submit" variant="secondary" size="sm">
            Aplicar
          </Button>
        </FormularioDeFiltro>
        {podeAgir && (
          <LimiteDoAno
            companyId={empresa.id}
            ano={ano}
            action={salvarLimite}
            atual={limite ? { valor: reaisNoCampo(limite.valorCentavos), base: limite.base, observacao: limite.observacao } : null}
          />
        )}
      </FiltroDaEmpresa>

      {socios.length === 0 && (
        <Aviso tom="atencao" className="mb-4">
          A empresa não tem sócios no quadro societário. Cadastre os sócios na ficha da empresa para registrar os pagamentos.
        </Aviso>
      )}
      {aviso && (
        <Aviso tom={aviso.excedeu ? "atencao" : "info"} icone={aviso.excedeu ? <TriangleAlert /> : undefined} className="mb-4">
          {aviso.excedeu ? <strong>Passou do limite isento informado. </strong> : null}
          Distribuído em {ano}: {formatarReaisDeCentavos(aviso.distribuidoCentavos)}; limite ({BASES_DO_LIMITE[aviso.base as keyof typeof BASES_DO_LIMITE] ?? aviso.base}):{" "}
          {formatarReaisDeCentavos(aviso.limiteCentavos)}. O aviso é informativo: confira a base antes de reclassificar.
        </Aviso>
      )}

      <FaixaDeTotais
        className="mb-4"
        itens={[
          { rotulo: `Distribuído em ${ano}`, valor: formatarReaisDeCentavos(totalPago), icone: <HandCoins />, detalhe: `${pagamentos.length} pagamento(s)` },
          { rotulo: "IRRF retido no ano", valor: formatarReaisDeCentavos(totalIrrf), icone: <Landmark /> },
          {
            rotulo: "Meses acima do limite",
            valor: String(acima),
            icone: <TriangleAlert />,
            tom: acima > 0 ? "text-warning-fg" : undefined,
            detalhe: `Acima de ${formatarReaisDeCentavos(parametros.limiteMensalCentavos)} por sócio`,
          },
        ]}
      />

      <div className="flex flex-col gap-4">
        <ListaComTitulo
          titulo="Por mês e sócio"
          contagem={resumo.length}
          dica={`Acima de ${formatarReaisDeCentavos(parametros.limiteMensalCentavos)} pagos no mês ao mesmo sócio pessoa física, retém ${formatarNumero(parametros.aliquota, 2)}% sobre o total do mês (Lei 15.270/2025, a partir de janeiro de 2026).`}
        >
          {resumo.length === 0 ? (
            <EmptyState icon={<HandCoins />} title={`Nenhum pagamento em ${ano}`} />
          ) : (
            <TabelaPadrao className="rounded-t-none border-0">
              <table className="w-full">
                <thead>
                  <tr>
                    <th className={COLUNA_PELO_CONTEUDO}>Mês</th>
                    <th>Sócio</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Pago no mês</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Limite</th>
                    <th className={COLUNA_PELO_CONTEUDO}>IRRF</th>
                  </tr>
                </thead>
                <tbody>
                  {resumo.map((r) => (
                    <tr key={`${r.competencia}|${r.socioChave}`}>
                      <td className={COLUNA_PELO_CONTEUDO}>{formatarCompetencia(r.competencia)}</td>
                      <td>
                        <TextoDaCelula linhas={2}>{r.socioNome}</TextoDaCelula>
                      </td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>
                        {formatarReaisDeCentavos(r.totalCentavos)}
                        {r.baseCentavos !== r.totalCentavos && <span className="block text-helper text-fg-muted">na regra: {formatarReaisDeCentavos(r.baseCentavos)}</span>}
                      </td>
                      <td className={COLUNA_PELO_CONTEUDO}>
                        {r.pessoaJuridica ? <Selo tom="neutro">Sócio PJ</Selo> : r.passouDoLimite ? <Selo tom="atencao">Passou</Selo> : <Selo tom="sucesso">Dentro</Selo>}
                      </td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{r.irrfCentavos > 0 ? formatarReaisDeCentavos(r.irrfCentavos) : <span className="text-fg-muted">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
        </ListaComTitulo>

        <ListaComTitulo titulo={`Informes de ${ano}`} contagem={sociosDoAno.length} dica="O informe anual de cada sócio que recebeu lucros no ano, em PDF.">
          {sociosDoAno.length === 0 ? (
            <EmptyState icon={<FileText />} title="Nenhum sócio recebeu lucros no ano" />
          ) : (
            <TabelaPadrao className="rounded-t-none border-0">
              <table className="w-full">
                <thead>
                  <tr>
                    <th>Sócio</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Total do ano</th>
                    <th className={COLUNA_PELO_CONTEUDO}>IRRF do ano</th>
                    <CabecalhoDeAcoes />
                  </tr>
                </thead>
                <tbody>
                  {sociosDoAno.map((s) => {
                    const { total } = informeDoSocio(resumo, s.socioChave, ano);
                    const href = `/api/distribuicao-de-lucros/informe?empresa=${empresa.id}&ano=${ano}&socio=${encodeURIComponent(s.socioChave)}`;
                    return (
                      <tr key={s.socioChave}>
                        <td>
                          <TextoDaCelula linhas={2}>{s.socioNome}</TextoDaCelula>
                        </td>
                        <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{formatarReaisDeCentavos(total.valorCentavos)}</td>
                        <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{formatarReaisDeCentavos(total.irrfCentavos)}</td>
                        <td className={COLUNA_PELO_CONTEUDO}>
                          <div className="flex items-center justify-end gap-2">
                            {podeExportar && (
                              <Button href={href} variant="secondary" size="sm" nativo download>
                                <Download size={14} aria-hidden /> PDF
                              </Button>
                            )}
                            {podeAgir && <EnviarInforme socio={s.socioNome} ano={ano} action={enviarInforme.bind(null, empresa.id, ano, s.socioChave)} />}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
        </ListaComTitulo>

        <ListaComTitulo titulo="Pagamentos" contagem={pagamentos.length}>
          {pagamentos.length === 0 ? (
            <EmptyState icon={<HandCoins />} title={`Nenhum pagamento em ${ano}`} description={podeAgir ? "Clique em “Registrar pagamento”." : undefined} />
          ) : (
            <TabelaPadrao className="rounded-t-none border-0">
              <table className="w-full">
                <thead>
                  <tr>
                    <th className={COLUNA_PELO_CONTEUDO}>Mês</th>
                    <th>Sócio</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Pago em</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Valor</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Retenção</th>
                    <CabecalhoDeAcoes />
                  </tr>
                </thead>
                <tbody>
                  {pagamentos.map((p) => (
                    <tr key={p.id}>
                      <td className={COLUNA_PELO_CONTEUDO}>{formatarCompetencia(p.competencia)}</td>
                      <td>
                        <TextoDaCelula linhas={2}>{p.socioNome}</TextoDaCelula>
                        {p.observacao && <span className="block text-helper text-fg-muted">{p.observacao}</span>}
                      </td>
                      <td className={COLUNA_PELO_CONTEUDO}>{p.dataPagamento ? p.dataPagamento.split("-").reverse().join("/") : <span className="text-fg-muted">—</span>}</td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{formatarReaisDeCentavos(p.valorCentavos)}</td>
                      <td className={COLUNA_PELO_CONTEUDO}>{p.foraDaRetencao ? <Selo tom="neutro">Transição (até 2025)</Selo> : <Selo tom="marca">Na regra</Selo>}</td>
                      <td className={COLUNA_PELO_CONTEUDO}>{podeAgir && <ExcluirPagamento action={excluirPagamento.bind(null, p.id, empresa.id)} />}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
        </ListaComTitulo>
      </div>
    </PageContainer>
  );
}
