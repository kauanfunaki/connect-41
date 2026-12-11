import { describe, expect, it } from "vitest";
import {
  LIMITE_DA_CARGA,
  PASTA,
  arquivoDeSistema,
  decidirArquivoDoCliente,
  destinoDaPrimeiraPasta,
  nomeComparavel,
  nomeTemSenha,
  pastaDaRaizSemCliente,
  resumirPrevia,
} from "./cargaDaRede.mjs";

const MB = 1024 * 1024;
const decidir = (caminho: string, tamanho = 100_000) => decidirArquivoDoCliente({ partes: caminho.split("/"), tamanho });

describe("nomeComparavel", () => {
  it("tira acento, caixa, sublinhado e espaço repetido", () => {
    expect(nomeComparavel("  SOCIETÁRIO__e  CADASTROS ")).toBe("societario e cadastros");
    expect(nomeComparavel("Certidões")).toBe("certidoes");
  });
});

describe("destinoDaPrimeiraPasta: o de-para das decisões de 06/12", () => {
  it.each([
    ["SOCIETÁRIO", [PASTA.societario], 1],
    ["01 - Societário", [PASTA.societario], 1],
    ["CADASTROS", [PASTA.societario], 1],
    ["DOCS SÓCIOS", [PASTA.societario, PASTA.docsSocios], 1],
    ["DCTOS SOCIO", [PASTA.societario, PASTA.docsSocios], 1],
    ["Documentos dos sócios", [PASTA.societario, PASTA.docsSocios], 1],
    ["CONTRATO DE PRESTAÇÃO DE SERVIÇOS", [PASTA.contrato], 1],
    ["CONTRATOS PRESTACAO", [PASTA.contrato], 1],
    ["DISTRATO", [PASTA.contrato], 1],
    ["CERTIDÕES", [PASTA.certidoes], 1],
    ["RH", [PASTA.dp], 2],
    ["FOLHA DE PAGAMENTO", [PASTA.dp], 2],
    ["CONTÁBIL", [PASTA.contabil], 2],
    ["003_CONTABIL", [PASTA.contabil], 2],
    ["FISCAL", [PASTA.fiscal], 2],
  ])("%s → %j", (nome, destino, prioridade) => {
    const d = destinoDaPrimeiraPasta(nome);
    expect(d.destino).toEqual(destino);
    expect("prioridade" in d && d.prioridade).toBe(prioridade);
  });

  it("guarda o nome original dentro de Débitos, IRPF e das pastas soltas do Contábil", () => {
    expect(destinoDaPrimeiraPasta("PARCELAMENTOS")).toMatchObject({ destino: [PASTA.debitos], manterNome: true });
    expect(destinoDaPrimeiraPasta("LEVANTAMENTO DE DÉBITOS")).toMatchObject({ destino: [PASTA.debitos], manterNome: true });
    expect(destinoDaPrimeiraPasta("IRPF")).toMatchObject({ destino: [PASTA.societario, PASTA.irpf], manterNome: true });
    expect(destinoDaPrimeiraPasta("ECF")).toMatchObject({ destino: [PASTA.contabil], manterNome: true });
    expect(destinoDaPrimeiraPasta("CONTÁBIL")).toMatchObject({ destino: [PASTA.contabil], manterNome: false });
  });

  it("não tem destino para certificado, implantação, pasta a avaliar e pasta desconhecida", () => {
    expect(destinoDaPrimeiraPasta("CERTIFICADO DIGITAL").destino).toBeNull();
    expect(destinoDaPrimeiraPasta("IMPLANTAÇÃO DOMÍNIO").destino).toBeNull();
    expect(destinoDaPrimeiraPasta("IMPORTAÇÃO QUESTOR").destino).toBeNull();
    expect(destinoDaPrimeiraPasta("DIVERSOS")).toMatchObject({ destino: null, motivo: expect.stringContaining("avaliar") });
    expect(destinoDaPrimeiraPasta("FOTOS DA FESTA")).toMatchObject({ destino: null, motivo: "pasta fora do de-para" });
  });
});

