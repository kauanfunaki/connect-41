import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: () => {}, refresh: () => {}, push: () => {} }), usePathname: () => "/sped-fiscal/classificacao", useSearchParams: () => new URLSearchParams() }));
// O AcompanhamentoDaGeracao (de onde vem o endereço do arquivo gerado) chega às ações do servidor pela prévia.
vi.mock("@/app/(app)/sped-fiscal/local-actions", () => ({}));
import { ToastProvider } from "@/components/ui/Toast";
import type { ApoioEscriturado } from "@/lib/fiscal/sped/local/dominio";
import { mesesDasGeracoes } from "@/lib/fiscal/sped/contribuicoes";
import { ContratosERecibos } from "./ContratosERecibos";
import { CompetenciasDoAno } from "./CompetenciasDoAno";
import { AbasDeContribuicoes } from "./AbasDeContribuicoes";

beforeAll(() => ((globalThis as { React?: typeof React }).React = React));
afterAll(() => delete (globalThis as { React?: typeof React }).React);

// Contratos e recibos e Contribuições no desenho B (04/12/2026, MIG-1056, fase 3). Dados fictícios.
const apoio = (id: string, mudanca: Partial<ApoioEscriturado> = {}): ApoioEscriturado => ({ id, companyId: "empresa-1", autor: "Pessoa", em: "2026-11-05T10:00:00.000Z", identidade: `Doc ${id}`, competencia: "2026-11", categoria: "rpa", documento: "01234567890", nome: `Pessoa ${id}`, dataPagamento: "2026-11-05", bruto: "1800.00", liquido: "1602.00", credito: "", natureza: "", decisao: "pendente", motivo: "", contratoInformado: false, anexoId: null, ...mudanca });

describe("Contratos e recibos", () => {
  const html = (props: Partial<React.ComponentProps<typeof ContratosERecibos>> = {}) => renderToStaticMarkup(React.createElement(ToastProvider, null, React.createElement(ContratosERecibos, {
    apoios: [apoio("a"), apoio("b", { categoria: "contrato_locacao_imovel", anexoId: "6f1c2a52-3a51-4d1f-9a55-1a2b3c4d5e6f", bruto: "18000.00" }), apoio("c", { companyId: "filial-2" })],
    empresaId: "empresa-1", pode: true, categoria: null, hrefDaCategoria: (c) => `/sped-fiscal/classificacao?vista=apoio${c ? `&categoria=${c}` : ""}`, chaveDaSessao: `teste-${Math.random()}`,
    executar: async () => ({}), onNovo: () => {}, onEditar: () => {}, ...props,
  })));
  it("as categorias com documento viram a faixa que filtra, e a lista traz as colunas do desenho", () => {
    const h = html();
    expect(h).toContain("RPA");
    expect(h).toContain("Aluguel de imóvel");
    expect(h).not.toContain("Recibo de motorista");
    expect(h).toContain("categoria=rpa");
    for (const coluna of ["Comp.", "Categoria", "Documento", "Pessoa", "Valor", "Data"]) expect(h).toContain(`>${coluna}<`);
    expect(h).toContain("11/2026");
    expect(h).toContain("05/11/2026");
    expect(h).toContain("R$ 18.000,00");
    expect(h).toContain("Abrir PDF");
    expect(h).toContain("Sem PDF");
    expect(h).toContain("Novo documento");
    expect(h).toContain("3 documentos");
  });
  it("com a categoria escolhida, só os dela, e o cartão dela volta para todas", () => {
    const h = html({ categoria: "contrato_locacao_imovel" });
    expect(h).toContain("Doc b");
    expect(h).not.toContain("Doc a");
    expect(h).toContain("mostrando agora");
    expect(h).toContain('aria-current="true"');
    expect(h).toContain('href="/sped-fiscal/classificacao?vista=apoio"');
  });
  it("só os documentos da empresa em foco se marcam e se editam; sem permissão, nenhum", () => {
    const h = html();
    expect(h.match(/Conferir \/ editar/g)).toHaveLength(2);
    expect(html({ pode: false })).not.toContain("Conferir / editar");
    expect(html({ pode: false })).not.toContain("Novo documento");
  });
  it("sem caminho de pasta, lote de digitalização ou valor lido do nome do arquivo", () => {
    const h = html();
    for (const fora of ["copiar caminho", "Lote", "Valor no nome", "Arquivo"]) expect(h).not.toContain(fora);
  });
});

describe("Gerar arquivo: as competências do ano", () => {
  const meses = mesesDasGeracoes("2026", [
    { id: "6f1c2a52-3a51-4d1f-9a55-1a2b3c4d5e6f", competencia: "2026-01", estado: "CONCLUIDA", tipoSped: "0", pedidaEm: "2026-02-10T10:00:00.000Z", arquivo: "efd-contribuicoes-2026-01.txt" },
    { id: "7a1c2a52-3a51-4d1f-9a55-1a2b3c4d5e6f", competencia: "2026-02", estado: "PRECISA_DE_GENTE", tipoSped: "1", pedidaEm: "2026-03-10T10:00:00.000Z", arquivo: null },
  ], new Date(2026, 3, 15));
  const h = renderToStaticMarkup(React.createElement(CompetenciasDoAno, { ano: "2026", meses, atual: "2026-04", hrefDaCompetencia: (c: string) => `/sped-fiscal/gerar?competencia=${c}` }));
  it("as 12 competências, com e sem arquivo", () => {
    expect(h).toContain("Competências de 2026");
    expect(h).toContain("01/2026");
    expect(h).toContain("12/2026");
    expect(h).toContain("efd-contribuicoes-2026-01.txt");
    expect(h).toContain("Baixar");
    expect(h).toContain("Precisa de alguém · substituto");
    expect(h).toContain("Não gerado");
  });
  it("o aviso conta só as encerradas sem arquivo", () => {
    expect(h).toContain("2 competências encerradas de 2026 estão sem arquivo.");
  });
  it("cada competência leva ao Gerar dela", () => {
    expect(h).toContain('href="/sped-fiscal/gerar?competencia=2026-03"');
  });
});

describe("a faixa de abas de Contribuições", () => {
  const recorte = { raiz: "11222333", empresa: "empresa-1", competencia: "2026-11" };
  it("só as abas da tela da aba ativa, com o recorte", () => {
    const h = renderToStaticMarkup(React.createElement(AbasDeContribuicoes, { ativa: "sped", recorte, visiveis: ["parametros", "fechamento", "demonstrativo", "sped"] }));
    expect(h).toContain("Parâmetros e ajustes");
    expect(h).toContain("Gerar arquivo");
    expect(h).not.toContain("Demonstrativo");
    expect(h).not.toContain("Fechamento");
    expect(h).toContain("/sped-fiscal/motor/contribuicoes?raiz=11222333&amp;competencia=2026-11");
  });
  it("a outra tela tem o Fechamento e o Demonstrativo", () => {
    const h = renderToStaticMarkup(React.createElement(AbasDeContribuicoes, { ativa: "demonstrativo", recorte, visiveis: ["fechamento", "demonstrativo"] }));
    expect(h).toContain("Fechamento");
    expect(h).toContain("Demonstrativo");
    expect(h).not.toContain("Gerar arquivo");
  });
  it("com uma aba só (a outra sem acesso), a faixa não aparece", () => {
    const h = renderToStaticMarkup(React.createElement(AbasDeContribuicoes, { ativa: "sped", recorte, visiveis: ["sped", "demonstrativo"] }));
    expect(h).toBe("");
  });
});
