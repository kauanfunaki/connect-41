import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

// A trava de empresa do DP (MEL-1142): a faixa "Trabalhando em" e a regra do
// setor no RH. A ficha cadastral e o informe de rendimentos usavam só a faixa
// (08/12/2026, BUG-1273): quem tem a regra "Só as clientes" baixava o PDF de
// uma empresa fora do seletor.

const foco = vi.hoisted(() => ({ recusa: null as string | null }));
const rh = vi.hoisted(() => ({ recusa: null as string | null }));
vi.mock("@/lib/empresas/focoServidor", () => ({ recusaDoFoco: vi.fn(async () => foco.recusa) }));
vi.mock("@/lib/setores/empresasDoRhServidor", () => ({ recusaDoRh: vi.fn(async () => rh.recusa) }));

const { recusaDoDp2 } = await import("./recusaDoDp2");
const ctx = { userId: "u1", tenantId: "t1", role: "SECTOR_USER", sectors: ["recrutamento"] } as never;

describe("recusaDoDp2", () => {
  it("soma a faixa e a regra do setor no RH", async () => {
    foco.recusa = null;
    rh.recusa = "Fora das empresas do seu setor.";
    expect(await recusaDoDp2(ctx, ["cliente"])).toBe("Fora das empresas do seu setor.");
    foco.recusa = "Fora da faixa.";
    expect(await recusaDoDp2(ctx, ["cliente"])).toBe("Fora da faixa.");
    foco.recusa = null;
    rh.recusa = null;
    expect(await recusaDoDp2(ctx, ["cliente"])).toBeNull();
  });
});

describe("as rotas de arquivo do DP passam pela trava inteira", () => {
  const RAIZ = path.join(process.cwd(), "src", "app", "api", "dp2");
  const rotas = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const p = path.join(dir, n);
      return statSync(p).isDirectory() ? rotas(p) : n === "route.ts" ? [p] : [];
    });

  it("a ficha cadastral e o informe de rendimentos usam recusaDoDp2", () => {
    for (const rota of ["cadastrais", "informe-rendimentos"]) {
      expect(readFileSync(path.join(RAIZ, rota, "route.ts"), "utf8"), rota).toMatch(/await recusaDoDp2\(ctx, \[/);
    }
  });

  it("nenhuma rota de /api/dp2 usa só a faixa (recusaDoFoco)", () => {
    const soAFaixa = rotas(RAIZ).filter((r) => /recusaDoFoco\(/.test(readFileSync(r, "utf8")));
    expect(soAFaixa.map((r) => path.relative(RAIZ, r))).toEqual([]);
  });
});
