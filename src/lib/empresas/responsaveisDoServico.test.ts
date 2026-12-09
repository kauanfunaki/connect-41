import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  alternarResponsavel,
  destinatariosDaEmpresa,
  nomesAVista,
  principalDaLista,
  responsaveisPorEmpresa,
  textoDosNomes,
} from "./responsaveisDoServico";

// Mais de um responsável por setor contratado (09/12/2026, MEL-1283).

describe("os nomes ao lado dos avatares (escolha 1.1 A)", () => {
  it("um, dois, e dois com 'e mais N'", () => {
    expect(textoDosNomes([])).toBe("");
    expect(textoDosNomes(["Bruno Lima"])).toBe("Bruno Lima");
    expect(textoDosNomes(["Bruno Lima", "Carla Melo"])).toBe("Bruno Lima e Carla Melo");
    expect(textoDosNomes(["Bruno Lima", "Carla Melo", "Diego Alves"])).toBe("Bruno Lima, Carla Melo e mais 1");
    expect(textoDosNomes(["Bruno Lima", "Carla Melo", "Diego Alves", "Fernanda Reis", "João Paulo"])).toBe("Bruno Lima, Carla Melo e mais 3");
  });

  it("separa os nomes escritos de quem fica no 'e mais N', na ordem da lista", () => {
    expect(nomesAVista(["A", "B", "C", "D"])).toEqual({ aVista: ["A", "B"], resto: 2 });
    expect(nomesAVista(["A"])).toEqual({ aVista: ["A"], resto: 0 });
  });
});

describe("a lista e o principal", () => {
  it("quem entra vai para o fim; o principal só muda quando ele mesmo sai", () => {
    expect(alternarResponsavel(["u1"], "u2", true)).toEqual(["u1", "u2"]);
    expect(alternarResponsavel(["u1", "u2"], "u2", true)).toEqual(["u1", "u2"]);
    expect(alternarResponsavel(["u1", "u2", "u3"], "u1", false)).toEqual(["u2", "u3"]);
    expect(principalDaLista(["u2", "u3"])).toBe("u2");
    expect(principalDaLista([])).toBeNull();
  });

  it("agrupa por empresa na ordem lida, sem repetir quem cuida de dois setores", () => {
    const linhas = [
      { userId: "u1", companyId: "c1", sectorCode: "fiscal" },
      { userId: "u2", companyId: "c1", sectorCode: "fiscal" },
      { userId: "u1", companyId: "c1", sectorCode: "dp" },
      { userId: "u3", companyId: "c2", sectorCode: "dp" },
    ];
    expect(responsaveisPorEmpresa(linhas)).toEqual(
      new Map([
        ["c1", ["u1", "u2"]],
        ["c2", ["u3"]],
      ])
    );
    expect(responsaveisPorEmpresa(linhas, "dp")).toEqual(
      new Map([
        ["c1", ["u1"]],
        ["c2", ["u3"]],
      ])
    );
  });
});

describe("os avisos vão para todos os responsáveis (escolha 1.2)", () => {
  it("todos os responsáveis e o da empresa, sem repetir", () => {
    expect(destinatariosDaEmpresa(["u1", "u2"], "u9")).toEqual(["u1", "u2", "u9"]);
    expect(destinatariosDaEmpresa(["u1", "u2"], "u2")).toEqual(["u1", "u2"]);
    expect(destinatariosDaEmpresa([], null)).toEqual([]);
  });
});

describe("migration 20261209100000_responsaveis_dos_servicos", () => {
  const sql = readFileSync(
    path.resolve(__dirname, "..", "..", "..", "prisma", "migrations", "20261209100000_responsaveis_dos_servicos", "migration.sql"),
    "utf8"
  );

  it("copia o responsável de hoje para a lista, como o primeiro", () => {
    const copia = sql.replace(/\s+/g, " ");
    expect(copia).toContain(
      "INSERT INTO `company_service_responsibles` (`serviceId`, `userId`, `tenantId`, `createdAt`) SELECT cs.`id`, cs.`responsibleUserId`, cs.`tenantId`, CURRENT_TIMESTAMP(3) FROM `company_services` cs WHERE cs.`responsibleUserId` IS NOT NULL;"
    );
  });

  it("é só aditiva: não apaga coluna, tabela nem chave", () => {
    const semComentario = sql.replace(/--.*$/gm, "");
    expect(semComentario).not.toMatch(/\bDROP\b/i);
    expect(semComentario).not.toMatch(/\bDELETE\s+FROM\b/i);
  });
});
