// As miniaturas dos arquivos que já estavam guardados antes da grade
// (18/12/2026, MEL-1478, I3) — a rodada única do scripts/miniaturas-dos-arquivos.ts.
//
// Anda pelos arquivos em lotes, pela ordem do id, só os PDFs e as fotos fora da
// lixeira que ainda não foram tentados (`thumbnailAt` nulo). Cada arquivo
// tentado fica anotado — com a miniatura ou só com a data da tentativa —, então
// rodar de novo continua de onde parou. `simular` só conta, sem ler nem gravar.

import { getPrisma } from "@/lib/prisma";
import type { Armazenamento } from "@/lib/financeiro/pendencias/armazenamento";
import { TAMANHO_MAXIMO_PARA_MINIATURA } from "./miniatura";
import { gerarMiniaturaDoArquivo, type ArquivoParaMiniatura, type ResultadoDaMiniatura } from "./miniaturaServidor";

/** Os tipos gravados que ganham miniatura (os de `tipoDaMiniatura`). */
export const TIPOS_COM_MINIATURA = ["application/pdf", "image/jpeg", "image/png", "image/gif", "image/webp", "image/tiff", "image/bmp", "image/avif"];

export type OpcoesDaRodada = {
  /** Quantos arquivos, no máximo, nesta rodada (o resto fica para a próxima). */
  limite: number;
  /** Só conta o que seria feito: não lê nem grava nada. */
  simular: boolean;
  /** Quantos por consulta ao banco. */
  lote?: number;
  /** Tenta de novo os que falharam antes (tentados e sem miniatura). */
  refazerFalhas?: boolean;
};

export type DependenciasDaRodada = {
  buscar: (depoisDe: string | null, quantos: number, refazerFalhas: boolean) => Promise<ArquivoParaMiniatura[]>;
  gerar: (a: ArquivoParaMiniatura) => Promise<ResultadoDaMiniatura>;
  /** O andamento, a cada lote. */
  avisar?: (texto: string) => void;
};

export type ResumoDaRodada = { vistos: number; bytes: number } & Record<ResultadoDaMiniatura, number>;

export async function gerarMiniaturasAntigas(opcoes: OpcoesDaRodada, deps: DependenciasDaRodada): Promise<ResumoDaRodada> {
  const lote = Math.max(1, Math.min(opcoes.lote ?? 50, 500));
  const resumo: ResumoDaRodada = { vistos: 0, bytes: 0, gerada: 0, "sem-miniatura": 0, falhou: 0, sumiu: 0 };
  let depoisDe: string | null = null;
  while (resumo.vistos < opcoes.limite) {
    const quantos = Math.min(lote, opcoes.limite - resumo.vistos);
    const arquivos = await deps.buscar(depoisDe, quantos, !!opcoes.refazerFalhas);
    if (arquivos.length === 0) break;
    for (const a of arquivos) {
      resumo.vistos++;
      resumo.bytes += a.sizeBytes;
      // Uma por vez: o servidor (ou o computador) de quem roda é o mesmo de sempre.
      if (!opcoes.simular) resumo[await deps.gerar(a)]++;
    }
    depoisDe = arquivos.at(-1)!.id;
    deps.avisar?.(
      opcoes.simular
        ? `${resumo.vistos} arquivos contados`
        : `${resumo.vistos} arquivos: ${resumo.gerada} com miniatura, ${resumo["sem-miniatura"]} sem tipo, ${resumo.falhou} falharam, ${resumo.sumiu} sumiram`
    );
    if (arquivos.length < quantos) break;
  }
  return resumo;
}

/** A busca no banco: os candidatos depois do `depoisDe`, pela ordem do id. */
export function buscarNoBanco(depoisDe: string | null, quantos: number, refazerFalhas: boolean): Promise<ArquivoParaMiniatura[]> {
  return getPrisma().driveFile.findMany({
    where: {
      deletedAt: null,
      mimeType: { in: TIPOS_COM_MINIATURA },
      sizeBytes: { gt: 0, lte: TAMANHO_MAXIMO_PARA_MINIATURA },
      thumbnailKey: null,
      ...(refazerFalhas ? {} : { thumbnailAt: null }),
      ...(depoisDe ? { id: { gt: depoisDe } } : {}),
    },
    orderBy: { id: "asc" },
    take: quantos,
    select: { id: true, tenantId: true, storageKey: true, mimeType: true, sizeBytes: true },
  });
}

/** As dependências de verdade: o banco e o armazenamento dos Arquivos. */
export function dependenciasDeVerdade(armazenamento: Pick<Armazenamento, "lerAnexo" | "gravarAnexos" | "apagarArquivos">, avisar?: (t: string) => void): DependenciasDaRodada {
  return { buscar: buscarNoBanco, gerar: (a) => gerarMiniaturaDoArquivo(a, armazenamento), avisar };
}

/** Lê `--limite=N` (ou `--limite N`), `--lote`, `--simular` e `--refazer-falhas` da linha de comando. */
export function lerArgumentos(argv: readonly string[]): OpcoesDaRodada | { erro: string } {
  const valor = (nome: string) => {
    const i = argv.findIndex((a) => a === `--${nome}` || a.startsWith(`--${nome}=`));
    if (i < 0) return undefined;
    return argv[i].includes("=") ? argv[i].split("=")[1] : argv[i + 1];
  };
  const numero = (nome: string, padrao: number) => {
    const v = valor(nome);
    if (v === undefined) return padrao;
    const n = Number(v);
    return Number.isInteger(n) && n > 0 ? n : NaN;
  };
  const limite = numero("limite", 1000);
  const lote = numero("lote", 50);
  if (Number.isNaN(limite)) return { erro: "--limite precisa de um número inteiro maior que zero." };
  if (Number.isNaN(lote)) return { erro: "--lote precisa de um número inteiro maior que zero." };
  return { limite, lote, simular: argv.includes("--simular"), refazerFalhas: argv.includes("--refazer-falhas") };
}
