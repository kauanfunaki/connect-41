import { describe, expect, it } from "vitest";
import { classificar, LIMITES_PADRAO, type ItemDeTrabalho } from "@/lib/gestao/regras";
import {
  abertosNaOrdemDoDia,
  andando,
  celulaMaisUrgente,
  itensDaCelula,
  matrizDoTime,
  paraComecar,
  pedeAgora,
  resumirDia,
  situacaoDoTime,
} from "./meuDia";

const AGORA = new Date("2026-09-30T12:00:00Z");
const DIA = 24 * 60 * 60 * 1000;
const dias = (n: number) => new Date(AGORA.getTime() + n * DIA);

function item(id: string, parcial: Partial<ItemDeTrabalho>): { item: ItemDeTrabalho; c: ReturnType<typeof classificar> } {
  const it: ItemDeTrabalho = {
    origem: "CARD",
    id,
    titulo: id,
    setor: "bpo",
    responsaveis: ["u1"],
    estado: "ANDAMENTO",
    ultimaMovimentacao: dias(-1),
    prazo: null,
    concluidoEm: null,
    href: `/x/${id}`,
    ...parcial,
  };
  return { item: it, c: classificar(it, LIMITES_PADRAO, AGORA) };
}

const ITENS = [
  item("vencido", { prazo: dias(-2) }),
  item("vence-amanha", { prazo: dias(1), estado: "NAO_INICIADO" }),
  item("parado", { ultimaMovimentacao: dias(-20) }),
  item("andando-velho", { ultimaMovimentacao: dias(-3) }),
  item("andando-novo", { ultimaMovimentacao: dias(0) }),
  item("fila-sem-prazo", { estado: "NAO_INICIADO" }),
  item("fila-com-prazo", { estado: "NAO_INICIADO", prazo: dias(30) }),
  item("esperando-cliente", { estado: "ESPERANDO_CLIENTE" }),
  item("feito-ontem", { estado: "CONCLUIDO", concluidoEm: dias(-1) }),
  item("feito-mes-passado", { estado: "CONCLUIDO", concluidoEm: dias(-20) }),
];

describe("Meu dia", () => {
  it("conta cada coisa uma vez, pela régua da Gestão", () => {
    expect(resumirDia(ITENS, AGORA)).toEqual({
      atrasados: 1,
      vencendo: 1,
      parados: 2, // o parado há 20 dias e o que espera o cliente
      andamento: 3, // vencido, andando-velho e andando-novo
      aComecar: 3,
      concluidosNaSemana: 1,
    });
  });

  it("'pede agora' traz vencido, parado e vencendo, nessa ordem", () => {
    expect(pedeAgora(ITENS).map((x) => x.item.id)).toEqual(["vencido", "parado", "vence-amanha"]);
  });

  it("'andando' é o que anda sem alerta, o mais recente primeiro", () => {
    expect(andando(ITENS).map((x) => x.item.id)).toEqual(["andando-novo", "andando-velho"]);
  });

  it("'para começar' é a fila e o que espera alguém, prazo mais perto primeiro", () => {
    expect(paraComecar(ITENS).map((x) => x.item.id)).toEqual(["fila-com-prazo", "fila-sem-prazo", "esperando-cliente"]);
  });

  it("o Início lista os em aberto na ordem da tela: pede agora, andando, para começar (02/12/2026)", () => {
    const ids = abertosNaOrdemDoDia(ITENS).map((x) => x.item.id);
    expect(ids).toEqual([...pedeAgora(ITENS), ...andando(ITENS), ...paraComecar(ITENS)].map((x) => x.item.id));
    expect(ids).not.toContain("feito-ontem");
    expect(ids).toHaveLength(8);
  });
});

