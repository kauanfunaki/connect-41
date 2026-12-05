import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import type { AuthContext } from "@/lib/auth/context";

// A Prévia de fechamento (05/12/2026, MIG-1084) com o gate de verdade
// (`abrirTelaDoModulo`) e perfis de um setor só: a conta do Kauan é admin e vê
// tudo, então o teste é o que diz que o BPO abre e o Fiscal não.

const m = vi.hoisted(() => ({
  ctx: null as unknown as AuthContext,
  motor: null as unknown,
  competencias: vi.fn(),
  previa: vi.fn(),
  escolher: vi.fn(),
  estabs: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  redirect: (p: string) => { throw new Error(`redirect:${p}`); },
  useRouter: () => ({ refresh: () => {} }),
}));
vi.mock("@/lib/auth/context", async (original) => ({ ...(await original<object>()), getAuthContext: async () => m.ctx }));
vi.mock("@/lib/modules", async () => {
  const { getModuleDef } = await import("@/lib/module-catalog");
  return { isModuleEnabled: async () => true, setoresDoModulo: async (_t: string, code: string) => { const d = getModuleDef(code); return d ? [d.sectorCode] : null; } };
});
vi.mock("@/lib/fiscal/motor/servidor", () => ({ abrirMotor: async () => m.motor, estabelecimentosDaRaiz: m.estabs }));
vi.mock("@/lib/financeiro/consultas", () => ({ empresasDoSeletor: async () => [{ id: "e1", nome: "Empresa Exemplo", cnpj: "12.345.678/0001-90", logoUrl: null, matrizId: null }] }));
vi.mock("@/lib/empresas/ultimaEmpresa", () => ({ escolherEmpresaDaTela: m.escolher }));
vi.mock("@/lib/fiscal/motor/telas/conferencia", () => ({ competenciasDaConferencia: m.competencias, carregarPrevia: m.previa }));

const { default: Pagina } = await import("./page");
const { default: Antiga } = await import("../sped-fiscal/motor/conferencia/page");
const { AbaConferenciaDoOmie, AbaPrevia, FaixaDoSaldo } = await import("@/components/fiscal/motor/ConferenciaMotor");
const { EscolhaAEmpresa } = await import("@/components/empresas/FiltroDaEmpresa");

const usuario = (sectors: string[]): AuthContext => ({ userId: "u1", tenantId: "t1", homeTenantId: "t1", role: "SECTOR_USER", sectors, subscriptionReadOnly: false, canSelfRegularizeSubscription: false, activeSector: sectors[0] ?? null });
const EMPRESA = { id: "e1", nome: "Empresa Exemplo", cnpj: "12.345.678/0001-90" };
const PREVIA = { competencia: "2026-10", aliquotas: { cheia: "9.25", presumida: "6.9375" }, linhas: [], totais: { debito: "10.00", credito: "4.00", a_pagar: "6.00", base_faturamento: "0", base_entradas: "0", parcial: false, pendentes: [] }, contratos_para_zerar: "86.49" };

/** Todos os elementos da árvore devolvida (sem renderizar os de servidor). */
function elementos(el: unknown): ReactElement<Record<string, unknown>>[] {
  const saida: ReactElement<Record<string, unknown>>[] = [];
  const andar = (n: unknown) => {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) { n.forEach(andar); return; }
    const e = n as ReactElement<Record<string, unknown>>;
    saida.push(e);
    for (const v of Object.values(e.props ?? {})) andar(v);
  };
  andar(el);
  return saida;
}
const achar = (el: unknown, tipo: unknown) => elementos(el).find((e) => e.type === tipo);

beforeEach(() => {
  vi.clearAllMocks();
  m.motor = { escrita: true, raizes: ["12345678"], cliente: {} };
  m.estabs.mockResolvedValue({ visiveis: [], semCadastro: [], semMotor: [] });
  m.escolher.mockResolvedValue({ escolha: { tipo: "empresa" }, empresa: EMPRESA, foco: null });
  m.competencias.mockResolvedValue({ dados: ["2026-10", "2026-09"], erro: null });
  m.previa.mockResolvedValue({ dados: PREVIA, erro: null });
});

describe("Prévia de fechamento: quem abre", () => {
  it("um usuário só do BPO abre, na raiz da empresa escolhida e na competência mais recente do motor", async () => {
    m.ctx = usuario(["bpo"]);
    const el = await Pagina({ searchParams: Promise.resolve({}) });
    const aba = achar(el, AbaPrevia);
    const tela = aba?.props.tela as { contexto: { raiz: string; competencia: string }; modulos: string[] };
    expect(tela.contexto).toMatchObject({ raiz: "12345678", competencia: "2026-10" });
    expect(tela.modulos).toEqual(["bpo_previa_fechamento"]);
    expect(achar(el, FaixaDoSaldo)?.props.previa).toBe(PREVIA);
  });
  it("um usuário só do Fiscal recebe o 404 e o motor nem é lido — nem pelo endereço antigo", async () => {
    m.ctx = usuario(["fiscal"]);
    await expect(Pagina({ searchParams: Promise.resolve({}) })).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(Antiga({ searchParams: Promise.resolve({ aba: "confronto" }) })).rejects.toThrow("NEXT_NOT_FOUND");
    expect(m.estabs).not.toHaveBeenCalled();
    expect(m.previa).not.toHaveBeenCalled();
  });
  it("o endereço antigo leva o usuário do BPO à aba da Conferência do Omie", async () => {
    m.ctx = usuario(["bpo"]);
    await expect(Antiga({ searchParams: Promise.resolve({ aba: "confronto", competencia: "2026-09" }) })).rejects.toThrow("redirect:/previa-de-fechamento?mes=2026-09&aba=omie");
  });
});

describe("Prévia de fechamento: o recorte", () => {
  beforeEach(() => { m.ctx = usuario(["bpo"]); });
  it("a competência do filtro vence a do motor; a aba Conferência do Omie recebe o recorte", async () => {
    const el = await Pagina({ searchParams: Promise.resolve({ mes: "2026-08", aba: "omie" }) });
    const aba = achar(el, AbaConferenciaDoOmie);
    expect((aba?.props.tela as { contexto: { competencia: string } }).contexto.competencia).toBe("2026-08");
    expect(aba?.props.params).toMatchObject({ empresa: "e1", mes: "2026-08", aba: "omie" });
    expect(achar(el, AbaPrevia)).toBeUndefined();
  });
  it("sem empresa escolhida, pede a empresa e não lê o motor", async () => {
    m.escolher.mockResolvedValue({ escolha: { tipo: "escolher", motivo: "sem-foco" }, empresa: null, foco: null });
    const el = await Pagina({ searchParams: Promise.resolve({}) });
    expect(achar(el, EscolhaAEmpresa)).toBeDefined();
    expect(m.estabs).not.toHaveBeenCalled();
  });
  it("raiz fora do alcance do motor: o aviso, sem leitura", async () => {
    m.motor = { escrita: true, raizes: ["99999999"], cliente: {} };
    await Pagina({ searchParams: Promise.resolve({}) });
    expect(m.estabs).not.toHaveBeenCalled();
    expect(m.previa).not.toHaveBeenCalled();
  });
});
