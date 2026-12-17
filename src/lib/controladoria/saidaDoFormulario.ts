// A data e o motivo da saída, como vêm de um formulário (17/12/2026, FUN-1429).
// Puro: serve à edição da empresa e à janela da Controladoria.

import { hojeEmBrasilia } from "@/lib/honorarios/contrato/regras";
import { ehDia } from "./datas";
import { ehMotivo, type MotivoDaSaida } from "./clientes";

export type SaidaInformada = { data: string | null; motivo: MotivoDaSaida | null; observacao: string | null };

export function lerSaidaDoFormulario(form: FormData, hoje = hojeEmBrasilia()): SaidaInformada | { erro: string } {
  const texto = (k: string) => String(form.get(k) ?? "").trim();
  const data = texto("saidaEm");
  const motivo = texto("saidaMotivo");
  if (data && !ehDia(data)) return { erro: "A data da saída não vale. Confira o dia." };
  if (data > hoje) return { erro: "A data da saída não pode ser no futuro." };
  if (motivo && !ehMotivo(motivo)) return { erro: "Escolha um motivo da lista." };
  return { data: data || null, motivo: ehMotivo(motivo) ? motivo : null, observacao: texto("saidaObservacao").slice(0, 500) || null };
}
