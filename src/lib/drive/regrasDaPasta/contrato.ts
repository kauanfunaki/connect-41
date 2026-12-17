// O contrato (17/12/2026, FUN-1420): locação, endereço fiscal, prestação de
// serviços. Substitui o robô do fluxo "Validação Contratos" do n8n, que pedia
// três leituras à IA e só seguia se duas dessem o mesmo valor. Aqui é uma
// leitura, com o valor e as partes conferidos com o texto do PDF.
//
// Puro: o esquema, o texto do pedido e a conferência da resposta.

import { lerDocumentoFiscal } from "@/lib/companyTaxId";
import { centavosEmReais, lerReais } from "./dinheiro";
import { valorNoTexto } from "./notaRecebida";

export const AGENTE_DO_CONTRATO = "leitor_de_contrato";

export type ContratoLido = {
  locador: string | null;
  documentoDoLocador: string | null;
  locatario: string | null;
  documentoDoLocatario: string | null;
  /** "R$ 390,00". */
  valorMensal: string | null;
  formaDePagamento: string | null;
  vigencia: string | null;
};

const campo = (descricao: string) => ({ type: "string", description: `${descricao} Vazio se não estiver claro no contrato.` });

export const ESQUEMA_DO_CONTRATO: Record<string, unknown> = {
  type: "object",
  properties: {
    locador: campo("Razão social ou nome completo de quem fornece: locador, contratado, prestador."),
    documentoDoLocador: campo("CNPJ ou CPF do locador ou contratado, só dígitos."),
    locatario: campo("Razão social ou nome completo de quem paga: locatário, contratante, tomador."),
    documentoDoLocatario: campo("CNPJ ou CPF do locatário ou contratante, só dígitos."),
    valorMensal: { type: ["number", "null"], description: "Valor por mês em reais, com ponto nos centavos. Nulo se o contrato não disser" },
    formaDePagamento: campo("Como se paga, numa frase curta: pix, boleto, depósito, com o banco e a conta se houver."),
    vigencia: campo("O prazo, numa frase curta: '12 meses a contar da assinatura' ou 'de 01/02/2026 a 31/01/2027'."),
  },
  required: ["locador", "documentoDoLocador", "locatario", "documentoDoLocatario", "valorMensal", "formaDePagamento", "vigencia"],
  additionalProperties: false,
};

export const PEDIDO_DO_CONTRATO = [
  "Você lê contratos brasileiros (locação, endereço fiscal, coworking, prestação de serviços) e devolve os campos pedidos.",
  "Copie o que está no contrato. Não invente: campo que não aparece de forma clara fica vazio ou nulo.",
  "Se houver mais de um valor, use o do pagamento mensal, e não multa, caução ou valor total do contrato.",
].join("\n");

const limpo = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() || null : null);

export function lerRespostaDoContrato(resposta: unknown): ContratoLido {
  const r = typeof resposta === "object" && resposta !== null ? (resposta as Record<string, unknown>) : {};
  const valor = typeof r.valorMensal === "number" && r.valorMensal > 0 ? `R$ ${centavosEmReais(Math.round(r.valorMensal * 100))}` : null;
  return {
    locador: limpo(r.locador),
    documentoDoLocador: lerDocumentoFiscal(limpo(r.documentoDoLocador))?.digitos ?? null,
    locatario: limpo(r.locatario),
    documentoDoLocatario: lerDocumentoFiscal(limpo(r.documentoDoLocatario))?.digitos ?? null,
    valorMensal: valor,
    formaDePagamento: limpo(r.formaDePagamento),
    vigencia: limpo(r.vigencia),
  };
}

/** Só letras e números, sem acento: o PDF quebra a linha e o nome no meio. */
const semDesenho = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Por que o contrato não segue; `null` quando está tudo certo. `texto` vazio: PDF escaneado. */
export function problemaDoContrato(c: ContratoLido, texto: string): string | null {
  const faltas = [!c.locador && "o locador ou contratado", !c.locatario && "o locatário ou contratante", !c.valorMensal && "o valor por mês", !c.vigencia && "a vigência"].filter(Boolean);
  if (faltas.length > 0) return `Não achei ${faltas.length > 1 ? `${faltas.slice(0, -1).join(", ")} e ${faltas.at(-1)}` : faltas[0]} no contrato.`;
  if (!texto.trim()) return null;
  if (!valorNoTexto(lerReais(c.valorMensal)!, texto)) return `O valor lido (${c.valorMensal}) não aparece no PDF. Confira o contrato.`;
  const corrido = semDesenho(texto);
  const ausente = [c.locador!, c.locatario!].find((nome) => !corrido.includes(semDesenho(nome)));
  return ausente ? `O nome lido (${ausente}) não aparece no PDF. Confira o contrato.` : null;
}

export const nomeDoContrato = (c: ContratoLido): string[] => ["CONTRATO", c.locador ?? "", c.locatario ?? "", c.valorMensal ?? ""];
