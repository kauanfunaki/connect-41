import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";

// Enviar documentos e Entrega no modo motor (04/12/2026, MIG-1056, fase 2):
// o gate do módulo vem antes de ler o motor, cada aba escolhe o seu conteúdo,
// e os endereços antigos continuam chegando.
const mocks = vi.hoisted(() => ({
  abrir: vi.fn(), modo: vi.fn(), tela: vi.fn(), importacoes: vi.fn(), resumo: vi.fn(),
  redirect: vi.fn((path: string) => { throw new Error(`redirect:${path}`); }),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/modulo", () => ({ abrirTelaDoModulo: mocks.abrir, podeNoModulo: async () => true }));
vi.mock("@/lib/fiscal/motor/servidor", () => ({ modoDoFiscal: mocks.modo }));
vi.mock("@/lib/fiscal/motor/tela", () => ({ prepararTelaDoMotor: mocks.tela, doMotor: async (f: () => Promise<unknown>) => ({ dados: await f(), erro: null }) }));
vi.mock("@/lib/fiscal/motor/permissoes", () => ({ escritaNaTela: async () => ({ pode: false, visivel: true, motivo: "sem token" }), permissoesDeDecisao: async () => ({}) }));
vi.mock("@/lib/fiscal/motor/telas/documentos", () => ({ carregarImportacoes: mocks.importacoes }));
vi.mock("@/components/fiscal/motor/CascoDoMotor", () => ({ CascoDoMotor: () => null, SemFonteNoMotor: () => null }));
vi.mock("@/components/fiscal/motor/EnviarMotor", () => ({ ImportacoesDoEnvio: () => null, RecusadosDoEnvio: () => null }));
vi.mock("@/components/fiscal/motor/EscritasDocumentos", () => ({ EnviarDocumentos: () => null }));
vi.mock("@/components/fiscal/motor/DocumentosMotor", () => ({ AcervoMotor: () => null, CoberturaMotor: () => null }));
vi.mock("@/components/fiscal/motor/EntregaMotor", () => ({ CAMINHO_DA_ENTREGA: "/sped-fiscal/motor/entregas", OQueFoiEntregueMotor: () => null, SpedGeradosMotor: () => null }));
vi.mock("@/components/fiscal/motor/ValidacaoMotor", () => ({ ValidacaoMotor: () => null }));
vi.mock("@/components/fiscal/previa/FiscalPagina", () => ({ FiscalPagina: () => null }));
vi.mock("@/lib/fiscal/sped/questoesServidor", () => ({ contarQuestoesQueBloqueiam: async () => 0 }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

const { default: Enviar } = await import("./page");
const { default: Documentos } = await import("../motor/documentos/page");
const { default: Entregas } = await import("../motor/entregas/page");
const { ImportacoesDoEnvio, RecusadosDoEnvio } = await import("@/components/fiscal/motor/EnviarMotor");
const { EnviarDocumentos } = await import("@/components/fiscal/motor/EscritasDocumentos");
const { OQueFoiEntregueMotor, SpedGeradosMotor } = await import("@/components/fiscal/motor/EntregaMotor");
const { ValidacaoMotor } = await import("@/components/fiscal/motor/ValidacaoMotor");

type Props = { aba?: string; abas?: { chave: string; rotulo: string; contagem?: number }[]; caminho?: string; semEstabelecimento?: boolean; children?: unknown };
const TELA = { contexto: { raiz: "11222333", estabelecimentoId: null, competencia: "2026-11" }, motor: { escrita: false, raizes: ["11222333"], cliente: { resumoDaQuarentena: mocks.resumo, listarArquivos: async () => ({ itens: [], proximo_cursor: null }) } }, mapa: { visiveis: [] }, modulos: [] };
const RESUMO = { pendente_desconhecido: 14, por_classe: [], por_motivo: [] };

/** O casco que a página devolveu (dentro do `PageContainer`, quando há). */
function casco(el: ReactElement): ReactElement<Props> {
  const filho = (el.props as { children?: unknown }).children;
  return (Array.isArray(filho) ? filho.find((f) => f && typeof f === "object") : filho) as ReactElement<Props>;
}
/** Os componentes postos dentro do casco, atravessando fragmentos e divs. */
function conteudo(el: ReactElement<Props>): unknown[] {
  const saida: unknown[] = [];
  const andar = (n: unknown) => {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) { n.forEach(andar); return; }
    const e = n as ReactElement<{ children?: unknown }>;
    saida.push(e.type);
    andar(e.props?.children);
  };
  andar(el.props.children);
  return saida;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.abrir.mockResolvedValue({ ctx: { tenantId: "t1", userId: "u1" }, setor: ["fiscal"] });
  mocks.modo.mockResolvedValue("motor");
  mocks.tela.mockResolvedValue(TELA);
  mocks.resumo.mockResolvedValue(RESUMO);
  mocks.importacoes.mockResolvedValue({ resumo: { dados: RESUMO, erro: null }, lista: { dados: { itens: [], proximo_cursor: null, foraDaCompetencia: 0 }, erro: null }, detalhe: null, quarentena: { dados: { itens: [], proximo_cursor: null }, erro: null }, cursorImportacoes: null, cursorQuarentena: null, todas: false, classe: "desconhecido", pendentes: true });
});

describe("Enviar documentos", () => {
  it("abre pelo acervo, na aba de enviar, com o número dos recusados a decidir na aba", async () => {
    const el = casco((await Enviar({ searchParams: Promise.resolve({}) })) as ReactElement);
    expect(mocks.abrir).toHaveBeenCalledWith("fiscal_acervo");
    expect(el.props.caminho).toBe("/sped-fiscal/enviar");
    expect(el.props.semEstabelecimento).toBe(true);
    expect(el.props.aba).toBe("enviar");
    expect(el.props.abas?.map((a) => [a.rotulo, a.contagem ?? null])).toEqual([["Enviar documentos", null], ["Importações", null], ["Recusados", 14]]);
    expect(conteudo(el)).toContain(EnviarDocumentos);
    expect(mocks.importacoes).not.toHaveBeenCalled();
  });
  it.each([["importacoes", ImportacoesDoEnvio], ["recusados", RecusadosDoEnvio]])("aba %s", async (aba, componente) => {
    const el = casco((await Enviar({ searchParams: Promise.resolve({ aba }) })) as ReactElement);
    expect(el.props.aba).toBe(aba);
    expect(conteudo(el)).toContain(componente);
    expect(mocks.resumo).not.toHaveBeenCalled();
  });
  it("sem o motor, diz que a tela depende dele", async () => {
    mocks.modo.mockResolvedValue("local");
    const el = (await Enviar({ searchParams: Promise.resolve({}) })) as ReactElement<{ children: ReactElement<{ title?: string }>[] }>;
    expect(mocks.tela).not.toHaveBeenCalled();
    expect(el.props.children.some((f) => f.props.title?.includes("usa o motor SPED"))).toBe(true);
  });
  it("quem não abre o módulo não chega a ler o motor", async () => {
    mocks.abrir.mockRejectedValue(new Error("NEXT_NOT_FOUND"));
    await expect(Enviar({ searchParams: Promise.resolve({}) })).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.tela).not.toHaveBeenCalled();
  });
  it("a antiga aba Importações de Documentos leva à tela nova, com o recorte", async () => {
    await expect(Documentos({ searchParams: Promise.resolve({ aba: "importacoes", raiz: "11222333", competencia: "2026-11" }) })).rejects.toThrow("redirect:/sped-fiscal/enviar?aba=importacoes&raiz=11222333&competencia=2026-11");
    await expect(Documentos({ searchParams: Promise.resolve({ aba: "importacoes", importacao: "7" }) })).rejects.toThrow("redirect:/sped-fiscal/enviar?aba=recusados&importacao=7");
    expect(mocks.abrir).toHaveBeenCalledWith("fiscal_acervo");
  });
});

describe("Entrega", () => {
  it.each([[undefined, "arquivos", SpedGeradosMotor], ["validacao", "validacao", ValidacaoMotor], ["entregas", "entregas", OQueFoiEntregueMotor]])("aba %s", async (pedida, aba, componente) => {
    const el = (await Entregas({ searchParams: Promise.resolve(pedida ? { aba: pedida } : {}) })) as ReactElement<Props>;
    expect(mocks.abrir).toHaveBeenCalledWith("fiscal_entregas");
    expect(el.props.aba).toBe(aba);
    expect(el.props.abas?.map((a) => a.rotulo)).toEqual(["SPED gerados", "Validação", "O que foi entregue"]);
    expect(conteudo(el)).toContain(componente);
  });
});
