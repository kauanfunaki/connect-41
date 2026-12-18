// A entrada da apuração como chega da tela (18/12/2026, FUN-900): validada aqui,
// no servidor, antes de calcular e gravar. Puro.

import { z } from "zod";
import { ATIVIDADES, ehAliquotaDaCsll, type Atividade } from "./parametros";
import type { EntradaDaApuracao } from "./calculo";

/** Até R$ 100 bilhões em centavos: bem dentro do inteiro exato do JavaScript. */
const TETO = 10_000_000_000_000;
const centavos = z.number().int().min(0).max(TETO);
const comSinal = z.number().int().min(-TETO).max(TETO);

const comum = {
  ano: z.number().int().min(2020).max(2100),
  trimestre: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  meses: z.number().int().min(1).max(3),
  aliquotaCsll: z.number().int().refine(ehAliquotaDaCsll, "Alíquota da CSLL fora da lista."),
  retencoes: z.object({ irrf: centavos, csll: centavos }),
  quotas: z.number().int().min(1).max(3),
};

const presumido = z.object({
  ...comum,
  regime: z.literal("PRESUMIDO"),
  receitas: z.array(z.object({ atividade: z.enum(ATIVIDADES), centavos })).max(ATIVIDADES.length),
  outras: z.object({ financeiras: centavos, ganhosDeCapital: centavos, demais: centavos }),
  lc224: z.object({ aplicar: z.boolean(), receitaAnteriorNoAno: centavos, excedenteJaConsiderado: centavos }),
});

const real = z.object({
  ...comum,
  regime: z.literal("REAL"),
  enquadramento: z.enum(["OBRIGADA", "OPTANTE", "FINANCEIRA"]),
  lucroAntes: comSinal,
  irpj: z.object({ adicoes: centavos, exclusoes: centavos, prejuizoAnterior: centavos }),
  csll: z.object({ adicoes: centavos, exclusoes: centavos, baseNegativaAnterior: centavos }),
});

const entrada = z.discriminatedUnion("regime", [presumido, real]);

export function validarEntrada(dados: unknown): { ok: true; entrada: EntradaDaApuracao } | { ok: false; error: string } {
  const r = entrada.safeParse(dados);
  if (!r.success) return { ok: false, error: "Confira os valores da apuração: algum campo ficou fora do formato." };
  if (r.data.regime === "PRESUMIDO") {
    // Uma linha por atividade: duas linhas da mesma atividade se somam.
    const porAtividade = new Map<Atividade, number>();
    for (const x of r.data.receitas) porAtividade.set(x.atividade, (porAtividade.get(x.atividade) ?? 0) + x.centavos);
    return { ok: true, entrada: { ...r.data, receitas: [...porAtividade].map(([atividade, c]) => ({ atividade, centavos: c })) } };
  }
  return { ok: true, entrada: r.data };
}
