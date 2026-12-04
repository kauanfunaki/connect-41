import { describe, expect, it } from "vitest";
import {
  horarioDoRegistro,
  lerRegistro,
  ondeOsRegistrosVisiveis,
  podeRegistrar,
  podeVerRegistro,
  prazoDoRegistro,
  quemDoRegistro,
  setorPadraoDoRegistro,
  setoresParaRegistrar,
  type RegistroDaAgenda,
} from "./agendaRegistros";
import { agruparPrazos } from "./prazosDaAgendaRegras";

// O registro da Agenda (04/12/2026, FUN-1039): quem vê, quem registra e o
// formulário conferido no servidor.

describe("quem vê o registro", () => {
  const publico = { visibilidade: "setor", sectorCode: "bpo", createdByUserId: "outra" };
  const privado = { visibilidade: "privado", sectorCode: null, createdByUserId: "eu" };

  it("o privado só quem criou, em qualquer recorte de setor", () => {
    expect(podeVerRegistro(privado, { userId: "eu", setores: ["fiscal"] })).toBe(true);
    expect(podeVerRegistro(privado, { userId: "eu", setores: [] })).toBe(true);
    expect(podeVerRegistro(privado, { userId: "outra", setores: null })).toBe(false);
  });

  it("o público, quem alcança o setor — com setor ativo, só o dele; o administrador sem setor ativo, todos", () => {
    expect(podeVerRegistro(publico, { userId: "eu", setores: ["bpo", "fiscal"] })).toBe(true);
    // Setor ativo Fiscal: o recorte é só ele, e o do BPO some (como os prazos).
    expect(podeVerRegistro(publico, { userId: "eu", setores: ["fiscal"] })).toBe(false);
    expect(podeVerRegistro(publico, { userId: "eu", setores: null })).toBe(true);
    expect(podeVerRegistro(publico, { userId: "eu", setores: [] })).toBe(false);
  });

  it("público sem setor ou visibilidade desconhecida não aparece para ninguém", () => {
    expect(podeVerRegistro({ ...publico, sectorCode: null }, { userId: "eu", setores: null })).toBe(false);
    expect(podeVerRegistro({ ...publico, visibilidade: "todos" }, { userId: "eu", setores: null })).toBe(false);
  });

  it("o filtro do banco segue a mesma regra", () => {
    expect(ondeOsRegistrosVisiveis({ tenantId: "t1", userId: "eu", setores: ["bpo"] })).toEqual({
      tenantId: "t1",
      OR: [
        { visibilidade: "privado", createdByUserId: "eu" },
        { visibilidade: "setor", sectorCode: { in: ["bpo"] } },
      ],
    });
    expect(ondeOsRegistrosVisiveis({ tenantId: "t1", userId: "eu", setores: null })).toEqual({
      tenantId: "t1",
      OR: [
        { visibilidade: "privado", createdByUserId: "eu" },
        { visibilidade: "setor", sectorCode: { not: null } },
      ],
    });
    expect(ondeOsRegistrosVisiveis({ tenantId: "t1", userId: "eu", setores: [] })).toEqual({
      tenantId: "t1",
      visibilidade: "privado",
      createdByUserId: "eu",
    });
  });
});

describe("quem registra", () => {
  const ativos = ["bpo", "fiscal", "dprh"];

  it("a Diretoria (só leitura) e a assinatura em somente leitura não registram", () => {
    expect(podeRegistrar({ role: "READONLY", subscriptionReadOnly: false })).toBe(false);
    expect(podeRegistrar({ role: "SECTOR_USER", subscriptionReadOnly: true })).toBe(false);
    expect(podeRegistrar({ role: "SECTOR_USER", subscriptionReadOnly: false })).toBe(true);
  });

  it("público: os setores da pessoa entre os ativos; o administrador, todos os ativos", () => {
    expect(setoresParaRegistrar({ role: "SECTOR_USER", sectors: ["fiscal", "antigo"], subscriptionReadOnly: false }, ativos)).toEqual(["fiscal"]);
    expect(setoresParaRegistrar({ role: "ADMIN", sectors: [], subscriptionReadOnly: false }, ativos)).toEqual(ativos);
    expect(setoresParaRegistrar({ role: "READONLY", sectors: [], subscriptionReadOnly: false }, ativos)).toEqual([]);
  });

  it("o setor padrão é o ativo, se a pessoa registra nele; senão o primeiro", () => {
    expect(setorPadraoDoRegistro(["bpo", "fiscal"], "fiscal")).toBe("fiscal");
    expect(setorPadraoDoRegistro(["bpo", "fiscal"], "dprh")).toBe("bpo");
    expect(setorPadraoDoRegistro([], null)).toBeNull();
  });
});

