// O que a tela mostra da leitura do arquivo da Receita do PR (16/12/2026,
// MEL-1371) — sem banco: em que parte da lista cada empresa entra, o selo dela
// e o que fazer. A ficha da empresa e a lista usam as mesmas frases.

import type { TomDoSelo } from "@/components/ui/Selo";
import { ehSituacaoDaIE, ROTULO_DA_SITUACAO_DA_IE, type SituacaoDaIE } from "../inscricaoEstadual";
import { CONFERIR_O_CADASTRO, ehResultado, formatarIE, mesLegivel } from "./regras";

export const TOM_DA_IE: Record<SituacaoDaIE, TomDoSelo> = {
  ATIVA: "sucesso",
  SUSPENSA: "atencao",
  PARALISADA: "atencao",
  AUSENTE: "atencao",
  BAIXADA: "perigo",
  CANCELADA: "perigo",
  INATIVA: "perigo",
};

export const RECORTES = ["atencao", "irregulares", "ausentes", "conferir", "sem_inscricao", "ativas"] as const;
export type Recorte = (typeof RECORTES)[number];

export const ROTULO_DO_RECORTE: Record<Recorte, string> = {
  atencao: "Pedem atenção",
  irregulares: "Fora de ativa",
  ausentes: "Não encontradas",
  conferir: "Conferir cadastro",
  sem_inscricao: "Sem inscrição",
  ativas: "Ativas",
};

export const lerRecorte = (v: string | null | undefined): Recorte =>
  (RECORTES as readonly string[]).includes(v ?? "") ? (v as Recorte) : "atencao";

export type LeituraGravada = {
  inscricao: string | null;
  resultado: string;
  mes: string | null;
  sugestao: string | null;
  arquivoDe: Date;
  lidaEm: Date;
};

/** A inscrição como a leitura guarda: só os dígitos; nula quando a empresa não tem. */
export function digitosDaIE(ie: string | null): string | null {
  const d = (ie ?? "").replace(/\D/g, "");
  return d ? d.slice(0, 40) : null;
}

/** A leitura ainda vale: o cadastro tem a mesma inscrição que ela leu. */
export function leituraVale(l: Pick<LeituraGravada, "inscricao">, inscricaoDoCadastro: string | null): boolean {
  return l.inscricao === digitosDaIE(inscricaoDoCadastro);
}

/** Em que parte da lista a empresa entra; nulo quando ainda não há leitura que valha. */
export function parteDaEmpresa(l: LeituraGravada | null, situacao: string | null, inscricaoDoCadastro: string | null): Exclude<Recorte, "atencao"> | null {
  if (!l || !ehResultado(l.resultado) || !leituraVale(l, inscricaoDoCadastro)) return null;
  if (l.resultado === "SEM_INSCRICAO") return "sem_inscricao";
  if (l.resultado === "AUSENTE") return "ausentes";
  if (CONFERIR_O_CADASTRO.includes(l.resultado)) return "conferir";
  return situacao === "ATIVA" ? "ativas" : "irregulares";
}

/** O selo e a frase de uma leitura que vale. */
export function textoDaLeitura(l: LeituraGravada, situacao: string | null): { selo: string; tom: TomDoSelo; frase: string } {
  const sugestao = l.sugestao ? `Há uma inscrição ativa neste CNPJ: ${formatarIE(l.sugestao)}.` : "";
  const com = (frase: string) => [frase, sugestao].filter(Boolean).join(" ");
  switch (l.resultado) {
    case "OUTRO_CNPJ":
      return { selo: "conferir", tom: "atencao", frase: com("A inscrição do cadastro é de outro CNPJ na Receita do PR.") };
    case "FORA_DO_PADRAO":
      return { selo: "conferir", tom: "atencao", frase: com("O número não é uma inscrição do Paraná, que tem dez dígitos.") };
    case "SEM_CNPJ":
      return { selo: "conferir", tom: "atencao", frase: "O cadastro está sem CNPJ, e não dá para conferir de quem é a inscrição." };
    case "SEM_INSCRICAO":
      return { selo: "sem inscrição", tom: "neutro", frase: com("") };
    case "AUSENTE":
      return {
        selo: ROTULO_DA_SITUACAO_DA_IE.AUSENTE,
        tom: TOM_DA_IE.AUSENTE,
        frase: com("Não está entre as ativas nem entre as canceladas. Pode ter sido baixa a pedido, que o arquivo não lista."),
      };
  }
  if (!ehSituacaoDaIE(situacao)) return { selo: "sem leitura", tom: "neutro", frase: "" };
  const mes = mesLegivel(l.mes);
  return {
    selo: ROTULO_DA_SITUACAO_DA_IE[situacao],
    tom: TOM_DA_IE[situacao],
    frase: com(situacao !== "ATIVA" && mes ? `Mês no arquivo: ${mes}.` : ""),
  };
}
