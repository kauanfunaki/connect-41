import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LinhaDoArquivo } from "./regras";

// A rodada do arquivo da Receita do PR (16/12/2026, MEL-1371), sobre o banco
// falso dos testes do Serpro e com a leitura do arquivo trocada.

const m = await vi.hoisted(async () => {
  const { tabela } = await import("@/lib/serpro/teste.fixture");
  return {
    company: tabela({ displayName: null, stateRegistrationStatus: null, stateRegistrationCheckedAt: null, stateRegistrationChangedAt: null }),
    ieLeitura: tabela(),
    ieRodada: tabela({ status: "RODANDO", motivo: null, podeAplicar: false, arquivoDe: null, linhasAtivos: null, linhasCancelados: null, empresas: 0, mudaram: 0 }),
    tenantSocietarioConfig: tabela({ active: true }),
    notifySector: vi.fn(),
    logAudit: vi.fn(),
    baixarOsDois: vi.fn(),
    lerOsDois: vi.fn(),
  };
});

vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({ company: m.company, ieLeitura: m.ieLeitura, ieRodada: m.ieRodada, tenantSocietarioConfig: m.tenantSocietarioConfig, $transaction: (p: Promise<unknown>[]) => Promise.all(p) }),
}));
vi.mock("@/lib/demonstracao/marca", () => ({ SO_EMPRESA_DE_VERDADE: {} }));
vi.mock("@/lib/notifications", () => ({ notifySector: m.notifySector }));
vi.mock("@/lib/audit", () => ({ logAudit: m.logAudit }));
vi.mock("./baixar", async (original) => ({ ErroDoArquivo: (await original<typeof import("./baixar")>()).ErroDoArquivo, baixarOsDois: m.baixarOsDois, lerOsDois: m.lerOsDois }));

const { atualizarAgora, rodarRotinaDaIE } = await import("./servidor");
const { ErroDoArquivo } = await import("./baixar");

const TENANT = "t1";
const DIA = 86_400_000;
const QUINTA = new Date("2026-12-17T12:00:00Z"); // 9h em Brasília
const SEXTA = new Date(QUINTA.getTime() + DIA);

const ie = (n: number) => String(9_000_000_000 + n);
const cnpj = (n: number) => String(n).padStart(14, "0");
function carteira(quantas: number, extra: Record<string, unknown> = {}) {
  for (let n = 1; n <= quantas; n++) {
    m.company.linhas.push({ id: `e${n}`, tenantId: TENANT, name: `Empresa ${n}`, displayName: null, status: "ACTIVE", kind: "PESSOA_JURIDICA", stateCode: "PR", cnpj: cnpj(n), stateRegistration: ie(n), stateRegistrationStatus: null, ...extra });
  }
}
const empresa = (n: number) => m.company.linhas.find((l) => l.id === `e${n}`)!;

/** O arquivo do dia: a situação de cada empresa, ou `null` para a que não está nele. */
function arquivo(situacoes: Record<number, LinhaDoArquivo["situacao"] | null>, de: Date, estranhas = 0) {
  const linhas = Object.entries(situacoes).flatMap(([n, situacao]) => (situacao ? [{ ie: ie(+n), cnpj: cnpj(+n), mes: "202001", codigo: "11011000", situacao }] : []));
  m.lerOsDois.mockResolvedValue({
    achados: { porIE: new Map(linhas.map((l) => [l.ie, l])), porCnpj: new Map(linhas.map((l) => [l.cnpj, [l]])) },
    contagem: { ativos: { linhas: 484_518, estranhas, arquivoDe: de }, cancelados: { linhas: 118_757, estranhas: 0, arquivoDe: de } },
  });
}
const todas = (quantas: number, situacao: LinhaDoArquivo["situacao"]) => Object.fromEntries(Array.from({ length: quantas }, (_, i) => [i + 1, situacao])) as Record<number, LinhaDoArquivo["situacao"]>;

beforeEach(() => {
  [m.company, m.ieLeitura, m.ieRodada, m.tenantSocietarioConfig].forEach((t) => t.zerar());
  vi.clearAllMocks();
  m.tenantSocietarioConfig.linhas.push({ id: "c1", tenantId: TENANT, ieDoArquivoPr: true, active: true });
});

