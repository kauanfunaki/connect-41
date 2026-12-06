// O Progresso do mês do Fiscal (04/12/2026, MIG-1056, desenho B). Puro.
//
// No alto, o que o motor diz dos documentos do mês (a cobertura apurada e os
// erros de extração); embaixo, as etapas do mês da empresa — Documentos,
// Classificação, Apuração, SPED e Entrega —, cada uma com a situação e uma
// linha de detalhe. Nada é calculado aqui além de contar e escolher o selo:
// os números vêm prontos do motor e da escrituração do Connect.
//
// O SPED Generator mostrava "N% dos documentos chegaram" pelas rotas da
// extração; a API do motor não traz essa conta, então a tela não a inventa: o
// "quanto chegou" é a avaliação da cobertura (o semáforo do motor).

import type { ArquivoDoMotor } from "@/lib/sped/motor";
import type { AvaliacaoDaCobertura, CoberturaDoMotor } from "@/lib/sped/telasDoMotor";
import type { StatusDaTarefa } from "@/lib/robo/tarefas";
import { data, dataHora } from "@/lib/fiscal/motor/formato";

export type TomDaEtapa = "neutro" | "marca" | "atencao" | "perigo" | "sucesso";
export type ChaveDaEtapa = "documentos" | "classificacao" | "apuracao" | "sped" | "entrega";
export type SituacaoDaEtapa = { tom: TomDaEtapa; texto: string };
export type EtapaDoMes = { chave: ChaveDaEtapa; rotulo: string; situacao: SituacaoDaEtapa; detalhe: string; href: string | null };

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const numero = (v: number) => new Intl.NumberFormat("pt-BR").format(v);
const plural = (n: number, um: string, varios: string) => `${numero(n)} ${n === 1 ? um : varios}`;

/**
 * O Progresso do Fiscal. Desde 06/12/2026 (MEL-1132, seções 5 e 7, alternativa A)
 * ele é também a Cobertura e as Questões fiscais do mês: os dois endereços
 * antigos levam para cá, com a empresa e a competência.
 */
export const CAMINHO_DO_PROGRESSO = "/sped-fiscal/motor";

export function hrefDoProgresso(recorte: { empresa?: string | null; competencia?: string | null }): string {
  const q = new URLSearchParams();
  if (recorte.empresa) q.set("empresa", recorte.empresa);
  if (recorte.competencia) q.set("competencia", recorte.competencia);
  const s = q.toString();
  return s ? `${CAMINHO_DO_PROGRESSO}?${s}` : CAMINHO_DO_PROGRESSO;
}

/** O Executar do Fiscal (Fila, Execuções e Erros numa tela só, desenho B de 04/12/2026). */
export const CAMINHO_DO_EXECUTAR = "/sped-fiscal/executar";
export const ABAS_DO_EXECUTAR = ["fila", "execucoes", "erros"] as const;
export type AbaDoExecutar = (typeof ABAS_DO_EXECUTAR)[number];

/** A aba pedida na URL; a Fila é a padrão e não vai na URL (é o "Executar" do menu). */
export function abaDoExecutar(valor: string | string[] | undefined): AbaDoExecutar {
  const v = Array.isArray(valor) ? valor[0] : valor;
  return v === "execucoes" || v === "erros" ? v : "fila";
}

export function hrefDoExecutar(recorte: { empresa?: string | null; competencia?: string | null }, aba: AbaDoExecutar = "fila", extra: Record<string, string | number | null | undefined> = {}): string {
  const q = new URLSearchParams();
  if (recorte.empresa) q.set("empresa", recorte.empresa);
  if (recorte.competencia) q.set("competencia", recorte.competencia);
  if (aba !== "fila") q.set("aba", aba);
  for (const [k, v] of Object.entries(extra)) if (v !== null && v !== undefined && v !== "") q.set(k, String(v));
  const s = q.toString();
  return s ? `${CAMINHO_DO_EXECUTAR}?${s}` : CAMINHO_DO_EXECUTAR;
}

