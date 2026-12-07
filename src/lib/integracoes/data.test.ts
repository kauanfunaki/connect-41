import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A configuração das integrações com a chave errada (MEL-1157, 07/12/2026):
// `lerConfig` devolvia {} em silêncio, a integração aparecia "incompleta", e um
// "Salvar" mesclava com {} e apagava a configuração antiga. Agora a leitura
// falha à vista, a tela mostra o erro, e o salvar recusa sem gravar.

const m = vi.hoisted(() => ({
  existente: null as { id: string; configEnc: string } | null,
  gravados: [] as unknown[],
}));

vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({
    tenantIntegration: {
      findUnique: async () => m.existente,
      upsert: async (args: unknown) => {
        m.gravados.push(args);
        return { id: "integracao-1" };
      },
    },
  }),
}));

import { encryptSecret } from "@/lib/crypto";
import { ConfigIlegivel, integracaoDoCodigo, lerConfig, salvarIntegracao } from "./data";

const CHAVE_CERTA = "chave-certa-do-teste-das-integracoes-32+";
const CHAVE_NOVA = "chave-trocada-sem-a-anterior-configurada-32+";

beforeEach(() => {
  m.existente = null;
  m.gravados = [];
  vi.stubEnv("SECRETS_ENCRYPTION_KEY", CHAVE_CERTA);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.unstubAllEnvs());

describe("lerConfig", () => {
  it("abre a configuração com a chave certa", () => {
    expect(lerConfig(encryptSecret(JSON.stringify({ appKey: "chave", appSecret: "valor" })))).toEqual({ appKey: "chave", appSecret: "valor" });
    expect(lerConfig("")).toEqual({});
  });

  it("com a chave errada, falha à vista em vez de devolver {}", () => {
    const guardada = encryptSecret(JSON.stringify({ appKey: "chave" }));
    vi.stubEnv("SECRETS_ENCRYPTION_KEY", CHAVE_NOVA);
    expect(() => lerConfig(guardada)).toThrow(ConfigIlegivel);
  });
});

describe("salvarIntegracao com a chave errada", () => {
  it("recusa e não grava por cima da configuração antiga", async () => {
    m.existente = { id: "integracao-1", configEnc: encryptSecret(JSON.stringify({ appKey: "chave", appSecret: "valor" })) };
    vi.stubEnv("SECRETS_ENCRYPTION_KEY", CHAVE_NOVA);
    const r = await salvarIntegracao({ tenantId: "t1", code: "omie", campos: { appKey: "outra" } });
    expect(r).toEqual({ ok: false, erro: expect.stringMatching(/não abre com a chave atual/) });
    expect(m.gravados).toEqual([]);
  });

  it("com a chave certa, mescla e grava como sempre", async () => {
    m.existente = { id: "integracao-1", configEnc: encryptSecret(JSON.stringify({ appKey: "chave", appSecret: "valor" })) };
    const r = await salvarIntegracao({ tenantId: "t1", code: "omie", campos: { appKey: "outra" } });
    expect(r).toEqual({ ok: true, id: "integracao-1" });
    expect(m.gravados).toHaveLength(1);
  });
});

describe("a tela com a chave errada", () => {
  it("abre, com o erro da chave no lugar do \"falta preencher\"", async () => {
    m.existente = {
      id: "integracao-1",
      configEnc: encryptSecret(JSON.stringify({ appKey: "chave", appSecret: "valor" })),
      ...{ instanceKey: "default", label: null, enabled: true, lastRunAt: null, lastError: null },
    } as typeof m.existente;
    vi.stubEnv("SECRETS_ENCRYPTION_KEY", CHAVE_NOVA);
    const tela = await integracaoDoCodigo("t1", "omie", new Date("2026-12-07T12:00:00Z"));
    expect(tela?.erroDaConfig).toMatch(/não abre com a chave atual/);
    expect(tela?.faltando).toEqual([]);
    expect(tela?.segredosGuardados).toEqual([]);
  });
});
