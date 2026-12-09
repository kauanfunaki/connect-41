// O que a tela /admin/backup lê do banco (09/12/2026, FUN-1296). Quem chama
// já conferiu o Super Admin (a página faz `notFound()` antes).

import { getPrisma } from "@/lib/prisma";
import { isPrismaMissingTableError } from "@/lib/prismaErrors";
import { lerDetalhes, type CopiaGravada, type RodadaGravada } from "./linhas";
import { situacaoDosPassos, type SituacaoDoPasso, type TipoDePedido } from "./regras";
import type { ResultadoDoManual } from "./manual";
import { ID_DA_CHAVE } from "./backupServidor";

export type PedidoDaTela = {
  id: string;
  tipo: TipoDePedido;
  situacao: string;
  motivo: string | null;
  pedidoPorNome: string;
  pedidoEm: Date;
  pegoEm: Date | null;
  terminadoEm: Date | null;
};

export type ManualDaTela = {
  id: string;
  arquivo: string;
  sha256: string;
  tamanho: number | null;
  resultado: ResultadoDoManual;
  feitoEm: Date;
  ondeGuardou: string;
  registradoPorNome: string;
  ultimaMigration: string | null;
};

export type ChaveDaTela = {
  existe: boolean;
  pista: string | null;
  criadaPorNome: string | null;
  criadaEm: Date | null;
  ultimoContatoEm: Date | null;
  version: number;
};

export type PainelDoBackup =
  | { situacao: "sem-tabelas" }
  | {
      situacao: "ok";
      rodadas: RodadaGravada[];
      copias: CopiaGravada[];
      pedidos: PedidoDaTela[];
      abertos: Partial<Record<TipoDePedido, PedidoDaTela>>;
      manuais: ManualDaTela[];
      totalDeManuais: number;
      passos: SituacaoDoPasso[];
      chave: ChaveDaTela;
    };

const num = (v: bigint | null) => (v === null ? null : Number(v));

/** As rodadas mais novas: um ano de cópias diárias, mais os testes. */
const RODADAS_LIDAS = 400;

export async function lerPainelDoBackup(agora = new Date()): Promise<PainelDoBackup> {
  const db = getPrisma();
  try {
    const [rodadas, copias, pedidos, manuais, totalDeManuais, feitos, chave] = await Promise.all([
      db.backupRodada.findMany({ orderBy: { terminadaEm: "desc" }, take: RODADAS_LIDAS }),
      db.backupCopia.findMany({ orderBy: { tiradaEm: "desc" } }),
      db.backupPedido.findMany({ orderBy: { pedidoEm: "desc" }, take: 30 }),
      db.backupManual.findMany({ orderBy: { feitoEm: "desc" }, take: 50 }),
      db.backupManual.count(),
      db.backupPassoFeito.findMany({ orderBy: { feitoEm: "desc" }, take: 200, select: { passo: true, feitoEm: true, feitoPorNome: true } }),
      db.backupChaveDoServico.findUnique({ where: { id: ID_DA_CHAVE } }),
    ]);
    const pedidosDaTela: PedidoDaTela[] = pedidos.flatMap((p) =>
      p.tipo === "backup" || p.tipo === "teste"
        ? [{ id: p.id, tipo: p.tipo, situacao: p.situacao, motivo: p.motivo, pedidoPorNome: p.pedidoPorNome, pedidoEm: p.pedidoEm, pegoEm: p.pegoEm, terminadoEm: p.terminadoEm }]
        : [],
    );
    const abertos: Partial<Record<TipoDePedido, PedidoDaTela>> = {};
    for (const p of pedidosDaTela) if ((p.situacao === "PENDENTE" || p.situacao === "EM_ANDAMENTO") && !abertos[p.tipo]) abertos[p.tipo] = p;
    return {
      situacao: "ok",
      rodadas: rodadas.map((r) => ({
        id: r.id,
        tipo: r.tipo,
        rodada: r.rodada,
        iniciadaEm: r.iniciadaEm,
        terminadaEm: r.terminadaEm,
        ok: r.ok,
        motivo: r.motivo,
        pedidoId: r.pedidoId,
        tamanhoNoDestino: num(r.tamanhoNoDestino),
        novoNoDestino: num(r.novoNoDestino),
        detalhes: lerDetalhes(r.detalhes),
      })),
      copias: copias.map((c) => ({
        id: c.id,
        codigo: c.codigo,
        rodada: c.rodada,
        parte: c.parte,
        tiradaEm: c.tiradaEm,
        tamanho: num(c.tamanho),
        novo: num(c.novo),
        caminhos: Array.isArray(c.caminhos) ? c.caminhos.filter((x): x is string => typeof x === "string") : [],
      })),
      pedidos: pedidosDaTela,
      abertos,
      manuais: manuais.map((m) => ({
        id: m.id,
        arquivo: m.arquivo,
        sha256: m.sha256,
        tamanho: num(m.tamanho),
        resultado: m.resultado as ResultadoDoManual,
        feitoEm: m.feitoEm,
        ondeGuardou: m.ondeGuardou,
        registradoPorNome: m.registradoPorNome,
        ultimaMigration: m.ultimaMigration,
      })),
      totalDeManuais,
      passos: situacaoDosPassos(feitos, agora),
      chave: {
        existe: !!chave?.tokenHash,
        pista: chave?.pista ?? null,
        criadaPorNome: chave?.criadaPorNome ?? null,
        criadaEm: chave?.criadaEm ?? null,
        ultimoContatoEm: chave?.ultimoContatoEm ?? null,
        version: chave?.version ?? 0,
      },
    };
  } catch (err) {
    if (isPrismaMissingTableError(err)) return { situacao: "sem-tabelas" };
    throw err;
  }
}