/** "2026-11" → "novembro de 2026". O que não for "AAAA-MM" volta como veio. */
export function mesPorExtenso(competencia: string): string {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(competencia);
  return m ? `${MESES[Number(m[2]) - 1]} de ${m[1]}` : competencia;
}

/** Reais de um decimal textual ("1234.56"), só para exibir. */
function reais(valor: string): string {
  const n = Number(valor);
  return Number.isFinite(n) ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(n) : valor;
}

export type CoberturaDoMes = {
  registro: Pick<CoberturaDoMotor, "estado" | "abandonada" | "cte_total" | "nfe_total" | "apurado_em"> | null;
  semaforo: AvaliacaoDaCobertura["semaforo"] | null;
};

/** A situação da cobertura do mês: o estado da apuração e, apurada, o semáforo do motor. */
export function situacaoDaCobertura(c: CoberturaDoMes): SituacaoDaEtapa {
  const r = c.registro;
  if (!r) return { tom: "neutro", texto: "Não apurada" };
  if (r.estado === "apurando" && !r.abandonada) return { tom: "marca", texto: "Apurando" };
  if (r.estado === "apurando") return { tom: "atencao", texto: "Apuração abandonada" };
  if (r.estado === "erro") return { tom: "perigo", texto: "Erro na apuração" };
  if (c.semaforo === "verde") return { tom: "sucesso", texto: "Coberta" };
  if (c.semaforo === "amarelo") return { tom: "atencao", texto: "Conferir" };
  if (c.semaforo === "vermelho") return { tom: "perigo", texto: "Incompleta" };
  return { tom: "neutro", texto: "Apurada" };
}

/** "12.480 CT-e de saída · 3.215 NF-e de entrada", só com o que o motor contou. */
export function documentosDaCobertura(r: CoberturaDoMes["registro"]): string | null {
  if (!r) return null;
  const partes = [r.cte_total != null ? `${numero(r.cte_total)} CT-e de saída` : null, r.nfe_total != null ? `${numero(r.nfe_total)} NF-e de entrada` : null].filter(Boolean);
  return partes.length ? partes.join(" · ") : null;
}

export type TotalDoMes = { titulo: string; situacao: SituacaoDaEtapa; documentos: string | null; apuradaEm: string | null; erros: number | null };

/** O bloco do alto: a cobertura do mês e os erros de extração pendentes. */
export function totalDoMes(competencia: string, cobertura: CoberturaDoMes, erros: number | null): TotalDoMes {
  return {
    titulo: `Documentos de ${mesPorExtenso(competencia)}`,
    situacao: situacaoDaCobertura(cobertura),
    documentos: documentosDaCobertura(cobertura.registro),
    apuradaEm: cobertura.registro?.apurado_em ? dataHora(cobertura.registro.apurado_em) : null,
    erros,
  };
}

type GeracaoDoMes = { estado: StatusDaTarefa; rotuloDoEstado: string; revisao: number; concluidaEm: string | null; motivo: string | null };
type ArquivoDoMes = Pick<ArquivoDoMotor, "id" | "entrega"> & { validacao: Pick<ArquivoDoMotor["validacao"], "estado" | "erros"> };

/** O que cada etapa recebe. Etapa ausente (módulo desligado ou sem fonte) fica de fora da tela. */
export type EntradaDoProgresso = {
  documentos?: { cobertura: CoberturaDoMes | null; escriturados: number | null; acervoSemItens: number | null; href: string | null };
  classificacao?: { aDecidir: number; decididos: number; href: string | null };
  apuracao?: { documentos: number; pendencias: number; recolher: string | null; href: string | null };
  sped?: { geracao: GeracaoDoMes | null; revisaoAtual: number | null; arquivo: ArquivoDoMes | null; href: string | null };
  /** `questoesQueTravam`: as questões fiscais abertas que bloqueiam a entrega da competência. */
  entrega?: { arquivo: ArquivoDoMes | null; href: string | null; questoesQueTravam?: number };
};

