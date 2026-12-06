import { formatInstantDate, formatInstantTime } from "@/lib/format";

// O tempo nas conversas do Connect (06/12/2026, MEL-1140): a data vai no
// separador do dia, e a bolha leva só a hora — o desenho comum do Atendimento,
// do WhatsApp do Recrutamento e das Solicitações. Sempre no fuso de São Paulo,
// para o servidor e o navegador desenharem o mesmo dia.

type Instante = Date | string;

const comoData = (quando: Instante) => (quando instanceof Date ? quando : new Date(quando));

/** "03/12/2026": o texto do separador do dia. */
export function diaDaConversa(quando: Instante): string {
  return formatInstantDate(comoData(quando), { day: "2-digit", month: "2-digit", year: "numeric" });
}

/** "09:40": a hora no pé da bolha. */
export function horaDaConversa(quando: Instante): string {
  return formatInstantTime(comoData(quando), { hour: "2-digit", minute: "2-digit" });
}

/** A mensagem abre um dia novo: é a primeira, ou a anterior é de outro dia. */
export function abreDiaNovo(quando: Instante, anterior: Instante | null | undefined): boolean {
  return anterior == null || diaDaConversa(anterior) !== diaDaConversa(quando);
}
