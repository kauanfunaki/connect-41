import { describe, expect, it } from "vitest";
import {
  contaComoAusencia,
  descontaNaFolha,
  diasDoPeriodo,
  lerAusencia,
  lerCid,
  periodoDaAusenciaDoDp,
  periodoPadraoDaLista,
  periodoPorExtensoDaAusencia,
  rotuloDaAusencia,
} from "./ausencias";

// Atestados e faltas do colaborador no DP (08/12/2026, decisão do Kauan no DP
// único): o que o formulário aceita, o que conta como ausência e o que desconta.

const base = { tipo: "ATESTADO", inicio: "2026-12-07", fim: "", abonada: false, cid: "", motivo: "" };

describe("lerAusencia", () => {
  it("atestado de um dia: o fim em branco é o próprio início, e é sempre abonado", () => {
    expect(lerAusencia(base)).toEqual({ ok: true, ausencia: { tipo: "ATESTADO", inicio: "2026-12-07", fim: "2026-12-07", abonada: true, cid: null, motivo: null } });
  });

  it("atestado de vários dias, com o CID em maiúsculas", () => {
    const r = lerAusencia({ ...base, fim: "2026-12-09", cid: " m54.5 " });
    expect(r).toMatchObject({ ok: true, ausencia: { inicio: "2026-12-07", fim: "2026-12-09", cid: "M54.5" } });
  });

  it("atestado com o fim antes do início, longo demais ou CID torto: recusa", () => {
    expect(lerAusencia({ ...base, fim: "2026-12-06" }).ok).toBe(false);
    expect(lerAusencia({ ...base, fim: "2027-03-01" })).toMatchObject({ ok: false, erro: expect.stringContaining("S-2230") });
    expect(lerAusencia({ ...base, cid: "gripe" }).ok).toBe(false);
  });

  it("falta: um dia, com o motivo obrigatório; o fim e o CID são ignorados", () => {
    expect(lerAusencia({ ...base, tipo: "FALTA" })).toMatchObject({ ok: false });
    expect(lerAusencia({ ...base, tipo: "FALTA", fim: "2026-12-10", cid: "J11", motivo: "Consulta do filho", abonada: true })).toEqual({
      ok: true,
      ausencia: { tipo: "FALTA", inicio: "2026-12-07", fim: "2026-12-07", abonada: true, cid: null, motivo: "Consulta do filho" },
    });
    expect(lerAusencia({ ...base, tipo: "FALTA", motivo: "Não avisou" })).toMatchObject({ ok: true, ausencia: { abonada: false } });
  });

  it("tipo e data inválidos", () => {
    expect(lerAusencia({ ...base, tipo: "FOLGA" }).ok).toBe(false);
    expect(lerAusencia({ ...base, inicio: "07/12/2026" }).ok).toBe(false);
  });
});

describe("lerCid", () => {
  it("uma letra, dois números e o detalhe opcional", () => {
    expect(lerCid("j11")).toBe("J11");
    expect(lerCid("J111")).toBe("J111");
    expect(lerCid("")).toBeNull();
    expect(lerCid("11J")).toBe(false);
  });
});

describe("o que conta como ausência e o que desconta", () => {
  it("atestado e falta abonada contam e não descontam; a falta injustificada desconta e não conta", () => {
    expect(contaComoAusencia({ tipo: "ATESTADO", abonada: true })).toBe(true);
    expect(contaComoAusencia({ tipo: "FALTA", abonada: true })).toBe(true);
    expect(contaComoAusencia({ tipo: "FALTA", abonada: false })).toBe(false);
    expect(descontaNaFolha({ tipo: "FALTA", abonada: false })).toBe(true);
    expect(descontaNaFolha({ tipo: "FALTA", abonada: true })).toBe(false);
    expect(descontaNaFolha({ tipo: "ATESTADO", abonada: true })).toBe(false);
  });

  it("o período do registro; a falta injustificada não tem", () => {
    const d = (s: string) => new Date(`${s}T00:00:00Z`);
    expect(periodoDaAusenciaDoDp({ tipo: "ATESTADO", abonada: true, inicio: d("2026-12-07"), fim: d("2026-12-09") })).toEqual({ inicio: "2026-12-07", fim: "2026-12-09" });
    expect(periodoDaAusenciaDoDp({ tipo: "FALTA", abonada: false, inicio: d("2026-12-07"), fim: d("2026-12-07") })).toBeNull();
    expect(periodoDaAusenciaDoDp({ tipo: "ATESTADO", abonada: true, inicio: d("2026-12-07"), fim: d("2026-12-01") })).toEqual({ inicio: "2026-12-07", fim: "2026-12-07" });
  });
});

describe("como se lê na lista", () => {
  it("rótulo, período e dias", () => {
    expect(rotuloDaAusencia({ tipo: "ATESTADO", abonada: true, inicio: "2026-12-07", fim: "2026-12-09" })).toBe("Atestado · 3 dias");
    expect(rotuloDaAusencia({ tipo: "ATESTADO", abonada: true, inicio: "2026-12-07", fim: "2026-12-07" })).toBe("Atestado · 1 dia");
    expect(rotuloDaAusencia({ tipo: "FALTA", abonada: true, inicio: "2026-12-07", fim: "2026-12-07" })).toBe("Falta abonada");
    expect(rotuloDaAusencia({ tipo: "FALTA", abonada: false, inicio: "2026-12-07", fim: "2026-12-07" })).toBe("Falta injustificada");
    expect(periodoPorExtensoDaAusencia("2026-12-07", "2026-12-07")).toBe("07/12/2026");
    expect(periodoPorExtensoDaAusencia("2026-12-07", "2026-12-09")).toBe("07/12/2026 a 09/12/2026");
    expect(diasDoPeriodo("2026-02-27", "2026-03-02")).toBe(4);
  });

  it("a lista abre no mês de hoje", () => {
    expect(periodoPadraoDaLista("2026-12-08")).toEqual({ de: "2026-12-01", ate: "2026-12-31" });
    expect(periodoPadraoDaLista("2028-02-10")).toEqual({ de: "2028-02-01", ate: "2028-02-29" });
  });
});
