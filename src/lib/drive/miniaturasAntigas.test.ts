import { describe, expect, it, vi } from "vitest";

// A rodada única das miniaturas dos arquivos antigos (18/12/2026, MEL-1478):
// lotes pela ordem do id, limite, simulação sem ler nem gravar, e os argumentos
// da linha de comando. O banco é simulado por uma lista.

vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({}) }));

const { gerarMiniaturasAntigas, lerArgumentos } = await import("./miniaturasAntigas");

const candidatos = Array.from({ length: 7 }, (_, i) => ({ id: `a${i}`, tenantId: "t1", storageKey: `s3:t1/${i}.pdf`, mimeType: "application/pdf", sizeBytes: 100 }));

function bancoFalso() {
  const pedidos: { depoisDe: string | null; quantos: number }[] = [];
  const buscar = vi.fn(async (depoisDe: string | null, quantos: number) => {
    pedidos.push({ depoisDe, quantos });
    const desde = depoisDe ? candidatos.findIndex((c) => c.id === depoisDe) + 1 : 0;
    return candidatos.slice(desde, desde + quantos);
  });
  return { buscar, pedidos };
}

describe("gerarMiniaturasAntigas", () => {
  it("simular: conta tudo, em lotes, sem gerar nada", async () => {
    const banco = bancoFalso();
    const gerar = vi.fn();
    const r = await gerarMiniaturasAntigas({ limite: 100, lote: 3, simular: true }, { buscar: banco.buscar, gerar });
    expect(r).toMatchObject({ vistos: 7, bytes: 700, gerada: 0 });
    expect(gerar).not.toHaveBeenCalled();
    expect(banco.pedidos.map((p) => p.depoisDe)).toEqual([null, "a2", "a5"]);
  });

  it("respeita o limite e continua de onde parou na próxima rodada", async () => {
    const banco = bancoFalso();
    const gerar = vi.fn(async () => "gerada" as const);
    const r = await gerarMiniaturasAntigas({ limite: 4, lote: 3, simular: false }, { buscar: banco.buscar, gerar });
    expect(r).toMatchObject({ vistos: 4, gerada: 4 });
    expect(banco.pedidos).toEqual([
      { depoisDe: null, quantos: 3 },
      { depoisDe: "a2", quantos: 1 },
    ]);
  });

  it("conta cada resultado; arquivo que falha não para a rodada", async () => {
    const banco = bancoFalso();
    const resultados = ["gerada", "falhou", "sem-miniatura", "sumiu", "gerada", "gerada", "falhou"] as const;
    let i = 0;
    const avisos: string[] = [];
    const r = await gerarMiniaturasAntigas({ limite: 100, lote: 5, simular: false }, { buscar: banco.buscar, gerar: async () => resultados[i++], avisar: (t) => avisos.push(t) });
    expect(r).toEqual({ vistos: 7, bytes: 700, gerada: 3, falhou: 2, "sem-miniatura": 1, sumiu: 1 });
    expect(avisos).toHaveLength(2);
  });
});

describe("lerArgumentos", () => {
  it("padrões: 1000 arquivos, lotes de 50, para valer", () => {
    expect(lerArgumentos([])).toEqual({ limite: 1000, lote: 50, simular: false, refazerFalhas: false });
  });

  it("--limite=N, --limite N, --lote, --simular e --refazer-falhas", () => {
    expect(lerArgumentos(["--limite=20", "--simular"])).toMatchObject({ limite: 20, simular: true });
    expect(lerArgumentos(["--limite", "30", "--lote=10", "--refazer-falhas"])).toMatchObject({ limite: 30, lote: 10, refazerFalhas: true });
  });

  it("número errado: erro, sem rodar", () => {
    expect(lerArgumentos(["--limite=zero"])).toHaveProperty("erro");
    expect(lerArgumentos(["--lote=-3"])).toHaveProperty("erro");
  });
});
