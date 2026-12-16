// A situação da inscrição estadual pelo arquivo público da Receita do PR
// (16/12/2026, MEL-1371). A Receita publica, todo dia de madrugada, dois
// arquivos com todas as inscrições do estado: as ativas e as canceladas ou
// paralisadas. O Connect baixa os dois, confere e casa com a carteira — sem
// certificado, sem captcha e sem a tela que o robô `vigiar_ie` lia.
//
// Aqui só a regra, sem banco e sem rede: o que é uma linha válida, o que o
// código quer dizer, quando o arquivo não merece confiança e o resultado de
// cada empresa. O download está em ./baixar.ts e a gravação em ./servidor.ts.
//
// O endereço só responde em HTTP, sem criptografia. O conteúdo é tratado como
// não confiável: qualquer dúvida derruba a rodada inteira e o que estava
// gravado fica como estava.

import type { SituacaoDaIE } from "../inscricaoEstadual";

// ─── A linha do arquivo ──────────────────────────────────────────────────────

export const ARQUIVOS = ["ativos", "cancelados"] as const;
export type Arquivo = (typeof ARQUIVOS)[number];

export type LinhaDoArquivo = { ie: string; cnpj: string; mes: string | null; codigo: string; situacao: SituacaoDaIE };

// IE (10) ; CNPJ (14, com as letras do formato novo) ; AAAAMM ou vazio ;
// código da situação (8) ; CEP (5) ; CNAE (7).
const FORMATO = /^(\d{10});([0-9A-Z]{12}\d{2});(\d{6}|);(\d{8});\d{5};\d{7}$/;

/**
 * O primeiro dígito do código é a situação, em toda a tabela da Receita (4.169
 * códigos, conferidos em 16/12/2026): 1 ativo, 7 paralisado, 8 baixado e 9
 * cancelado. Os outros sete são o regime e o prazo de pagamento, que o
 * Connect não usa. Vale a regra, e não a tabela guardada: 33 linhas do arquivo
 * do dia tinham código que a tabela publicada ainda não lista.
 */
export function situacaoDoCodigo(codigo: string): SituacaoDaIE | null {
  switch (codigo[0]) {
    case "1": return "ATIVA";
    case "7": return "PARALISADA";
    case "8": return "BAIXADA";
    case "9": return "CANCELADA";
    default: return null;
  }
}

/** A linha lida, ou nulo quando ela não é do formato ou está no arquivo errado. */
export function lerLinha(texto: string, arquivo: Arquivo): LinhaDoArquivo | null {
  const m = FORMATO.exec(texto);
  if (!m) return null;
  const situacao = situacaoDoCodigo(m[4]!);
  if (!situacao || (situacao === "ATIVA") !== (arquivo === "ativos")) return null;
  return { ie: m[1]!, cnpj: m[2]!, mes: m[3] || null, codigo: m[4]!, situacao };
}

/** "202308" → "08/2023"; mês que não existe vira nulo. */
export function mesLegivel(mes: string | null): string | null {
  if (!mes || !/^\d{4}(0[1-9]|1[0-2])$/.test(mes)) return null;
  return `${mes.slice(4)}/${mes.slice(0, 4)}`;
}

// ─── O cadastro ──────────────────────────────────────────────────────────────

/**
 * A inscrição do cadastro como no arquivo: dez dígitos, com os zeros à
 * esquerda que alguém pode não ter digitado. Nulo quando não é uma inscrição
 * do PR (dígitos demais ou de menos).
 */
export function ieDoPr(valor: string | null | undefined): string | null {
  const d = (valor ?? "").replace(/\D/g, "");
  return d.length >= 8 && d.length <= 10 ? d.padStart(10, "0") : null;
}

/** O CNPJ sem pontuação, com as letras do formato novo; nulo se não tiver 14. */
export function cnpjLimpo(valor: string | null | undefined): string | null {
  const c = (valor ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "");
  return c.length === 14 ? c : null;
}

/** "9012345678" → "90123456-78", como a Receita do PR escreve. */
export function formatarIE(ie: string): string {
  return /^\d{10}$/.test(ie) ? `${ie.slice(0, 8)}-${ie.slice(8)}` : ie;
}

// ─── O que o arquivo disse de cada empresa ───────────────────────────────────

export const RESULTADOS = ["ENCONTRADA", "AUSENTE", "OUTRO_CNPJ", "FORA_DO_PADRAO", "SEM_CNPJ", "SEM_INSCRICAO"] as const;
export type ResultadoNoArquivo = (typeof RESULTADOS)[number];

export function ehResultado(v: string | null | undefined): v is ResultadoNoArquivo {
  return (RESULTADOS as readonly string[]).includes(v ?? "");
}

