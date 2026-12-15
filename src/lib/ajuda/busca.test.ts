import { describe, expect, it } from "vitest";
import { buscarNaAjuda, normalizar, termosDaBusca, INDICE_DA_AJUDA } from "./busca";
import { getModuleDef } from "@/lib/module-catalog";
import { EVENTOS_DO_CATALOGO } from "@/app/(app)/dp/esocial/catalogo";

const todos = () => true;
/** Quem só enxerga um setor: as telas gerais e os módulos daquele setor. */
const so = (setor: string) => (modulo: string | null) => !modulo || (getModuleDef(modulo)?.sectorCode ?? setor) === setor;

describe("termos da busca", () => {
  it("tira acento e as palavras de pergunta", () => {
    expect(termosDaBusca("Como faço uma transferência?")).toEqual(["transferencia"]);
  });

  it("acha o código do evento escrito de qualquer jeito", () => {
    for (const t of ["2399", "S-2399", "s2399", "S 2399", "evento s-2399"]) expect(termosDaBusca(t)).toContain("s2399");
    expect(normalizar("Término (S-2399)")).toBe("termino (s2399)");
  });
});

describe("buscar na ajuda", () => {
  // O caminho vem do catálogo do menu "Gerar evento ▾" (`dp/esocial/catalogo.ts`),
  // e não do texto do artigo: não envelhece quando a tela muda e o artigo fica para trás.
  it("“Onde gero o evento 2399?” acha o eSocial › Gerar evento › S-2399, com o link que abre a janela", () => {
    const r = buscarNaAjuda("Onde gero o evento 2399?", todos);
    expect(r[0]).toMatchObject({ tela: "eSocial", caminho: "/dp/esocial?gerar=S-2399", artigo: "dp2_esocial" });
    expect(r[0]!.passos.some((p) => p.includes("Gerar evento") && p.includes("S-2399"))).toBe(true);
    // O texto defasado do artigo do DP não vem junto.
    expect(r.flatMap((x) => x.passos).some((p) => p.includes("Trabalhadores"))).toBe(false);
  });

  it("todo evento do menu “Gerar evento ▾” tem a sua seção, com o link da janela", () => {
    for (const e of EVENTOS_DO_CATALOGO) {
      expect(INDICE_DA_AJUDA.some((s) => s.caminho === `/dp/esocial?gerar=${encodeURIComponent(e.chave)}`), e.codigo).toBe(true);
      expect(buscarNaAjuda(e.codigo, todos)[0]!.caminho, e.codigo).toBe(`/dp/esocial?gerar=${encodeURIComponent(e.chave)}`);
    }
  });

  it("“término de sócio” cai no mesmo lugar do 2399", () => {
    const r = buscarNaAjuda("término de sócio", todos);
    expect(r[0]!.caminho).toBe("/dp/esocial?gerar=S-2399");
  });

  it("“como faço uma transferência” acha Transferências", () => {
    const r = buscarNaAjuda("como faço uma transferência", todos);
    expect(r[0]).toMatchObject({ tela: "Transferências", caminho: "/transferencias", artigo: "geral:transferencias" });
  });

  it("“folha de ponto” e “horas extras” acham Horas extras", () => {
    for (const t of ["folha de ponto", "horas extras", "onde aprovo hora extra?"]) {
      const r = buscarNaAjuda(t, todos);
      expect(r[0], t).toMatchObject({ tela: "Horas extras", caminho: "/horas-extras" });
    }
  });

  it("termo sem resultado devolve vazio", () => {
    expect(buscarNaAjuda("zzqxw flibbertigibbet", todos)).toEqual([]);
    expect(buscarNaAjuda("onde como", todos)).toEqual([]);
  });

  it("não mostra tela de setor que a pessoa não enxerga", () => {
    const r = buscarNaAjuda("evento 2399 eSocial", so("bpo"));
    expect(r.every((x) => !x.artigo.startsWith("dp2_"))).toBe(true);
    expect(buscarNaAjuda("evento 2399", so("dp"))[0]!.tela).toBe("eSocial");
  });

  it("devolve no máximo 5 seções; a melhor inteira, as outras com até 3 passos", () => {
    const r = buscarNaAjuda("empresa", todos, 10);
    expect(r.length).toBeLessThanOrEqual(5);
    expect(r.slice(1).every((x) => x.passos.length <= 3 && x.passos.length > 0)).toBe(true);
    const transferencia = buscarNaAjuda("como faço uma transferência", todos)[0]!;
    expect(transferencia.passos[0]).toContain("Nova transferência");
    expect(transferencia.passos.at(-1)).toContain("Enviar transferência");
    expect(transferencia.passos.length).toBeGreaterThan(4);
  });

  it("todo artigo de módulo aponta para um módulo do catálogo", () => {
    const soltos = [...new Set(INDICE_DA_AJUDA.filter((s) => s.modulo && !getModuleDef(s.modulo)).map((s) => s.modulo))];
    expect(soltos).toEqual([]);
  });
});
