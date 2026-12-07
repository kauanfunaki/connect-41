import { beforeEach, describe, expect, it, vi } from "vitest";
import { Suspense, type ReactElement } from "react";

// Enviar documentos e Entrega no modo motor (04/12/2026, MIG-1056, fase 2):
// o gate do módulo vem antes de ler o motor, cada aba escolhe o seu conteúdo,
// e os endereços antigos continuam chegando.
const mocks = vi.hoisted(() => ({
  abrir: vi.fn(), modo: vi.fn(), tela: vi.fn(), importacoes: vi.fn(), resumo: vi.fn(), pode: vi.fn(), empresas: vi.fn(),
  redirect: vi.fn((path: string) => { throw new Error(`redirect:${path}`); }),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/modulo", () => ({ abrirTelaDoModulo: mocks.abrir, podeNoModulo: mocks.pode }));
vi.mock("@/lib/auth/context", () => ({ getAuthContext: async () => ({ tenantId: "t1", userId: "u1" }) }));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({ company: { findMany: mocks.empresas } }) }));
vi.mock("@/app/(app)/documentos-fiscais/entrada/actions", () => ({ importarXmls: async () => null }));
vi.mock("@/components/fiscal/EntradaXmlForm", () => ({ EntradaXmlForm: () => null }));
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
vi.mock("next/navigation", () => ({ redirect: mocks.redirect, notFound: () => { throw new Error("NEXT_NOT_FOUND"); } }));

const { default: Enviar } = await import("./page");
const { default: Documentos } = await import("../motor/documentos/page");
const { default: Entregas } = await import("../motor/entregas/page");
const { ImportacoesDoEnvio, RecusadosDoEnvio } = await import("@/components/fiscal/motor/EnviarMotor");
const { EnviarDocumentos } = await import("@/components/fiscal/motor/EscritasDocumentos");
const { EntradaXmlForm } = await import("@/components/fiscal/EntradaXmlForm");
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
  mocks.pode.mockResolvedValue(true);
  mocks.empresas.mockResolvedValue([{ id: "e1", name: "Empresa de exemplo" }]);
  mocks.modo.mockResolvedValue("motor");
  mocks.tela.mockResolvedValue(TELA);
  mocks.resumo.mockResolvedValue(RESUMO);
  mocks.importacoes.mockResolvedValue({ resumo: { dados: RESUMO, erro: null }, lista: { dados: { itens: [], proximo_cursor: null, foraDaCompetencia: 0 }, erro: null }, detalhe: null, quarentena: { dados: { itens: [], proximo_cursor: null }, erro: null }, cursorImportacoes: null, cursorQuarentena: null, todas: false, classe: "desconhecido", pendentes: true });
});

describe("Enviar documentos", () => {
  it("abre pelo acervo, na aba de enviar, com o número dos recusados a decidir na aba", async () => {
    const el = casco((await Enviar({ searchParams: Promise.resolve({}) })) as ReactElement);
    expect(mocks.pode).toHaveBeenCalledWith(expect.anything(), "fiscal_acervo", "ver");
    expect(el.props.caminho).toBe("/sped-fiscal/enviar");
    expect(el.props.semEstabelecimento).toBe(true);
    expect(el.props.aba).toBe("enviar");
    expect(el.props.abas?.map((a) => [a.rotulo, a.contagem ?? null])).toEqual([["Enviar documentos", null], ["Importações", null], ["Recusados", 14]]);
    expect(conteudo(el)).toContain(EnviarDocumentos);
    expect(mocks.importacoes).not.toHaveBeenCalled();
  });
  // MEL-1133: o casco sai com o número dos recusados (o resumo é leve) e a lista chega no Suspense.
  it.each([["importacoes", ImportacoesDoEnvio], ["recusados", RecusadosDoEnvio]])("aba %s: casco primeiro, lista no Suspense", async (aba, componente) => {
    const el = casco((await Enviar({ searchParams: Promise.resolve({ aba }) })) as ReactElement);
    expect(el.props.aba).toBe(aba);
    expect(el.props.abas?.find((a) => a.chave === "recusados")?.contagem).toBe(14);
    expect(mocks.importacoes).not.toHaveBeenCalled();
    const suspense = el.props.children as ReactElement<{ children: ReactElement<Record<string, unknown>> }>;
    expect(suspense.type).toBe(Suspense);
    const lista = suspense.props.children;
    const dentro = await (lista.type as (p: unknown) => Promise<ReactElement>)(lista.props);
    expect(conteudo({ props: { children: dentro } } as unknown as ReactElement<Props>)).toContain(componente);
    // O resumo lido para o número da aba vai junto: o motor não o lê duas vezes.
    expect(mocks.resumo).toHaveBeenCalledTimes(1);
    expect(mocks.importacoes).toHaveBeenCalledWith(TELA, { aba }, { dados: RESUMO, erro: null });
  });
  // O envio único (06/12/2026, MEL-1132): o mesmo envio grava no acervo do Connect e manda ao motor.
  it("na aba de enviar, o envio leva as empresas do acervo para quem grava nele", async () => {
    const el = casco((await Enviar({ searchParams: Promise.resolve({}) })) as ReactElement);
    const envio = (el.props.children as ReactElement<{ acervo?: { empresas: unknown[] } | null }>);
    expect(envio.type).toBe(EnviarDocumentos);
    expect(envio.props.acervo?.empresas).toHaveLength(1);
  });
  it("quem não grava no acervo do Connect envia só ao motor", async () => {
    mocks.pode.mockImplementation(async (_ctx: unknown, modulo: string) => modulo === "fiscal_acervo");
    const el = casco((await Enviar({ searchParams: Promise.resolve({}) })) as ReactElement);
    expect((el.props.children as ReactElement<{ acervo?: unknown }>).props.acervo).toBeNull();
    expect(mocks.empresas).not.toHaveBeenCalled();
  });
  it("sem o motor, o envio grava só no acervo do Connect", async () => {
    mocks.modo.mockResolvedValue("local");
    const el = (await Enviar({ searchParams: Promise.resolve({}) })) as ReactElement<{ children: ReactElement<{ children?: unknown }>[] }>;
    expect(mocks.tela).not.toHaveBeenCalled();
    expect(conteudo(el as unknown as ReactElement<Props>)).toContain(EntradaXmlForm);
  });
  it("sem o motor e sem gravar no acervo, diz que a tela depende do motor", async () => {
    mocks.modo.mockResolvedValue("local");
    mocks.pode.mockImplementation(async (_ctx: unknown, modulo: string) => modulo === "fiscal_acervo");
    const el = (await Enviar({ searchParams: Promise.resolve({}) })) as ReactElement<Props>;
    expect(JSON.stringify(el, (_k, v) => (typeof v === "function" ? undefined : v))).toContain("usa o motor SPED");
  });
  it("quem não abre nenhum dos dois módulos não chega a ler o motor", async () => {
    mocks.pode.mockResolvedValue(false);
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
