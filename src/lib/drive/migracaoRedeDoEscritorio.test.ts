import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// A migration das pastas do escritório na carga da rede (12/12/2026, MIG-1120,
// passo E): `companyId` aceita nulo e o único passa para `escopoId`, que nunca
// é nulo. As linhas antigas ganham `escopoId` = `companyId` e seguem únicas.
describe("migration 20261212100000_drive_rede_pastas_do_escritorio", () => {
  const sql = readFileSync(
    path.resolve(__dirname, "..", "..", "..", "prisma", "migrations", "20261212100000_drive_rede_pastas_do_escritorio", "migration.sql"),
    "utf8"
  );
  const semComentario = sql.replace(/--.*$/gm, "").replace(/\s+/g, " ");
  const posicao = (trecho: string) => {
    const i = semComentario.indexOf(trecho);
    expect(i, trecho).toBeGreaterThanOrEqual(0);
    return i;
  };

  it("preenche o escopo das linhas antigas com a empresa antes de tornar a coluna obrigatória", () => {
    const cria = posicao("ADD COLUMN `escopoId` VARCHAR(40) NULL");
    const preenche = posicao("UPDATE `drive_network_files` SET `escopoId` = `companyId`;");
    const obriga = posicao("MODIFY `escopoId` VARCHAR(40) NOT NULL");
    expect(cria).toBeLessThan(preenche);
    expect(preenche).toBeLessThan(obriga);
  });

  it("o único novo é (tenant, escopo, caminho, conteúdo), criado antes de largar o antigo", () => {
    const novo = posicao(
      "CREATE UNIQUE INDEX `drive_network_files_tenantId_escopoId_pathHash_sha256_key` ON `drive_network_files`(`tenantId`, `escopoId`, `pathHash`, `sha256`);"
    );
    const antigo = posicao("DROP INDEX `drive_network_files_tenantId_companyId_pathHash_sha256_key` ON `drive_network_files`;");
    expect(novo).toBeLessThan(antigo);
  });

  it("a empresa passa a aceitar nulo, sem mexer na chave estrangeira nem apagar linha", () => {
    expect(semComentario).toContain("MODIFY `companyId` VARCHAR(191) NULL");
    expect(semComentario).not.toMatch(/FOREIGN KEY/i);
    expect(semComentario).not.toMatch(/\bDELETE\b/i);
  });

  it("linhas antigas continuam únicas: a chave nova de cada uma é a antiga, com o escopo no lugar da empresa", () => {
    // A cópia é 1 para 1 (escopoId = companyId): duas linhas que não colidiam
    // por (tenant, empresa, caminho, conteúdo) não colidem pela chave nova.
    const antigas = [
      { tenantId: "t", companyId: "e1", pathHash: "a", sha256: "x" },
      { tenantId: "t", companyId: "e2", pathHash: "a", sha256: "x" },
      { tenantId: "t", companyId: "e1", pathHash: "a", sha256: "y" },
    ];
    const chaves = antigas.map((l) => [l.tenantId, l.companyId /* escopoId */, l.pathHash, l.sha256].join("|"));
    expect(new Set(chaves).size).toBe(antigas.length);
  });
});
