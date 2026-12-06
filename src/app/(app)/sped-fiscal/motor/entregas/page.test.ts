import { describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement } from "react";
const mocks = vi.hoisted(() => ({ abrir: vi.fn(), modo: vi.fn(), tela: vi.fn(), redirect: vi.fn((path: string) => { throw new Error(`redirect:${path}`); }) }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/modulo", () => ({ abrirTelaDoModulo: mocks.abrir, podeNoModulo: async () => true }));
vi.mock("@/lib/fiscal/motor/servidor", () => ({ modoDoFiscal: mocks.modo }));
vi.mock("@/lib/fiscal/motor/tela", async () => ({ prepararTelaDoMotor: mocks.tela, doMotor: (await import("@/lib/fiscal/motor/leitura")).doMotor }));
vi.mock("@/components/fiscal/motor/EntregaMotor", () => ({ CAMINHO_DA_ENTREGA: "/sped-fiscal/motor/entregas", OQueFoiEntregueMotor: () => null, SpedGeradosMotor: () => null }));
vi.mock("@/components/fiscal/motor/ValidacaoMotor", () => ({ ValidacaoMotor: () => null }));
vi.mock("@/lib/fiscal/motor/permissoes", () => ({ escritaNaTela: async () => ({ pode: false, visivel: true, motivo: null }) }));
vi.mock("@/components/fiscal/motor/CascoDoMotor", () => ({ CascoDoMotor: () => null, SemFonteNoMotor: () => null }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/components/fiscal/previa/FiscalPagina", () => ({ FiscalPagina: () => null }));
const questoes = vi.hoisted(() => ({ bloqueiam: vi.fn(async () => 0) }));
vi.mock("@/lib/fiscal/sped/questoesServidor", () => ({ contarQuestoesQueBloqueiam: questoes.bloqueiam }));
import Entregas from "./page";

describe("compatibilidade da antiga aba Domínio", () => {
  it("redireciona para o fluxo do Connect depois de conferir acesso", async () => {
    mocks.abrir.mockResolvedValue({ ctx: { tenantId: "t1" }, setor: ["fiscal"] });
    mocks.modo.mockResolvedValue("local");
    await expect(Entregas({ searchParams: Promise.resolve({ aba: "dominio" }) })).rejects.toThrow("redirect:/sped-fiscal/motor/entregas?aba=entregas");
    expect(mocks.abrir).toHaveBeenCalledWith("fiscal_entregas");
  });
});

describe("abas de Entrega com o motor (fase 4)", () => {
  const arquivo = (id: number, cnpj: string, estado: string) => ({ id, cnpj, obrigacao: "icms_ipi", validacao: { estado } });
  const tela = (listar: () => Promise<unknown>) => ({
    contexto: { raiz: "11222333", competencia: "2026-11", estabelecimentoId: null },
    estabelecimento: null,
    mapa: { visiveis: [{ cnpj: "11222333000181" }] },
    motor: { escrita: true, cliente: { listarArquivos: listar } },
  });
  type PropsDoCasco = { abas: { chave: string; rotulo: string; contagem?: number }[]; aba: string };

  it("SPED gerados, Validação (com os nunca pré-validados visíveis) e O que foi entregue; ?aba=entregas segue valendo", async () => {
    mocks.abrir.mockResolvedValue({ ctx: { tenantId: "t1" } });
    mocks.modo.mockResolvedValue("motor");
    mocks.tela.mockResolvedValue(tela(async () => ({ itens: [arquivo(1, "11222333000181", "nao_validado"), arquivo(2, "11222333000181", "ok"), arquivo(3, "99888777000100", "nao_validado")], proximo_cursor: null })));
    const casco = await Entregas({ searchParams: Promise.resolve({ aba: "entregas" }) }) as ReactElement<PropsDoCasco>;
    expect(isValidElement(casco)).toBe(true);
    expect(casco.props.abas.map((a) => [a.rotulo, a.contagem])).toEqual([["SPED gerados", undefined], ["Validação", 1], ["O que foi entregue", undefined]]);
    expect(casco.props.aba).toBe("entregas");
  });
  it("leitura que falha deixa a aba sem número, sem derrubar a tela", async () => {
    mocks.tela.mockResolvedValue(tela(async () => { throw new Error("fora do ar"); }));
    const casco = await Entregas({ searchParams: Promise.resolve({ aba: "validacao" }) }) as ReactElement<PropsDoCasco>;
    expect(casco.props.abas[1]).toEqual({ chave: "validacao", rotulo: "Validação" });
    expect(casco.props.aba).toBe("validacao");
  });
  // As questões fiscais abertas que bloqueiam a entrega (05/12/2026, MIG-1056).
  it("avisa as questões que bloqueiam a entrega da competência, com o link para elas", async () => {
    mocks.tela.mockResolvedValue(tela(async () => ({ itens: [], proximo_cursor: null })));
    questoes.bloqueiam.mockResolvedValueOnce(2);
    const casco = await Entregas({ searchParams: Promise.resolve({}) }) as ReactElement<{ children: ReactElement[] }>;
    expect(questoes.bloqueiam).toHaveBeenCalledWith("t1", { raiz: "11222333", companyId: null, competencia: "2026-11" });
    const texto = JSON.stringify(casco.props.children[0].props);
    expect(texto).toContain("2 questões abertas bloqueiam");
    expect(texto).toContain("/sped-fiscal/questoes?raiz=11222333&competencia=2026-11&todas=1&situacao=bloqueiam");
  });
});
