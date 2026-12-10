// Um dono por dado (09/12/2026, MEL-1280, escolhas X1 e EP2 da página de
// opções do DP): a ficha da pessoa é dona do que é da pessoa — banco, sexo,
// raça/cor, estado civil, grau de instrução e o município. Enquanto a pessoa
// não tem coluna para sexo, raça/cor e estado civil, eles moram no contrato do
// DP (`Dp2Vinculo.dadosEsocial`); a conta do pagamento, que a folha e a
// remessa leem do contrato, é copiada para ele quando a ficha grava.
//
// E o que é do trabalho (salário, jornada, cargas, status, demissão) deixou de
// vir no formulário da ficha: o campo ausente não é vazio, fica como está.
//
// Puro, sem banco.

import { ESTADOS_CIVIS, GRAUS_DE_INSTRUCAO, RACAS, SEXOS } from "@/lib/dp2/esocial/cadastro";

/** Os campos do trabalho que a ficha mostra só em leitura (EP2). */
export const CAMPOS_DO_CONTRATO = ["currentSalary", "workShift", "weeklyWorkHours", "monthlyWorkHours", "employmentStatus", "dismissalDate"] as const;

/** Tira do que a ficha grava os campos do trabalho que o formulário não mandou. */
export function semOsAusentes<T extends Record<string, unknown>>(dados: T, presente: (campo: string) => boolean): T {
  const copia: Record<string, unknown> = { ...dados };
  for (const c of CAMPOS_DO_CONTRATO) if (!presente(c)) delete copia[c];
  return copia as T;
}

const valido = (lista: [string, string][], v: string | null) => (v && lista.some(([k]) => k === v) ? v : null);

const soDigitos = (v: string | null | undefined): string => {
  let d = "";
  for (const ch of v ?? "") if (ch >= "0" && ch <= "9") d += ch;
  return d;
};

/** O texto da escolaridade da ficha a partir do grau de instrução do eSocial. */
export function escolaridadeDoGrau(grau: string | null): string | null {
  return GRAUS_DE_INSTRUCAO.find(([k]) => k === grau)?.[1] ?? null;
}

export type DadosPessoaisDoFormulario = {
  sexo?: string | null;
  racaCor?: string | null;
  estadoCivil?: string | null;
  grauInstrucao?: string | null;
  codigoMunicipio?: string | null;
};

/**
 * O `dadosEsocial` do contrato com o que a ficha mandou. Campo ausente
 * (`undefined`) fica como estava; vazio (`null`/"") limpa. O resto do JSON
 * (CBO, tipo de contrato, estágio…) não muda.
 */
export function mesclarDadosPessoais(anterior: unknown, novos: DadosPessoaisDoFormulario): Record<string, unknown> {
  const base = anterior && typeof anterior === "object" && !Array.isArray(anterior) ? { ...(anterior as Record<string, unknown>) } : {};
  const por = (chave: string, v: string | null | undefined, lista?: [string, string][]) => {
    if (v === undefined) return;
    base[chave] = lista ? valido(lista, v || null) : v || null;
  };
  por("sexo", novos.sexo, SEXOS);
  por("racaCor", novos.racaCor, RACAS);
  por("estadoCivil", novos.estadoCivil, ESTADOS_CIVIS);
  por("grauInstrucao", novos.grauInstrucao, GRAUS_DE_INSTRUCAO);
  if (novos.codigoMunicipio !== undefined) {
    const d = soDigitos(novos.codigoMunicipio);
    if (d.length === 7) base.codigoMunicipio = d;
  }
  return base;
}

/** "1234-5" → ["1234", "5"]; sem hífen, tudo é o número. */
function numeroEDigito(v: string | null | undefined, maxNumero: number): { numero: string | null; digito: string | null } {
  const t = (v ?? "").trim();
  const hifen = t.lastIndexOf("-");
  const numero = soDigitos(hifen >= 0 ? t.slice(0, hifen) : t).slice(0, maxNumero) || null;
  const digito = hifen >= 0 ? t.slice(hifen + 1).trim().toUpperCase().slice(0, 2) || null : null;
  return { numero, digito };
}

/**
 * A conta da ficha (texto livre: "341 - Itaú", "1234-5", "12345-6",
 * "Poupança") no formato do contrato do DP, que a remessa usa. O banco é o
 * código de 3 dígitos do começo do nome; sem ele, fica nulo.
 */
export function contaDaFichaParaOContrato(p: { bankName: string | null; bankAgency: string | null; bankAccount: string | null; bankAccountType: string | null }) {
  const banco = soDigitos((p.bankName ?? "").trim().slice(0, 3));
  const agencia = numeroEDigito(p.bankAgency, 10);
  const conta = numeroEDigito(p.bankAccount, 20);
  return {
    bancoCodigo: banco.length === 3 ? banco : null,
    agencia: agencia.numero,
    agenciaDigito: agencia.digito,
    conta: conta.numero,
    contaDigito: conta.digito,
    tipoConta: (p.bankAccountType ?? "").toLowerCase().includes("poup") ? "POUPANCA" : "CORRENTE",
  };
}
