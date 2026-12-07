import { describe, expect, it } from "vitest";
import type { UserRole } from "@/generated/prisma/enums";
import {
  ALCANCE_TOTAL,
  FORA_DO_RH_DO_SETOR,
  alcanceNoRh,
  filtrarNoAlcance,
  gravarEmpresasDoRh,
  lerEmpresasDoRh,
  motivoForaDoRh,
  type EmpresasDoRh,
} from "./empresasDoRh";

// "Empresas que o setor vê no RH" (06/12/2026, MEL-1142): o DP é o dono das
// telas de RH (as do DP 2 até 07/12/2026, MIG-1173) e o Recrutamento as recebe
// pelo "Também em". Perfis simulados de um e de dois setores, como pede a
// regra de teste de gate por setor.

const SETORES_DO_RH = ["dp", "recrutamento"];
const REGRAS: Record<string, EmpresasDoRh> = { dp: "CLIENTES", recrutamento: "ESCRITORIO", bpo: "TODAS" };
const regra = (s: string) => REGRAS[s] ?? "TODAS";
const quem = (role: UserRole, sectors: string[]) => ({ role, sectors });

const ESCRITORIO = new Set(["emp-escritorio"]);
const EMPRESAS = [{ id: "emp-cliente-a" }, { id: "emp-escritorio" }, { id: "emp-cliente-b" }];

describe("lerEmpresasDoRh / gravarEmpresasDoRh", () => {
  it("vazio ou valor estranho é Todas, o de antes da regra", () => {
    expect(lerEmpresasDoRh(null)).toBe("TODAS");
    expect(lerEmpresasDoRh(undefined)).toBe("TODAS");
    expect(lerEmpresasDoRh("RH")).toBe("TODAS");
    expect(lerEmpresasDoRh("ESCRITORIO")).toBe("ESCRITORIO");
  });

  it("Todas grava nulo; as outras gravam o código", () => {
    expect(gravarEmpresasDoRh("TODAS")).toBeNull();
    expect(gravarEmpresasDoRh("CLIENTES")).toBe("CLIENTES");
  });
});

describe("alcanceNoRh", () => {
  it("só do Recrutamento: só as empresas do escritório", () => {
    const alcance = alcanceNoRh(quem("SECTOR_USER", ["recrutamento"]), SETORES_DO_RH, regra);
    expect(alcance).toEqual({ clientes: false, escritorio: true });
    expect(filtrarNoAlcance(EMPRESAS, alcance, ESCRITORIO).map((e) => e.id)).toEqual(["emp-escritorio"]);
  });

  it("só do DP: as clientes, sem as do escritório", () => {
    const alcance = alcanceNoRh(quem("SECTOR_ADMIN", ["dp"]), SETORES_DO_RH, regra);
    expect(alcance).toEqual({ clientes: true, escritorio: false });
    expect(filtrarNoAlcance(EMPRESAS, alcance, ESCRITORIO).map((e) => e.id)).toEqual(["emp-cliente-a", "emp-cliente-b"]);
  });

  it("dos dois setores: soma as regras e vê todas (permissão não encolhe com um setor a mais)", () => {
    expect(alcanceNoRh(quem("SECTOR_USER", ["dp", "recrutamento"]), SETORES_DO_RH, regra)).toEqual(ALCANCE_TOTAL);
  });

  it("Recrutamento e um setor de fora do RH: o de fora não entra na soma", () => {
    expect(alcanceNoRh(quem("SECTOR_USER", ["recrutamento", "bpo"]), SETORES_DO_RH, regra)).toEqual({ clientes: false, escritorio: true });
  });

  it("Administrador, Super Admin e Diretoria veem todas", () => {
    for (const role of ["ADMIN", "SUPER_ADMIN", "READONLY"] as UserRole[]) {
      expect(alcanceNoRh(quem(role, ["recrutamento"]), SETORES_DO_RH, regra), role).toEqual(ALCANCE_TOTAL);
    }
  });

  it("setor sem regra gravada vê todas, como antes", () => {
    expect(alcanceNoRh(quem("SECTOR_USER", ["dp"]), SETORES_DO_RH, () => "TODAS")).toEqual(ALCANCE_TOTAL);
  });

  it("sem nenhum setor das telas de RH, não esconde nada a mais (o gate do módulo barra antes)", () => {
    expect(alcanceNoRh(quem("SECTOR_USER", ["bpo"]), SETORES_DO_RH, regra)).toEqual(ALCANCE_TOTAL);
  });
});

describe("motivoForaDoRh", () => {
  const soEscritorio = { clientes: false, escritorio: true };

  it("recusa a empresa cliente para quem só vê as do escritório", () => {
    expect(motivoForaDoRh(soEscritorio, ["emp-cliente-a"], ESCRITORIO)).toBe(FORA_DO_RH_DO_SETOR);
    expect(motivoForaDoRh(soEscritorio, ["emp-escritorio", "emp-cliente-a"], ESCRITORIO)).toBe(FORA_DO_RH_DO_SETOR);
  });

  it("deixa a do escritório, e tudo para quem vê todas", () => {
    expect(motivoForaDoRh(soEscritorio, ["emp-escritorio"], ESCRITORIO)).toBeNull();
    expect(motivoForaDoRh(ALCANCE_TOTAL, ["emp-cliente-a"], ESCRITORIO)).toBeNull();
  });

  it("sem empresa marcada, quem só vê as do escritório não abre nenhuma", () => {
    expect(filtrarNoAlcance(EMPRESAS, soEscritorio, new Set())).toEqual([]);
  });
});
