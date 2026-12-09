import { describe, expect, it } from "vitest";
import { duracaoLegivel, lerDetalhes, linhasDasCopias, linhasDosTestes, type CopiaGravada, type RodadaGravada } from "./linhas";

// As linhas das abas Cópias e Testes (09/12/2026, FUN-1296).

const copia = (id: string, rodada: string, parte: string, iso: string, extra: Partial<CopiaGravada> = {}): CopiaGravada => ({
  id,
  codigo: id.slice(0, 8),
  rodada,
  parte,
  tiradaEm: new Date(iso),
  tamanho: 100,
  novo: 10,
  caminhos: [],
  ...extra,
});

const rodada = (r: Partial<RodadaGravada> & Pick<RodadaGravada, "id" | "tipo" | "rodada" | "ok">): RodadaGravada => ({
  iniciadaEm: new Date("2026-12-09T03:15:00-03:00"),
  terminadaEm: new Date("2026-12-09T03:26:00-03:00"),
  motivo: null,
  pedidoId: null,
  tamanhoNoDestino: null,
  novoNoDestino: null,
  detalhes: lerDetalhes({ duracaoSeg: 660, manifesto: { ultima_migration: "m1", contagens: { users: 96 } } }),
  ...r,
});

describe("as linhas das cópias", () => {
  it("uma linha por rodada, com banco e pastas juntos, e a falha sem cópia em vermelho", () => {
    const copias = [
      copia("aaaaaaaa1", "R9", "mysql", "2026-12-09T03:15:00-03:00"),
      copia("bbbbbbbb1", "R9", "manifesto", "2026-12-09T03:15:01-03:00"),
      copia("cccccccc1", "R9", "volumes", "2026-12-09T03:21:00-03:00", { caminhos: ["/volumes/storage"] }),
      copia("aaaaaaaa2", "R8", "mysql", "2026-12-08T03:15:00-03:00"),
    ];
    const rodadas = [rodada({ id: "r9", tipo: "backup", rodada: "R9", ok: true }), rodada({ id: "r7", tipo: "backup", rodada: "R7", ok: false, motivo: "não conectou", terminadaEm: new Date("2026-12-07T03:20:00-03:00") })];
    const linhas = linhasDasCopias(copias, rodadas);
    expect(linhas.map((l) => l.chave)).toEqual(["R9", "R8", "falha:r7"]);
    const r9 = linhas[0]!;
    if (r9.tipo !== "copia") throw new Error("esperava cópia");
    expect(r9.banco?.codigo).toBe("aaaaaaaa");
    expect(r9.novo).toBe(30);
    expect(r9.duracaoSeg).toBe(660);
    expect(r9.ultimaMigration).toBe("m1");
    expect(r9.pastas?.faltam).toContain("documents");
    expect(r9.motivos).toEqual(["diaria", "semanal", "mensal"]);
    expect(linhas[2]).toMatchObject({ tipo: "falha", motivo: "não conectou" });
  });
});

describe("as linhas dos testes", () => {
  it("quem pediu, a cópia testada e as contagens que bateram (com a margem do manifesto)", () => {
    const t = rodada({
      id: "t1",
      tipo: "teste",
      rodada: "T1",
      ok: true,
      pedidoId: "p1",
      detalhes: lerDetalhes({
        duracaoSeg: 1080,
        teste: { snapshot: "aaaaaaaa", tabelas: 312, contagens: { users: { esperado: 96, obtido: 96 }, logs: { esperado: 100_000, obtido: 100_400 }, x: { esperado: 10, obtido: null } } },
      }),
    });
    const [linha] = linhasDosTestes([t, rodada({ id: "b", tipo: "backup", rodada: "R", ok: true })], new Map([["p1", "Kauan"]]));
    expect(linha).toMatchObject({ quemPediu: "Kauan", copiaTestada: "aaaaaaaa", tabelas: 312, contagensQueBateram: 2, contagensConferidas: 3 });
    expect(linhasDosTestes([{ ...t, pedidoId: null }], new Map())[0]!.quemPediu).toBe("Automático");
  });

  it("detalhes gravados tortos viram o vazio", () => {
    expect(lerDetalhes("x")).toEqual({ manifesto: null, volumes: [], configuracao: null, teste: null, duracaoSeg: 0 });
  });

  it("duração legível", () => {
    expect(duracaoLegivel(40)).toBe("40 s");
    expect(duracaoLegivel(660)).toBe("11 min");
    expect(duracaoLegivel(3900)).toBe("1 h 05 min");
    expect(duracaoLegivel(null)).toBe("—");
  });
});
