// A 1ª parcela do 13º paga junto com as férias (17/12/2026, FUN-1276).
//
// - Lei 4.749/1965, art. 2º: entre fevereiro e novembro, o empregador adianta,
//   de uma só vez, metade do salário do mês anterior; § 2º: o adiantamento é
//   pago ao ensejo das férias quando o empregado o pede em janeiro.
// - Decreto 10.854/2021, art. 78, § 4º: admitido no curso do ano (ou sem estar
//   à disposição em todos os meses), o adiantamento é metade de 1/12 da
//   remuneração por mês de serviço ou fração de 15 dias ou mais. Art. 79: o
//   pedido em janeiro. Art. 78, § 3º: abate na gratificação devida.
// - Sem INSS e sem IRRF na 1ª parcela (os dois saem na 2ª, sobre o 13º
//   inteiro); com FGTS no mês do pagamento, como a 1ª parcela comum do DP.
//
// Puro, sem banco.

import { contarAvos } from "@/lib/rescisao/avos";
import { r2 } from "@/lib/rescisao/constantes";
import { reais } from "./formato";

export type AdiantamentoNasFerias = { ok: true; valor: number; avos: number | null; memoria: string } | { ok: false; erro: string };

export function adiantamentoDoDecimoNasFerias(e: {
  admissao: Date | null;
  /** A data em que as férias são pagas: o adiantamento sai no mesmo dia. */
  pagamento: Date;
  /** Salário cheio, adicionais e a média das variáveis do ano. */
  remuneracao: number;
  /** O que a pessoa já recebeu de 1ª parcela no ano (folha da 1ª parcela ou outras férias). */
  jaPago: number;
}): AdiantamentoNasFerias {
  const ano = e.pagamento.getUTCFullYear();
  const mes = e.pagamento.getUTCMonth() + 1;
  if (mes < 2 || mes > 11) return { ok: false, erro: "A 1ª parcela do 13º só se adianta de fevereiro a novembro (Lei 4.749/1965, art. 2º): o pagamento destas férias cai fora." };
  if (e.jaPago > 0) return { ok: false, erro: `A 1ª parcela do 13º de ${ano} já foi paga (${reais(e.jaPago)}): o adiantamento é de uma só vez (Lei 4.749/1965, art. 2º).` };
  const inicioDoAno = new Date(Date.UTC(ano, 0, 1));
  if (!e.admissao || e.admissao <= inicioDoAno) {
    const valor = r2(e.remuneracao / 2);
    return { ok: true, valor, avos: null, memoria: `Metade de ${reais(e.remuneracao)} (Lei 4.749/1965, art. 2º, § 2º)` };
  }
  const avos = contarAvos(e.admissao, e.pagamento);
  if (avos === 0) return { ok: false, erro: "Menos de 15 dias de casa no ano: não há 1ª parcela do 13º a adiantar (Decreto 10.854/2021, art. 78, § 4º)." };
  const valor = r2((e.remuneracao * avos) / 12 / 2);
  return { ok: true, valor, avos, memoria: `${reais(e.remuneracao)} × ${avos}/12 ÷ 2, admitido no ano (Decreto 10.854/2021, art. 78, § 4º)` };
}