/** O cadastro é que precisa de conferência: a situação gravada não muda. */
export const CONFERIR_O_CADASTRO: readonly ResultadoNoArquivo[] = ["OUTRO_CNPJ", "FORA_DO_PADRAO", "SEM_CNPJ"];

export type Achados = {
  /** Por inscrição; "CONFLITO" quando ela aparece mais de uma vez. */
  porIE: ReadonlyMap<string, LinhaDoArquivo | "CONFLITO">;
  /** As linhas de cada CNPJ da carteira. */
  porCnpj: ReadonlyMap<string, readonly LinhaDoArquivo[]>;
};

export type EmpresaParaCasar = { stateRegistration: string | null; cnpj: string | null };

export type Leitura = {
  resultado: ResultadoNoArquivo;
  situacao: SituacaoDaIE | null;
  codigo: string | null;
  mes: string | null;
  /** Outra inscrição, ativa, do mesmo CNPJ. Só sugestão: quem grava é uma pessoa. */
  sugestao: string | null;
};

/**
 * O resultado de uma empresa. Nulo quando não há o que registrar: a inscrição
 * apareceu duas vezes no arquivo (não dá para saber qual vale), ou a empresa não
 * tem inscrição e o CNPJ dela também não está lá (prestador de serviço).
 */
export function casarEmpresa(e: EmpresaParaCasar, achados: Achados): Leitura | null {
  const cnpj = cnpjLimpo(e.cnpj);
  const temIE = /\d/.test(e.stateRegistration ?? "");
  const ie = ieDoPr(e.stateRegistration);
  const ativas = (cnpj ? (achados.porCnpj.get(cnpj) ?? []) : []).filter((l) => l.situacao === "ATIVA" && l.ie !== ie);
  // Com duas ativas além da do cadastro, sugerir uma seria palpite.
  const sugestao = ativas.length === 1 ? ativas[0]!.ie : null;
  const vazio = { situacao: null, codigo: null, mes: null, sugestao };

  if (!temIE) return sugestao ? { resultado: "SEM_INSCRICAO", ...vazio } : null;
  if (!ie) return { resultado: "FORA_DO_PADRAO", ...vazio };
  const linha = achados.porIE.get(ie);
  if (linha === "CONFLITO") return null;
  if (!cnpj) return { resultado: "SEM_CNPJ", ...vazio };
  if (!linha) return { resultado: "AUSENTE", ...vazio, situacao: "AUSENTE" };
  if (linha.cnpj !== cnpj) return { resultado: "OUTRO_CNPJ", ...vazio };
  return {
    resultado: "ENCONTRADA",
    situacao: linha.situacao,
    codigo: linha.codigo,
    mes: linha.mes,
    // Quem está ativa não precisa de outra inscrição.
    sugestao: linha.situacao === "ATIVA" ? null : sugestao,
  };
}

// ─── As travas do arquivo ────────────────────────────────────────────────────

/** Menos linhas que isto não é o arquivo do estado (em 16/12/2026: 484.518 e 118.757). */
export const MINIMO_DE_LINHAS: Record<Arquivo, number> = { ativos: 300_000, cancelados: 60_000 };
/** Quanto a quantidade de linhas pode mudar da última rodada boa para esta. */
export const VARIACAO_MAXIMA = 0.05;
/** …e quanto a folga cresce por dia sem rodada boa, para a trava não se fechar para sempre. */
export const VARIACAO_POR_DIA = 0.002;
/** Linhas fora do formato que a rodada ignora; acima disso, o arquivo mudou. */
export const LINHAS_ESTRANHAS_TOLERADAS = 20;

export type Contagem = { linhas: number; estranhas: number; arquivoDe: Date };
export type RodadaAnterior = { linhasAtivos: number; linhasCancelados: number; arquivoDe: Date; em: Date };

const inteiro = (n: number) => new Intl.NumberFormat("pt-BR").format(n);

/** Por que os arquivos do dia não merecem confiança; nulo quando merecem. */
export function motivoParaRecusar(c: Record<Arquivo, Contagem>, anterior: RodadaAnterior | null, agora: Date): string | null {
  for (const a of ARQUIVOS) {
    const { linhas, estranhas, arquivoDe } = c[a];
    if (estranhas > LINHAS_ESTRANHAS_TOLERADAS) return `O arquivo de ${a} veio com ${inteiro(estranhas)} linhas fora do formato. A Receita pode ter mudado o arquivo.`;
    if (linhas < MINIMO_DE_LINHAS[a]) return `O arquivo de ${a} veio com ${inteiro(linhas)} inscrições, menos do que o mínimo esperado (${inteiro(MINIMO_DE_LINHAS[a])}).`;
    if (arquivoDe.getTime() > agora.getTime() + 86_400_000) return `O arquivo de ${a} veio com data no futuro.`;
    if (!anterior) continue;
    if (arquivoDe.getTime() < anterior.arquivoDe.getTime() - 86_400_000) return `O arquivo de ${a} é mais antigo que o da última conferência.`;
    const antes = a === "ativos" ? anterior.linhasAtivos : anterior.linhasCancelados;
    const dias = Math.max(0, (agora.getTime() - anterior.em.getTime()) / 86_400_000);
    if (antes > 0 && Math.abs(linhas - antes) / antes > VARIACAO_MAXIMA + VARIACAO_POR_DIA * dias) {
      return `O arquivo de ${a} passou de ${inteiro(antes)} para ${inteiro(linhas)} inscrições desde a última conferência, uma mudança grande demais.`;
    }
  }
  return null;
}

