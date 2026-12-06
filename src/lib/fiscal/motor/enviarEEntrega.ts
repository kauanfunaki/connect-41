// Enviar documentos e Entrega do Fiscal (04/12/2026, MIG-1056, fase 2, desenhos B).
//
// Puro (sem servidor): o que as duas telas leem do motor, já no jeito de
// mostrar. Nada de cálculo fiscal aqui: o débito, a vigência e as contagens
// vêm prontos do motor, e o que ele não manda continua `null` (a tela mostra "—").

import type { ArquivoDoMotor, DecisaoDoMotor } from "@/lib/sped/motor";
import type { ImportacaoDoMotor } from "@/lib/sped/telasDoMotor";

// ─── Enviar documentos ───────────────────────────────────────────────────────

export const CAMINHO_DO_ENVIO = "/sped-fiscal/enviar";
export const ABAS_DO_ENVIO = ["enviar", "importacoes", "recusados"] as const;
export type AbaDoEnvio = (typeof ABAS_DO_ENVIO)[number];

/** A aba pedida na URL; sem ela (ou desconhecida), a de enviar. */
export function abaDoEnvio(aba: string | undefined): AbaDoEnvio {
  return (ABAS_DO_ENVIO as readonly string[]).includes(aba ?? "") ? (aba as AbaDoEnvio) : "enviar";
}

/**
 * A origem da importação como o Fiscal lê: o envio pela tela vem do motor como
 * "connect: envio de <nome>" e vira "Enviado por <nome>"; o resto (a busca do
 * mês, a pasta do fiscal) fica com o texto do motor.
 */
export function origemDaImportacao(i: Pick<ImportacaoDoMotor, "origem" | "host" | "dry_run">): string {
  const origem = i.origem.trim();
  const envio = /^connect:\s*envio de\s+(.+)$/i.exec(origem);
  const texto = envio ? `Enviado por ${envio[1].trim()}` : origem || "—";
  return i.dry_run ? `${texto} (simulação)` : texto;
}

const ESTADO_DA_IMPORTACAO: Record<string, string> = { concluida: "Concluída", executando: "Executando", em_andamento: "Executando", erro: "Erro", cancelada: "Cancelada" };

/** A situação da importação no selo: a lista de Importações e as Extrações do mês do Progresso. */
export function situacaoDaImportacao(i: Pick<ImportacaoDoMotor, "estado" | "erro_fatal">): { tom: "perigo" | "sucesso" | "neutro"; texto: string } {
  return { tom: i.erro_fatal || i.estado === "erro" ? "perigo" : i.estado === "concluida" ? "sucesso" : "neutro", texto: ESTADO_DA_IMPORTACAO[i.estado] ?? i.estado };
}

/** Os documentos novos da importação: CT-e e NF-e gravados. */
export function novosDaImportacao(i: Pick<ImportacaoDoMotor, "gravados_cte" | "gravados_nfe">): number {
  return i.gravados_cte + i.gravados_nfe;
}

// ─── Entrega › SPED gerados ──────────────────────────────────────────────────

export type Marca = { tom: "neutro" | "marca" | "atencao" | "perigo" | "sucesso"; texto: string };

const inteiro = (n: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 }).format(n);

/** Vigente ou superado, e original ou retificadora quando o motor registrou. */
export function vigenciaDoArquivo(a: Pick<ArquivoDoMotor, "considerado" | "superado_por" | "retificadora">): Marca[] {
  const vigencia: Marca = a.considerado ? { tom: "sucesso", texto: "Vigente" } : { tom: "neutro", texto: a.superado_por ? `Superado por #${a.superado_por}` : "Não considerado" };
  if (a.retificadora === null) return [vigencia];
  return [vigencia, a.retificadora ? { tom: "atencao", texto: "Retificadora" } : { tom: "neutro", texto: "Original" }];
}

/** O que o arquivo leva: CT-e e NF-e quando o motor contou; senão, as linhas. */
export function conteudoDoArquivo(a: Pick<ArquivoDoMotor, "qtd_cte" | "qtd_nfe" | "qtd_linhas">): string {
  if (a.qtd_cte != null || a.qtd_nfe != null) return `${a.qtd_cte != null ? inteiro(a.qtd_cte) : "—"} CT-e · ${a.qtd_nfe != null ? inteiro(a.qtd_nfe) : "—"} NF-e`;
  if (a.qtd_linhas != null) return `${inteiro(a.qtd_linhas)} linhas`;
  return "—";
}

