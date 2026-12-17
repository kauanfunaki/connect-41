// BUG-1415: antes da migration do FUN-1274, as tabelas do histórico não existem
// (P2021). A leitura conta como nada informado; outro erro continua subindo.

import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({}) }));

import { semTabelaVazio } from "./historicoAnteriorServidor";

describe("semTabelaVazio", () => {
  it("devolve a leitura quando a tabela existe", async () => {
    await expect(semTabelaVazio(Promise.resolve([1, 2]), [])).resolves.toEqual([1, 2]);
  });

  it("devolve o vazio quando a tabela ainda não existe (P2021)", async () => {
    const semTabela = Object.assign(new Error("The table `dp2_saldo_inicial_pessoas` does not exist"), { code: "P2021" });
    await expect(semTabelaVazio(Promise.reject(semTabela), null)).resolves.toBeNull();
  });

  it("deixa subir qualquer outro erro", async () => {
    const outro = Object.assign(new Error("conexão"), { code: "P1001" });
    await expect(semTabelaVazio(Promise.reject(outro), [])).rejects.toBe(outro);
  });
});
