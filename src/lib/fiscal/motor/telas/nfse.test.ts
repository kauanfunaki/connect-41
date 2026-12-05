import { beforeEach, describe, expect, it, vi } from "vitest";
import * as F from "@/lib/sped/telasDoMotor.fixtures";

// Os carregadores da tela NFS-e (04/12/2026, MIG-1056 fase 3).
const prisma = vi.hoisted(() => ({ fiscalDocument: { findMany: vi.fn(), count: vi.fn() } }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => prisma }));
const { carregarNotasNfse, carregarResumoNfse, carregarRetencoesNfse, whereDoSentido } = await import("./nfse");
const { telaDeTeste } = await import("./telaDeTeste");

beforeEach(() => {
  vi.clearAllMocks();
  prisma.fiscalDocument.findMany.mockResolvedValue([]);
  prisma.fiscalDocument.count.mockResolvedValue(0);
});

describe("NFS-e", () => {
  it("o resumo é da raiz, no motor; sem o acervo do SPED, nada é lido", async () => {
    const { tela, chamadas } = telaDeTeste({ "/nfse/resumo": F.NFSE_RESUMO });
    const r = await carregarResumoNfse(tela);
    expect(r?.dados?.itens).toHaveLength(1);
    expect(chamadas[0].searchParams.get("cnpj_raiz")).toBe("17122471");
    expect(await carregarResumoNfse(telaDeTeste({}, { modulos: ["fiscal_icms_ipi"] }).tela)).toBeNull();
  });

  it("Notas: só NFS-e da competência, nas empresas da raiz que a pessoa vê, com sentido e CNPJ", async () => {
    prisma.fiscalDocument.findMany.mockResolvedValue([{ id: "n1", number: "412", issuedAt: new Date("2026-09-20T12:00:00Z"), issuerName: "Serviços Alfa", issuerDocument: "99888777000100", recipientName: "Empresa", recipientDocument: "17122471001147", amount: { toString: () => "650.00" }, renderizavel: false, situation: "AUTORIZADA" }]);
    prisma.fiscalDocument.count.mockResolvedValue(1);
    const { tela } = telaDeTeste({});
    const r = await carregarNotasNfse(tela, { sentido: "entrada", q: "99.888.777/0001-00" });
    expect(r.dados?.notas[0]).toMatchObject({ numero: "412", valor: "650.00", xml: false, cancelada: false });
    const where = JSON.stringify(prisma.fiscalDocument.findMany.mock.calls[0][0].where);
    expect(where).toContain('"type":"NFSE"');
    expect(where).toContain('"competence":"2026-09"');
    expect(where).toContain('"companyId":{"in":["c-sp","c-sc"]}');
    expect(where).toContain('"recipientDocument":{"startsWith":"17122471"}');
    expect(where).toContain('{"issuerDocument":"99888777000100"}');
  });

  it("o sentido indefinido aceita a nota sem tomador", () => {
    expect(JSON.stringify(whereDoSentido("17122471", "indefinido"))).toContain('{"recipientDocument":null}');
  });

  it("Retenções: o período vai à consulta; período inválido nem consulta", async () => {
    prisma.fiscalDocument.findMany.mockResolvedValue([{ competence: "2026-09", issuerDocument: "99888777000100", recipientDocument: "17122471001147", retentionsByTax: { IRRF: "15.00" }, origin: "UPLOAD", situation: "AUTORIZADA" }]);
    const { tela } = telaDeTeste({});
    const r = await carregarRetencoesNfse(tela, { de: "2026-01", ate: "2026-09", erro: null });
    expect(r.dados?.linhas[0]).toMatchObject({ sentido: "entrada", irrf: 1500, total: 1500 });
    expect(JSON.stringify(prisma.fiscalDocument.findMany.mock.calls[0][0].where)).toContain('"competence":{"gte":"2026-01","lte":"2026-09"}');
    prisma.fiscalDocument.findMany.mockClear();
    const ruim = await carregarRetencoesNfse(tela, { de: "2025-01", ate: "2026-09", erro: "Escolha um período de no máximo 12 meses." });
    expect(ruim.erro).toMatch(/12 meses/);
    expect(prisma.fiscalDocument.findMany).not.toHaveBeenCalled();
  });
});