describe("decidirArquivoDoCliente", () => {
  it("espelha as subpastas abaixo do destino", () => {
    expect(decidir("SOCIETÁRIO/JUNTA COMERCIAL/2024/alteracao.pdf")).toMatchObject({
      entra: true,
      pastas: [PASTA.societario, "JUNTA COMERCIAL", "2024"],
      arquivo: "alteracao.pdf",
      prioridade: 1,
      temSenha: false,
    });
    expect(decidir("PARCELAMENTO/PGFN/guia.pdf")).toMatchObject({ entra: true, pastas: [PASTA.debitos, "PARCELAMENTO", "PGFN"] });
    expect(decidir("CONTÁBIL/EXTRATOS/2025/01/extrato.ofx")).toMatchObject({ entra: true, pastas: [PASTA.contabil, "EXTRATOS", "2025", "01"] });
  });

  it("do Fiscal, só RELATÓRIOS e DARF", () => {
    expect(decidir("FISCAL/2025/RELATÓRIOS/apuracao.pdf")).toMatchObject({ entra: true, pastas: [PASTA.fiscal, "2025", "RELATÓRIOS"] });
    expect(decidir("FISCAL/DARF/darf-jan.pdf")).toMatchObject({ entra: true });
    expect(decidir("FISCAL/2025/01/nota.xml")).toMatchObject({ entra: false, motivo: expect.stringContaining("Fiscal") });
  });

  it("barra certificado, programa, vídeo, backup e página, em qualquer pasta", () => {
    expect(decidir("SOCIETÁRIO/certificado.pfx")).toMatchObject({ entra: false, motivo: "certificado digital" });
    expect(decidir("CONTÁBIL/chave.PEM")).toMatchObject({ entra: false, motivo: "certificado digital" });
    expect(decidir("RH/instalador.exe")).toMatchObject({ entra: false, motivo: "programa ou script" });
    expect(decidir("RH/treino.mp4")).toMatchObject({ entra: false, motivo: "vídeo ou áudio" });
    expect(decidir("CONTÁBIL/caixa.pst")).toMatchObject({ entra: false, motivo: "backup ou base de sistema" });
    expect(decidir("CONTÁBIL/copia.rar")).toMatchObject({ entra: false, motivo: "backup ou base de sistema" });
    expect(decidir("SOCIETÁRIO/pagina.html")).toMatchObject({ entra: false, motivo: "página da web" });
  });

  it("barra o que está dentro de uma pasta de certificado, mesmo um PDF", () => {
    expect(decidir("SOCIETÁRIO/CERTIFICADO DIGITAL/termo.pdf")).toMatchObject({ entra: false, motivo: expect.stringContaining("certificado") });
  });

  it("ignora temporário e arquivo de sistema sem contar como recusado", () => {
    expect(decidir("SOCIETÁRIO/~$contrato.docx")).toMatchObject({ entra: false, ignorar: true });
    expect(decidir("SOCIETÁRIO/Thumbs.db")).toMatchObject({ entra: false, ignorar: true });
    expect(arquivoDeSistema("copia.crdownload")).toBe(true);
  });

  it("aplica o limite de 100 MB e recusa arquivo vazio e solto", () => {
    expect(decidir("SOCIETÁRIO/grande.pdf", LIMITE_DA_CARGA)).toMatchObject({ entra: true });
    expect(decidir("SOCIETÁRIO/grande.pdf", LIMITE_DA_CARGA + 1)).toMatchObject({ entra: false, motivo: "acima de 100 MB" });
    expect(decidirArquivoDoCliente({ partes: ["SOCIETÁRIO", "a.pdf"], tamanho: 20 * MB, limite: 10 * MB })).toMatchObject({ entra: false, motivo: "acima de 10 MB" });
    expect(decidir("SOCIETÁRIO/vazio.pdf", 0)).toMatchObject({ entra: false, motivo: "arquivo vazio" });
    expect(decidir("solto.pdf")).toMatchObject({ entra: false, motivo: "arquivo solto na pasta do cliente" });
  });

  it("marca o nome com senha para virar nota sigilosa", () => {
    expect(decidir("CONTÁBIL/EXTRATOS/extrato senha 1234.pdf")).toMatchObject({ entra: true, temSenha: true });
    expect(decidir("SOCIETÁRIO/Senha_prefeitura.txt")).toMatchObject({ entra: true, temSenha: true });
  });
});

describe("nomeTemSenha", () => {
  it.each([
    ["extrato senha 1234.pdf", true],
    ["SENHAS.txt", true],
    ["acesso pwd 99.docx", true],
    ["login-pass-abc.pdf", true],
    ["passaporte do socio.pdf", false],
    ["contrato social.pdf", false],
  ])("%s → %s", (nome, esperado) => expect(nomeTemSenha(nome)).toBe(esperado));
});

describe("pastaDaRaizSemCliente", () => {
  it.each([
    ["009_EMPRESAS EX CLIENTES", true],
    ["012_EMPRESAS BAIXADAS", true],
    ["010_EMPRESAS INATIVAS", true],
    ["EX - FUNCIONÁRIOS 041", true],
    ["BKP", true],
    ["PADARIA EXEMPLO LTDA", false],
  ])("%s → %s", (nome, esperado) => expect(pastaDaRaizSemCliente(nome)).toBe(esperado));
});

describe("resumirPrevia", () => {
  it("conta por empresa, por pasta de destino e por motivo, sem nome de arquivo", () => {
    const itens = [
      { empresa: "e1", tamanho: 10, decisao: decidir("SOCIETÁRIO/a.pdf") },
      { empresa: "e1", tamanho: 20, decisao: decidir("RH/b.pdf") },
      { empresa: "e2", tamanho: 5, decisao: decidir("SOCIETÁRIO/senha c.pdf") },
      { empresa: "e2", tamanho: 7, decisao: decidir("FISCAL/x.xml") },
      { empresa: "e2", tamanho: 1, decisao: decidir("SOCIETÁRIO/~$tmp.docx") },
    ];
    const r = resumirPrevia(itens);
    expect(r).toMatchObject({ entram: 3, bytes: 35, comSenha: 1 });
    expect(r.empresas[0]).toEqual({ empresa: "e1", arquivos: 2, bytes: 30, pastas: { [PASTA.societario]: 1, [PASTA.dp]: 1 } });
    expect(r.fora).toEqual([{ motivo: expect.stringContaining("Fiscal"), arquivos: 1, bytes: 7 }]);
    expect(JSON.stringify(r)).not.toMatch(/a\.pdf|senha c|x\.xml/);
  });
});
