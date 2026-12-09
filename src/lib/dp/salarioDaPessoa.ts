// O salário da pessoa, de uma fonte só (08/12/2026, BUG-1273).
//
// Eram dois: o "Salário atual" da ficha (`Person.currentSalary`) e o contrato
// do DP (`Dp2Vinculo.salarioBase`), que é o que a folha calcula. Salvar o
// contrato em DP › Colaboradores não mudava a ficha, e mudar a ficha não
// mudava o contrato: a Distorção salarial e o rascunho do S-2200 comparavam
// o valor velho.
//
// A escolha: **com contrato no DP, o salário é o do contrato**, lido dele;
// na ficha, o campo fica só para leitura ("No DP: Contrato e salário"). Sem
// contrato (antes da admissão), vale o `currentSalary` — é dele que
// `garantirContratoDoDp` tira o salário quando cria o contrato. Ler do
// contrato, e não copiar para a ficha a cada gravação, porque o contrato é
// gravado por muitos caminhos (o contrato, os reajustes, a alteração em lote,
// a importação do eSocial, a planilha): uma cópia esquecida num deles voltaria
// a divergir.
//
// Puro, sem banco.

import { salarioMensalDoContrato } from "@/lib/dp2/transparenciaSalarial";

export type ContratoDoSalario = {
  salarioBase: unknown;
  tipoSalario: string;
  horasMensais: number;
  aulasSemanais?: number | null;
  horaAtividade?: unknown;
};

/** O salário mensal da pessoa: o do contrato do DP, se tem; senão, o da ficha. */
export function salarioDaPessoa(p: { currentSalary: unknown; dp2Vinculo?: ContratoDoSalario | null }): number | null {
  const v = p.dp2Vinculo;
  if (v) {
    return salarioMensalDoContrato({
      salarioBase: Number(v.salarioBase),
      tipoSalario: v.tipoSalario,
      horasMensais: v.horasMensais,
      aulasSemanais: v.aulasSemanais ?? null,
      horaAtividade: v.horaAtividade == null ? null : Number(v.horaAtividade),
    });
  }
  return p.currentSalary == null ? null : Number(p.currentSalary);
}

/** O que ler do contrato para o salário (o `select` do Prisma). */
export const CONTRATO_DO_SALARIO = { salarioBase: true, tipoSalario: true, horasMensais: true, aulasSemanais: true, horaAtividade: true } as const;
