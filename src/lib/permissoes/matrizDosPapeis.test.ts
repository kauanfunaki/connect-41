import { describe, expect, it } from "vitest";
import { matrizDosPapeis, ROTULO_DO_ALCANCE, type AlcanceDoPapel } from "./matrizDosPapeis";

/** A linha de um papel como "capacidade: alcance" — fácil de ler quando o teste falha. */
function linha(rotulo: string): Record<string, AlcanceDoPapel> {
  const l = matrizDosPapeis().find((x) => x.rotulo === rotulo);
  if (!l) throw new Error(`papel ${rotulo} fora da matriz`);
  return Object.fromEntries(l.celulas.map((c) => [c.chave, c.alcance]));
}

describe("matriz dos papéis, gerada das regras de papeis.ts", () => {
  it("tem os cinco papéis, com os nomes de ROLE_LABELS — o READONLY é a Diretoria", () => {
    expect(matrizDosPapeis().map((l) => l.rotulo)).toEqual(["Super Admin", "Administrador", "Gestor de setor", "Colaborador", "Diretoria"]);
  });

  it("Super Admin e Administrador fazem tudo em todos os setores", () => {
    for (const papel of ["Super Admin", "Administrador"]) {
      expect(linha(papel)).toEqual({ ver: "todos", agir: "todos", editar: "todos", excluir: "todos", exportar: "todos", configurar: "todos" });
    }
  });

  it("o gestor de setor cria e edita nos setores dele, sem excluir nem configurar", () => {
    expect(linha("Gestor de setor")).toEqual({ ver: "seus", agir: "seus", editar: "seus", excluir: "nenhum", exportar: "seus", configurar: "nenhum" });
  });

  it("o colaborador vê, age e exporta nos setores dele", () => {
    expect(linha("Colaborador")).toEqual({ ver: "seus", agir: "seus", editar: "nenhum", excluir: "nenhum", exportar: "seus", configurar: "nenhum" });
  });

  it("a Diretoria vê e exporta tudo, e não grava nada (FUN-962)", () => {
    expect(linha("Diretoria")).toEqual({ ver: "todos", agir: "nenhum", editar: "nenhum", excluir: "nenhum", exportar: "todos", configurar: "nenhum" });
  });

  it("os rótulos da célula", () => {
    expect(ROTULO_DO_ALCANCE).toEqual({ todos: "Todos os setores", seus: "Nos setores dela", nenhum: "—" });
  });
});