// ─── As travas da carteira ───────────────────────────────────────────────────

/** Até tantas empresas saindo de ativa no mesmo dia, a rodada segue. */
export const QUEDA_TOLERADA = 10;
export const QUEDA_PROPORCIONAL = 0.1;
/** Na primeira rodada: com a carteira deste tamanho, ao menos esta parte precisa ser achada. */
export const CARTEIRA_PARA_COMPARAR = 20;
export const PARTE_ACHADA_MINIMA = 0.3;

/**
 * O arquivo passou, mas o efeito na carteira não é crível: clientes demais
 * saindo de ativa de uma vez. A coordenação pode conferir e mandar aplicar.
 */
export function motivoPelaCarteira(p: { comInscricao: number; achadas: number; ativasAntes: number; saindoDeAtiva: number }): string | null {
  if (p.comInscricao >= CARTEIRA_PARA_COMPARAR && p.achadas / p.comInscricao < PARTE_ACHADA_MINIMA) {
    return `Só ${inteiro(p.achadas)} das ${inteiro(p.comInscricao)} inscrições da carteira estão nos arquivos da Receita.`;
  }
  if (p.saindoDeAtiva > Math.max(QUEDA_TOLERADA, p.ativasAntes * QUEDA_PROPORCIONAL)) {
    return `${inteiro(p.saindoDeAtiva)} empresas deixariam de estar ativas de uma vez.`;
  }
  return null;
}

// ─── O relógio ───────────────────────────────────────────────────────────────

/** A Receita gera os arquivos por volta das 5h; a rotina olha a partir das 7h de Brasília. */
export const HORA_DA_ROTINA = 7;
export const TENTATIVAS_POR_DIA = 3;
export const ESPERA_ENTRE_TENTATIVAS_MS = 2 * 60 * 60 * 1000;
/** Rodada que não terminou neste prazo morreu no meio (deploy, queda). */
export const PRAZO_DA_RODADA_MS = 15 * 60 * 1000;
/** "Atualizar agora": de quanto em quanto tempo. */
export const ESPERA_DO_ATUALIZAR_MS = 30 * 60 * 1000;

export const STATUS_DA_RODADA = ["RODANDO", "CONCLUIDA", "ABORTADA", "FALHOU"] as const;
export type StatusDaRodada = (typeof STATUS_DA_RODADA)[number];

export type RodadaDoDia = { status: string; automatica: boolean; createdAt: Date };

/**
 * O número da tentativa automática de agora, ou nulo quando não é hora: antes
 * das 7h, com a rodada do dia já feita, com outra em andamento, depois de três
 * tentativas ou a menos de duas horas da última.
 */
export function tentativaDaVez(doDia: readonly RodadaDoDia[], horaDeBrasilia: number, agora: Date): number | null {
  if (horaDeBrasilia < HORA_DA_ROTINA) return null;
  if (doDia.some((r) => r.status === "CONCLUIDA")) return null;
  const idade = (r: RodadaDoDia) => agora.getTime() - r.createdAt.getTime();
  if (doDia.some((r) => r.status === "RODANDO" && idade(r) < PRAZO_DA_RODADA_MS)) return null;
  const automaticas = doDia.filter((r) => r.automatica);
  if (automaticas.length >= TENTATIVAS_POR_DIA) return null;
  if (doDia.some((r) => idade(r) < ESPERA_ENTRE_TENTATIVAS_MS)) return null;
  return automaticas.length + 1;
}

/** Mais mudanças que isto num dia viram um aviso só, com a contagem. */
export const AVISOS_POR_RODADA = 5;

/** O dia do arquivo já passou demais: a Receita parou de publicar, ou o endereço mudou. */
export const DIAS_PARA_ARQUIVO_VELHO = 5;
export function arquivoVelho(arquivoDe: Date, agora: Date): boolean {
  return agora.getTime() - arquivoDe.getTime() > DIAS_PARA_ARQUIVO_VELHO * 86_400_000;
}
