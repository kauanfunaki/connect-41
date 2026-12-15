import { describe, expect, it } from "vitest";
import { avisoDoDescarte, ESPERA_DO_ENVIO_MS, motivoParaNaoDescartar } from "./descarte";

const agora = new Date("2026-12-15T15:00:00.000Z");
const ha = (ms: number) => new Date(agora.getTime() - ms);

describe("motivoParaNaoDescartar (BUG-1365)", () => {
  it("com pendência ou pronto, pode", () => {
    for (const situacao of ["PENDENCIA", "PRONTO"]) expect(motivoParaNaoDescartar({ situacao, enviadoEm: null }, agora)).toBeNull();
  });
  it("enviado, aceito, rejeitado ou guardado não se descarta", () => {
    for (const situacao of ["ENVIADO", "ACEITO", "REJEITADO", "RETIFICADO", "EXCLUIDO", "REABERTO", "TESTE"]) {
      expect(motivoParaNaoDescartar({ situacao, enviadoEm: null }, agora), situacao).not.toBeNull();
    }
    expect(motivoParaNaoDescartar({ situacao: "ACEITO", enviadoEm: null }, agora)).toContain("S-3000");
  });
  it("o pronto que saiu para o Assinador espera a resposta", () => {
    expect(motivoParaNaoDescartar({ situacao: "PRONTO", enviadoEm: ha(60_000) }, agora)).toContain("Assinador");
    expect(motivoParaNaoDescartar({ situacao: "PRONTO", enviadoEm: ha(ESPERA_DO_ENVIO_MS) }, agora)).toBeNull();
  });
});

describe("avisoDoDescarte", () => {
  it("avisa quando o evento também é o registro do DP, e quando ele já saiu para envio", () => {
    expect(avisoDoDescarte("S-2230", false)).toContain("deixa de contar na folha");
    expect(avisoDoDescarte("S-2399", false)).not.toContain("folha");
    expect(avisoDoDescarte("S-2399", true)).toContain("confira antes no eSocial");
  });
});
