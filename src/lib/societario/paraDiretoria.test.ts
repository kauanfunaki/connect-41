import { describe, expect, it } from "vitest";
import { agruparPorProcesso, diaDoResumo, ehDiaUtil, ehHoraDoResumo, lerDiretoria, montarResumoDaDiretoria, textoDoComentario, type AvisoDoResumo } from "./paraDiretoria";

const aviso = (o: Partial<AvisoDoResumo>): AvisoDoResumo => ({
  processoNumero: 12,
  processoTitulo: "Constituição · Padaria Exemplo",
  comentario: "REDESIM instável, prazo passa para 10/12",
  autor: "Ana",
  quando: new Date("2026-12-02T13:30:00Z"),
  href: "/processos/processo-12",
  ...o,
});

describe("para a diretoria", () => {
  it("o comentário vira texto corrido, sem o endereço dos links", () => {
    expect(textoDoComentario("Ver [contrato.pdf](/api/documents/1)  e\n[TAR-3](/kanban/x)")).toBe("Ver contrato.pdf e TAR-3");
    expect(textoDoComentario("x".repeat(700))).toHaveLength(600);
  });

  it("quem recebe: só ids de texto, sem repetir", () => {
    expect(lerDiretoria(["u1", "u1", 3, "", "u2"])).toEqual(["u1", "u2"]);
    expect(lerDiretoria(null)).toEqual([]);
  });

  it("dia útil é segunda a sexta", () => {
    expect(ehDiaUtil(new Date("2026-12-04T12:00:00Z"))).toBe(true); // sexta
    expect(ehDiaUtil(new Date("2026-12-05T12:00:00Z"))).toBe(false); // sábado
    expect(ehDiaUtil(new Date("2026-12-06T12:00:00Z"))).toBe(false); // domingo
  });

  // 02/12/2026: o envio por e-mail sai no fim da tarde de dia útil.
  it("a hora do resumo é a partir das 17h, de segunda a sexta", () => {
    expect(ehHoraDoResumo("2026-12-02", 17)).toBe(true);
    expect(ehHoraDoResumo("2026-12-02", 16)).toBe(false);
    expect(ehHoraDoResumo("2026-12-05", 18)).toBe(false); // sábado
    expect(diaDoResumo("2026-12-02")).toBe("02/12/2026");
  });
  it("dia sem comentário marcado não gera resumo", () => {
    expect(montarResumoDaDiretoria([], "02/12/2026", "https://app")).toBeNull();
  });

  it("um bloco por processo, na ordem dos avisos, com os links absolutos", () => {
    const avisos = [
      aviso({ quando: new Date("2026-12-02T15:00:00Z"), comentario: "Junta pediu nova assinatura" }),
      aviso({ processoNumero: 7, processoTitulo: "Baixa · Loja Exemplo", href: "/processos/processo-7", quando: new Date("2026-12-02T12:00:00Z") }),
      aviso({}),
    ];
    expect(agruparPorProcesso(avisos).map((g) => g.numero)).toEqual([7, 12]);
    const r = montarResumoDaDiretoria(avisos, "02/12/2026", "https://app.exemplo/")!;
    expect(r.assunto).toBe("Societário para a diretoria · 02/12/2026 · 2 processos");
    expect(r.processos).toBe(2);
    expect(r.avisos).toBe(3);
    expect(r.texto).toContain("Processo nº 7 — Baixa · Loja Exemplo");
    expect(r.texto).toContain("https://app.exemplo/processos/processo-12");
    expect(r.texto).toContain("https://app.exemplo/gestao/diretoria");
    expect(r.texto.indexOf("REDESIM")).toBeLessThan(r.texto.indexOf("Junta pediu"));
  });

  it("o HTML escapa o que a pessoa escreveu", () => {
    const r = montarResumoDaDiretoria([aviso({ comentario: "<script>x</script> & cia", autor: "Ana <b>" })], "02/12/2026", "https://app")!;
    expect(r.html).toContain("&lt;script&gt;x&lt;/script&gt; &amp; cia");
    expect(r.html).toContain("Ana &lt;b&gt;");
    expect(r.html).not.toContain("<script>");
  });
});
