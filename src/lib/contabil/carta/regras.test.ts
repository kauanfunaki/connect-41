import { describe, expect, it } from "vitest";
import { pdfSimples } from "@/lib/contabil/pdfSimples";
import {
  blocosDaCarta,
  camposDesconhecidos,
  dataPorExtenso,
  nomeDoArquivoDaCarta,
  preencherModelo,
  responsavelDaEmpresa,
  situacaoDaCarta,
  TEXTO_PADRAO,
  TITULO_PADRAO,
} from "./regras";

const dados = { empresa: "Empresa Exemplo", cnpj: "11.222.333/0001-81", exercicio: "2025", data: "18 de dezembro de 2026", responsavel: "Sócia Exemplo" };

describe("modelo da carta", () => {
  it("preenche os campos e deixa o desconhecido como está", () => {
    expect(preencherModelo("{empresa} ({cnpj}) {outro}", dados)).toBe("Empresa Exemplo (11.222.333/0001-81) {outro}");
    expect(camposDesconhecidos("{empresa} {outro} {outro}")).toEqual(["outro"]);
  });

  it("o texto padrão só usa os campos conhecidos", () => {
    expect(camposDesconhecidos(TEXTO_PADRAO + TITULO_PADRAO)).toEqual([]);
    expect(preencherModelo(TEXTO_PADRAO, dados)).toContain("Empresa Exemplo");
  });

  it("data por extenso", () => {
    expect(dataPorExtenso("2026-12-18")).toBe("18 de dezembro de 2026");
  });

  it("o administrador assina; sem ele, o primeiro sócio", () => {
    expect(responsavelDaEmpresa([{ name: "A", administrator: false }, { name: "B", administrator: true }])).toBe("B");
    expect(responsavelDaEmpresa([{ name: "A", administrator: false }])).toBe("A");
    expect(responsavelDaEmpresa([])).toBe("Responsável legal");
  });

  it("a situação da carta", () => {
    expect(situacaoDaCarta(null)).toBe("sem_carta");
    expect(situacaoDaCarta({ clientDocumentId: "d", aceitaEm: null, arquivoAssinadoId: null })).toBe("aguardando");
    expect(situacaoDaCarta({ clientDocumentId: "d", aceitaEm: new Date(), arquivoAssinadoId: null })).toBe("aceita");
    expect(situacaoDaCarta({ clientDocumentId: "d", aceitaEm: new Date(), arquivoAssinadoId: "f" })).toBe("guardada");
  });

  it("o PDF da carta, com o registro do aceite", async () => {
    const blocos = blocosDaCarta({ titulo: "Carta", texto: preencherModelo(TEXTO_PADRAO, dados), responsavel: "Sócia Exemplo", empresa: "Empresa Exemplo", cnpj: dados.cnpj, aceite: { nome: "Sócia Exemplo", em: "18/12/2026 10:00", ip: "127.0.0.1", envioId: "e1" } });
    expect(blocos.some((b) => b.tipo === "subtitulo" && b.texto.includes("aceite"))).toBe(true);
    const pdf = await pdfSimples(blocos);
    expect(Buffer.from(pdf.slice(0, 5)).toString()).toBe("%PDF-");
    expect(nomeDoArquivoDaCarta(2025, "Empresa Ação", true)).toBe("carta-responsabilidade-2025-Empresa-Acao-aceita.pdf");
  });
});
