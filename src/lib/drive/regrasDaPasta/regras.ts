// As regras da pasta dos Arquivos (15/12/2026, FUN-1335, lote 1) — o que não
// depende de banco.
//
// Os robôs da pasta de rede (Documents\Scripts) viram uma regra de pasta: quando
// um arquivo chega numa pasta com regra, o Connect lê o documento, monta o nome
// por um padrão e guarda no lugar certo. As decisões do Kauan (15/12/2026,
// todas as recomendadas da página de opções):
//
// - R1: a regra fica na própria pasta e vale para as subpastas. Configura quem
//   coordena um dos setores da pasta; nas pastas do escritório, a Controladoria.
// - R2: dispara só no que chega de pessoas ou de fora — a tela, o portal, a API
//   e o robô da pasta de rede. O que os módulos guardam sozinhos não dispara.
//   Um lote enviado junto vira um resumo só.
// - R4: uma fila no Connect, de minuto em minuto, como os webhooks.
// - R5: o que dá errado fica onde chegou, com "Precisa de revisão", o motivo e
//   "Tentar de novo" — e, se a regra pedir, um cartão no quadro do setor. Nunca
//   apaga.
// - R6: duplicado pelo conteúdo (SHA-256) ou pela nota (CNPJ do emitente +
//   número + tipo), na mesma empresa: o arquivo fica, marcado "Duplicado", e a
//   regra não renomeia nem move.
//
// O lote 1 trouxe a regra das notas de serviço (NFS-e) e o lote 2 (16/12/2026,
// FUN-1400), a das NF-e de saída; notas recebidas, contratos, folha e RPA vêm
// no lote 3.

import { canManageSector, canWrite } from "@/lib/auth/papeis";
import type { AuthContext } from "@/lib/auth/context";
import { MAX_NOME_DO_ARQUIVO, MAX_NOME_DA_PASTA, type PastaDoDrive } from "@/lib/drive/regras";
import type { NfeLida } from "./nfe";
import type { NfseLida } from "./nfse";