describe("a rotina do dia", () => {
  it("a primeira rodada grava a carteira e manda um resumo só", async () => {
    carteira(3);
    arquivo({ 1: "ATIVA", 2: "CANCELADA", 3: null }, QUINTA);
    expect(await rodarRotinaDaIE(QUINTA)).toEqual({ rodadas: 1, recusadas: 0 });
    expect([1, 2, 3].map((n) => empresa(n).stateRegistrationStatus)).toEqual(["ATIVA", "CANCELADA", "AUSENTE"]);
    expect(m.ieLeitura.linhas).toHaveLength(3);
    expect(m.notifySector).toHaveBeenCalledTimes(1);
    expect(m.notifySector.mock.calls[0]![1]).toMatchObject({ type: "IE_RESUMO", message: expect.stringContaining("3 empresas lidas, 2 pedem atenção") });
    expect(m.logAudit.mock.calls.every(([a]) => a.rotina === "ieDoArquivoDoPr")).toBe(true);
  });

  it("no dia seguinte avisa só a que mudou, e roda uma vez por dia", async () => {
    carteira(3);
    arquivo(todas(3, "ATIVA"), QUINTA);
    await rodarRotinaDaIE(QUINTA);
    m.notifySector.mockClear();
    arquivo({ 1: "ATIVA", 2: "PARALISADA", 3: "ATIVA" }, SEXTA);
    await rodarRotinaDaIE(SEXTA);
    expect(await rodarRotinaDaIE(new Date(SEXTA.getTime() + 3 * 3_600_000))).toEqual({ rodadas: 0, recusadas: 0 });
    expect(m.notifySector).toHaveBeenCalledTimes(1);
    expect(m.notifySector.mock.calls[0]![1]).toMatchObject({ type: "IE_SITUACAO_MUDOU", entityId: "e2", message: "Inscrição estadual de Empresa 2 passou de ativa para paralisada" });
  });

  it("desligada, nem baixa", async () => {
    m.tenantSocietarioConfig.linhas[0]!.ieDoArquivoPr = false;
    expect(await rodarRotinaDaIE(QUINTA)).toEqual({ rodadas: 0, recusadas: 0 });
    expect(m.lerOsDois).not.toHaveBeenCalled();
  });

  it("a Receita fora do ar não muda nada e só avisa na terceira tentativa", async () => {
    carteira(2, { stateRegistrationStatus: "ATIVA" });
    m.lerOsDois.mockRejectedValue(new ErroDoArquivo("A Receita do PR não respondeu.", "rede"));
    for (let h = 0; h < 3; h++) {
      expect(m.notifySector).not.toHaveBeenCalled();
      await rodarRotinaDaIE(new Date(QUINTA.getTime() + h * 2.5 * 3_600_000));
    }
    expect(m.ieRodada.linhas.map((r) => r.status)).toEqual(["FALHOU", "FALHOU", "FALHOU"]);
    expect(m.notifySector).toHaveBeenCalledTimes(1);
    expect(m.notifySector.mock.calls[0]![1]).toMatchObject({ type: "IE_ARQUIVO_RECUSADO" });
    expect(empresa(1).stateRegistrationStatus).toBe("ATIVA");
    expect(m.ieLeitura.linhas).toHaveLength(0);
  });

  it("com linha ilegível no arquivo, a que não apareceu fica como estava", async () => {
    carteira(2, { stateRegistrationStatus: "ATIVA" });
    arquivo({ 1: "ATIVA", 2: null }, QUINTA, 1);
    await rodarRotinaDaIE(QUINTA);
    expect(empresa(2).stateRegistrationStatus).toBe("ATIVA");
    expect(m.ieLeitura.linhas.map((l) => l.companyId)).toEqual(["e1"]);
  });

  it("o cadastro que trocou de inscrição não vira mudança de situação", async () => {
    carteira(1);
    arquivo({ 1: "CANCELADA" }, QUINTA);
    await rodarRotinaDaIE(QUINTA);
    m.notifySector.mockClear();
    empresa(1).stateRegistration = ie(50);
    m.lerOsDois.mockResolvedValue({
      achados: { porIE: new Map([[ie(50), { ie: ie(50), cnpj: cnpj(1), mes: null, codigo: "11011000", situacao: "ATIVA" }]]), porCnpj: new Map() },
      contagem: { ativos: { linhas: 484_518, estranhas: 0, arquivoDe: SEXTA }, cancelados: { linhas: 118_757, estranhas: 0, arquivoDe: SEXTA } },
    });
    await rodarRotinaDaIE(SEXTA);
    expect(empresa(1).stateRegistrationStatus).toBe("ATIVA");
    expect(m.notifySector).not.toHaveBeenCalled();
  });
});

describe("a queda brusca", () => {
  it("não grava nada, avisa uma vez e espera a coordenação mandar aplicar", async () => {
    carteira(40);
    arquivo(todas(40, "ATIVA"), QUINTA);
    await rodarRotinaDaIE(QUINTA);
    m.notifySector.mockClear();

    arquivo(todas(40, "CANCELADA"), SEXTA);
    expect(await rodarRotinaDaIE(SEXTA)).toEqual({ rodadas: 1, recusadas: 1 });
    await rodarRotinaDaIE(new Date(SEXTA.getTime() + 2.5 * 3_600_000));
    expect(m.company.linhas.every((e) => e.stateRegistrationStatus === "ATIVA")).toBe(true);
    expect(m.notifySector).toHaveBeenCalledTimes(1);

    const depois = new Date(SEXTA.getTime() + 2.6 * 3_600_000);
    expect(await atualizarAgora(TENANT, "u1", {}, depois)).toMatchObject({ tipo: "ocupada" });
    expect(await atualizarAgora(TENANT, "u1", { aceitarACarteira: true }, depois)).toMatchObject({ tipo: "concluida", mudaram: 40 });
    expect(m.company.linhas.every((e) => e.stateRegistrationStatus === "CANCELADA")).toBe(true);
    // Quarenta mudanças num dia são um aviso, e não quarenta.
    expect(m.notifySector).toHaveBeenCalledTimes(2);
  });

  it("o aceite não vale para o arquivo recusado pelo conteúdo", async () => {
    carteira(2);
    m.lerOsDois.mockRejectedValue(new ErroDoArquivo("O arquivo de ativos veio corrompido.", "conteudo"));
    await rodarRotinaDaIE(QUINTA);
    expect(await atualizarAgora(TENANT, "u1", { aceitarACarteira: true }, new Date(QUINTA.getTime() + 60_000))).toMatchObject({ tipo: "ocupada" });
  });
});