/** A extração na hora da geração: os CT-e que ficaram com erro. Sem contagem do motor, nada. */
export function extracaoDoArquivo(a: Pick<ArquivoDoMotor, "qtd_erros_cte">): Marca | null {
  if (a.qtd_erros_cte == null) return null;
  return a.qtd_erros_cte > 0 ? { tom: "perigo", texto: `Gerado com ${inteiro(a.qtd_erros_cte)} ${a.qtd_erros_cte === 1 ? "erro" : "erros"}` } : { tom: "sucesso", texto: "Sem erro pendente" };
}

/** A pré-validação do motor. `null` quando nunca passou por ela. */
export function preValidacaoDoArquivo(a: Pick<ArquivoDoMotor, "validacao">): Marca | null {
  const v = a.validacao;
  if (v.estado === "nao_validado") return null;
  if (v.estado === "validando") return { tom: "marca", texto: "Validando" };
  const erros = v.erros ?? 0;
  if (v.estado === "erro" && erros === 0) return { tom: "perigo", texto: "Falhou" };
  return erros > 0 ? { tom: "perigo", texto: `${inteiro(erros)} ${erros === 1 ? "erro" : "erros"}` } : { tom: "sucesso", texto: "Zero erros" };
}

/**
 * Só o EFD ICMS/IPI passa pela pré-validação no motor; o do Contribuições
 * ainda não (o aviso não cobra o que não existe).
 */
export function validavel(a: Pick<ArquivoDoMotor, "obrigacao">): boolean {
  return a.obrigacao === "icms_ipi";
}

/** Quantos dos arquivos que podem ser pré-validados nunca foram. */
export function nuncaPreValidados(arquivos: readonly Pick<ArquivoDoMotor, "obrigacao" | "validacao">[]): { nunca: number; total: number } {
  const validaveis = arquivos.filter(validavel);
  return { nunca: validaveis.filter((a) => a.validacao.estado === "nao_validado").length, total: validaveis.length };
}

// ─── Entrega › Validação (fase 4) ────────────────────────────────────────────

export const ABAS_DA_ENTREGA = ["arquivos", "validacao", "entregas"] as const;
export type AbaDaEntrega = (typeof ABAS_DA_ENTREGA)[number];

/** A aba pedida na URL; sem ela (ou desconhecida), SPED gerados. `?aba=entregas` é o endereço do menu. */
export function abaDaEntrega(aba: string | undefined): AbaDaEntrega {
  return (ABAS_DA_ENTREGA as readonly string[]).includes(aba ?? "") ? (aba as AbaDaEntrega) : "arquivos";
}

/**
 * O arquivo aberto na aba Validação: o pedido em `?arquivo=` quando está na
 * lista; senão o primeiro vigente; senão o primeiro da lista. Só os que passam
 * pela pré-validação (o EFD ICMS/IPI).
 */
export function arquivoDaValidacao<A extends Pick<ArquivoDoMotor, "id" | "obrigacao" | "considerado">>(arquivos: readonly A[], pedido: number | null): A | null {
  const validaveis = arquivos.filter(validavel);
  return validaveis.find((a) => a.id === pedido) ?? validaveis.find((a) => a.considerado) ?? validaveis[0] ?? null;
}

type RodadaDeValidacao = { estado: string; erros?: number | null };

/**
 * O veredito da rodada, com as palavras do SPED Generator: zero erros é
 * "pronto pro PVA nas checagens conhecidas" (não garante que o PVA aceite).
 * `null` quando o arquivo nunca foi pré-validado.
 */
export function vereditoDaValidacao(v: RodadaDeValidacao | null): Marca | null {
  if (!v || v.estado === "nao_validado") return null;
  if (v.estado === "validando") return { tom: "marca", texto: "Validação em andamento" };
  const erros = v.erros ?? 0;
  if (v.estado === "erro" && erros === 0) return { tom: "perigo", texto: "A validação falhou" };
  return erros > 0 ? { tom: "perigo", texto: "Não mande pro PVA ainda" } : { tom: "sucesso", texto: "Pronto pro PVA nas checagens conhecidas" };
}

