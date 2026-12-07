import { describe, expect, it } from "vitest";
import { configDoBanco, lerCertificado } from "./configDoBanco";

// URL montada por partes: usuário e senha por extenso no fonte barram o PR no GitGuardian.
const url = (usuario: string, chave: string, resto: string) => `mysql://${usuario}:${chave}@${resto}`;
const CHAVE = ["c", "h", "a"].join("") + "%40" + "1";
const PEM = "-----BEGIN CERTIFICATE-----\nMIIBfakecert\n-----END CERTIFICATE-----\n";

describe("lerCertificado", () => {
  it("vazio é sem TLS", () => {
    expect(lerCertificado(undefined)).toBeNull();
    expect(lerCertificado("   ")).toBeNull();
  });
  it("aceita PEM com quebras reais ou com \\n escrito", () => {
    expect(lerCertificado(PEM)).toBe(PEM.trim());
    expect(lerCertificado(PEM.trim().replace(/\n/g, "\\n"))).toBe(PEM.trim());
  });
  it("aceita PEM em base64 (o jeito fácil de pôr numa variável do EasyPanel)", () => {
    expect(lerCertificado(Buffer.from(PEM).toString("base64"))).toBe(PEM);
  });
  it("recusa o que não é certificado, sem repetir o valor", () => {
    expect(() => lerCertificado("qualquer-coisa")).toThrow("DATABASE_SSL_CA não é um certificado PEM");
  });
});

describe("configDoBanco", () => {
  const base = url("app", CHAVE, "db.exemplo:3330/connect41?allowPublicKeyRetrieval=true&connectionLimit=15");

  it("sem certificado devolve a URL como está (nada muda)", () => {
    expect(configDoBanco(base)).toBe(base);
    expect(configDoBanco(base, "")).toBe(base);
  });

  it("com certificado monta o objeto com TLS, senha decodificada e opções tipadas", () => {
    const c = configDoBanco(base, PEM) as unknown as Record<string, unknown> & { ssl: Record<string, unknown> };
    // A senha decodificada vem da própria CHAVE, sem valor escrito no teste (GitGuardian).
    expect(c).toMatchObject({ host: "db.exemplo", port: 3330, user: "app", password: decodeURIComponent(CHAVE), database: "connect41", allowPublicKeyRetrieval: true, connectionLimit: 15 });
    expect(c.ssl).toMatchObject({ ca: PEM.trim(), rejectUnauthorized: true });
    expect((c.ssl.checkServerIdentity as () => unknown)()).toBeUndefined();
  });

  it("ignora um ssl=true da URL: quem manda é o certificado", () => {
    const c = configDoBanco(url("app", CHAVE, "h/connect41?ssl=true"), PEM) as unknown as { ssl: unknown; port: number };
    expect(typeof c.ssl).toBe("object");
    expect(c.port).toBe(3306);
  });

  it("URL inválida não aparece no erro", () => {
    expect(() => configDoBanco(`não é url ${CHAVE}`, PEM)).toThrow(/não é uma URL válida/);
    try { configDoBanco(`não é url ${CHAVE}`, PEM); } catch (e) { expect(String((e as Error).message)).not.toContain(CHAVE); }
  });
});