/** Tira os caracteres que o Windows não aceita em nome de arquivo ou de pasta. */
export function semCaracteresProibidos(texto: string): string {
  return texto.replace(/[\\/:*?"<>|]/g, "");
}

/** O setor que configura as regras das pastas do escritório (as sem empresa). */
export const SETOR_DAS_PASTAS_DO_ESCRITORIO = "controladoria";

// ─── Tipos de regra e padrões de nome ────────────────────────────────────────

export const TIPOS_DE_REGRA = ["nfs", "nfe"] as const;
export type TipoDeRegra = (typeof TIPOS_DE_REGRA)[number];

export type PadraoDeNome = {
  codigo: string;
  tipo: TipoDeRegra;
  rotulo: string;
  /** Como o nome fica, para a tela mostrar. */
  modelo: string;
  exemplo: string;
};

export const PADROES_DE_NOME = [
  {
    codigo: "nfs-cidade-valor",
    tipo: "nfs",
    rotulo: "Número, cidade e valor",
    modelo: "NFS - {número} {CIDADE} - {valor}",
    exemplo: "NFS - 988 PINHAIS - 2.275,00.pdf",
  },
  {
    codigo: "nfse-tomador",
    tipo: "nfs",
    rotulo: "Número e tomador",
    modelo: "NFSE - {número} - {TOMADOR}",
    exemplo: "NFSE - 164 - EMPRESA EXEMPLO.pdf",
  },
  {
    codigo: "nfe-destinatario",
    tipo: "nfe",
    rotulo: "Número e destinatário",
    modelo: "NF {número} - {DESTINATÁRIO}",
    exemplo: "NF 1234 - EMPRESA EXEMPLO.pdf",
  },
  {
    codigo: "nfe-destinatario-valor",
    tipo: "nfe",
    rotulo: "Número, destinatário e valor",
    modelo: "NF {número} - {DESTINATÁRIO} - {valor}",
    exemplo: "NF 1234 - EMPRESA EXEMPLO - 2.275,00.pdf",
  },
] as const satisfies readonly PadraoDeNome[];

export type CodigoDoPadrao = (typeof PADROES_DE_NOME)[number]["codigo"];

export const ROTULO_DO_TIPO: Record<TipoDeRegra, string> = { nfs: "Notas de serviço (NFS-e)", nfe: "Notas de saída (NF-e)" };

/** Como a tela fala de cada tipo: o que chega, quem emite e para quem vai. */
export const TEXTOS_DO_TIPO: Record<TipoDeRegra, { arquivos: string; formato: string; emitente: string }> = {
  nfs: { arquivos: "PDFs", formato: "PDF", emitente: "prestador" },
  nfe: { arquivos: "XMLs e PDFs", formato: "XML ou PDF", emitente: "emitente" },
};

/** O padrão com que cada tipo começa no formulário: o primeiro dele. */
export function padraoInicial(tipo: string): string {
  return PADROES_DE_NOME.find((p) => p.tipo === tipo)?.codigo ?? "";
}

export function padraoDeNome(codigo: string): PadraoDeNome | null {
  return PADROES_DE_NOME.find((p) => p.codigo === codigo) ?? null;
}

const ehPdf = (nome: string, mime: string) => mime === "application/pdf" || /\.pdf$/i.test(nome);

/** O XML pelo tipo gravado ou pela extensão. */
export function ehXml(nome: string, mime: string): boolean {
  return mime === "application/xml" || mime === "text/xml" || /\.xml$/i.test(nome);
}

/** Na regra das notas de serviço entra só PDF; na das NF-e, o XML e o PDF. */
export function arquivoEntraNaRegra(tipo: TipoDeRegra, nome: string, mime: string): boolean {
  if (tipo === "nfs") return ehPdf(nome, mime);
  if (tipo === "nfe") return ehPdf(nome, mime) || ehXml(nome, mime);
  return false;
}

// ─── Origens do disparo (R2) ─────────────────────────────────────────────────

/** Quem mandou o arquivo. Só estas origens disparam a regra; o que os módulos guardam não passa por aqui. */
export const ORIGENS_DO_ENVIO = ["tela", "portal", "api", "rede"] as const;
export type OrigemDoEnvio = (typeof ORIGENS_DO_ENVIO)[number];

/** O "Tentar de novo" e a prévia pedida na tela entram no histórico com esta origem. */
export type OrigemDaExecucao = OrigemDoEnvio | "manual";

export const ROTULO_DA_ORIGEM: Record<OrigemDaExecucao, string> = {
  tela: "Enviado pela tela",
  portal: "Enviado pelo cliente",
  api: "Pela API",
  rede: "Da pasta de rede",
  manual: "Tentado de novo",
};

/** O id do lote que a tela manda: um UUID. Qualquer outra coisa é ignorada (o arquivo vira um lote sozinho). */
export function lerLote(bruto: unknown): string | null {
  return typeof bruto === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(bruto) ? bruto.toLowerCase() : null;
}

// ─── A regra que vale para uma pasta ─────────────────────────────────────────

export type RegraAtiva = { id: string; folderId: string; incluirSubpastas: boolean };

/**
 * A regra que vale para um arquivo que chegou na pasta do fim do caminho: a da
 * própria pasta, ou a da pasta de cima mais perto que vale para as subpastas.
 * Uma pasta tem no máximo uma regra.
 */
export function regraDoCaminho<T extends RegraAtiva>(regras: readonly T[], caminhoIds: readonly string[]): T | null {
  if (caminhoIds.length === 0) return null;
  const porPasta = new Map(regras.map((r) => [r.folderId, r]));
  const propria = porPasta.get(caminhoIds[caminhoIds.length - 1]);
  if (propria) return propria;
  for (let i = caminhoIds.length - 2; i >= 0; i--) {
    const r = porPasta.get(caminhoIds[i]);
    if (r) return r.incluirSubpastas ? r : null;
  }
  return null;
}

// ─── Quem configura (R1) ─────────────────────────────────────────────────────

/** Os setores das listas do caminho, sem repetir, do de baixo para o de cima (o da pasta mais funda primeiro). */
export function setoresDoCaminho(caminho: readonly Pick<PastaDoDrive, "setores">[]): string[] {
  const vistos = new Set<string>();
  for (let i = caminho.length - 1; i >= 0; i--) for (const s of caminho[i].setores) vistos.add(s);
  return [...vistos];
}

type Quem = Pick<AuthContext, "role" | "sectors" | "subscriptionReadOnly">;

/**
 * Configura a regra quem coordena um dos setores da pasta (o gestor do setor,
 * ou o administrador). Pasta sem setor na empresa: quem coordena algum setor.
 * Pasta do escritório: a Controladoria.
 */
export function podeConfigurarRegra(quem: Quem, caminho: readonly Pick<PastaDoDrive, "setores" | "companyId">[]): boolean {
  if (caminho.length === 0) return false;
  if (caminho[0].companyId === null) return canManageSector(quem, SETOR_DAS_PASTAS_DO_ESCRITORIO);
  const setores = setoresDoCaminho(caminho);
  if (setores.length === 0) return !quem.subscriptionReadOnly && canWrite(quem.role);
  return canManageSector(quem, setores);
}

/** O setor do cartão quando a regra falha: o primeiro setor da pasta, ou o primeiro de quem configura. */
export function setorPadraoDoCartao(caminho: readonly Pick<PastaDoDrive, "setores" | "companyId">[], setoresDeQuem: readonly string[]): string | null {
  if (caminho.length > 0 && caminho[0].companyId === null) return SETOR_DAS_PASTAS_DO_ESCRITORIO;
  return setoresDoCaminho(caminho)[0] ?? setoresDeQuem[0] ?? null;
}

// ─── Nome do arquivo ─────────────────────────────────────────────────────────

/** Para nome de arquivo: maiúsculas, sem caracteres proibidos, sem espaço nem ponto no fim. */
export function limparParaNome(texto: string): string {
  return semCaracteresProibidos(texto.toUpperCase()).replace(/\s+/g, " ").trim().replace(/[ .]+$/, "");
}

export type FaltaNaLeitura = "número" | "cidade" | "valor" | "tomador" | "CNPJ do prestador" | "chave de acesso" | "destinatário";

/** O que o padrão precisa e a leitura não trouxe. O CNPJ do prestador só falta quando a regra move. */
export function faltasDaNota(padrao: string, nota: NfseLida, precisaDoPrestador: boolean): FaltaNaLeitura[] {
  const faltas: FaltaNaLeitura[] = [];
  if (!nota.numero) faltas.push("número");
  if (padrao === "nfs-cidade-valor") {
    if (!nota.cidade) faltas.push("cidade");
    if (!nota.valor) faltas.push("valor");
  }
  if (padrao === "nfse-tomador" && !nota.tomador.nome) faltas.push("tomador");
  if (precisaDoPrestador && !nota.prestador.documento) faltas.push("CNPJ do prestador");
  return faltas;
}

/**
 * O que falta na NF-e. A chave vem sempre primeiro: é dela que saem o número e
 * o emitente, e é por ela que o duplicado é achado.
 */
export function faltasDaNfe(padrao: string, nota: NfeLida): FaltaNaLeitura[] {
  const faltas: FaltaNaLeitura[] = [];
  if (!nota.chave || !nota.numero) faltas.push("chave de acesso");
  if (!nota.destinatario.nome) faltas.push("destinatário");
  if (padrao === "nfe-destinatario-valor" && !nota.valor) faltas.push("valor");
  return faltas;
}

/** "Não achei no PDF: número e valor." */
export function motivoDasFaltas(faltas: readonly string[], onde: "PDF" | "XML" = "PDF"): string {
  if (faltas.length === 0) return "";
  const lista = faltas.length === 1 ? faltas[0] : `${faltas.slice(0, -1).join(", ")} e ${faltas[faltas.length - 1]}`;
  return `Não achei no ${onde}: ${lista}.`;
}

/**
 * O nome novo pelo padrão, com ".pdf". `null` quando falta campo. Cabe nos 160
 * caracteres do nome: o que sobra do tomador é cortado, nunca o número.
 */
export function montarNome(padrao: string, nota: NfseLida): string | null {
  if (!nota.numero) return null;
  const sufixo = nota.cancelada ? " CANCELADA" : "";
  let base: string | null = null;
  if (padrao === "nfs-cidade-valor") {
    if (!nota.cidade || !nota.valor) return null;
    base = `NFS - ${nota.numero} ${limparParaNome(nota.cidade)} - ${nota.valor}${sufixo}`;
  } else if (padrao === "nfse-tomador") {
    if (!nota.tomador.nome) return null;
    const inicio = `NFSE - ${nota.numero} - `;
    const espaco = MAX_NOME_DO_ARQUIVO - inicio.length - sufixo.length - ".pdf".length;
    base = `${inicio}${limparParaNome(nota.tomador.nome).slice(0, Math.max(espaco, 1)).trim()}${sufixo}`;
  }
  if (!base) return null;
  return `${base.slice(0, MAX_NOME_DO_ARQUIVO - 4).trim()}.pdf`;
}

/**
 * O nome novo da NF-e pelo padrão, com a extensão do arquivo (".pdf" ou ".xml").
 * `null` quando falta campo. O que passa dos 160 caracteres é cortado do
 * destinatário, nunca do número nem do valor.
 */
export function montarNomeDaNfe(padrao: string, nota: NfeLida, extensao: ".pdf" | ".xml"): string | null {
  const destinatario = nota.destinatario.nome ? limparParaNome(nota.destinatario.nome) : "";
  if (!nota.numero || !destinatario) return null;
  let fim = nota.cancelada ? " CANCELADA" : "";
  if (padrao === "nfe-destinatario-valor") {
    if (!nota.valor) return null;
    fim = ` - ${nota.valor}${fim}`;
  } else if (padrao !== "nfe-destinatario") return null;
  const inicio = `NF ${nota.numero} - `;
  const espaco = MAX_NOME_DO_ARQUIVO - inicio.length - fim.length - extensao.length;
  return `${inicio}${destinatario.slice(0, espaco).trim()}${fim}${extensao}`;
}

/** O nome da subpasta do prestador: o nome da empresa no Connect, sem caracteres proibidos. */
export function nomeDaPastaDoPrestador(nomeDaEmpresa: string): string {
  const nome = semCaracteresProibidos(nomeDaEmpresa).replace(/\s+/g, " ").trim().replace(/[ .]+$/, "");
  return nome.slice(0, MAX_NOME_DA_PASTA).trim() || "Prestador";
}

// ─── Duplicado (R6) ──────────────────────────────────────────────────────────

/** A chave da nota no escopo: tipo + CNPJ do emitente + número. `null` sem os dois. */
export function chaveDaNota(tipo: TipoDeRegra, documentoDoEmitente: string | null, numero: string | null): string | null {
  if (!documentoDoEmitente || !numero) return null;
  return `${tipo}:${documentoDoEmitente}:${numero}`;
}

/**
 * A chave da NF-e no escopo: a chave de acesso, por formato. O XML e o PDF da
 * mesma nota costumam chegar juntos, e um não é duplicado do outro.
 */
export function chaveDaNfe(chaveDeAcesso: string | null, formato: "pdf" | "xml"): string | null {
  return chaveDeAcesso ? `nfe:${chaveDeAcesso}:${formato}` : null;
}

/** O escopo do duplicado: a empresa da pasta, ou as pastas do escritório. */
export function escopoDaRegra(companyId: string | null): string {
  return companyId ? `c:${companyId}` : "escritorio";
}

// ─── Situação de cada arquivo na regra ───────────────────────────────────────

export const SITUACOES = ["PENDENTE", "PROCESSANDO", "FEITO", "REVISAO", "DUPLICADO", "IGNORADO"] as const;
export type SituacaoDaExecucao = (typeof SITUACOES)[number];

export type TomDaSituacao = "sucesso" | "atencao" | "perigo" | "neutro";

export const ROTULO_DA_SITUACAO: Record<SituacaoDaExecucao, { rotulo: string; tom: TomDaSituacao }> = {
  PENDENTE: { rotulo: "Na fila", tom: "neutro" },
  PROCESSANDO: { rotulo: "Lendo", tom: "neutro" },
  FEITO: { rotulo: "Pronto", tom: "sucesso" },
  REVISAO: { rotulo: "Precisa de revisão", tom: "perigo" },
  DUPLICADO: { rotulo: "Duplicado", tom: "atencao" },
  IGNORADO: { rotulo: "Ignorado", tom: "neutro" },
};

/** As situações que a tela mostra como selo no arquivo: só as que pedem atenção. */
export function seloNoArquivo(situacao: string): boolean {
  return situacao === "REVISAO" || situacao === "DUPLICADO";
}

/** Dá para "Tentar de novo": o que precisou de revisão ou foi marcado duplicado. */
export function podeTentarDeNovo(situacao: string): boolean {
  return situacao === "REVISAO" || situacao === "DUPLICADO";
}

// ─── Fila ────────────────────────────────────────────────────────────────────

/** Falha técnica (leitura do disco, banco) tenta de novo até aqui; depois vira revisão. */
export const MAXIMO_DE_TENTATIVAS = 3;
/** Quantas execuções uma passada da fila pega. */
export const EXECUCOES_POR_PASSADA = 25;
/** Uma execução em "Lendo" há mais que isto foi largada (o servidor caiu no meio): volta para a fila. */
export const RESERVA_EM_MINUTOS = 10;

/** A espera antes da próxima tentativa: 1, 5 e 15 minutos. */
export function esperaDaTentativa(tentativas: number): number {
  const minutos = [1, 5, 15][Math.min(Math.max(tentativas, 1), 3) - 1];
  return minutos * 60_000;
}

// ─── Resumo do lote ──────────────────────────────────────────────────────────

export type ExecucaoDoLote = { situacao: string };

/** "3 arquivos: 2 prontos, 1 precisa de revisão." */
export function resumoDoLote(execucoes: readonly ExecucaoDoLote[]): string {
  const conta = (s: SituacaoDaExecucao) => execucoes.filter((e) => e.situacao === s).length;
  const partes: string[] = [];
  const prontos = conta("FEITO");
  const revisao = conta("REVISAO");
  const duplicados = conta("DUPLICADO");
  const fila = conta("PENDENTE") + conta("PROCESSANDO");
  const ignorados = conta("IGNORADO");
  if (prontos) partes.push(prontos === 1 ? "1 pronto" : `${prontos} prontos`);
  if (revisao) partes.push(revisao === 1 ? "1 precisa de revisão" : `${revisao} precisam de revisão`);
  if (duplicados) partes.push(duplicados === 1 ? "1 duplicado" : `${duplicados} duplicados`);
  if (fila) partes.push(`${fila} na fila`);
  if (ignorados) partes.push(ignorados === 1 ? "1 ignorado" : `${ignorados} ignorados`);
  const total = execucoes.length === 1 ? "1 arquivo" : `${execucoes.length} arquivos`;
  return partes.length ? `${total}: ${juntar(partes)}.` : `${total}.`;
}

function juntar(partes: readonly string[]): string {
  return partes.length <= 1 ? (partes[0] ?? "") : `${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1]}`;
}

/** O título do cartão do lote que precisou de revisão. */
export function tituloDoCartao(quantos: number, pasta: string, empresa: string | null): string {
  const oQue = quantos === 1 ? "1 arquivo precisa de revisão" : `${quantos} arquivos precisam de revisão`;
  return `${oQue} em ${pasta}${empresa ? ` — ${empresa}` : ""}`.slice(0, 200);
}

// ─── Formulário ──────────────────────────────────────────────────────────────

export type RegraDigitada = {
  tipo: string;
  padrao: string;
  incluirSubpastas: boolean;
  moverParaPrestador: boolean;
  abrirCartao: boolean;
  setorDoCartao: string | null;
  ativa: boolean;
};

export type RegraValidada = {
  tipo: TipoDeRegra;
  padrao: CodigoDoPadrao;
  incluirSubpastas: boolean;
  moverParaPrestador: boolean;
  abrirCartao: boolean;
  setorDoCartao: string | null;
  ativa: boolean;
};

/** Confere o que veio da tela. Os setores válidos para o cartão vêm de quem chama. */
export function validarRegra(bruto: RegraDigitada, setoresValidos: readonly string[]): { ok: true; regra: RegraValidada } | { ok: false; erro: string } {
  if (!(TIPOS_DE_REGRA as readonly string[]).includes(bruto.tipo)) return { ok: false, erro: "Escolha o tipo da regra." };
  const padrao = padraoDeNome(bruto.padrao);
  if (!padrao || padrao.tipo !== bruto.tipo) return { ok: false, erro: "Escolha o padrão do nome." };
  const setor = bruto.setorDoCartao?.trim() || null;
  if (bruto.abrirCartao) {
    if (!setor) return { ok: false, erro: "Escolha o setor do quadro que recebe o cartão." };
    if (!setoresValidos.includes(setor)) return { ok: false, erro: "Esse setor não pode receber o cartão desta pasta." };
  }
  return {
    ok: true,
    regra: {
      tipo: bruto.tipo as TipoDeRegra,
      padrao: padrao.codigo as CodigoDoPadrao,
      incluirSubpastas: !!bruto.incluirSubpastas,
      moverParaPrestador: !!bruto.moverParaPrestador,
      abrirCartao: !!bruto.abrirCartao,
      setorDoCartao: bruto.abrirCartao ? setor : null,
      ativa: !!bruto.ativa,
    },
  };
}