function etapaDocumentos(e: NonNullable<EntradaDoProgresso["documentos"]>): Omit<EtapaDoMes, "chave" | "rotulo" | "href"> {
  if (e.cobertura) {
    const doMotor = documentosDaCobertura(e.cobertura.registro);
    return { situacao: situacaoDaCobertura(e.cobertura), detalhe: doMotor ?? (e.cobertura.registro ? "Sem contagem no motor" : "Apure a cobertura do mês") };
  }
  if (e.escriturados === null) return { situacao: { tom: "neutro", texto: "Sem leitura" }, detalhe: "Sem o motor e sem a escrituração" };
  if (e.escriturados === 0 && !e.acervoSemItens) return { situacao: { tom: "neutro", texto: "Nenhum documento" }, detalhe: "Envie os documentos do mês" };
  return {
    situacao: { tom: e.acervoSemItens ? "atencao" : "neutro", texto: plural(e.escriturados, "na escrituração", "na escrituração") },
    detalhe: e.acervoSemItens ? `${plural(e.acervoSemItens, "do acervo sem itens", "do acervo sem itens")}` : "Nenhum do acervo sem itens",
  };
}

function etapaClassificacao(e: NonNullable<EntradaDoProgresso["classificacao"]>): Omit<EtapaDoMes, "chave" | "rotulo" | "href"> {
  if (e.aDecidir > 0) return { situacao: { tom: "atencao", texto: `${numero(e.aDecidir)} a decidir` }, detalhe: plural(e.decididos, "decidido", "decididos") };
  if (e.decididos > 0) return { situacao: { tom: "sucesso", texto: "Tudo decidido" }, detalhe: plural(e.decididos, "produto", "produtos") };
  return { situacao: { tom: "neutro", texto: "Sem produtos" }, detalhe: "Nenhuma entrada com itens no mês" };
}

function etapaApuracao(e: NonNullable<EntradaDoProgresso["apuracao"]>): Omit<EtapaDoMes, "chave" | "rotulo" | "href"> {
  if (e.documentos === 0) return { situacao: { tom: "neutro", texto: "Sem documentos" }, detalhe: "Nada a apurar no mês" };
  const detalhe = e.recolher !== null ? `${reais(e.recolher)} de ICMS a recolher` : "ICMS a recolher ainda incompleto";
  if (e.pendencias > 0) return { situacao: { tom: "atencao", texto: plural(e.pendencias, "pendência", "pendências") }, detalhe };
  return { situacao: { tom: "sucesso", texto: "Sem pendências" }, detalhe };
}

const VALIDACAO = (v: ArquivoDoMes["validacao"]) => (v.estado === "ok" && !v.erros ? "pré-validação aprovada" : v.estado === "ok" || v.estado === "erro" ? "pré-validação com pendências" : v.estado === "validando" ? "validando" : "não validado");
const TOM_DA_GERACAO: Record<StatusDaTarefa, TomDaEtapa> = { PENDENTE: "marca", EM_EXECUCAO: "marca", CONCLUIDA: "sucesso", PRECISA_DE_GENTE: "atencao", CANCELADA: "neutro" };

function etapaSped(e: NonNullable<EntradaDoProgresso["sped"]>): Omit<EtapaDoMes, "chave" | "rotulo" | "href"> {
  const g = e.geracao;
  if (g) {
    if (g.estado === "CONCLUIDA" && e.revisaoAtual !== null && g.revisao !== e.revisaoAtual) return { situacao: { tom: "atencao", texto: "Desatualizado" }, detalhe: `Os dados mudaram depois da revisão ${g.revisao}` };
    if (g.estado === "CONCLUIDA") return { situacao: { tom: "sucesso", texto: "Gerado" }, detalhe: `Revisão ${g.revisao}${g.concluidaEm ? `, em ${dataHora(g.concluidaEm)}` : ""}` };
    if (g.estado === "PRECISA_DE_GENTE") return { situacao: { tom: "atencao", texto: "Parou no agente" }, detalhe: g.motivo ?? "Confira e peça de novo" };
    if (g.estado === "CANCELADA" && !e.arquivo) return { situacao: { tom: "neutro", texto: "Não gerado" }, detalhe: "O último pedido foi tirado da fila" };
    if (g.estado !== "CANCELADA") return { situacao: { tom: TOM_DA_GERACAO[g.estado], texto: g.rotuloDoEstado }, detalhe: `Revisão ${g.revisao}` };
  }
  if (e.arquivo) return { situacao: { tom: "sucesso", texto: `#${e.arquivo.id} vigente` }, detalhe: VALIDACAO(e.arquivo.validacao).replace(/^./, (c) => c.toUpperCase()) };
  return { situacao: { tom: "neutro", texto: "Não gerado" }, detalhe: "Gere em Executar" };
}

