import { describe, expect, it } from "vitest";
import { comAtalhosDaPlataforma } from "./telasDoMenuDoSetor";
import { montarMenuDoSetor } from "./menuDoSetor";

// O atalho "Backup" no menu da Tech (09/12/2026, FUN-1296, escolha 4.1): só
// para o Super Admin, no grupo Operação, levando à tela das Configurações.

const ORQUESTRADOR = { code: "tech_ops_center", label: "Orquestrador", href: "/ops" };

describe("atalhos de plataforma no menu do setor", () => {
  it("o Super Admin na Tech ganha o Backup, que leva a /admin/backup", () => {
    expect(comAtalhosDaPlataforma([ORQUESTRADOR], "tech", "SUPER_ADMIN")).toEqual([ORQUESTRADOR, { code: "plataforma_backup", label: "Backup", href: "/admin/backup" }]);
  });

  it("ninguém mais vê: nem o Administrador, nem o Super Admin em outro setor ou em Todos os setores", () => {
    for (const papel of ["ADMIN", "SECTOR_ADMIN", "SECTOR_USER", "READONLY"]) expect(comAtalhosDaPlataforma([ORQUESTRADOR], "tech", papel), papel).toEqual([ORQUESTRADOR]);
    expect(comAtalhosDaPlataforma([], "bpo", "SUPER_ADMIN")).toEqual([]);
    expect(comAtalhosDaPlataforma([], null, "SUPER_ADMIN")).toEqual([]);
  });

  it("no menu, o Backup entra no grupo Operação, com o Orquestrador", () => {
    const blocos = montarMenuDoSetor(comAtalhosDaPlataforma([ORQUESTRADOR], "tech", "SUPER_ADMIN"), undefined, "tech");
    const operacao = blocos.find((b) => b.grupo === "Operação");
    expect(operacao?.tipo).toBe("grupo");
    if (operacao?.tipo === "grupo") expect(operacao.entradas.map((e) => e.tela.code)).toEqual(["tech_ops_center", "plataforma_backup"]);
  });
});
