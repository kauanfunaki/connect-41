// A bateria da Ceci no CI (04/12/2026): as respostas que a IA deu na última
// rodada real (scripts/bateria-ceci.ts --fixture <rodada>) passam de novo pelo
// código do Connect — a classificação de verdade, com a IA trocada pela
// resposta gravada; a leitura da revisão; a montagem do fluxo — e pela
// avaliação. Sem chave e sem custo: o que este teste pega é o Connect mudar o
// que faz com a mesma resposta (o corte das tags, o conserto do fluxo, a
// leitura da revisão) ou um caso mudar sem a rodada ser refeita.
//
// Enquanto ninguém rodou a bateria contra a IA, não há arquivo e o teste fica
// pulado, dizendo isso.

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ gerar: vi.fn() }));
vi.mock("@/lib/ai", () => ({ gerarEstruturado: m.gerar }));

import { CATALOGO_DE_CHAMADOS, A_CLASSIFICAR, caminhoDaCategoria } from "@/lib/chamados/catalogo";
import { classificar } from "@/lib/chamados/classificacao";
import { lerRevisao } from "@/lib/chamados/revisao";
import { categoriaSchema, dadosSchema } from "@/lib/chamados/regras";
import { CASOS_DA_TRIAGEM } from "./casosDaTriagem";
import { avaliarTriagem, folha, taxas, type RespostaDaTriagem } from "./avaliacao";
import { avaliarRodada, type RespostasGravadas } from "./rodada";

const ARQUIVO = path.resolve("src/lib/ia/bateria/respostasGravadas.json");
const gravadas: RespostasGravadas | null = existsSync(ARQUIVO) ? JSON.parse(readFileSync(ARQUIVO, "utf8")) : null;

/** O catálogo padrão com o id igual ao nome, como se fosse o banco. */
const CATEGORIAS = [
  ...Object.keys(CATALOGO_DE_CHAMADOS).map(g => ({ ...categoriaSchema.parse({ name: g }), id: g })),
  ...Object.entries(CATALOGO_DE_CHAMADOS).flatMap(([g, folhas]) => folhas.map(f => ({ ...categoriaSchema.parse({ name: f, parentId: g }), id: f }))),
  { ...categoriaSchema.parse({ name: A_CLASSIFICAR }), id: A_CLASSIFICAR },
];

beforeEach(() => vi.clearAllMocks());

describe.skipIf(!gravadas)(`as respostas gravadas da bateria da Ceci (rodada ${gravadas?.rodada ?? "—"})`, () => {
  const respostas = gravadas?.respostas ?? {};

  it("a triagem, refeita pela classificação de verdade com a resposta gravada, dá o mesmo resultado", async () => {
    const triagem = (respostas.triagem ?? {}) as Record<string, RespostaDaTriagem>;
    for (const caso of CASOS_DA_TRIAGEM) {
      const r = triagem[caso.id];
      if (!r || r.falha) continue;
      m.gerar.mockResolvedValueOnce({ valor: { categoryId: folha(r.categoria), reason: r.motivo, title: r.titulo, tags: r.tags }, runId: null });
      const dados = dadosSchema.parse({ title: "Pedido da bateria", description: caso.texto, categoryId: A_CLASSIFICAR, requesterSectorCode: caso.setor });
      const k = await classificar({ tenantId: "t", userId: "u", ticketId: caso.id }, dados, CATEGORIAS);
      const refeita: RespostaDaTriagem = { caso: caso.id, categoria: k.categoryId ? caminhoDaCategoria(CATEGORIAS, k.categoryId) : null, titulo: k.title, tags: k.tags, motivo: k.reason, falha: k.falha };
      expect(avaliarTriagem(caso, refeita).conferencias, caso.id).toEqual(avaliarTriagem(caso, r).conferencias);
    }
  });

  it("a revisão lida de novo guarda a categoria, o título e as perguntas", () => {
    const revisao = (respostas.revisao ?? {}) as Record<string, RespostaDaTriagem>;
    const ids = CATEGORIAS.map(c => c.id);
    for (const [id, r] of Object.entries(revisao)) {
      if (r.falha) continue;
      const lida = lerRevisao({ categoryId: folha(r.categoria), reason: r.motivo, title: r.titulo, tags: r.tags, questions: (r.perguntas ?? []).map(text => ({ text, options: [] })), sectorCode: null, sectorReason: "", sectorQuestion: "" }, ids);
      expect(lida?.categoryId ?? null, id).toBe(folha(r.categoria));
      expect(lida?.perguntas.length, id).toBe((r.perguntas ?? []).length);
    }
  });

  it("nenhum processo ficou abaixo do que a rodada gravada mediu", () => {
    const avaliados = avaliarRodada(respostas);
    const medido = gravadas?.minimos ?? {};
    for (const [processo, minimo] of Object.entries(medido)) {
      expect(taxas(avaliados.filter(a => a.processo === processo)).pct, processo).toBeGreaterThanOrEqual(minimo);
    }
  });
});

describe.skipIf(!!gravadas)("a bateria da Ceci sem respostas gravadas", () => {
  it("ainda não rodou contra a IA: rode scripts/bateria-ceci.ts e grave com --fixture", () => {
    expect(gravadas).toBeNull();
  });
});