const ENTREGA: Record<ArquivoDoMotor["entrega"]["estado"], SituacaoDaEtapa> = {
  registrada: { tom: "sucesso", texto: "Entregue" },
  outro_arquivo: { tom: "sucesso", texto: "Outro arquivo entregue" },
  dominio: { tom: "sucesso", texto: "Vale o da Domínio" },
  nenhum: { tom: "neutro", texto: "Sem entrega" },
  nao_registrada: { tom: "neutro", texto: "Não entregue" },
};

/** "1 questão trava", "2 questões travam". */
export function questoesQueTravamEmTexto(n: number): string {
  return `${numero(n)} ${n === 1 ? "questão trava" : "questões travam"}`;
}

const ENTREGUE: ReadonlySet<ArquivoDoMotor["entrega"]["estado"]> = new Set(["registrada", "outro_arquivo", "dominio"]);

/**
 * A questão fiscal aberta que bloqueia a entrega aparece na etapa que ela trava
 * (06/12/2026, MEL-1132, seção 7 A): antes de entregar, ela vira a situação;
 * depois de entregue, fica no detalhe, porque a entrega já aconteceu.
 */
function etapaEntrega(e: NonNullable<EntradaDoProgresso["entrega"]>): Omit<EtapaDoMes, "chave" | "rotulo" | "href"> {
  const base = etapaEntregaSemQuestoes(e);
  const n = e.questoesQueTravam ?? 0;
  if (!n) return base;
  if (e.arquivo && ENTREGUE.has(e.arquivo.entrega.estado)) return { situacao: base.situacao, detalhe: `${base.detalhe} · ${questoesQueTravamEmTexto(n)}` };
  return { situacao: { tom: "perigo", texto: questoesQueTravamEmTexto(n) }, detalhe: base.detalhe };
}

function etapaEntregaSemQuestoes(e: NonNullable<EntradaDoProgresso["entrega"]>): Omit<EtapaDoMes, "chave" | "rotulo" | "href"> {
  if (!e.arquivo) return { situacao: { tom: "neutro", texto: "Não entregue" }, detalhe: "Nenhum SPED vigente no motor" };
  const quando = e.arquivo.entrega.data_entrega ? `em ${data(e.arquivo.entrega.data_entrega)}` : null;
  return { situacao: ENTREGA[e.arquivo.entrega.estado], detalhe: e.arquivo.entrega.estado === "registrada" && quando ? `${e.arquivo.entrega.tipo === "retificadora" ? "Retificadora" : "Original"} ${quando}` : `SPED #${e.arquivo.id} vigente` };
}

/** As etapas do mês, na ordem do trabalho; só as que têm entrada. */
export function etapasDoMes(e: EntradaDoProgresso): EtapaDoMes[] {
  const etapas: EtapaDoMes[] = [];
  if (e.documentos) etapas.push({ chave: "documentos", rotulo: "Documentos", href: e.documentos.href, ...etapaDocumentos(e.documentos) });
  if (e.classificacao) etapas.push({ chave: "classificacao", rotulo: "Classificação", href: e.classificacao.href, ...etapaClassificacao(e.classificacao) });
  if (e.apuracao) etapas.push({ chave: "apuracao", rotulo: "Apuração", href: e.apuracao.href, ...etapaApuracao(e.apuracao) });
  if (e.sped) etapas.push({ chave: "sped", rotulo: "SPED", href: e.sped.href, ...etapaSped(e.sped) });
  if (e.entrega) etapas.push({ chave: "entrega", rotulo: "Entrega", href: e.entrega.href, ...etapaEntrega(e.entrega) });
  return etapas;
}
