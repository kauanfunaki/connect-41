import { describe, expect, it } from "vitest";
import { alcancaOItem, ondeNoSetor, podeCompartilharDoSetor, setoresValidos } from "./compartilhamento";
import { daLinhaDoBanco, ondeDasCompletas, podeCompartilharCredencial, podeEditarCredencial, podeExcluirCredencial, podeRevelarCredencial, visaoNaLista } from "./regrasDasSenhas";

// Compartilhar no Apoio (16/12/2026, FUN-1369): o setor dono, um que recebe e
// um terceiro, que não pode ver por nenhuma porta.
type Papel = "ADMIN" | "SECTOR_ADMIN" | "SECTOR_USER" | "READONLY";
const pessoa = (sectors: string[], role: Papel = "SECTOR_USER", userId = "u1") => ({ userId, role, sectors, subscriptionReadOnly: false }) as never;

const item = { sectorCode: "FISCAL", compartilhadoCom: ["CONTABIL"] };

describe("quem alcança um item compartilhado", () => {
  it("o dono e quem recebe; o terceiro setor não", () => {
    for (const regua of ["agir", "ver"] as const) {
      expect(alcancaOItem(pessoa(["FISCAL"]), item, regua)).toBe(true);
      expect(alcancaOItem(pessoa(["CONTABIL"]), item, regua)).toBe(true);
      expect(alcancaOItem(pessoa(["DP"]), item, regua)).toBe(false);
      expect(alcancaOItem(pessoa(["CONTABIL"]), { ...item, compartilhadoCom: [] }, regua)).toBe(false);
    }
  });

  it("a Diretoria lê fluxos e manuais, e não chega nas senhas", () => {
    expect(alcancaOItem(pessoa([], "READONLY"), item, "ver")).toBe(true);
    expect(alcancaOItem(pessoa([], "READONLY"), item, "agir")).toBe(false);
  });

  it("só a coordenação do setor dono compartilha", () => {
    expect(podeCompartilharDoSetor(pessoa(["FISCAL"], "SECTOR_ADMIN"), "FISCAL")).toBe(true);
    expect(podeCompartilharDoSetor(pessoa([], "ADMIN"), "FISCAL")).toBe(true);
    expect(podeCompartilharDoSetor(pessoa(["FISCAL"]), "FISCAL")).toBe(false);
    expect(podeCompartilharDoSetor(pessoa(["CONTABIL"], "SECTOR_ADMIN"), "FISCAL")).toBe(false);
  });

  it("a tela de um setor pede os dele e os compartilhados com ele", () => {
    expect(ondeNoSetor("CONTABIL")).toEqual({ OR: [{ sectorCode: "CONTABIL" }, { compartilhamentos: { some: { sectorCode: "CONTABIL" } } }] });
  });

  it("da lista pedida ficam os setores ativos, sem o dono e sem repetir", () => {
    expect(setoresValidos(["DP", "DP", "FISCAL", "EXTINTO", 3, null], ["FISCAL", "DP", "CONTABIL"], "FISCAL")).toEqual(["DP"]);
  });
});

describe("senha compartilhada", () => {
  const linha = { sectorCode: "FISCAL", visibility: "SETOR" as const, createdById: "u9", restrictions: [{ userId: "marcada" }], compartilhamentos: [{ sectorCode: "CONTABIL" }] };
  const senha = daLinhaDoBanco(linha);

  it("quem recebe vê e revela, e não edita, não exclui nem repassa — nem sendo coordenação", () => {
    for (const papel of ["SECTOR_USER", "SECTOR_ADMIN"] as const) {
      const ctx = pessoa(["CONTABIL"], papel);
      expect(visaoNaLista(ctx, senha)).toBe("completa");
      expect(podeRevelarCredencial(ctx, senha)).toBe(true);
      expect(podeEditarCredencial(ctx, senha)).toBe(false);
      expect(podeExcluirCredencial(ctx, senha)).toBe(false);
      expect(podeCompartilharCredencial(ctx, senha)).toBe(false);
    }
  });

  it("o terceiro setor não vê nem revela", () => {
    expect(visaoNaLista(pessoa(["DP"], "SECTOR_ADMIN"), senha)).toBeNull();
    expect(podeRevelarCredencial(pessoa(["DP"], "SECTOR_ADMIN"), senha)).toBe(false);
  });

  it("quem está em \"menos…\" continua sem ver, mesmo chegando pelo setor que recebe", () => {
    expect(podeRevelarCredencial(pessoa(["FISCAL", "CONTABIL"], "SECTOR_USER", "marcada"), senha)).toBe(false);
    expect(podeRevelarCredencial(pessoa(["CONTABIL"], "SECTOR_USER", "marcada"), senha)).toBe(false);
  });

  it("a pessoal não se compartilha, nem com uma linha sobrando no banco", () => {
    const pessoal = daLinhaDoBanco({ ...linha, visibility: "PESSOAL" });
    expect(visaoNaLista(pessoa(["CONTABIL"]), pessoal)).toBeNull();
    expect(podeCompartilharCredencial(pessoa(["FISCAL"], "SECTOR_ADMIN", "u9"), pessoal)).toBe(false);
  });

  it("a consulta da lista traz as compartilhadas só entre as do setor, nunca as pessoais", () => {
    const onde = ondeDasCompletas(pessoa(["CONTABIL"]), "CONTABIL") as { OR: Record<string, unknown>[] };
    const compartilhadas = onde.OR.filter((o) => "compartilhamentos" in o);
    expect(compartilhadas).toHaveLength(1);
    expect(compartilhadas[0]).toMatchObject({ visibility: "SETOR", compartilhamentos: { some: { sectorCode: "CONTABIL" } } });
    for (const o of onde.OR) expect("sectorCode" in o || "compartilhamentos" in o).toBe(true);
  });
});
