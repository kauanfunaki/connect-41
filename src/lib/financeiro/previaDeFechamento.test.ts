import { describe, expect, it } from "vitest";
import { getModuleDef, getModuleRoute } from "@/lib/module-catalog";
import { areaDoModulo } from "@/lib/aparencia/gruposDaEquipe";
import { MODULO } from "@/lib/fiscal/motor/telas/comum";
import { ENVIOS } from "@/lib/sped/escritasDoMotor";
import {
  abaDaPrevia, abaDoEnderecoAntigo, CAMINHO_DA_PREVIA, hrefDaPrevia, linhasPorGrupo, MODULO_DA_PREVIA, raizDaEmpresa, rotuloDaDecisao, saldoDaPrevia, soSemDecisao,
} from "./previaDeFechamento";

// A Prévia de fechamento do BPO (05/12/2026, MIG-1084).

const previa = (aPagar: string | null, parcial = false, contratos: string | null = "895155.32") => ({
  aliquotas: { presumida: "6.9375" },
  totais: { debito: "186420.30", credito: "124318.90", a_pagar: aPagar, parcial },
  contratos_para_zerar: contratos,
});

describe("o módulo no BPO", () => {
  it("é do BPO, abre na rota nova e é ele que as leituras, as escritas e os envios da prévia conferem", () => {
    expect(getModuleDef(MODULO_DA_PREVIA)).toMatchObject({ sectorCode: "bpo", label: "Prévia de fechamento", group: "Fechamento", defaultEnabled: true });
    expect(getModuleRoute(MODULO_DA_PREVIA)).toBe(CAMINHO_DA_PREVIA);
    expect(MODULO.conferencia).toBe(MODULO_DA_PREVIA);
    expect([ENVIOS.omie.modulo, ENVIOS.confronto.modulo]).toEqual([MODULO_DA_PREVIA, MODULO_DA_PREVIA]);
    expect([ENVIOS.omie.tela, ENVIOS.confronto.tela]).toEqual([CAMINHO_DA_PREVIA, CAMINHO_DA_PREVIA]);
    // Na cor do financeiro: abre o menu do BPO sem puxar a Emitir NFS-e (fiscal) para o alto.
    expect(areaDoModulo(MODULO_DA_PREVIA)).toBe("financeiro");
  });
});

describe("saldo da prévia", () => {
  it("com valor a pagar, o contrato a emitir para zerar e a alíquota reduzida", () => {
    expect(saldoDaPrevia(previa("62101.40"))).toEqual({
      debito: "186420.30", credito: "124318.90", aPagar: "62101.40", credor: false, parcial: false, contrato: "895155.32", aliquotaDoContrato: "6.9375",
    });
  });
  it("saldo credor: o valor sem sinal e sem contrato (o zero se leria como 'não precisa')", () => {
    expect(saldoDaPrevia(previa("-12.34", true, "0"))).toMatchObject({ aPagar: "12.34", credor: true, parcial: true, contrato: null, aliquotaDoContrato: null });
  });
  it("sem o número do motor, sem contrato; nada é calculado aqui", () => {
    expect(saldoDaPrevia(previa("100.00", false, null)).contrato).toBeNull();
    expect(saldoDaPrevia(previa(null)).contrato).toBeNull();
  });
});

describe("recorte da tela", () => {
  it("abas, a aba do endereço antigo e o filtro 'Só sem decisão' ligado por padrão", () => {
    expect([abaDaPrevia(undefined), abaDaPrevia("omie"), abaDaPrevia("pagamentos"), abaDaPrevia("x")]).toEqual(["previa", "omie", "pagamentos", "previa"]);
    expect([abaDoEnderecoAntigo("confronto"), abaDoEnderecoAntigo("previa"), abaDoEnderecoAntigo(undefined)]).toEqual(["omie", "previa", "previa"]);
    expect([soSemDecisao(undefined), soSemDecisao("sem"), soSemDecisao("todas")]).toEqual([true, true, false]);
  });
  it("a raiz vem do CNPJ da empresa, com ou sem máscara", () => {
    expect(raizDaEmpresa("12.345.678/0001-90")).toBe("12345678");
    expect(raizDaEmpresa("12345678000190")).toBe("12345678");
    expect([raizDaEmpresa("123"), raizDaEmpresa(null)]).toEqual([null, null]);
  });
  it("o endereço sem parâmetro vazio", () => {
    expect(hrefDaPrevia({ empresa: "e1", mes: "2026-11" }, { aba: "omie", c_doc: null })).toBe("/previa-de-fechamento?empresa=e1&mes=2026-11&aba=omie");
    expect(hrefDaPrevia({})).toBe("/previa-de-fechamento");
  });
  it("as linhas por grupo e os nomes das decisões do SPED Generator", () => {
    const g = linhasPorGrupo([{ grupo: "faturamento" }, { grupo: "entrada" }, { grupo: "entrada" }, { grupo: "outro" }]);
    expect([g.faturamento.length, g.entradas.length, g.outras.length]).toEqual([1, 2, 1]);
    expect([rotuloDaDecisao("pendente"), rotuloDaDecisao("aceito"), rotuloDaDecisao(""), rotuloDaDecisao("recusado")]).toEqual(["Falta mesmo", "Aceito", null, "recusado"]);
  });
});
