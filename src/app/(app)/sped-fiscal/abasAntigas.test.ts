import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ abrir: vi.fn(), modo: vi.fn(), tela: vi.fn(), redirect: vi.fn((path: string) => { throw new Error(`redirect:${path}`); }) }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/modulo", () => ({ abrirTelaDoModulo: mocks.abrir, podeNoModulo: async () => true }));
vi.mock("@/lib/fiscal/motor/servidor", () => ({ modoDoFiscal: mocks.modo }));
vi.mock("@/lib/fiscal/motor/tela", () => ({ prepararTelaDoMotor: mocks.tela }));
vi.mock("@/components/fiscal/motor/DecisoesMotor", () => ({ DecisoesMotor: () => null }));
vi.mock("@/lib/fiscal/motor/permissoes", () => ({ permissoesDeDecisao: async () => ({}) }));
vi.mock("@/components/fiscal/motor/CascoDoMotor", () => ({ CascoDoMotor: () => null, SemFonteNoMotor: () => null }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/components/fiscal/previa/FiscalPagina", () => ({ FiscalPagina: () => null }));
// A Cobertura e as Questões fiscais viraram partes do Progresso (06/12/2026, MEL-1132).
const progresso = vi.hoisted(() => ({ href: vi.fn(async (p: Record<string, unknown>) => `/sped-fiscal/motor?de=${Object.keys(p).sort().join(",")}`) }));
vi.mock("@/lib/fiscal/sped/mesDoFiscal", () => ({ hrefDoProgressoPelaUrl: progresso.href }));
vi.mock("@/lib/fiscal/sped/questoesServidor", () => ({ lerQuestoes: async () => ({ questoes: [], semTabela: false }) }));
vi.mock("@/components/fiscal/sped/QuestoesFiscais", () => ({ ListaDeQuestoes: () => null, NovaQuestao: () => null }));
import Conferencia from "./motor/conferencia/page";
import Configuracoes from "./motor/configuracoes/page";
import Documentos from "./motor/documentos/page";
import Operacao from "./motor/operacao/page";
import Classificacao from "./motor/classificacao/page";
import Contribuicoes from "./motor/contribuicoes/page";
import Cobertura from "./cobertura/page";
import Questoes from "./questoes/page";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.abrir.mockResolvedValue({ ctx: { tenantId: "t1", userId: "u1" }, setor: ["fiscal"] });
  mocks.modo.mockResolvedValue("local");
  mocks.tela.mockResolvedValue({ contexto: null, motor: { escrita: false, raizes: [] }, mapa: { visiveis: [] }, modulos: [] });
});
describe("compatibilidade com links fiscais antigos", () => {
  it.each([["produtos", "grupo=produtos"], ["apoio", "grupo=apoio"], ["decisoes", "situacao=Classificado"]])("converte a aba de classificação %s em filtro, preservando a busca", async (aba, filtro) => {
    await expect(Classificacao({ searchParams: Promise.resolve({ aba, q: "exemplo" }) })).rejects.toThrow(`redirect:/sped-fiscal/motor/classificacao?q=exemplo&${filtro}`);
    expect(mocks.abrir).toHaveBeenCalledWith("fiscal_classificacao");
  });
  it("leva o antigo SPED Contribuições para arquivos da obrigação", async () => {
    await expect(Contribuicoes({ searchParams: Promise.resolve({ aba: "sped" }) })).rejects.toThrow("redirect:/sped-fiscal/motor/entregas?obrigacao=contribuicoes");
    expect(mocks.abrir).toHaveBeenCalledWith("fiscal_contribuicoes");
  });
  // A Conferência fiscal virou a Prévia de fechamento do BPO (05/12/2026, MIG-1084).
  it.each([
    [{}, "/previa-de-fechamento"],
    [{ aba: "depara" }, "/previa-de-fechamento"],
    [{ aba: "confronto", competencia: "2026-10", raiz: "12345678" }, "/previa-de-fechamento?mes=2026-10&aba=omie"],
    [{ aba: "previa", competencia: "2026-13" }, "/previa-de-fechamento"],
  ])("a antiga Conferência fiscal %o leva à Prévia de fechamento, depois do gate dela", async (params, destino) => {
    await expect(Conferencia({ searchParams: Promise.resolve(params) })).rejects.toThrow(`redirect:${destino}`);
    expect(mocks.abrir).toHaveBeenCalledWith("bpo_previa_fechamento");
    expect(mocks.abrir.mock.invocationCallOrder[0]).toBeLessThan(mocks.redirect.mock.invocationCallOrder[0]);
  });
  it("redireciona cadastro antigo para parâmetros sem quebrar o endereço", async () => {
    await expect(Configuracoes({ searchParams: Promise.resolve({ aba: "empresas" }) })).rejects.toThrow("redirect:/sped-fiscal/motor/configuracoes?aba=parametros");
    expect(mocks.abrir).toHaveBeenCalledWith("fiscal_configuracoes");
  });
  // De-Para CFOP e Regras têm tela própria desde a fase 4 (MIG-1056), também no modo motor.
  it.each([["cfop", "/sped-fiscal/regras?aba=regras"], ["regras", "/sped-fiscal/regras?aba=regras"], ["depara", "/sped-fiscal/regras"]])("leva a antiga aba %s para Regras e De-Para após conferir acesso", async (aba, destino) => {
    for (const modo of ["local", "motor"]) {
      mocks.modo.mockResolvedValue(modo);
      await expect(Configuracoes({ searchParams: Promise.resolve({ aba }) })).rejects.toThrow(`redirect:${destino}`);
    }
    expect(mocks.abrir).toHaveBeenCalledWith("fiscal_configuracoes");
    expect(mocks.abrir.mock.invocationCallOrder[0]).toBeLessThan(mocks.redirect.mock.invocationCallOrder[0]);
  });
  // Recortes da mesma lista viraram filtro dela (15/10/2026).
  it.each(["nfse", "apoio", "quarentena"])("leva a antiga aba %s do acervo para o filtro Grupo", async aba => {
    await expect(Documentos({ searchParams: Promise.resolve({ aba }) })).rejects.toThrow(`redirect:/sped-fiscal/motor/documentos?aba=acervo&grupo=${aba}`);
    expect(mocks.abrir).toHaveBeenCalledWith("fiscal_acervo");
    expect(mocks.abrir.mock.invocationCallOrder[0]).toBeLessThan(mocks.redirect.mock.invocationCallOrder[0]);
  });
  it.each([["fila", "fila"], ["erros", "erro"]])("leva a antiga aba %s das execuções para o filtro Estado", async (aba, estado) => {
    await expect(Operacao({ searchParams: Promise.resolve({ aba }) })).rejects.toThrow(`redirect:/sped-fiscal/motor/operacao?aba=historico&estado=${estado}`);
    expect(mocks.abrir).toHaveBeenCalledWith("fiscal_operacao");
  });
  it("não redireciona quem não tem acesso ao módulo", async () => {
    mocks.abrir.mockRejectedValueOnce(new Error("sem acesso"));
    await expect(Conferencia({ searchParams: Promise.resolve({ aba: "depara" }) })).rejects.toThrow("sem acesso");
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
  // Com o motor real, as abas antigas da prévia não se aplicam: a tela real
  // abre direto, sem passar pelos redirecionamentos (22/10/2026).
  it("no modo real, a página do motor tem precedência sobre os redirecionamentos da prévia", async () => {
    mocks.modo.mockResolvedValue("motor");
    await expect(Configuracoes({ searchParams: Promise.resolve({ aba: "empresas" }) })).resolves.toBeTruthy();
    await expect(Operacao({ searchParams: Promise.resolve({ aba: "fila" }) })).resolves.toBeTruthy();
    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(mocks.tela).toHaveBeenCalled();
  });
});

describe("Cobertura e Questões fiscais dentro do Progresso (MEL-1132)", () => {
  it("a Cobertura leva ao Progresso com o recorte, depois do gate do Progresso", async () => {
    await expect(Cobertura({ searchParams: Promise.resolve({ raiz: "12345678", estab: "3", competencia: "2026-10" }) })).rejects.toThrow("redirect:/sped-fiscal/motor?de=competencia,estab,raiz");
    expect(progresso.href).toHaveBeenCalledWith({ raiz: "12345678", estab: "3", competencia: "2026-10" });
    expect(mocks.abrir).toHaveBeenCalledWith("fiscal_painel");
    expect(mocks.abrir.mock.invocationCallOrder[0]).toBeLessThan(mocks.redirect.mock.invocationCallOrder[0]);
  });
  it("as Questões fiscais levam ao Progresso com a empresa e a competência", async () => {
    await expect(Questoes({ searchParams: Promise.resolve({ empresa: "c1", competencia: "2026-11", situacao: "bloqueiam" }) })).rejects.toThrow("redirect:/sped-fiscal/motor?de=competencia,empresa,situacao");
    expect(mocks.abrir).toHaveBeenCalledWith("fiscal_painel");
    expect(mocks.abrir).not.toHaveBeenCalledWith("fiscal_operacao");
  });
  it("com todas=1, a lista das questões da raiz continua (o “Ver todas as questões” e o aviso da Entrega)", async () => {
    mocks.modo.mockResolvedValue("motor");
    mocks.tela.mockResolvedValue({ contexto: { raiz: "12345678", estabelecimentoId: null, competencia: "2026-11" }, estabelecimento: null, motor: { escrita: false, raizes: ["12345678"] }, mapa: { visiveis: [] }, modulos: [] });
    await expect(Questoes({ searchParams: Promise.resolve({ todas: "1", raiz: "12345678", competencia: "2026-11" }) })).resolves.toBeTruthy();
    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(mocks.abrir).toHaveBeenCalledWith("fiscal_operacao");
  });
  it("sem acesso ao Progresso, o endereço antigo não redireciona", async () => {
    mocks.abrir.mockRejectedValueOnce(new Error("sem acesso"));
    await expect(Cobertura({ searchParams: Promise.resolve({}) })).rejects.toThrow("sem acesso");
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});
