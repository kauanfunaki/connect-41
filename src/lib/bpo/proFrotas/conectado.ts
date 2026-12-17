// O que o Connect acrescenta à validação do Conciliador BPO (17/12/2026,
// FUN-1437). Arquivo puro; o banco está em servidor.ts.
//
// O app não guardava nada: a memória entre um período e outro era um ZIP de
// "pendentes" que a pessoa baixava e reenviava. Aqui as notas vêm do acervo, e a
// validação salva diz quais chaves já foram cobradas. Com isso:
// - a nota do período anterior que não foi cobrada entra sozinha no confronto;
// - a que já foi cobrada não volta como pendente;
// - a que aparece cobrada de novo ganha a observação, sem mudar de situação.

import { z } from "zod";
import { formatDateBR } from "@/lib/contabil-core/extratoSispag/money";
import { somarDias } from "@/lib/controladoria/datas";
import type { CancellationEvent, SheetLine, ValidationResult, ValidationSettings, XmlNote } from "./tipos";
import { detectCompanies, validateProFrotas } from "./validator";

/** Chave de acesso → a data final da validação em que ela foi cobrada. */
export type JaCobradas = Readonly<Record<string, string>>;

const BUSCA_DEPOIS_DO_PERIODO = 180;

/**
 * A janela de emissão a buscar no acervo: do abastecimento mais antigo menos o
 * prazo (a pendente que pode entrar agora) até bem depois do fim do período, sem
 * passar de hoje. O que sai fora do prazo também é buscado: a nota emitida 70 dias
 * depois é "desconsiderada", e sem ela aqui viraria "não encontrada".
 */
export function janelaDasNotas(linhas: readonly SheetLine[], periodEnd: string, maxDays: number, hoje: string): { de: string; ate: string } {
  const datas = linhas.map((l) => l.fuelDate).filter((d): d is string => d !== null);
  const primeira = datas.length > 0 ? datas.reduce((a, b) => (a < b ? a : b)) : periodEnd;
  const fim = somarDias(periodEnd, Math.max(maxDays, BUSCA_DEPOIS_DO_PERIODO));
  return { de: somarDias(primeira < periodEnd ? primeira : periodEnd, -maxDays), ate: fim < hoje ? fim : hoje };
}

/** As linhas dos CNPJs escolhidos viram da empresa da tela; as dos outros ficam como estão (são de outra empresa). */
export function linhasDaEmpresa(linhas: readonly SheetLine[], cnpjsDaPlanilha: readonly string[], cnpj: string): SheetLine[] {
  const escolhidos = new Set(cnpjsDaPlanilha);
  return linhas.map((l) => (escolhidos.has(l.companyCnpj) ? { ...l, companyCnpj: cnpj } : l.companyCnpj === cnpj ? { ...l, companyCnpj: "outra" } : l));
}

/** Os CNPJs da planilha já marcados: o da empresa, se ele está lá; senão, o que mais aparece. */
export function cnpjsSugeridos(linhas: SheetLine[], cnpj: string): string[] {
  const empresas = detectCompanies(linhas);
  const marcado = empresas.find((e) => e.cnpj === cnpj) ?? empresas[0];
  return marcado ? [marcado.cnpj] : [];
}

export type ResultadoNoConnect = ValidationResult & {
  /** Notas sem par emitidas depois do fim do período: são da próxima cobrança, e não pendência. */
  depoisDoPeriodo: number;
  /** Notas desta planilha que outra validação salva já tinha cobrado. */
  cobradasDeNovo: number;
};

