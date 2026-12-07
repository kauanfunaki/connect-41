import { beforeEach, describe, expect, it, vi } from "vitest";

// A lista de estabelecimentos da raiz guardada por um minuto entre requisições
// (MEL-1133, 07/12/2026): toda tela do Fiscal no modo motor começa por ela.
vi.mock("server-only", () => ({}));

const m = vi.hoisted(() => ({ listarEmpresas: vi.fn() }));

vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({ company: { findMany: async () => [] } }) }));
vi.mock("@/lib/sped/credenciais", () => ({ credenciaisDoSped: async () => ({ baseUrl: "https://motor.exemplo", token: "t", tokenEscrita: null }) }));
vi.mock("@/lib/sped/raizes", () => ({ raizesDoAlcance: async () => new Set(["12345678"]) }));
vi.mock("@/lib/fiscal/local/servidor", () => ({ lerEstadoFiscalLocal: async () => null }));
vi.mock("@/app/(app)/documentos-fiscais/alcance", () => ({ alcanceDaEquipe: () => ({}) }));
vi.mock("@/lib/sped/motor", () => ({ criarClienteDoMotor: () => ({ listarEmpresas: m.listarEmpresas }) }));

const { estabelecimentosDaRaiz, esquecerEstabelecimentos } = await import("./servidor");

let tenant = 0;
beforeEach(() => {
  m.listarEmpresas.mockReset().mockResolvedValue({ itens: [], proximo_cursor: null });
  tenant++;
});

describe("estabelecimentos da raiz guardados entre requisições", () => {
  it("a segunda tela no mesmo minuto não lê o motor de novo", async () => {
    await estabelecimentosDaRaiz(`t${tenant}`, "12345678");
    await estabelecimentosDaRaiz(`t${tenant}`, "12345678");
    expect(m.listarEmpresas).toHaveBeenCalledTimes(1);
  });

  it("cada escritório tem a sua lista", async () => {
    await estabelecimentosDaRaiz(`t${tenant}`, "12345678");
    await estabelecimentosDaRaiz(`t${tenant}-outro`, "12345678");
    expect(m.listarEmpresas).toHaveBeenCalledTimes(2);
  });

  it("depois da edição pelas Configurações, a lista é lida de novo", async () => {
    await estabelecimentosDaRaiz(`t${tenant}`, "12345678");
    esquecerEstabelecimentos(`t${tenant}`, "12345678");
    await estabelecimentosDaRaiz(`t${tenant}`, "12345678");
    expect(m.listarEmpresas).toHaveBeenCalledTimes(2);
  });

  it("a leitura que falhou não fica guardada", async () => {
    m.listarEmpresas.mockRejectedValueOnce(new Error("motor fora"));
    await expect(estabelecimentosDaRaiz(`t${tenant}`, "12345678")).rejects.toThrow("motor fora");
    await estabelecimentosDaRaiz(`t${tenant}`, "12345678");
    expect(m.listarEmpresas).toHaveBeenCalledTimes(2);
  });

  it("passado o minuto, lê de novo", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-07T12:00:00Z") });
    try {
      await estabelecimentosDaRaiz(`t${tenant}`, "12345678");
      vi.setSystemTime(new Date("2026-12-07T12:01:01Z"));
      await estabelecimentosDaRaiz(`t${tenant}`, "12345678");
      expect(m.listarEmpresas).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
