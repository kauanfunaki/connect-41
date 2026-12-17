import { describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";

// BUG-1401: o número da nota levava à ficha do Documentos fiscais também quem não
// abre essa tela, e a pessoa caía em "não encontrada".

const m = vi.hoisted(() => ({ veDocumentos: true }));
vi.mock("@/lib/auth/modulo", () => ({
  abrirTelaDoModulo: async () => ({ ctx: { tenantId: "t1", userId: "u1" } }),
  podeNoModulo: async (_c: unknown, modulo: string) => modulo === "fiscal_documentos" && m.veDocumentos,
}));
vi.mock("@/lib/financeiro/consultas", () => ({ empresasDoSeletor: async () => [] }));
vi.mock("@/lib/empresas/ultimaEmpresa", () => ({
  escolherEmpresaDaTela: async () => ({ escolha: { tipo: "empresa", companyId: "c1" }, empresa: { id: "c1", nome: "Empresa Um", cnpj: "00000000000000" }, foco: null }),
}));
vi.mock("@/lib/bpo/vendasEComprasServidor", () => ({
  NOTAS_NA_TELA: 300,
  notasEmitidasDoMes: async () => ({
    contagem: [],
    noTeto: false,
    notas: [{ id: "n1", tipo: "NFE", numero: "123", serie: null, cliente: "Cliente", emissao: "2026-12-10", centavos: 100, situacao: "AUTORIZADA", arquivos: {} }],
  }),
}));
vi.mock("@/components/empresas/FiltroDaEmpresa", () => ({ FiltroDaEmpresa: () => null, EscolhaAEmpresa: () => null }));

const { default: Pagina } = await import("./page");

function enderecos(no: unknown): string[] {
  if (Array.isArray(no)) return no.flatMap(enderecos);
  if (!no || typeof no !== "object" || !("props" in no)) return [];
  const { props } = no as ReactElement<Record<string, unknown>>;
  return [...(typeof props.href === "string" ? [props.href] : []), ...enderecos(props.children)];
}

describe("o número da nota emitida", () => {
  it("é link para quem abre o Documentos fiscais, e texto para os outros", async () => {
    m.veDocumentos = true;
    expect(enderecos(await Pagina({ searchParams: Promise.resolve({}) }))).toContain("/documentos-fiscais/n1");
    m.veDocumentos = false;
    expect(enderecos(await Pagina({ searchParams: Promise.resolve({}) }))).not.toContain("/documentos-fiscais/n1");
  });
});
