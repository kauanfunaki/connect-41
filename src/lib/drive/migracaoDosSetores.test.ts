import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// A migration da pasta com mais de um setor (11/12/2026, MIG-1120, passo B): o
// setor de hoje de cada pasta, e de cada pasta do modelo, entra na lista nova.
describe("migration 20261211150000_drive_pasta_varios_setores", () => {
  const sql = readFileSync(
    path.resolve(__dirname, "..", "..", "..", "prisma", "migrations", "20261211150000_drive_pasta_varios_setores", "migration.sql"),
    "utf8"
  );
  const semComentario = sql.replace(/--.*$/gm, "").replace(/\s+/g, " ");

  it("leva o setor de cada pasta para a lista, com o escritório da pasta", () => {
    expect(semComentario).toContain(
      "INSERT IGNORE INTO `drive_folder_sectors` (`folderId`, `tenantId`, `sectorCode`) SELECT `id`, `tenantId`, `sectorCode` FROM `drive_folders` WHERE `sectorCode` IS NOT NULL AND `sectorCode` <> '';"
    );
  });

  it("leva o setor de cada pasta do modelo para a lista do modelo", () => {
    expect(semComentario).toContain(
      "INSERT IGNORE INTO `drive_template_folder_sectors` (`templateFolderId`, `sectorCode`) SELECT `id`, `sectorCode` FROM `drive_template_folders` WHERE `sectorCode` IS NOT NULL AND `sectorCode` <> '';"
    );
  });

  it("cria as tabelas antes de copiar, e as listas somem junto com a pasta", () => {
    expect(semComentario.indexOf("CREATE TABLE `drive_folder_sectors`")).toBeLessThan(semComentario.indexOf("INSERT IGNORE INTO `drive_folder_sectors`"));
    expect(semComentario).toMatch(/FOREIGN KEY \(`folderId`\) REFERENCES `drive_folders`\(`id`\) ON DELETE CASCADE/);
    expect(semComentario).toMatch(/FOREIGN KEY \(`templateFolderId`\) REFERENCES `drive_template_folders`\(`id`\) ON DELETE CASCADE/);
  });

  it("não apaga a coluna antiga: o código de antes ainda lê entre a migration e o deploy", () => {
    expect(semComentario).not.toMatch(/\bDROP\b/i);
    expect(semComentario).not.toMatch(/\bDELETE\s+FROM\b/i);
  });
});