/** As linhas de registro que a rodada leu (`total_registros`); sem ela, as linhas do arquivo. */
export function linhasDeRegistro(v: Record<string, unknown> | null, a: Pick<ArquivoDoMotor, "qtd_linhas">): number | null {
  const lidas = v?.total_registros;
  if (typeof lidas === "number" && Number.isFinite(lidas)) return lidas;
  return a.qtd_linhas ?? null;
}

/** "Validar" na primeira vez; "Revalidar" depois. */
export function rotuloDoValidar(a: Pick<ArquivoDoMotor, "validacao">): "Validar" | "Revalidar" {
  return a.validacao.estado === "nao_validado" ? "Validar" : "Revalidar";
}

// ─── Entrega › O que foi entregue ────────────────────────────────────────────

export const OBRIGACOES_DA_ENTREGA = { icms_ipi: "EFD ICMS/IPI", contribuicoes: "EFD Contribuições" } as const;

export type LinhaDoQueFoiEntregue = {
  id: string;
  obrigacao: string;
  cnpj: string;
  competencia: string;
  uf: string;
  empresa: string;
  /** `nosso`, `dominio` ou `nenhum` (não entregue). */
  origem: string;
  /** Escolha da regra (`true`) ou do fiscal, à mão. */
  automatico: boolean;
  arquivo: string;
  /** O débito do E110 do arquivo entregue, como o motor guardou; `null` quando não guardou. */
  debito: number | null;
  motivo: string;
  decididoPor: string | null;
};

/**
 * O débito que o motor guardou junto da entrega (`numeros.e110.VL_TOT_DEBITOS`,
 * o mesmo que a tela do SPED Generator mostra). Só lê: número ou texto decimal.
 */
export function debitoDaEntrega(numeros: unknown): number | null {
  if (!numeros || typeof numeros !== "object") return null;
  const e110 = (numeros as Record<string, unknown>).e110;
  if (!e110 || typeof e110 !== "object") return null;
  const v = (e110 as Record<string, unknown>).VL_TOT_DEBITOS;
  const n = typeof v === "number" ? v : typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

const texto = (v: unknown) => (typeof v === "string" ? v : "");

/**
 * As linhas de "O que foi entregue": uma por decisão de entrega
 * (`entrega_competencia`) dos estabelecimentos que a pessoa vê, por UF e
 * competência, como no SPED Generator.
 */
export function linhasDoQueFoiEntregue(decisoes: readonly DecisaoDoMotor[], estabelecimentos: readonly { cnpj: string; uf: string; companyNome: string }[]): LinhaDoQueFoiEntregue[] {
  const porCnpj = new Map(estabelecimentos.map((e) => [e.cnpj, e]));
  const linhas: LinhaDoQueFoiEntregue[] = [];
  for (const d of decisoes) {
    const cnpj = texto(d.chave.cnpj);
    const estab = porCnpj.get(cnpj);
    if (!estab) continue;
    const obrigacao = texto(d.chave.obrigacao);
    const competencia = texto(d.chave.competencia);
    linhas.push({
      id: `${obrigacao}|${cnpj}|${competencia}`,
      obrigacao, cnpj, competencia,
      uf: estab.uf,
      empresa: estab.companyNome,
      origem: texto(d.valor.origem) || "nenhum",
      automatico: d.valor.automatico === true,
      arquivo: texto(d.valor.arquivo),
      debito: debitoDaEntrega(d.valor.numeros),
      motivo: texto(d.valor.motivo),
      decididoPor: d.decidido_por,
    });
  }
  return linhas.sort((a, b) => b.competencia.localeCompare(a.competencia) || a.uf.localeCompare(b.uf) || a.obrigacao.localeCompare(b.obrigacao));
}

/** O selo da coluna "Entregue": NOSSO, DOMÍNIO ou não entregue. */
export function entregueDaLinha(origem: string): Marca {
  if (origem === "nosso") return { tom: "sucesso", texto: "Nosso" };
  if (origem === "dominio") return { tom: "marca", texto: "Domínio" };
  return { tom: "neutro", texto: "Não entregue" };
}

/** "Marcar o nosso" ou "marcar o da Domínio": o outro lado. Sem entrega, não há o que trocar. */
export function outraOrigem(origem: string): "nosso" | "dominio" | null {
  if (origem === "nosso") return "dominio";
  if (origem === "dominio") return "nosso";
  return null;
}
