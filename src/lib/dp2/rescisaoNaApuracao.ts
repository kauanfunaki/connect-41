// As verbas da rescisão na apuração da competência (17/12/2026, FUN-1277).
//
// Quem tem rescisão no mês sai da folha mensal, e a apuração somava só a folha:
// o INSS e o IRRF da rescisão ficavam fora do DARF conferido. Aqui cada
// rescisão gravada vira mais uma linha da apuração:
//
// - Segurado: o INSS do saldo de salário e o do 13º, como a rescisão descontou.
//   O 13º integra o salário de contribuição (Lei 8.212/1991, art. 28, § 7º).
// - Patronal, RAT e terceiros: sobre o saldo e o 13º. As férias indenizadas e o
//   1/3 ficam fora (art. 28, § 9º, "d"); o aviso indenizado também, como o
//   cálculo da rescisão já faz.
// - IRRF: o retido na rescisão, no mês do desligamento, como a apuração faz com
//   a folha. Se o pagamento cair no mês seguinte, o recolhimento é do mês em
//   que se paga: a memória avisa.
// - FGTS: vai na guia rescisória, não na mensal. Aparece separado.
//
// Puro, sem banco.

import type { CalculoParaApurar } from "./apuracao";
import { calcularEncargos, type EmpresaDoMotor } from "./mensal";
import { patronalDoDecimoDaDesonerada } from "./parametrosDaEmpresa";
import { r2 } from "@/lib/rescisao/constantes";

export type RescisaoParaApurar = {
  personId: string;
  nome: string;
  linhas: readonly { chave?: string; tipo: string; valor: number }[];
  fgts: number;
  /** "AAAA-MM-DD". */
  desligamento: string;
  /** A data em que foi paga; nula, vale o prazo de 10 dias. */
  pagamento: string;
  grauExposicao: string | null;
};

export type RescisoesNaApuracao = {
  calculos: CalculoParaApurar[];
  resumo: {
    pessoas: string[];
    inss: number;
    irrf: number;
    encargos: number;
    /** O FGTS das verbas, na guia rescisória do FGTS Digital. */
    fgts: number;
    /** Quem é pago em outro mês: o IRRF é recolhido pelo mês do pagamento. */
    pagasEmOutroMes: string[];
  };
};

const soma = (linhas: RescisaoParaApurar["linhas"], chaves: readonly string[]) => r2(linhas.filter((l) => l.chave && chaves.includes(l.chave) && l.tipo !== "INFORMATIVA").reduce((s, l) => s + l.valor, 0));

export function rescisoesParaApurar(rescisoes: readonly RescisaoParaApurar[], empresa: EmpresaDoMotor, ano: number): RescisoesNaApuracao {
  const calculos: CalculoParaApurar[] = [];
  let totalDeEncargos = 0;
  for (const r of rescisoes) {
    const saldo = soma(r.linhas, ["saldo_salario"]);
    const decimo = soma(r.linhas, ["decimo_terceiro"]);
    const doMes = calcularEncargos(saldo, 0, empresa, r.grauExposicao, ano);
    // Desonerada: na transição da Lei 14.973/2024 não há patronal sobre o 13º, como na folha do 13º.
    const doDecimo = calcularEncargos(decimo, 0, empresa, r.grauExposicao, ano);
    const patronalDoDecimo = empresa.cprbAliquota && !empresa.patronalNoDas ? r2((decimo * patronalDoDecimoDaDesonerada(ano)) / 100) : doDecimo.inssEmpresa;
    const encargos = {
      inssEmpresa: r2(doMes.inssEmpresa + patronalDoDecimo),
      rat: r2(doMes.rat + doDecimo.rat),
      terceiros: r2(doMes.terceiros + doDecimo.terceiros),
      aposentadoriaEspecial: r2((doMes.aposentadoriaEspecial ?? 0) + (doDecimo.aposentadoriaEspecial ?? 0)),
    };
    totalDeEncargos += encargos.inssEmpresa + encargos.rat + encargos.terceiros + encargos.aposentadoriaEspecial;
    calculos.push({
      // Só o que é salário: a base do PIS sobre a folha não leva as verbas indenizatórias.
      proventos: r2(saldo + decimo),
      inss: soma(r.linhas, ["inss_mes", "inss_decimo"]),
      irrf: soma(r.linhas, ["irrf_mes", "irrf_decimo"]),
      encargos,
      itens: [],
      empregado: true,
    });
  }
  return {
    calculos,
    resumo: {
      pessoas: rescisoes.map((r) => r.nome),
      inss: r2(calculos.reduce((s, c) => s + c.inss, 0)),
      irrf: r2(calculos.reduce((s, c) => s + c.irrf, 0)),
      encargos: r2(totalDeEncargos),
      fgts: r2(rescisoes.reduce((s, r) => s + r.fgts, 0)),
      pagasEmOutroMes: rescisoes.filter((r) => r.pagamento.slice(0, 7) !== r.desligamento.slice(0, 7)).map((r) => r.nome),
    },
  };
}
