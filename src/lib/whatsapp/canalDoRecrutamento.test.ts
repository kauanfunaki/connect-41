import { beforeEach, describe, expect, it, vi } from "vitest";
import { AVISO_DE_TRANSFERENCIA, apresentacaoDoAssistente, avisoDeTransferencia, type ConfigDoRecrutamento } from "./canalDoRecrutamento";
import { avisoDeRobo, montarMensagens } from "./decisao";

// O assistente do WhatsApp do Recrutamento lê o horário e as mensagens do canal
// dele em Configurações › Atendimento (08/12/2026, MEL-1211, decisão 2.4).

const findUnique = vi.fn();
vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({ atendimentoConfig: { findUnique } }) }));
const { configDoCanalDoRecrutamento } = await import("./canalDoRecrutamentoDados");

// 08/12/2026 é uma terça. Horário de Brasília = UTC-3.
const terca10h = new Date("2026-12-08T13:00:00Z");
const terca20h = new Date("2026-12-08T23:00:00Z");
const sabado10h = new Date("2026-12-12T13:00:00Z");

const doRecrutamento: ConfigDoRecrutamento = {
  diasDaSemana: "1,2,3,4,5",
  abreAs: "08:00",
  fechaAs: "18:00",
  boasVindas: null,
  foraDoHorario: "Nossa equipe responde de segunda a sexta, das 8h às 18h.",
};

beforeEach(() => {
  findUnique.mockReset();
});

describe("aviso de transferência pelo horário do canal", () => {
  it("dentro do horário da equipe, o aviso de sempre", () => {
    expect(avisoDeTransferencia(doRecrutamento, terca10h)).toBe(AVISO_DE_TRANSFERENCIA);
  });

  it("fora do horário, o texto de fora do horário do canal", () => {
    expect(avisoDeTransferencia(doRecrutamento, terca20h)).toBe(doRecrutamento.foraDoHorario);
    expect(avisoDeTransferencia(doRecrutamento, sabado10h)).toBe(doRecrutamento.foraDoHorario);
  });

  it("usa o horário do Recrutamento, e não o do escritório", () => {
    // O canal do Recrutamento atende no sábado; o escritório (seg–sex) não.
    const comSabado = { ...doRecrutamento, diasDaSemana: "1,2,3,4,5,6" };
    expect(avisoDeTransferencia(comSabado, sabado10h)).toBe(AVISO_DE_TRANSFERENCIA);
  });

  it("sem linha do canal, ou sem o texto, nada muda: o aviso de sempre a qualquer hora", () => {
    expect(avisoDeTransferencia(null, sabado10h)).toBe(AVISO_DE_TRANSFERENCIA);
    expect(avisoDeTransferencia({ ...doRecrutamento, foraDoHorario: "  " }, sabado10h)).toBe(AVISO_DE_TRANSFERENCIA);
  });
});

describe("apresentação do assistente", () => {
  it("sem edição, a de sempre", () => {
    expect(apresentacaoDoAssistente(null, "Escritório Exemplo")).toBe(avisoDeRobo("Escritório Exemplo"));
    expect(apresentacaoDoAssistente({ boasVindas: " " }, "Escritório Exemplo")).toBe(avisoDeRobo("Escritório Exemplo"));
  });

  it("editada, com o nome do escritório no lugar do campo", () => {
    expect(apresentacaoDoAssistente({ boasVindas: "Oi! Sou o assistente da {escritorio}. Mande PARAR para sair." }, "Escritório Exemplo")).toBe(
      "Oi! Sou o assistente da Escritório Exemplo. Mande PARAR para sair."
    );
  });

  it("é a primeira mensagem do atendimento", () => {
    const partes = montarMensagens("Temos duas vagas abertas.", true, "Escritório Exemplo", "Olá, aqui é o assistente.");
    expect(partes[0]).toEqual({ texto: "Olá, aqui é o assistente.", fixa: true });
    expect(montarMensagens("Temos duas vagas abertas.", true, "Escritório Exemplo", null)[0]?.texto).toBe(avisoDeRobo("Escritório Exemplo"));
  });
});

describe("leitura da configuração do canal", () => {
  it("lê a linha do canal do Recrutamento, nunca a do escritório", async () => {
    findUnique.mockResolvedValue(doRecrutamento);
    expect(await configDoCanalDoRecrutamento("t1")).toEqual(doRecrutamento);
    expect(findUnique.mock.calls[0]![0].where).toEqual({ tenantId_canal: { tenantId: "t1", canal: "recrutamento" } });
  });

  it("se a leitura falhar, o assistente segue com o de sempre", async () => {
    findUnique.mockImplementation(async () => {
      throw new Error("Unknown column 'canal'");
    });
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await configDoCanalDoRecrutamento("t1")).toBeNull();
    expect(avisoDeTransferencia(null, sabado10h)).toBe(AVISO_DE_TRANSFERENCIA);
    erro.mockRestore();
  });
});
