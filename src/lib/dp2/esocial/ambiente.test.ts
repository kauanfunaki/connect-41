import { describe, expect, it } from "vitest";
import { ambienteDeGeracao, ambienteDoXml, comAmbiente, lerAmbiente, motivoParaNaoTrocar, planoDaTroca, SITUACAO_DE_TESTE } from "./ambiente";

const ev = (amb: string) => `<eSocial><evtX Id="ID1"><ideEvento><indRetif>1</indRetif><tpAmb>${amb}</tpAmb><procEmi>1</procEmi></ideEvento></evtX></eSocial>`;

describe("ambiente do eSocial por empresa (FUN-1353)", () => {
  it("lê o gravado; sem escolha, gera na restrita", () => {
    expect(lerAmbiente("1")).toBe("1");
    expect(lerAmbiente("3")).toBeNull();
    expect(lerAmbiente(null)).toBeNull();
    expect(ambienteDeGeracao(null)).toBe("2");
    expect(ambienteDeGeracao("1")).toBe("1");
  });

  it("troca o tpAmb e lê de volta", () => {
    expect(ambienteDoXml(comAmbiente(ev("2"), "1"))).toBe("1");
    expect(comAmbiente(ev("2"), "1")).toContain('Id="ID1"');
    expect(ambienteDoXml("<a/>")).toBeNull();
    expect(ambienteDoXml(ev("1") + ev("2"))).toBeNull();
  });

  it("não troca com lote esperando retorno", () => {
    expect(motivoParaNaoTrocar("2", "1", [{ situacao: "ENVIADO", xml: ev("2") }])).toMatch(/retorno/);
  });

  it("não volta da produção para a restrita depois de enviar em produção", () => {
    expect(motivoParaNaoTrocar("1", "2", [{ situacao: "ACEITO", xml: ev("1") }])).toMatch(/produção/);
    expect(motivoParaNaoTrocar("1", "2", [{ situacao: "PRONTO", xml: ev("1") }])).toBeNull();
    expect(motivoParaNaoTrocar(null, "1", [{ situacao: "ACEITO", xml: ev("2") }])).toBeNull();
  });

  it("acerta os abertos e guarda como teste os enviados no outro ambiente", () => {
    const plano = planoDaTroca("1", [
      { id: "a", situacao: "PRONTO", xml: ev("2") },
      { id: "b", situacao: "PENDENCIA", xml: ev("1") },
      { id: "c", situacao: "ACEITO", xml: ev("2") },
      { id: "d", situacao: "REJEITADO", xml: ev("2") },
      { id: "e", situacao: SITUACAO_DE_TESTE, xml: ev("2") },
    ]);
    expect(plano.acertar.map((x) => x.id)).toEqual(["a"]);
    expect(ambienteDoXml(plano.acertar[0].xml)).toBe("1");
    expect(plano.guardar).toEqual([{ id: "c", situacao: "ACEITO" }, { id: "d", situacao: "REJEITADO" }]);
  });
});
