// A IA das regras da pasta (17/12/2026, FUN-1420): nota recebida e contrato. A
// chamada passa pela fundação de IA do Connect (`gerarEstruturado`): o provedor e
// a chave são do escritório, o agente precisa estar ligado em Configurações ›
// Inteligência artificial, e cada chamada fica registrada com o custo.
//
// Além do teto do agente, cada regra tem o seu por mês (decisão R3). O gasto é
// contado pelas próprias execuções, ligadas à pasta da regra: a prévia de uma
// regra que ainda não foi salva entra na mesma conta.

import { gerarEstruturado } from "@/lib/ai";
import { somarGasto } from "@/lib/ia/custo";
import { inicioDoMesEmSaoPaulo } from "@/lib/ia/execucao";
import { getPrisma } from "@/lib/prisma";
import { centavosEmReais } from "./dinheiro";

/** O que liga a execução da IA à pasta da regra, em `agent_runs`. */
export const ENTIDADE_DA_PASTA = "pasta_dos_arquivos";

/** O teto em reais depende da tabela de preços; este vale mesmo para modelo sem preço conhecido. */
export const MAXIMO_DE_LEITURAS_NO_MES = 1_000;

/** Contrato longo: o começo traz as partes, o valor e o prazo. */
const MAXIMO_DE_TEXTO = 40_000;
/** O PDF escaneado vai inteiro para a IA; acima disto, não vai. */
export const MAXIMO_DO_ESCANEADO = 10 * 1024 * 1024;
export const MAXIMO_DE_PAGINAS_DO_ESCANEADO = 20;

const TEMPO_MAXIMO_MS = 60_000;

export type PedidoDeIa = {
  tenantId: string;
  folderId: string;
  tetoCentavos: number;
  agente: string;
  sistema: string;
  nome: string;
  esquema: Record<string, unknown>;
  /** O texto do PDF; vazio quando ele é imagem. */
  texto: string;
  arquivo: { nome: string; bytes: Uint8Array; paginas: number };
};

export type RespostaDaIa = { ok: true; valor: unknown } | { ok: false; motivo: string };

/** Quanto a regra já gastou com IA no mês, em centavos, e quantas leituras fez. */
export async function gastoDaRegra(tenantId: string, folderId: string, agora = new Date()) {
  const linhas = await getPrisma().agentRun.findMany({
    where: { tenantId, startedAt: { gte: inicioDoMesEmSaoPaulo(agora) }, entityType: ENTIDADE_DA_PASTA, entityId: folderId },
    select: { costCents: true },
  });
  return somarGasto(linhas);
}

/**
 * A recusa da fundação de IA em palavras, quando tentar de novo não resolve: o
 * agente desligado, a chave que falta, o teto do escritório. `null` na falha
 * passageira (a rede, o provedor fora), que a fila tenta de novo sozinha.
 */
export function motivoDaRecusa(mensagem: string): string | null {
  if (/desligad/i.test(mensagem)) return "A leitura por IA desta regra está desligada. Um administrador liga em Configurações › Inteligência artificial.";
  if (/chave/i.test(mensagem)) return "O escritório não tem chave de IA configurada. Um administrador configura em Configurações › Inteligência artificial.";
  if (/\bteto\b/i.test(mensagem)) return "O teto de IA do escritório para esta leitura, no mês, foi atingido.";
  if (/recusou|não concluiu/i.test(mensagem)) return "A IA não conseguiu ler este documento.";
  return null;
}

/** Pede a leitura à IA, com o esquema. Lança na falha passageira; o resto volta com o motivo. */
export async function lerComIa(p: PedidoDeIa): Promise<RespostaDaIa> {
  const escaneado = !p.texto.trim();
  if (escaneado && (p.arquivo.bytes.length > MAXIMO_DO_ESCANEADO || p.arquivo.paginas > MAXIMO_DE_PAGINAS_DO_ESCANEADO)) {
    return { ok: false, motivo: "O PDF é uma imagem (escaneado) e é grande demais para a IA ler: o limite é de 20 páginas e 10 MB." };
  }
  const gasto = await gastoDaRegra(p.tenantId, p.folderId);
  if (gasto.centavos >= p.tetoCentavos || gasto.chamadas >= MAXIMO_DE_LEITURAS_NO_MES) {
    return { ok: false, motivo: `O teto de IA desta regra no mês (R$ ${centavosEmReais(p.tetoCentavos)}) foi atingido. Aumente o teto na regra, ou tente de novo no mês que vem.` };
  }
  try {
    const { valor } = await gerarEstruturado({
      tenantId: p.tenantId,
      agentCode: p.agente,
      sistema: p.sistema,
      texto: escaneado ? "Leia o documento em anexo." : `Leia este documento:\n\n${p.texto.slice(0, MAXIMO_DE_TEXTO)}`,
      ...(escaneado ? { pdfBase64: Buffer.from(p.arquivo.bytes).toString("base64"), nomeDoArquivo: p.arquivo.nome.slice(0, 120) } : {}),
      nome: p.nome,
      schema: p.esquema,
      maxTokens: 2_048,
      // Chamada paga não se repete por dentro: quem tenta de novo é a fila.
      estrito: true,
      timeoutMs: TEMPO_MAXIMO_MS,
      store: false,
      esforco: "low",
      contexto: { trigger: "SISTEMA", entityType: ENTIDADE_DA_PASTA, entityId: p.folderId },
    });
    return { ok: true, valor };
  } catch (err) {
    const motivo = motivoDaRecusa(err instanceof Error ? err.message : "");
    if (motivo) return { ok: false, motivo };
    throw err;
  }
}
