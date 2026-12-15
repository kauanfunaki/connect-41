// "Simular custo" do "Mais ações" de DP › Colaboradores (09/12/2026, MEL-1280,
// escolha I1 da página de opções do DP): a ferramenta saiu da pilha de seções e
// abre numa janela (`?simular=1`). O mês cheio pelo motor do DP, com a
// convenção, os encargos e as tabelas desta empresa. Nada é gravado.
//
// Benefícios (15/12/2026, MEL-1349): VA, VR, plano de saúde e vale-transporte,
// cada um numa caixa de marcar com o valor do mês, somados ao custo da empresa
// (`lib/dp2/beneficiosDaSimulacao`); o VT desconta até 6% do empregado.

import { ModalDoDp2 } from "@/components/dp2/ModalDoDp2";
import { FormularioDeFiltro } from "@/components/shared/NavegacaoSemRecarregar";
import { TabelaPadrao, COLUNA_PELO_CONTEUDO } from "@/components/shared/ListaResponsiva";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { Select } from "@/components/ui/Select";
import { simularCusto } from "@/lib/dp2/simuladorServidor";
import { vinculoDoMotor } from "@/lib/dp2/servidor";
import { lerNumero } from "@/lib/dp2/entrada";
import { brl } from "@/lib/dp2/tela";
import { hojeIso } from "@/lib/datas/calendario";
import type { CustoSimulado } from "@/lib/dp2/utilitarios";
import { salarioMensalCheio, type Insalubridade, type VinculoDoMotor } from "@/lib/dp2/mensal";
import { custoComBeneficios, lerBeneficio, ROTULO_DO_BENEFICIO, type BeneficiosDaSimulacao, type ChaveDoBeneficio } from "@/lib/dp2/beneficiosDaSimulacao";
import { BeneficioDaSimulacao } from "@/components/dp2/BeneficioDaSimulacao";
import { ENDERECO, hrefDaTela, type ParametrosDaTela, type PessoaDoDp, type TelaDaEmpresa } from "./comum";
import { CampoComMascara } from "@/components/dp2/CampoComMascara";

type Coluna = { titulo: string; custo: CustoSimulado; salarioBasico: number };
type Linha = { chave: string; nome: string; valor: (c: Coluna) => number; destaque?: boolean };

/** As linhas da tabela: as do motor e, com benefício marcado, as dele, com o líquido e o custo já somados. */
function linhasDaTabela(beneficios: BeneficiosDaSimulacao): Linha[] {
  const com = (c: Coluna) => custoComBeneficios(c.custo, beneficios, c.salarioBasico);
  const motor = (chave: keyof CustoSimulado, nome: string): Linha => ({ chave, nome, valor: (c) => c.custo[chave] });
  const linhaDoBeneficio = (chave: ChaveDoBeneficio): Linha[] =>
    beneficios[chave] !== undefined ? [{ chave, nome: ROTULO_DO_BENEFICIO[chave], valor: (c) => com(c).daEmpresa.find((b) => b.chave === chave)?.valor ?? 0 }] : [];
  return [
    motor("bruto", "Salário bruto"),
    motor("inss", "INSS do empregado"),
    motor("irrf", "IRRF"),
    ...(beneficios.vt !== undefined ? [{ chave: "descontoDoVt", nome: "Vale-transporte do empregado (até 6%)", valor: (c: Coluna) => com(c).descontoDoVt }] : []),
    { chave: "liquido", nome: "Líquido", valor: (c) => com(c).liquido },
    motor("fgts", "FGTS"),
    motor("encargos", "Encargos da empresa (com o FGTS)"),
    motor("provisoes", "Provisões de férias e 13º"),
    ...linhaDoBeneficio("va"),
    ...linhaDoBeneficio("vr"),
    ...linhaDoBeneficio("plano"),
    ...linhaDoBeneficio("vt"),
    { chave: "custoMensal", nome: "Custo do mês para a empresa", valor: (c) => com(c).custoMensal, destaque: true },
    { chave: "custoAnual", nome: "Custo em 12 meses", valor: (c) => com(c).custoAnual, destaque: true },
  ];
}

