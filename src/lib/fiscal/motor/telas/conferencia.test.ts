import { describe, expect, it, vi } from "vitest";
import * as F from "@/lib/sped/telasDoMotor.fixtures";

vi.mock("server-only", () => ({}));
const { carregarDocumentosDoOmie, carregarPagamentos, carregarPrestadores, carregarPrevia, competenciasDaConferencia, contextoDaConferencia } = await import("./conferencia");
const { telaDeTeste, json } = await import("./telaDeTeste");

const CTX = { raiz: "17122471", estabelecimentoId: null, competencia: "2026-10" };

describe("competência da Conferência (§11.4.1)", () => {
  it("sem competência na URL, a primeira do motor; com ela, a pedida", async () => {
    const { tela } = telaDeTeste({ "/conferencia/competencias": F.COMPETENCIAS_CONFERENCIA });
    const lidas = await competenciasDaConferencia(tela);
    expect(lidas.dados).toEqual(["2026-09", "2026-08"]);
    expect(contextoDaConferencia(CTX, {}, lidas.dados)).toEqual({ ...CTX, competencia: "2026-09" });
    expect(contextoDaConferencia(CTX, { competencia: "2026-10" }, lidas.dados)).toEqual(CTX);
    expect(contextoDaConferencia(CTX, {}, [])).toEqual(CTX);
    expect(contextoDaConferencia(CTX, {}, ["2026-13"])).toEqual(CTX);
  });
});

describe("Prévia de fechamento (§11.4.2 e 11.4.3)", () => {
  it("lê prévia e prestadores da competência; totais parciais e a pagar negativo chegam como vieram", async () => {
    const { tela, chamadas } = telaDeTeste({ "/conferencia/previa": F.PREVIA, "/conferencia/prestadores": F.PRESTADORES }, { competencia: "2026-09" });
    const previa = await carregarPrevia(tela);
    expect(previa?.dados?.totais).toMatchObject({ parcial: true, a_pagar: "-12.34", pendentes: ["CT-e"] });
    expect(previa?.dados?.linhas[1]).toMatchObject({ base: null, imposto: null, aliquota: null });
    const prestadores = await carregarPrestadores(tela);
    // `origem` (§14.1) vem `null` quando o motor (anterior a §14) não a manda.
    const comOrigem = (l: Record<string, unknown>[]) => l.map((x) => ({ origem: null, ...x }));
    expect(prestadores?.dados).toEqual({ ...F.PRESTADORES, prestadores_mei: comOrigem(F.PRESTADORES.prestadores_mei), prestadores_normal: comOrigem(F.PRESTADORES.prestadores_normal) });
    expect(chamadas.every((u) => u.searchParams.get("competencia") === "2026-09")).toBe(true);
  });
  it("sem o módulo do BPO, nada é lido (o do Fiscal não abre mais a prévia)", async () => {
    const { tela, fetch } = telaDeTeste({}, { modulos: ["fiscal_icms_ipi", "fiscal_conferencia"] });
    expect(await carregarPrevia(tela)).toBeNull();
    expect(await carregarPrestadores(tela)).toBeNull();
    expect(await carregarPagamentos(tela, {})).toBeNull();
    expect(await carregarDocumentosDoOmie(tela, {})).toBeNull();
    expect((await competenciasDaConferencia(tela)).erro).toMatch(/acesso/);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("Pagamentos sem nota (§11.4.4)", () => {
  it("padrão sem_nota; `todas` manda situacao vazia; o cursor da lista", async () => {
    const { tela, chamadas } = telaDeTeste({ "/conferencia/confronto": F.CONFRONTO });
    const d = await carregarPagamentos(tela, { c_conf: "k1" });
    expect(d?.situacao).toBe("sem_nota");
    expect(d?.confronto.dados?.itens.map((i) => i.situacao)).toEqual(["sem_nota", "possivel_duplicidade"]);
    const conf = chamadas.find((u) => u.pathname.endsWith("/confronto"))!.searchParams;
    expect([conf.get("situacao"), conf.get("cursor"), conf.get("limite")]).toEqual(["sem_nota", "k1", "50"]);
    expect(chamadas.some((u) => u.pathname.endsWith("/documentos"))).toBe(false);

    const b = telaDeTeste({ "/conferencia/confronto": F.CONFRONTO });
    const d2 = await carregarPagamentos(b.tela, { situacao: "todas" });
    expect(d2?.situacao).toBe("todas");
    const q = b.chamadas.find((u) => u.pathname.endsWith("/confronto"))!.searchParams;
    expect(q.has("situacao") && q.get("situacao")).toBe("");
  });

  it("cursor de outro filtro (400 cursor_invalido) vira o erro em português", async () => {
    const { tela } = telaDeTeste({ "/conferencia/confronto": () => json({ codigo: "cursor_invalido" }, 400) });
    const d = await carregarPagamentos(tela, { c_conf: "velho" });
    expect(d?.confronto.erro).toMatch(/paginação expirou/);
  });

  it("situação desconhecida na URL cai no padrão", async () => {
    const { tela } = telaDeTeste({ "/conferencia/confronto": F.CONFRONTO });
    expect((await carregarPagamentos(tela, { situacao: "drop table" }))?.situacao).toBe("sem_nota");
  });
});

describe("Conferência do Omie (§11.4.5)", () => {
  it("abre só sem decisão; `decisao=todas` mostra as decididas; situação e cursor da lista", async () => {
    const { tela, chamadas } = telaDeTeste({ "/conferencia/documentos": F.DOCUMENTOS_CONFERENCIA });
    const d = await carregarDocumentosDoOmie(tela, { c_doc: "k2", situacao_doc: "divergente" });
    expect(d?.soSemDecisao).toBe(true);
    expect(d?.documentos.dados?.decisoes).toEqual(["aceito", "recusado"]);
    const docs = chamadas.find((u) => u.pathname.endsWith("/documentos"))!.searchParams;
    expect([docs.get("situacao"), docs.get("pendentes"), docs.get("cursor")]).toEqual(["divergente", "true", "k2"]);

    const b = telaDeTeste({ "/conferencia/documentos": F.DOCUMENTOS_CONFERENCIA });
    const d2 = await carregarDocumentosDoOmie(b.tela, { decisao: "todas", situacao_doc: "drop table" });
    expect([d2?.soSemDecisao, d2?.situacao]).toEqual([false, ""]);
    expect(b.chamadas[0].searchParams.get("pendentes")).toBe("false");
  });
});