// A matriz do Meu time (02/12/2026, melhoria-947).
describe("Meu time: matriz pessoa × situação", () => {
  const NOMES: Record<string, string> = { u1: "Bruno", u2: "Ana", u3: "Carla" };
  const nome = (id: string) => NOMES[id] ?? id;

  it("cada item aberto cai numa situação só, a mais urgente", () => {
    const s = (id: string) => situacaoDoTime(ITENS.find((x) => x.item.id === id)!.c);
    expect(s("vencido")).toBe("atrasados");
    expect(s("parado")).toBe("parados");
    expect(s("esperando-cliente")).toBe("parados"); // como o "Parados" do Meu dia: sem movimento ou esperando
    expect(s("vence-amanha")).toBe("vencendo");
    expect(s("andando-novo")).toBe("andamento");
    expect(s("fila-com-prazo")).toBe("fila");
    expect(s("feito-ontem")).toBeNull();
    // Vencido e parado ao mesmo tempo: atrasado (o resumirDia conta nos dois).
    expect(situacaoDoTime(item("x", { prazo: dias(-1), ultimaMovimentacao: dias(-20) }).c)).toBe("atrasados");
  });

  const TIME = [
    item("a1", { responsaveis: ["u1"], prazo: dias(-3) }),
    item("a2", { responsaveis: ["u2"], prazo: dias(-1) }),
    item("a3", { responsaveis: ["u2"], prazo: dias(-5) }),
    item("dupla", { responsaveis: ["u1", "u3"], ultimaMovimentacao: dias(-20) }),
    item("solto", { responsaveis: [], estado: "NAO_INICIADO" }),
    item("anda", { responsaveis: ["u3"] }),
    item("feito", { responsaveis: ["u3"], estado: "CONCLUIDO", concluidoEm: dias(-2) }),
  ];

  it("uma linha por pessoa, mais atrasados primeiro; o Time conta itens distintos", () => {
    const m = matrizDoTime(TIME, AGORA, nome);
    expect(m.pessoas.map((l) => l.chave)).toEqual(["u2", "u1", "u3"]);
    expect(m.pessoas.find((l) => l.chave === "u1")!.n).toEqual({ atrasados: 1, parados: 1, vencendo: 0, andamento: 0, fila: 0 });
    expect(m.pessoas.find((l) => l.chave === "u3")).toMatchObject({ abertos: 2, feitosNaSemana: 1 });
    // O item de dois responsáveis entra nas duas linhas, mas uma vez no Time.
    expect(m.time).toMatchObject({ abertos: 6, feitosNaSemana: 1, n: { atrasados: 3, parados: 1, vencendo: 0, andamento: 1, fila: 1 } });
    expect(m.semResponsavel).toMatchObject({ chave: "sem", abertos: 1, n: { fila: 1 } });
  });

  it("sem item sem responsável, não há a linha", () => {
    expect(matrizDoTime(TIME.filter((x) => x.item.id !== "solto"), AGORA, nome).semResponsavel).toBeNull();
  });

  it("a célula mais urgente é a da primeira situação com item, na pessoa com mais nela", () => {
    const m = matrizDoTime(TIME, AGORA, nome);
    expect(celulaMaisUrgente([...m.pessoas, m.semResponsavel!])).toEqual({ pessoa: "u2", situacao: "atrasados" });
    const semAtraso = matrizDoTime(TIME.filter((x) => !x.item.id.startsWith("a")), AGORA, nome);
    expect(celulaMaisUrgente(semAtraso.pessoas)).toEqual({ pessoa: "u1", situacao: "parados" });
    expect(celulaMaisUrgente([])).toBeNull();
  });

  it("os itens da célula vêm na ordem das listas do Meu dia", () => {
    expect(itensDaCelula(TIME, "u2", "atrasados").map((x) => x.item.id)).toEqual(["a3", "a2"]);
    expect(itensDaCelula(TIME, "time", "atrasados").map((x) => x.item.id)).toEqual(["a3", "a1", "a2"]);
    expect(itensDaCelula(TIME, "sem", "fila").map((x) => x.item.id)).toEqual(["solto"]);
    expect(itensDaCelula(TIME, "u3", "parados").map((x) => x.item.id)).toEqual(["dupla"]);
    expect(itensDaCelula(TIME, "u3", "fila")).toEqual([]);
  });
});
