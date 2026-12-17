import { describe, expect, it } from "vitest";
import { decidirReintegracao, reintegradoNoMes, retornoDoXml } from "./reintegracao";

const xml = (em: string, desde: string, ambiente = "1") => `<ideEvento><tpAmb>${ambiente}</tpAmb></ideEvento><infoReintegr><tpReint>1</tpReint><dtEfetRetorno>${em}</dtEfetRetorno><dtEfeito>${desde}</dtEfeito></infoReintegr>`;
const pessoa = { nome: "Ana", companyId: "c1", admissao: "2024-01-10", desligamento: "2026-09-15", categoria: "101" };

describe("decidirReintegracao (BUG-1402)", () => {
  it("aceito na produção, com o desligamento na ficha, devolve a pessoa", () => {
    expect(decidirReintegracao({ xml: xml("2026-12-01", "2026-11-20"), companyId: "c1" }, pessoa)).toEqual({ gravar: true, em: "2026-12-01", desde: "2026-11-20", desligamento: "2026-09-15" });
  });
  it("não mexe na ficha no teste, em outra empresa, sem desligamento ou com os efeitos antes dele", () => {
    const ev = { xml: xml("2026-12-01", "2026-11-20"), companyId: "c1" };
    expect(decidirReintegracao({ ...ev, xml: xml("2026-12-01", "2026-11-20", "2") }, pessoa).gravar).toBe(false);
    expect(decidirReintegracao(ev, { ...pessoa, companyId: "c2" }).gravar).toBe(false);
    expect(decidirReintegracao(ev, { ...pessoa, desligamento: null }).gravar).toBe(false);
    expect(decidirReintegracao(ev, { ...pessoa, desligamento: "2026-11-20" }).gravar).toBe(false);
  });
  it("só lê as datas do S-2298", () => expect(retornoDoXml("<dtEfetRetorno>2026-12-01</dtEfetRetorno>")).toBeNull());
});

describe("reintegradoNoMes", () => {
  const t = { personId: "p", desligamento: "2026-09-15", desde: "2026-11-20" };
  it("o mês do desligamento, o de fora, o da volta e os outros", () => {
    expect(reintegradoNoMes(t, 2026, 8)).toBeNull();
    expect(reintegradoNoMes(t, 2026, 9)).toEqual({ fora: false, admissao: null, desligamento: "2026-09-15" });
    expect(reintegradoNoMes(t, 2026, 10)).toEqual({ fora: true });
    expect(reintegradoNoMes(t, 2026, 11)).toEqual({ fora: false, admissao: "2026-11-20", desligamento: null });
    expect(reintegradoNoMes(t, 2026, 12)).toBeNull();
  });
  it("com os efeitos no dia seguinte ao desligamento, no fim do mês, nada muda depois", () => {
    expect(reintegradoNoMes({ ...t, desligamento: "2026-09-30", desde: "2026-10-01" }, 2026, 10)).toBeNull();
  });
});
