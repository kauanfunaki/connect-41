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
// Desde 17/12/2026 (FUN-1420) as regras são de todos os setores, e os tipos
// cobrem os outros robôs da pasta de rede. O catálogo dos tipos, com os padrões
// de nome e os ajustes de cada um, está em ./tipos.ts.

import { canManageSector, canWrite } from "@/lib/auth/papeis";
import type { AuthContext } from "@/lib/auth/context";
import { MAX_NOME_DO_ARQUIVO, MAX_NOME_DA_PASTA, validarNomeDaPasta, type PastaDoDrive } from "@/lib/drive/regras";
import type { NfeLida } from "./nfe";
import type { NfseLida } from "./nfse";
import { DEFINICAO_DO_TIPO, ehTipoDeRegra, lerOpcoes, padraoDeNome, type CodigoDoPadrao, type OpcoesDaRegra, type TipoDeRegra } from "./tipos";

/** Tira os caracteres que o Windows não aceita em nome de arquivo ou de pasta. */
export function semCaracteresProibidos(texto: string): string {
  return texto.replace(/[\\/:*?"<>|]/g, "");
}

/** O setor que configura as regras das pastas do escritório (as sem empresa) que não são de setor nenhum. */
export const SETOR_DAS_PASTAS_DO_ESCRITORIO = "controladoria";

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
 * Os setores que mandam na regra da pasta: os do caminho. A pasta do escritório
 * que não é de setor nenhum é da Controladoria; a de empresa, sem setor, é de
 * quem coordena algum (lista vazia). Desde 17/12/2026 (FUN-1420) a pasta do
 * escritório que é de um setor ("BPO", "DP") é configurada por ele.
 */
export function setoresDaRegra(caminho: readonly Pick<PastaDoDrive, "setores" | "companyId">[]): string[] {
  const setores = setoresDoCaminho(caminho);
  if (setores.length === 0 && caminho.length > 0 && caminho[0].companyId === null) return [SETOR_DAS_PASTAS_DO_ESCRITORIO];
  return setores;
}

/** Configura a regra quem coordena um dos setores dela (o gestor do setor, ou o administrador). */
export function podeConfigurarRegra(quem: Quem, caminho: readonly Pick<PastaDoDrive, "setores" | "companyId">[]): boolean {
  if (caminho.length === 0) return false;
  const setores = setoresDaRegra(caminho);
  if (setores.length === 0) return !quem.subscriptionReadOnly && canWrite(quem.role);
  return canManageSector(quem, setores);
}

/** O setor do cartão quando a regra falha: o primeiro setor da regra, ou o primeiro de quem configura. */
export function setorPadraoDoCartao(caminho: readonly Pick<PastaDoDrive, "setores" | "companyId">[], setoresDeQuem: readonly string[]): string | null {
  return setoresDaRegra(caminho)[0] ?? setoresDeQuem[0] ?? null;
}

// ─── Nome do arquivo ─────────────────────────────────────────────────────────

/** Para nome de arquivo: maiúsculas, sem caracteres proibidos, sem espaço nem ponto no fim. */
export function limparParaNome(texto: string): string {
  return semCaracteresProibidos(texto.toUpperCase()).replace(/\s+/g, " ").trim().replace(/[ .]+$/, "");
}

export type FaltaNaLeitura = "número" | "cidade" | "valor" | "tomador" | "CNPJ do tomador" | "CNPJ do prestador" | "chave de acesso" | "destinatário";

/** O que o padrão precisa e a leitura não trouxe. O CNPJ do prestador só falta quando a regra move. */
export function faltasDaNota(padrao: string, nota: NfseLida, precisaDoPrestador: boolean): FaltaNaLeitura[] {
  const faltas: FaltaNaLeitura[] = [];
  if (!nota.numero) faltas.push("número");
  if (padrao === "nfs-cidade-valor") {
    if (!nota.cidade) faltas.push("cidade");
    if (!nota.valor) faltas.push("valor");
  }
  if (padrao === "nfse-tomador" && !nota.tomador.nome) faltas.push("tomador");
  if (padrao === "nfse-cnpj-valor") {
    if (nota.tomador.documento?.length !== 14) faltas.push("CNPJ do tomador");
    if (!nota.valorBruto) faltas.push("valor");
  }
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
 * O nome novo pelo padrão, com a extensão do arquivo. `null` quando falta campo. Cabe nos 160
 * caracteres do nome: o que sobra do tomador é cortado, nunca o número.
 */
export function montarNome(padrao: string, nota: NfseLida, extensao: ".pdf" | ".xml" = ".pdf"): string | null {
  if (!nota.numero) return null;
  const sufixo = nota.cancelada ? " CANCELADA" : "";
  let base: string | null = null;
  if (padrao === "nfs-cidade-valor") {
    if (!nota.cidade || !nota.valor) return null;
    base = `NFS - ${nota.numero} ${limparParaNome(nota.cidade)} - ${nota.valor}${sufixo}`;
  } else if (padrao === "nfse-tomador") {
    if (!nota.tomador.nome) return null;
    const inicio = `NFSE - ${nota.numero} - `;
    const espaco = MAX_NOME_DO_ARQUIVO - inicio.length - sufixo.length - extensao.length;
    base = `${inicio}${limparParaNome(nota.tomador.nome).slice(0, Math.max(espaco, 1)).trim()}${sufixo}`;
  }
  // O do robô da Shopee: o valor é o bruto do serviço, e o CNPJ vai sem pontuação ("/" não pode em nome de arquivo).
  if (padrao === "nfse-cnpj-valor" && nota.tomador.documento?.length === 14 && nota.valorBruto) {
    base = `${nota.numero} - ${nota.tomador.documento} - R$ ${nota.valorBruto}${sufixo}`;
  }
  if (!base) return null;
  return `${base.slice(0, MAX_NOME_DO_ARQUIVO - extensao.length).trim()}${extensao}`;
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

/**
 * O nome nos tipos que leem os dados (nota recebida, contrato, folha, RPA), como
 * os robôs deles: o texto lido sem mudar maiúsculas, com espaço no lugar do que
 * o Windows não aceita, e o começo escolhido na regra ("MATRIZ - …").
 */
export function nomeComPrefixo(prefixo: string, partes: readonly string[], extensao = ".pdf"): string {
  const limpas = [prefixo, ...partes].map((p) => p.replace(/[\\/:*?"<>|=]/g, " ").replace(/\s+/g, " ").trim()).filter(Boolean);
  return `${limpas.join(" - ").slice(0, MAX_NOME_DO_ARQUIVO - extensao.length).replace(/[ .]+$/, "")}${extensao}`;
}

/** O nome da subpasta do prestador: o nome da empresa no Connect, sem caracteres proibidos. */
export function nomeDaPastaDoPrestador(nomeDaEmpresa: string): string {
  const nome = semCaracteresProibidos(nomeDaEmpresa).replace(/\s+/g, " ").trim().replace(/[ .]+$/, "");
  return nome.slice(0, MAX_NOME_DA_PASTA).trim() || "Prestador";
}

// ─── Duplicado (R6) ──────────────────────────────────────────────────────────

/** A chave da nota no escopo: tipo + CNPJ do emitente + número. `null` sem os dois. */
export function chaveDaNota(tipo: string, documentoDoEmitente: string | null, numero: string | null): string | null {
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
/** Quanto uma passada dura com a fila cheia; a seguinte começa um minuto depois. */
export const TEMPO_DA_PASSADA_MS = 45_000;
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
  opcoes: OpcoesDaRegra;
};

export type RegraValidada = Omit<RegraDigitada, "tipo" | "padrao"> & { tipo: TipoDeRegra; padrao: CodigoDoPadrao };

/** Confere o que veio da tela. Os setores válidos para o cartão vêm de quem chama. */
export function validarRegra(bruto: RegraDigitada, setoresValidos: readonly string[]): { ok: true; regra: RegraValidada } | { ok: false; erro: string } {
  if (!ehTipoDeRegra(bruto.tipo)) return { ok: false, erro: "Escolha o que a regra faz." };
  const padrao = padraoDeNome(bruto.padrao);
  if (!padrao || padrao.tipo !== bruto.tipo) return { ok: false, erro: "Escolha o padrão do nome." };
  const setor = bruto.setorDoCartao?.trim() || null;
  if (bruto.abrirCartao) {
    if (!setor) return { ok: false, erro: "Escolha o setor do quadro que recebe o cartão." };
    if (!setoresValidos.includes(setor)) return { ok: false, erro: "Esse setor não pode receber o cartão desta pasta." };
  }
  const { ajustes } = DEFINICAO_DO_TIPO[bruto.tipo];
  const moverParaPrestador = !!ajustes.moverParaEmpresa && !!bruto.moverParaPrestador;
  // Só fica guardado o que vale para o tipo: trocar de tipo não deixa resto do anterior.
  const lidas = lerOpcoes(bruto.opcoes);
  const opcoes: OpcoesDaRegra = {
    ...lerOpcoes({}),
    ...(ajustes.prefixo ? { prefixo: lidas.prefixo } : {}),
    ...(ajustes.subpasta && !moverParaPrestador ? { subpasta: lidas.subpasta } : {}),
    ...(ajustes.lerTudo ? { lerTudo: lidas.lerTudo } : {}),
    ...(DEFINICAO_DO_TIPO[bruto.tipo].usaIa ? { tetoIaCentavos: lidas.tetoIaCentavos } : {}),
    ...(ajustes.omie ? { modeloId: lidas.modeloId, omieCategoria: lidas.omieCategoria, omieConta: lidas.omieConta, omieProjeto: lidas.omieProjeto } : {}),
  };
  if (opcoes.subpasta) {
    const v = validarNomeDaPasta(opcoes.subpasta);
    if (!v.ok) return { ok: false, erro: v.erro };
    opcoes.subpasta = v.nome;
  }
  if (ajustes.omie && !opcoes.omieCategoria) return { ok: false, erro: "Escreva a categoria do Omie, como está no cadastro de lá." };
  if (ajustes.omie && !opcoes.omieConta) return { ok: false, erro: "Escreva a conta corrente do Omie, como está no cadastro de lá." };
  return {
    ok: true,
    regra: {
      tipo: bruto.tipo,
      padrao: padrao.codigo as CodigoDoPadrao,
      incluirSubpastas: !!bruto.incluirSubpastas,
      moverParaPrestador,
      abrirCartao: !!bruto.abrirCartao,
      setorDoCartao: bruto.abrirCartao ? setor : null,
      ativa: !!bruto.ativa,
      opcoes,
    },
  };
}
