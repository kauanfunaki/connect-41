import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { QuestaoFiscal } from "@/lib/fiscal/sped/questoes";
import type { RespostaDaCobertura } from "@/lib/sped/telasDoMotor";

// O Progresso do mês com a Cobertura e as Questões fiscais (06/12/2026, MEL-1132, seções 5 e 7 A).
vi.mock("server-only", () => ({}));
vi.mock("@/app/(app)/sped-fiscal/questoes-actions", () => ({ criarQuestaoFiscal: vi.fn(), responderQuestaoFiscal: vi.fn(), reabrirQuestaoFiscal: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }), usePathname: () => "/sped-fiscal/motor", useSearchParams: () => new URLSearchParams() }));
const { QuestoesDoMes } = await import("./QuestoesDoMes");
const { CoberturaDoMesDaEmpresa } = await import("@/components/fiscal/motor/CoberturaDoMes");

beforeAll(() => ((globalThis as { React?: typeof React }).React = React));
afterAll(() => delete (globalThis as { React?: typeof React }).React);

const questao = (id: string, mudanca: Partial<QuestaoFiscal> = {}): QuestaoFiscal => ({
  id, pergunta: `Pergunta ${id}`, contexto: null, valor: null, bloqueia: false, situacao: "aberta", resposta: null, empresa: "Empresa Exemplo",
  competencia: "2026-11", perguntadoPor: "Pessoa", perguntadoEm: "2026-11-20T12:00:00.000Z", respondidoPor: null, respondidoEm: null, ...mudanca,
});

describe("Questões do mês", () => {
  const html = (questoes: QuestaoFiscal[], pode = true, semTabela = false) => renderToStaticMarkup(React.createElement(QuestoesDoMes, {
    questoes, semTabela, pode, raiz: "12345678", competencia: "2026-11", empresa: { id: "c1", nome: "Empresa Exemplo" }, hrefTodas: "/sped-fiscal/questoes?raiz=12345678&competencia=2026-11&todas=1",
  }));
  it("as abertas aparecem com o número no selo, a que trava a entrega marcada, e as respondidas recolhidas", () => {
    const h = html([questao("a", { bloqueia: true }), questao("b"), questao("c", { situacao: "respondida", resposta: "Sim." })]);
    expect(h).toContain("2 abertas");
    expect(h).toContain("Pergunta a");
    expect(h).toContain("Bloqueia a entrega");
    expect(h).toContain("Respondidas");
    // Recolhido: o bloco das respondidas começa fechado.
    expect(h).toMatch(/aria-expanded="false"[^>]*>(?:(?!<\/button>).)*Respondidas/);
    expect(h).toContain("Ver todas as questões");
    expect(h).toContain("todas=1");
    expect(h).toContain("Nova questão");
  });
  it("sem questões, diz isso; sem permissão, não oferece “Nova questão”", () => {
    const h = html([], false);
    expect(h).toContain("Nenhuma aberta");
    expect(h).toContain("Nenhuma questão neste mês.");
    expect(h).not.toContain("Nova questão");
  });
  it("sem a tabela, o aviso da migration no lugar da lista", () => {
    expect(html([], true, true)).toContain("falta aplicar a migration");
  });
});

describe("A cobertura no alto do Progresso", () => {
  const registro = (mudanca: Partial<NonNullable<RespostaDaCobertura["registro"]>> = {}): NonNullable<RespostaDaCobertura["registro"]> => ({
    empresa_id: 3, cnpj_empresa: "12345678000190", competencia: "2026-11", estado: "ok", abandonada: false, apurado_em: "2026-12-03T17:20:00+00:00", duracao_seg: 12,
    cte_total: 590, nfe_total: 110, cte_por_serie: { "1": 590 }, cte_por_dia: {}, nfe_por_fonte: {}, dias_sem_nada: [], mensagem: null, ...mudanca,
  });
  const html = (leitura: { registro: RespostaDaCobertura["registro"]; anterior?: RespostaDaCobertura["anterior"]; semaforo?: "verde" | "amarelo" | "vermelho" } | null, hrefEnviar: string | null = "/sped-fiscal/enviar?raiz=12345678") =>
    renderToStaticMarkup(React.createElement(CoberturaDoMesDaEmpresa, {
      competencia: "2026-11", motivo: leitura ? null : "Esta empresa não está cadastrada no motor SPED.", hrefEnviar, hrefDeNovo: "/sped-fiscal/motor", comApurar: true,
      leitura: leitura ? { dados: { registro: leitura.registro, anterior: leitura.anterior ?? null, avaliacao: leitura.semaforo ? { semaforo: leitura.semaforo, motivos: [{ cor: "amarelo", texto: "Faltou um dia" }], variacao_cte: null } : null }, erro: null } : null,
    }));
  it("com a cobertura apurada: os dois tipos com a contagem do motor, o veredito e os motivos", () => {
    const h = html({ registro: registro(), semaforo: "amarelo" });
    expect(h).toContain("Documentos de novembro de 2026");
    expect(h).toContain("CT-e de saída");
    expect(h).toContain("590");
    expect(h).toContain("Gere sabendo disto");
    expect(h).toContain("Faltou um dia");
    expect(h).toContain("CT-e por dia e por série");
    expect(h).not.toContain("Nada ainda");
  });
  it("sem cobertura, cada tipo diz “Nada ainda” e o caminho para enviar, em vez dos cartões em “Esperando”", () => {
    const h = html({ registro: null });
    expect(h.match(/Nada ainda/g)).toHaveLength(2);
    expect(h).toContain("Não apurada");
    expect(h).toContain("Enviar documentos");
    expect(h).toContain("/sped-fiscal/enviar?raiz=12345678");
    expect(h).toContain("Apurar cobertura");
    expect(h).not.toContain("Esperando");
  });
  it("sem o motor para a empresa, o motivo no lugar da cobertura", () => {
    expect(html(null)).toContain("Esta empresa não está cadastrada no motor SPED.");
  });
});