describe("o formulário, no servidor", () => {
  const base = { titulo: "Visita ao cliente", inicio: "2026-12-04T10:00", fim: "2026-12-04T11:30", visibilidade: "setor", setor: "bpo" };

  it("com hora: início e fim em horário de Brasília", () => {
    const r = lerRegistro(base, ["bpo"]);
    expect(r).toEqual({
      dados: expect.objectContaining({
        titulo: "Visita ao cliente",
        inicio: new Date("2026-12-04T13:00:00Z"),
        fim: new Date("2026-12-04T14:30:00Z"),
        diaInteiro: false,
        visibilidade: "setor",
        sectorCode: "bpo",
        anotacao: null,
        companyId: null,
      }),
    });
  });

  it("dia inteiro: começa à meia-noite de Brasília, sem fim", () => {
    const r = lerRegistro({ ...base, diaInteiro: "on", dia: "2026-12-05" }, ["bpo"]);
    expect(r).toEqual({ dados: expect.objectContaining({ inicio: new Date("2026-12-05T03:00:00Z"), fim: null, diaInteiro: true }) });
  });

  it("privado não guarda setor", () => {
    const r = lerRegistro({ ...base, visibilidade: "privado", setor: "bpo" }, []);
    expect(r).toEqual({ dados: expect.objectContaining({ visibilidade: "privado", sectorCode: null }) });
  });

  it("barra o que a janela já barra, e o setor de fora", () => {
    expect(lerRegistro({ ...base, titulo: "  " }, ["bpo"])).toEqual({ erro: expect.stringContaining("título") });
    expect(lerRegistro({ ...base, titulo: "x".repeat(181) }, ["bpo"])).toEqual({ erro: expect.stringContaining("180") });
    expect(lerRegistro({ ...base, fim: "2026-12-04T10:00" }, ["bpo"])).toEqual({ erro: "O fim precisa ser depois do início." });
    expect(lerRegistro({ ...base, fim: "" }, ["bpo"])).toEqual({ erro: expect.stringContaining("fim") });
    expect(lerRegistro({ ...base, diaInteiro: "on", dia: "" }, ["bpo"])).toEqual({ erro: "Escolha o dia." });
    expect(lerRegistro({ ...base, visibilidade: "todos" }, ["bpo"])).toEqual({ erro: expect.stringContaining("quem vê") });
    expect(lerRegistro({ ...base, setor: "" }, ["bpo"])).toEqual({ erro: expect.stringContaining("setor") });
    expect(lerRegistro(base, ["fiscal"])).toEqual({ erro: "Você não registra para esse setor." });
  });
});

describe("o registro na Agenda e no Meu dia", () => {
  const registro: RegistroDaAgenda = {
    id: "r1",
    titulo: "Plantão de dúvidas",
    anotacao: null,
    inicio: "2026-12-04T11:30:00.000Z",
    fim: "2026-12-04T12:30:00.000Z",
    diaInteiro: false,
    visibilidade: "setor",
    sectorCode: "bpo",
    empresa: null,
    autor: "Pessoa Um",
    meu: false,
  };

  it("horário e quem, no desenho da grade", () => {
    expect(horarioDoRegistro(registro)).toBe("08:30–09:30");
    expect(horarioDoRegistro({ ...registro, diaInteiro: true })).toBe("Dia inteiro");
    expect(quemDoRegistro(registro, "BPO")).toBe("BPO · Pessoa Um");
    expect(quemDoRegistro({ ...registro, visibilidade: "privado" }, "BPO")).toBe("Só você vê");
  });

  it("vira prazo da fonte Agenda no dia de Brasília, e dois no mesmo dia não se juntam", () => {
    const tarde = { ...registro, id: "r0", titulo: "Tarde", inicio: "2026-12-04T18:00:00.000Z", fim: null };
    const prazos = agruparPrazos([prazoDoRegistro(registro), prazoDoRegistro(tarde), prazoDoRegistro({ ...registro, id: "r2", titulo: "Outro" })]);
    expect(prazos).toHaveLength(3);
    expect(prazos.every((p) => p.fonte === "agenda" && p.dia === "2026-12-04" && p.quantos === 1 && p.registro)).toBe(true);
    // Pela hora no mesmo dia; na mesma hora, pelo título.
    expect(prazos.map((p) => p.registro!.id)).toEqual(["r2", "r1", "r0"]);
    expect(prazos[0].href).toBe("/agenda?view=dia&date=2026-12-04");
  });
});
