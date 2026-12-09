import { describe, expect, it } from "vitest";
import { CAMPOS_VAZIOS } from "./previaDaNfse";
import { opcoesVazias } from "./opcoesDaNfse";
import { lerConteudoDoRascunho, rascunhoVazio, validarRascunho, VERSAO_DO_RASCUNHO } from "./rascunhoDaNfse";

// O rascunho da Nova NFS-e (MEL-1292): o que se guarda, a leitura defensiva e a
// conferência antes de gravar. Dados de exemplo, sem cliente de verdade.

describe("o rascunho da Nova NFS-e (MEL-1292)", () => {
  it("rascunho sem tomador, serviço, descrição nem valor não se salva", () => {
    expect(rascunhoVazio(CAMPOS_VAZIOS)).toBe(true);
    expect(rascunhoVazio({ ...CAMPOS_VAZIOS, categoria: "1.01.02" })).toBe(true);
    expect(validarRascunho({ campos: { ...CAMPOS_VAZIOS, categoria: "1.01.02" }, opcoes: opcoesVazias() })).toEqual({
      ok: false,
      erro: "Preencha pelo menos o tomador, o serviço, a descrição ou o valor para salvar o rascunho.",
    });
  });

  it("guarda o formulário inteiro e o resumo da lista", () => {
    const opcoes = { ...opcoesVazias(), numeroPedido: "PED-1", projeto: "7001", departamentos: [{ codigo: "301", percentual: "100,00" }] };
    const r = validarRascunho({
      campos: { ...CAMPOS_VAZIOS, tomador: "9003", servico: "630001", valor: "1.500,00", desconto: "100,00", categoria: "1.01.01" },
      opcoes,
      tomadorNome: "  Cliente Exemplo  ",
      servicoDescricao: "14.01 – Manutenção",
    });
    if (!r.ok) throw new Error(r.erro);
    expect(r.rascunho).toMatchObject({ tomadorNome: "Cliente Exemplo", servicoDescricao: "14.01 – Manutenção", valorCentavos: 150000 });
    expect(r.rascunho.conteudo.versao).toBe(VERSAO_DO_RASCUNHO);
    expect(r.rascunho.conteudo.campos.desconto).toBe("100,00");
    expect(r.rascunho.conteudo.opcoes).toEqual(opcoes);
  });

  it("o nome só vale com o código: sem tomador escolhido, não há nome na lista", () => {
    const r = validarRascunho({ campos: { ...CAMPOS_VAZIOS, valor: "10,00" }, opcoes: opcoesVazias(), tomadorNome: "Alguém" });
    expect(r).toMatchObject({ ok: true, rascunho: { tomadorNome: null, valorCentavos: 1000 } });
  });

  it("a leitura é defensiva: campo estranho some, tipo errado vira vazio, texto longo é cortado", () => {
    const lido = lerConteudoDoRascunho({
      versao: 0,
      campos: { tomador: 9003, servico: { x: 1 }, descricao: "a".repeat(5000), invasor: "x" },
      opcoes: { retencoesInformadas: "sim", emailCobranca: "cheque", departamentos: Array.from({ length: 40 }, () => ({ codigo: "1", percentual: "1" })) },
    });
    expect(lido.campos.tomador).toBe("9003");
    expect(lido.campos.servico).toBe("");
    expect(lido.campos.descricao).toHaveLength(2000);
    expect(lido.campos).not.toHaveProperty("invasor");
    expect(lido.opcoes.retencoesInformadas).toBe(false);
    expect(lido.opcoes.emailCobranca).toBe("");
    expect(lido.opcoes.departamentos).toHaveLength(20);
    // O que o rascunho antigo não tinha volta no vazio.
    expect(lido.opcoes.reforma).toEqual(opcoesVazias().reforma);
    expect(lerConteudoDoRascunho(null)).toEqual({ versao: VERSAO_DO_RASCUNHO, campos: CAMPOS_VAZIOS, opcoes: opcoesVazias() });
  });
});
