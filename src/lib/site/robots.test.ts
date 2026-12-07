import { describe, expect, it } from "vitest";
import { robotsDoConnect as robots, TELAS_PUBLICAS } from "./robots";
import { ehRotaPublicaDoPortal } from "@/lib/auth/portal";

// O robots.txt do Connect (07/12/2026, BUG-1168): barra tudo e libera só as
// telas públicas. O que importa provar é que nenhuma tela interna entra na
// lista e que as públicas do portal são mesmo públicas no proxy.

describe("robots.txt do Connect", () => {
  it("barra tudo para qualquer robô e libera só a lista das telas públicas", () => {
    const r = robots();
    expect(r.rules).toEqual({ userAgent: "*", allow: TELAS_PUBLICAS, disallow: "/" });
    expect(r.sitemap).toBeUndefined();
  });

  it("a raiz e o /carreiras são presos com $, para não liberar o que começa com eles", () => {
    expect(TELAS_PUBLICAS).toContain("/$");
    expect(TELAS_PUBLICAS).toContain("/carreiras$");
    expect(TELAS_PUBLICAS).not.toContain("/");
    expect(TELAS_PUBLICAS).not.toContain("/carreiras");
  });

  it("as telas do portal na lista são as que o proxy abre sem sessão", () => {
    for (const tela of TELAS_PUBLICAS.filter((t) => t.startsWith("/portal/"))) {
      expect(ehRotaPublicaDoPortal(tela), tela).toBe(true);
    }
  });
});
