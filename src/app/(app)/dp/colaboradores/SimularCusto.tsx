// "Simular custo" do "Mais ações" de DP › Colaboradores (09/12/2026, MEL-1280,
// escolha I1 da página de opções do DP): a ferramenta saiu da pilha de seções e
// abre numa janela (`?simular=1`). O mês cheio pelo motor do DP, com a
// convenção, os encargos e as tabelas desta empresa. Nada é gravado.

import { ModalDoDp2 } from "@/components/dp2/ModalDoDp2";
import { FormularioDeFiltro } from "@/components/shared/NavegacaoSemRecarregar";
import { TabelaPadrao, COLUNA_PELO_CONTEUDO } from "@/components/shared/ListaResponsiva";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { simularCusto } from "@/lib/dp2/simuladorServidor";
import { vinculoDoMotor } from "@/lib/dp2/servidor";
import { lerNumero } from "@/lib/dp2/entrada";
import { brl } from "@/lib/dp2/tela";
import { hojeIso } from "@/lib/datas/calendario";
import type { CustoSimulado } from "@/lib/dp2/utilitarios";
import type { Insalubridade } from "@/lib/dp2/mensal";
import { ENDERECO, hrefDaTela, type ParametrosDaTela, type PessoaDoDp, type TelaDaEmpresa } from "./comum";

const LINHAS: [keyof CustoSimulado, string][] = [
  ["bruto", "Salário bruto"],
  ["inss", "INSS do empregado"],
  ["irrf", "IRRF"],
  ["liquido", "Líquido"],
  ["fgts", "FGTS"],
  ["encargos", "Encargos da empresa (com o FGTS)"],
  ["provisoes", "Provisões de férias e 13º"],
  ["custoMensal", "Custo do mês para a empresa"],
  ["custoAnual", "Custo em 12 meses"],
];

export async function SimularCusto({ tela, pessoas, params }: { tela: TelaDaEmpresa; pessoas: PessoaDoDp[]; params: ParametrosDaTela }) {
  const hoje = hojeIso();
  const simulacao = await (async () => {
    const salario = params.simSalario ? lerNumero(params.simSalario) : null;
    if (salario === null) return null;
    if (salario <= 0) return { erro: "Informe o salário da simulação." };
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
    const colunas = atual ? [{ titulo: `${atual.name} hoje`, custo: r.custos[0] }, { titulo: "Com o aumento", custo: r.custos[1] }] : [{ titulo: "Admissão", custo: r.custos[0] }];
    return { colunas, alertas: [...new Set(r.alertas.flat())] };
  })();

  return (
    <ModalDoDp2
      titulo="Simular o custo de uma admissão ou de um aumento"
      apoio="O que a pessoa recebe e o que a empresa paga no mês cheio, com o FGTS e as provisões de férias e 13º. Nada é gravado."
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
          <Input id="simSalario" name="simSalario" inputMode="decimal" prefix="R$" defaultValue={params.simSalario ?? ""} required />
        </CampoForm>
        <CampoForm label="Tipo" htmlFor="simTipo">
          <Select id="simTipo" name="simTipo" defaultValue={params.simTipo ?? "MENSAL"}>
            <option value="MENSAL">Mensalista</option>
            <option value="HORISTA">Horista</option>
          </Select>
        </CampoForm>
        <CampoForm label="Horas por mês" htmlFor="simHoras">
          <Input id="simHoras" name="simHoras" inputMode="numeric" defaultValue={params.simHoras ?? "220"} />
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
          <Input id="simDep" name="simDep" inputMode="numeric" defaultValue={params.simDep ?? "0"} />
        </CampoForm>
        <CampoForm label="Filhos (salário-família)" htmlFor="simFilhos">
          <Input id="simFilhos" name="simFilhos" inputMode="numeric" defaultValue={params.simFilhos ?? "0"} />
        </CampoForm>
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
                {LINHAS.map(([chave, nome]) => (
                  <tr key={chave} className={chave === "custoMensal" || chave === "custoAnual" ? "font-semibold" : ""}>
                    <td>{nome}</td>
                    {simulacao.colunas!.map((c) => (
                      <td key={c.titulo} className={`${COLUNA_PELO_CONTEUDO} text-right tabular-nums`}>
                        {brl(c.custo[chave])}
                      </td>
                    ))}
                    {simulacao.colunas!.length === 2 && (
                      <td className={`${COLUNA_PELO_CONTEUDO} text-right tabular-nums`}>{brl(Math.round((simulacao.colunas![1].custo[chave] - simulacao.colunas![0].custo[chave]) * 100) / 100)}</td>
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
