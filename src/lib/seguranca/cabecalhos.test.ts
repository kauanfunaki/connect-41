import { describe, expect, it } from "vitest";
import nextConfig from "../../../next.config";

// Os cabeçalhos fixos de segurança (next.config.ts), na triagem de 07/12/2026
// (MEL-1032, pontos 10 a 13).

async function regras() {
  return (await nextConfig.headers!()) as { source: string; headers: { key: string; value: string }[] }[];
}

/** O valor que vale num caminho: a última regra com a chave vence, como no Next. */
async function valorEm(caminho: string, chave: string): Promise<string | undefined> {
  let valor: string | undefined;
  for (const r of await regras()) {
    const prefixo = r.source.replace("/:path*", "").replace(/\/:[^/]+.*$/, "");
    const casa = r.source === "/:path*" || caminho === r.source || (r.source.endsWith("/:path*") && caminho.startsWith(prefixo + "/"));
    if (!casa) continue;
    const h = r.headers.find((x) => x.key === chave);
    if (h) valor = h.value;
  }
  return valor;
}

describe("cabeçalhos de segurança", () => {
  it("sem política de Flash/PDF entre domínios", async () => {
    expect(await valorEm("/login", "X-Permitted-Cross-Domain-Policies")).toBe("none");
  });

  it("o que o Connect serve fica no próprio site; o logo dos e-mails abre de fora", async () => {
    expect(await valorEm("/login", "Cross-Origin-Resource-Policy")).toBe("same-site");
    expect(await valorEm("/api/documents", "Cross-Origin-Resource-Policy")).toBe("same-site");
    expect(await valorEm("/brand/logo-horizontal-email.png", "Cross-Origin-Resource-Policy")).toBe("cross-origin");
    expect(await valorEm("/api/workspace-logos/logo.png", "Cross-Origin-Resource-Policy")).toBe("cross-origin");
  });

  it("sem Cross-Origin-Embedder-Policy: barraria o player do YouTube e as fotos de fora", async () => {
    for (const r of await regras()) expect(r.headers.map((h) => h.key)).not.toContain("Cross-Origin-Embedder-Policy");
  });
});
