import { describe, expect, it } from "vitest";
import { filiaisDeSc, lancamentosDaDcip, resumoDaDime } from "./dcipDime";
import type { DcipDime } from "@/lib/sped/telasDoMotor";

// A tela DCIP e DIME do Fiscal (04/12/2026, MIG-1056 fase 3, desenho C). Dados de exemplo.
const DCIP: DcipDime = {
  empresa_id: 5, cnpj: "11222333000500", competencia: "2026-11",
  ajustes: [
    { id: 55, codigo: "SC020011", natureza: "credito", subtipo_dcip: null, descricao: "Crédito presumido", valor: "4200.00" },
    { id: 56, codigo: "SC010004", natureza: "estorno", subtipo_dcip: "040/095", descricao: "Estorno de crédito", valor: "2220.00" },
  ],
  resumo: { total: "6420.00", creditos_dcip: "4200.00", quadro_46_ids: [55], quadro_12_ids: [56], sem_item_ids: [56] },
};
const NATUREZAS = { credito: { rotulo: "Outros créditos", efeito: "REDUZ o imposto" }, estorno: { rotulo: "Estorno de crédito", efeito: "AUMENTA o imposto" } };

describe("DCIP e DIME", () => {
  it("o que vai para a DIME sai do resumo do motor: Quadro 46 e item 075 são os créditos da DCIP", () => {
    expect(resumoDaDime(DCIP)).toEqual({ lancamentos: 2, total: "6420.00", quadro46: { linhas: 1, valor: "4200.00" }, item075: "4200.00", quadro12: { linhas: 1 }, semItem: 1 });
  });
  it("junta o ajuste com a decisão: itens da DIME, DCIP, Quadro 12 e quem lançou", () => {
    const [a, b] = lancamentosDaDcip(DCIP, [
      { chave: { id: 55 }, valor: { dime_item_credito: "075", dcip_numero: "8812", dcip_origem: "14", observacao: "TTD 409" }, decidido_por: "Pessoa A" },
      { chave: { id: 56 }, valor: { cod_receita: "1449", classe_vencimento: "10014", dt_vencimento: "2026-12-10" }, decidido_por: null },
    ], NATUREZAS);
    expect(a).toMatchObject({ id: 55, dime: "Q05 item 075", dcip: { numero: "8812", origem: "14" }, quadro12: null, por: "Pessoa A", observacao: "TTD 409", noQuadro46: true, semItem: false, efeito: { reduz: true } });
    expect(b).toMatchObject({ id: 56, dime: null, dcip: null, quadro12: { codReceita: "1449", classe: "10014", vencimento: "2026-12-10" }, por: null, subtipoDcip: "040/095", semItem: true, efeito: { reduz: false } });
  });
  it("sem as decisões nem a tabela, a lista sai só com o que o resumo tem", () => {
    const [a] = lancamentosDaDcip(DCIP, [], null);
    expect(a).toMatchObject({ codigo: "SC020011", valor: "4200.00", efeito: null, dime: null, por: null });
  });
  it("só as filiais de SC", () => {
    expect(filiaisDeSc([{ id: 1, uf: "SP" }, { id: 2, uf: "sc" }, { id: 3, uf: "" }]).map((e) => e.id)).toEqual([2]);
  });
});
