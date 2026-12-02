import { describe, expect, it } from "vitest";
import { rotuloDosSetores, TODOS_OS_SETORES, veTodosOsSetores } from "./todosOsSetores";

describe("veTodosOsSetores", () => {
  it("Super Admin, Administrador e Diretoria veem todos", () => {
    expect(veTodosOsSetores("SUPER_ADMIN")).toBe(true);
    expect(veTodosOsSetores("ADMIN")).toBe(true);
    expect(veTodosOsSetores("READONLY")).toBe(true);
  });
  it("coordenação e usuário de setor, não", () => {
    expect(veTodosOsSetores("SECTOR_ADMIN")).toBe(false);
    expect(veTodosOsSetores("SECTOR_USER")).toBe(false);
  });
});

describe("rotuloDosSetores", () => {
  it("quem vê todos aparece como Todos os setores, não com a lista marcada", () => {
    expect(rotuloDosSetores("SUPER_ADMIN", ["Contábil", "Fiscal", "DP"])).toBe(TODOS_OS_SETORES);
    expect(rotuloDosSetores("ADMIN", [])).toBe("Todos os setores");
  });
  it("os outros, os nomes por vírgula", () => {
    expect(rotuloDosSetores("SECTOR_ADMIN", ["Contábil", "Fiscal"])).toBe("Contábil, Fiscal");
  });
  it("sem setor, o vazio (padrão: travessão)", () => {
    expect(rotuloDosSetores("SECTOR_USER", [])).toBe("—");
    expect(rotuloDosSetores("SECTOR_USER", [], "Nenhum setor")).toBe("Nenhum setor");
  });
});
