// Simulador de custo (30/11/2026, funcionalidade-765): o mês cheio de uma
// admissão ou de um aumento, pelo motor de sempre, com a configuração da
// empresa e as tabelas do mês. Nada é gravado.

import { calcularMesDaCategoria } from "./semVinculo";
import { diasDoMes } from "./calendario";
import type { Insalubridade, VinculoDoMotor } from "./mensal";
import { configDaEmpresa, listarRubricas, rubricasPorPapel, tabelasDoEscritorio } from "./servidor";
import { competenciaDe, tabelasDaCompetencia } from "./tabelas";
import { custoDoCalculo, type CustoSimulado } from "./utilitarios";

export type PedidoDeSimulacao = Pick<VinculoDoMotor, "salarioBase" | "tipoSalario" | "horasMensais" | "dependentesIrrf" | "filhosSalarioFamilia" | "insalubridade" | "periculosidade" | "valeTransporte" | "categoria">;

export async function simularCusto(
  tenantId: string,
  companyId: string,
  ano: number,
  mes: number,
  vinculos: readonly PedidoDeSimulacao[]
): Promise<{ ok: true; custos: CustoSimulado[]; alertas: string[][] } | { ok: false; erro: string }> {
  const tab = tabelasDaCompetencia(competenciaDe(ano, mes), await tabelasDoEscritorio(tenantId));
  if (!tab.ok) return { ok: false, erro: `Faltam tabelas para ${String(mes).padStart(2, "0")}/${ano}: ${tab.faltam.join(", ")}.` };
  const [cfg, linhas] = await Promise.all([configDaEmpresa(tenantId, companyId), listarRubricas(tenantId)]);
  const rubricas = rubricasPorPapel(linhas);
  const { diasUteis, diasDeDescanso } = diasDoMes(ano, mes, [], {
    sabadoDescanso: cfg.parametros.sabadoDescanso,
    descansoDaJornada: cfg.parametros.descansoDaJornada,
  });
  const calculos = vinculos.map((v) =>
    calcularMesDaCategoria({
      ano,
      mes,
      admissao: null,
      desligamento: null,
      vinculo: { ...v, insalubridade: v.insalubridade as Insalubridade, aprendiz: v.categoria === "103" },
      eventos: [],
      rubricas,
      tabelas: tab.tabelas,
      convencao: cfg.convencao,
      empresa: { ...cfg.empresa, arredondamento: null },
      diasUteis,
      diasDeDescanso,
    })
  );
  return { ok: true, custos: calculos.map(custoDoCalculo), alertas: calculos.map((c) => c.alertas) };
}
