import { describe, expect, it } from "vitest";
import { cidadeDaPrestacao, documentoDoBloco, lerNfse, nomeDoBloco, numeroDaNota, separarMarcaDagua, temTexto, valorDaNota, type PedacoDoPdf } from "./nfse";

// Um DANFSe sintético, no desenho do padrão nacional: cada linha é uma altura
// (y cresce para cima, como no PDF) e cada pedaço tem x e largura. Nomes,
// CNPJs e valores são inventados — o repositório é público.
const CNPJ_PRESTADOR = "11.222.333/0001-81";
const CNPJ_TOMADOR = "44.555.666/0001-01";

function linha(y: number, ...pedacos: [string, number][]): PedacoDoPdf[] {
  return pedacos.map(([str, x]) => ({ str, x, y, width: str.length * 4, fontSize: 8 }));
}

function danfse(opcoes: { numero?: string; cancelada?: boolean; localDaPrestacao?: string } = {}): PedacoDoPdf[] {
  return [
    ...linha(800, ["DANFSe v1.0", 20]),
    ...linha(780, ["Número da NFS-e", 20], ["Competência da NFS-e", 200]),
    ...linha(770, [opcoes.numero ?? "000988", 20], ["11/2026", 200]),
    ...linha(740, ["PRESTADOR / FORNECEDOR", 20]),
    ...linha(730, ["CNPJ / CPF / NIF", 20], ["Inscrição Municipal", 200]),
    ...linha(720, [CNPJ_PRESTADOR, 20], ["12345", 200]),
    ...linha(710, ["Nome / Nome Empresarial", 20], ["Município", 300]),
    ...linha(700, ["EMPRESA PRESTADORA", 20], ["EXEMPLO LTDA", 100], ["Pinhais - PR", 300]),
    ...linha(660, ["TOMADOR DO SERVIÇO", 20]),
    ...linha(650, ["CNPJ / CPF / NIF", 20]),
    ...linha(640, [CNPJ_TOMADOR, 20]),
    ...linha(630, ["Nome / Nome Empresarial", 20], ["Município", 300]),
    ...linha(620, ["CLIENTE TOMADOR SA", 20], ["Curitiba - PR", 300]),
    ...linha(580, ["SERVIÇO PRESTADO", 20]),
    ...linha(570, ["Código de Tributação Nacional", 20], ["Local da Prestação", 300]),
    ...linha(560, ["01.07.01", 20], ["101070100", 120], [opcoes.localDaPrestacao ?? "Pinhais (PR)", 300]),
    ...linha(520, ["VALOR TOTAL DA NFS-E", 20]),
    ...linha(510, ["R$ 2.275,00", 20]),
    ...(opcoes.cancelada ? [{ str: "CANCELADA", x: 100, y: 600, width: 300, fontSize: 60 }] : []),
  ];
}

describe("lerNfse", () => {
  it("lê número, prestador, tomador, cidade e valor do DANFSe", () => {
    const nota = lerNfse(danfse());
    expect(nota).toEqual({
      numero: "988",
      prestador: { nome: "EMPRESA PRESTADORA EXEMPLO LTDA", documento: "11222333000181" },
      tomador: { nome: "CLIENTE TOMADOR SA", documento: "44555666000101" },
      cidade: "PINHAIS",
      valor: "2.275,00",
      valorBruto: null,
      cancelada: false,
    });
  });

  it("a marca d'água grande diz que a nota foi cancelada e sai do texto", () => {
    const nota = lerNfse(danfse({ cancelada: true }));
    expect(nota.cancelada).toBe(true);
    expect(nota.numero).toBe("988");
  });

  it("o município no jeito “Umuarama / PR / -”", () => {
    expect(lerNfse(danfse({ localDaPrestacao: "Umuarama / PR / -" })).cidade).toBe("UMUARAMA");
  });
});

describe("as partes da leitura", () => {
  it("número sem zeros à esquerda; só zeros não é número", () => {
    expect(numeroDaNota("Número da NFS-e Competência\n00164 11/2026")).toBe("164");
    expect(numeroDaNota("Número da NFS-e\n0000")).toBeNull();
    expect(numeroDaNota("sem cabeçalho")).toBeNull();
  });

  it("cidade com código de tributação municipal depois da barra", () => {
    expect(cidadeDaPrestacao("Local da Prestação\n160201 / 002 105011220 São Paulo (SP)")).toBe("SÃO PAULO");
    expect(cidadeDaPrestacao("nada")).toBeNull();
  });

  it("valor: o primeiro R$ depois do total", () => {
    expect(valorDaNota("Valor do serviço R$ 9,99\nVALOR TOTAL DA NFS-e\nR$ 127.742,38")).toBe("127.742,38");
    expect(valorDaNota("VALOR TOTAL DA NFS-e sem valor")).toBeNull();
  });

  it("documento do bloco: o do prestador não pega o do tomador", () => {
    const texto = `PRESTADOR\nsem documento aqui\nTOMADOR\n${CNPJ_TOMADOR}`;
    expect(documentoDoBloco(texto, "PRESTADOR")).toBeNull();
    expect(documentoDoBloco(texto, "TOMADOR")).toBe("44555666000101");
  });

  it("nome do bloco: só à esquerda da coluna Município", () => {
    expect(nomeDoBloco(danfse(), "PRESTADOR")).toBe("EMPRESA PRESTADORA EXEMPLO LTDA");
    expect(nomeDoBloco(linha(100, ["sem bloco", 10]), "TOMADOR")).toBeNull();
  });

  it("separa a marca d'água", () => {
    const { conteudo, cancelada } = separarMarcaDagua([{ str: "CAN", x: 0, y: 0, width: 10, fontSize: 40 }, { str: "CELADA", x: 10, y: 0, width: 10, fontSize: 40 }, ...linha(5, ["texto", 0])]);
    expect(cancelada).toBe(true);
    expect(conteudo.map((p) => p.str)).toEqual(["texto"]);
  });

  it("PDF só de imagem não tem texto", () => {
    expect(temTexto([[], [{ str: "  ", x: 0, y: 0, width: 1, fontSize: 8 }]])).toBe(false);
    expect(temTexto([linha(1, ["a", 0])])).toBe(true);
  });
});
