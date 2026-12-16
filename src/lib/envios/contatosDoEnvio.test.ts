import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({}) }));
const { contatosDoEnvio } = await import("./contatosDoEnvio");

const v = (id: string, name: string, email: string | null, roles = "") => ({ roles, contact: { id, name, email } });

describe("contatosDoEnvio", () => {
  it("quem recebe guias vem primeiro, e quem não tem e-mail válido fica de fora", () => {
    const r = contatosDoEnvio([v("1", "Ana", "ana@cliente.com"), v("2", "Bia", " Bia@Cliente.com ", "administrativo,recebe_guias"), v("3", "Caio", null), v("4", "Davi", "davi")]);
    expect(r).toEqual([
      { id: "2", nome: "Bia", email: "bia@cliente.com", recebeGuias: true },
      { id: "1", nome: "Ana", email: "ana@cliente.com", recebeGuias: false },
    ]);
  });

  it("dois contatos com o mesmo endereço viram um, e vale o que recebe guias", () => {
    const r = contatosDoEnvio([v("1", "Ana", "fin@cliente.com"), v("2", "Bia", "FIN@cliente.com", "recebe_guias")]);
    expect(r).toEqual([{ id: "2", nome: "Bia", email: "fin@cliente.com", recebeGuias: true }]);
  });
});
