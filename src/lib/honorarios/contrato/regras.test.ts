import { describe, expect, it } from "vitest";
import {
  centavos,
  contratoSchema,
  hojeEmBrasilia,
  lerServicos,
  planejarCarga,
  valorVigente,
  vigenciaSchema,
  type LinhaParaCarga,
  type Vigencia,
} from "./regras";

const EMPRESA = "4b6f1d1e-2f43-4c3e-9a55-0d3c8f0a1b2c";

const vig = (desde: string, valor: number, extra: Partial<Vigencia> = {}): Vigencia => ({
  id: desde,
  valor,
  desde,
  motivo: "contrato",
  indice: null,
  percentual: null,
  documento: null,
  observacao: null,
  registradoPor: "Equipe",
  registradoEm: new Date("2026-01-01T12:00:00Z"),
  ...extra,
});

describe("valorVigente", () => {
  it("vale a vigência mais recente que já começou", () => {
    const r = valorVigente([vig("2024-03-01", 100), vig("2026-03-01", 130), vig("2025-03-01", 115)], "2026-06-10");
    expect(r.atual?.valor).toBe(130);
    expect(r.proxima).toBeNull();
    expect(r.historico.map((v) => v.desde)).toEqual(["2026-03-01", "2025-03-01", "2024-03-01"]);
  });

  it("o reajuste gravado antes da data-base é o próximo, e não o atual", () => {
    const r = valorVigente([vig("2025-03-01", 115), vig("2027-03-01", 121)], "2026-12-06");
    expect(r.atual?.valor).toBe(115);
    expect(r.proxima?.valor).toBe(121);
  });

  it("começa a valer no próprio dia", () => {
    expect(valorVigente([vig("2026-12-06", 90)], "2026-12-06").atual?.valor).toBe(90);
  });

  it("sem vigência que já começou, não há valor atual", () => {
    const r = valorVigente([vig("2027-01-01", 90)], "2026-12-06");
    expect(r.atual).toBeNull();
    expect(r.proxima?.valor).toBe(90);
  });
});

describe("centavos e data", () => {
  it("arredonda meio centavo para cima", () => {
    expect(centavos(100.005)).toBe(100.01);
    expect(centavos(1.234)).toBe(1.23);
  });

  it("hoje é no horário de Brasília", () => {
    // 01:30 UTC de 07/12 ainda é 06/12 em Brasília.
    expect(hojeEmBrasilia(new Date("2026-12-07T01:30:00Z"))).toBe("2026-12-06");
  });
});

describe("entrada", () => {
  const base = {
    companyId: EMPRESA,
    mesDataBase: 3,
    indice: "IPCA",
    diaVencimento: 10,
    decimoTerceiro: true,
    servicos: ["contabil", "fiscal", "contabil"],
    funcionariosInclusos: 10,
    adicionalFuncionario: 25,
    inicioEm: "2024-03-01",
    observacao: "  ",
  };

  it("aceita o contrato e limpa repetição e texto vazio", () => {
    const r = contratoSchema.parse(base);
    expect(r.servicos).toEqual(["contabil", "fiscal"]);
    expect(r.observacao).toBeNull();
  });

  it("recusa mês, dia e data fora do lugar", () => {
    expect(contratoSchema.safeParse({ ...base, mesDataBase: 13 }).success).toBe(false);
    expect(contratoSchema.safeParse({ ...base, diaVencimento: 0 }).success).toBe(false);
    expect(contratoSchema.safeParse({ ...base, inicioEm: "2026-02-30" }).success).toBe(false);
    expect(contratoSchema.safeParse({ ...base, servicos: ["outro"] }).success).toBe(false);
  });

  it("vigência pede valor positivo e data de calendário", () => {
    const ok = { companyId: EMPRESA, valor: 100, desde: "2026-03-01", motivo: "aditivo", documento: null, observacao: null };
    expect(vigenciaSchema.safeParse(ok).success).toBe(true);
    expect(vigenciaSchema.safeParse({ ...ok, valor: 0 }).success).toBe(false);
    expect(vigenciaSchema.safeParse({ ...ok, desde: "01/03/2026" }).success).toBe(false);
    expect(vigenciaSchema.safeParse({ ...ok, motivo: "outro" }).success).toBe(false);
  });

  it("lerServicos ignora código desconhecido", () => {
    expect(lerServicos(["dp", "x", "dp", 3])).toEqual(["dp"]);
    expect(lerServicos(null)).toEqual([]);
  });
});

describe("planejarCarga", () => {
  const linha = (extra: Partial<LinhaParaCarga> = {}): LinhaParaCarga => ({
    companyId: EMPRESA,
    situacao: "LIDO",
    valor: 100,
    fonte: "documento",
    dataDoDocumento: "2025-04-15",
    caminhoDoDocumento: "Contrato/aditivo.pdf",
    informadoEm: null,
    comparacao: "IGUAL",
    ...extra,
  });
  const op = { jaTemContrato: false, incluirDiferentes: false, hoje: "2026-12-06" };

  it("valor lido e igual ao do Acessórias entra, com a data-base do documento", () => {
    expect(planejarCarga(linha(), op)).toMatchObject({ entra: true, mesDataBase: 4, desde: "2025-04-15", valor: 100, documento: "Contrato/aditivo.pdf" });
  });

  it("valor informado à mão entra pela data em que foi informado", () => {
    const r = planejarCarga(linha({ situacao: "MANUAL", fonte: "manual", informadoEm: new Date("2026-10-05T15:00:00Z") }), op);
    expect(r).toMatchObject({ entra: true, desde: "2026-10-05", mesDataBase: 10, documento: null });
  });

  it("fica de fora quem pede ação, está em distrato, não tem valor ou já tem contrato", () => {
    expect(planejarCarga(linha({ situacao: "CONFERIR" }), op)).toMatchObject({ entra: false, motivo: "pede_acao" });
    expect(planejarCarga(linha({ situacao: "DISTRATO" }), op)).toMatchObject({ entra: false, motivo: "distrato" });
    expect(planejarCarga(linha({ valor: null }), op)).toMatchObject({ entra: false, motivo: "sem_valor" });
    expect(planejarCarga(linha(), { ...op, jaTemContrato: true })).toMatchObject({ entra: false, motivo: "ja_tem_contrato" });
  });

  it("diferente do Acessórias ou não conferido só entra com incluirDiferentes", () => {
    expect(planejarCarga(linha({ comparacao: "DIFERENTE" }), op)).toMatchObject({ entra: false, motivo: "diferente_do_acessorias" });
    expect(planejarCarga(linha({ comparacao: "NAO_CONFERIDO" }), op)).toMatchObject({ entra: false, motivo: "nao_conferido" });
    expect(planejarCarga(linha({ comparacao: "DIFERENTE" }), { ...op, incluirDiferentes: true })).toMatchObject({ entra: true });
  });
});