export function validarNoConnect(
  linhas: SheetLine[],
  notas: XmlNote[],
  ajustes: ValidationSettings,
  eventos: CancellationEvent[],
  jaCobradas: JaCobradas,
): ResultadoNoConnect {
  const r = validateProFrotas(linhas, notas, ajustes, eventos);
  let cobradasDeNovo = 0;
  for (const n of r.notes) {
    const antes = n.xml?.key ? jaCobradas[n.xml.key] : undefined;
    if (!antes) continue;
    cobradasDeNovo++;
    n.note = [`Já cobrada na validação até ${formatDateBR(antes)}`, n.note].filter(Boolean).join(" · ");
  }
  const naoCobrada = (x: XmlNote) => !(x.key && jaCobradas[x.key]);
  const semPar = r.pending.filter(naoCobrada);
  const doPeriodo = semPar.filter((x) => x.issueDate === null || x.issueDate <= ajustes.periodEnd);
  return { ...r, pending: doPeriodo, expired: r.expired.filter(naoCobrada), depoisDoPeriodo: semPar.length - doPeriodo.length, cobradasDeNovo };
}

/** As chaves que esta validação cobrou: as casadas, menos a cancelada (que precisa ser contestada). */
export function chavesCobradas(r: Pick<ValidationResult, "notes">): string[] {
  return [...new Set(r.notes.filter((n) => n.xml?.key && n.category !== "cancelled").map((n) => n.xml!.key))];
}

// ─── O que vai e volta do servidor ──────────────────────────────────────────

const texto = (max: number) => z.string().max(max);
const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const numero = z.number().finite();

const notaDoXml = z.object({
  key: texto(44),
  number: texto(20),
  series: texto(10),
  type: numero,
  issueDate: dia.nullable(),
  issuerCnpj: texto(20),
  issuerName: texto(200),
  recipientCnpj: texto(20),
  recipientName: texto(200),
  amount: numero,
  fileName: texto(260),
  items: z.array(z.object({ description: texto(300), quantity: numero.nullable(), unit: texto(20), unitPrice: numero.nullable(), total: numero.nullable() })).max(1000),
  cancelled: z.boolean(),
  cancelledAt: dia.nullable(),
});

/** O resultado como a tela o manda para salvar ou virar Excel. */
export const resultadoSchema = z.object({
  settings: z.object({
    companyCnpj: texto(20),
    periodEnd: dia,
    maxDays: z.number().int().min(1).max(3650),
    tolerance: z.number().min(0).max(1_000_000),
    cnpjConversions: z.array(z.object({ from: texto(20), to: texto(20) })).max(200).optional(),
    extraRecipients: z.array(texto(20)).max(500).optional(),
  }),
  companyName: texto(200),
  notes: z
    .array(
      z.object({
        id: texto(60),
        category: z.enum(["identical", "divergentGroup", "divergent", "cancelled", "notFound", "disregarded"]),
        sheet: z.object({
          id: texto(60),
          number: texto(30),
          series: texto(60),
          stationCnpj: texto(20),
          stationName: texto(300),
          companyCnpj: texto(20),
          fuelDate: dia.nullable(),
          amount: numero,
          groupId: texto(20).nullable(),
          sources: z.array(z.object({ file: texto(260), row: z.number().int() })).max(5000),
        }),
        xml: notaDoXml.nullable(),
        sheetAmount: numero,
        xmlAmount: numero.nullable(),
        difference: numero.nullable(),
        days: numero.nullable(),
        groupNumber: numero.nullable(),
        cancelledAt: dia.nullable(),
        note: texto(1000),
      }),
    )
    .max(60_000),
  pending: z.array(notaDoXml).max(60_000),
  expired: z.array(notaDoXml).max(60_000),
  stats: z.object({
    sheetLines: numero,
    sheetOtherCompany: numero,
    sheetPostponed: numero,
    sheetWithoutNote: numero,
    sheetIncomplete: numero,
    sheetNotes: numero,
    xmlNotes: numero,
    xmlDuplicates: numero,
    xmlInbound: numero,
    xmlOtherRecipient: numero,
    xmlCancelled: numero,
    xmlOtherCnpjUnused: numero,
  }),
  depoisDoPeriodo: numero,
  cobradasDeNovo: numero,
});