export async function SimularCusto({ tela, pessoas, params }: { tela: TelaDaEmpresa; pessoas: PessoaDoDp[]; params: ParametrosDaTela }) {
  const hoje = hojeIso();
  const simulacao = await (async () => {
    const salario = params.simSalario ? lerNumero(params.simSalario) : null;
    if (salario === null) return null;
    if (salario <= 0) return { erro: "Informe o salário da simulação." };
    const beneficios: BeneficiosDaSimulacao = {};
    for (const [chave, bruto] of [["va", params.simVa], ["vr", params.simVr], ["plano", params.simPlano], ["vt", params.simVt]] as const) {
      const lido = lerBeneficio(bruto, lerNumero);
      if (!lido.ok) return { erro: `Informe o valor por mês de ${ROTULO_DO_BENEFICIO[chave].toLowerCase()}, ou desmarque.` };
      if (lido.valor !== undefined) beneficios[chave] = lido.valor;
    }
    const atual = params.simPessoa ? pessoas.find((p) => p.id === params.simPessoa && p.dp2Vinculo) : null;
    const pedidos = [];
    if (atual?.dp2Vinculo) {
      // Aumento: o contrato de hoje e o mesmo contrato com o salário novo.
      const vm = vinculoDoMotor(atual.dp2Vinculo);
      pedidos.push({ ...vm, categoria: vm.categoria ?? "101" });
      pedidos.push({ ...vm, categoria: vm.categoria ?? "101", salarioBase: salario });
    } else {
      pedidos.push({
        salarioBase: salario,
        tipoSalario: params.simTipo === "HORISTA" ? ("HORISTA" as const) : ("MENSAL" as const),
        horasMensais: Math.max(1, Math.min(300, Number(params.simHoras) || 220)),
        dependentesIrrf: Math.max(0, Number(params.simDep) || 0),
        filhosSalarioFamilia: Math.max(0, Number(params.simFilhos) || 0),
        insalubridade: (["NENHUM", "MINIMO", "MEDIO", "MAXIMO"].includes(params.simInsal ?? "") ? params.simInsal! : "NENHUM") as Insalubridade,
        periculosidade: false,
        valeTransporte: false,
        categoria: "101",
      });
    }
    const r = await simularCusto(tela.tenantId, tela.empresa.id, Number(hoje.slice(0, 4)), Number(hoje.slice(5, 7)), pedidos);
    if (!r.ok) return { erro: r.erro };
    // A base dos 6% do vale-transporte: o salário do mês sem adicionais. Os
    // pedidos de admissão têm só os campos do mensalista e do horista, que é o
    // que `salarioMensalCheio` lê para eles.
    const basico = pedidos.map((p) => salarioMensalCheio(p as VinculoDoMotor));
    const colunas: Coluna[] = atual
      ? [
          { titulo: `${atual.name} hoje`, custo: r.custos[0], salarioBasico: basico[0] },
          { titulo: "Com o aumento", custo: r.custos[1], salarioBasico: basico[1] },
        ]
      : [{ titulo: "Admissão", custo: r.custos[0], salarioBasico: basico[0] }];
    return { colunas, linhas: linhasDaTabela(beneficios), alertas: [...new Set(r.alertas.flat())] };
  })();

  return (
    <ModalDoDp2
      titulo="Simular o custo de uma admissão ou de um aumento"
      apoio="O que a pessoa recebe e o que a empresa paga no mês cheio, com o FGTS, as provisões de férias e 13º e os benefícios marcados. Nada é gravado."
      fecharHref={hrefDaTela(
        { empresa: params.empresa, aba: params.aba },
        {}
      )}
    >
      <FormularioDeFiltro action={ENDERECO} className="grid items-end gap-4 sm:grid-cols-2">
        <input type="hidden" name="simular" value="1" />
        {params.empresa && <input type="hidden" name="empresa" value={params.empresa} />}
        {params.aba && <input type="hidden" name="aba" value={params.aba} />}
        <CampoForm label="Aumento de" htmlFor="simPessoa" dica="Em branco, simula uma admissão. Com um colaborador, compara o contrato de hoje com o salário novo." className="sm:col-span-2">
          <Select id="simPessoa" name="simPessoa" defaultValue={params.simPessoa ?? ""}>
            <option value="">Admissão (pessoa nova)</option>
            {pessoas
              .filter((p) => p.dp2Vinculo && !p.dismissalDate)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </Select>
        </CampoForm>
        <CampoForm label="Salário" htmlFor="simSalario" required dica="No horista, o valor da hora.">
          <CampoComMascara id="simSalario" name="simSalario" mascara="dinheiro" defaultValue={params.simSalario ?? ""} required />
        </CampoForm>
        <CampoForm label="Tipo" htmlFor="simTipo">
          <Select id="simTipo" name="simTipo" defaultValue={params.simTipo ?? "MENSAL"}>
            <option value="MENSAL">Mensalista</option>
            <option value="HORISTA">Horista</option>
          </Select>
        </CampoForm>
        <CampoForm label="Horas por mês" htmlFor="simHoras">
          <CampoComMascara id="simHoras" name="simHoras" mascara="inteiro" maxDigitos={3} defaultValue={params.simHoras ?? "220"} />
        </CampoForm>
        <CampoForm label="Insalubridade" htmlFor="simInsal">
          <Select id="simInsal" name="simInsal" defaultValue={params.simInsal ?? "NENHUM"}>
            <option value="NENHUM">Não tem</option>
            <option value="MINIMO">Grau mínimo (10%)</option>
            <option value="MEDIO">Grau médio (20%)</option>
            <option value="MAXIMO">Grau máximo (40%)</option>
          </Select>
        </CampoForm>
        <CampoForm label="Dependentes no IRRF" htmlFor="simDep">
          <CampoComMascara id="simDep" name="simDep" mascara="inteiro" maxDigitos={2} defaultValue={params.simDep ?? "0"} />
        </CampoForm>
        <CampoForm label="Filhos (salário-família)" htmlFor="simFilhos">
          <CampoComMascara id="simFilhos" name="simFilhos" mascara="inteiro" maxDigitos={2} defaultValue={params.simFilhos ?? "0"} />
        </CampoForm>
        <fieldset className="grid items-start gap-4 sm:col-span-2 sm:grid-cols-2">
          <legend className="mb-2 text-label font-medium text-fg">Benefícios no custo</legend>
          <BeneficioDaSimulacao id="simVa" name="simVa" rotulo="Vale-alimentação" valorInicial={params.simVa} />
          <BeneficioDaSimulacao id="simVr" name="simVr" rotulo="Vale-refeição" valorInicial={params.simVr} />
          <BeneficioDaSimulacao id="simPlano" name="simPlano" rotulo="Plano de saúde" apoio="O que a empresa paga por mês." valorInicial={params.simPlano} />
          <BeneficioDaSimulacao id="simVt" name="simVt" rotulo="Vale-transporte" apoio="O custo das passagens no mês; o empregado paga até 6% do salário." valorInicial={params.simVt} />
        </fieldset>
        <div className="sm:col-span-2">
          <Button type="submit">Simular</Button>
        </div>
      </FormularioDeFiltro>
      {simulacao?.erro && (
        <Aviso tom="perigo" className="mt-4">
          {simulacao.erro}
        </Aviso>
      )}
      {simulacao?.colunas && (
        <>
          <TabelaPadrao className="mt-4">
            <table className="w-full">
              <thead>
                <tr>
                  <th>{`${hoje.slice(5, 7)}/${hoje.slice(0, 4)}`}</th>
                  {simulacao.colunas.map((c) => (
                    <th key={c.titulo} className={`${COLUNA_PELO_CONTEUDO} text-right`}>
                      {c.titulo}
                    </th>
                  ))}
                  {simulacao.colunas.length === 2 && <th className={`${COLUNA_PELO_CONTEUDO} text-right`}>Diferença</th>}
                </tr>
              </thead>
              <tbody>
                {simulacao.linhas!.map((l) => (
                  <tr key={l.chave} className={l.destaque ? "font-semibold" : ""}>
                    <td>{l.nome}</td>
                    {simulacao.colunas!.map((c) => (
                      <td key={c.titulo} className={`${COLUNA_PELO_CONTEUDO} text-right tabular-nums`}>
                        {brl(l.valor(c))}
                      </td>
                    ))}
                    {simulacao.colunas!.length === 2 && (
                      <td className={`${COLUNA_PELO_CONTEUDO} text-right tabular-nums`}>{brl(Math.round((l.valor(simulacao.colunas![1]) - l.valor(simulacao.colunas![0])) * 100) / 100)}</td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
          {simulacao.alertas!.length > 0 && <p className="mt-2 text-helper text-fg-muted">{simulacao.alertas!.join(" ")}</p>}
        </>
      )}
    </ModalDoDp2>
  );
}
