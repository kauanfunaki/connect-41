import { describe, expect, it } from "vitest";
import {
  CHAVES_DO_CARTAO, LIMITE_DAS_PERGUNTAS, OPCOES_DESLIGADAS, colunasDasOpcoes, conquistasMaisRaras, lerOpcoesDoFormulario, mesEAnoPorExtenso,
  montarCartao, opcoesDasColunas, opcoesQueMudaram, type DadosDoCartao,
} from "./cartao";

// O cartão de perfil entre colegas (08/12/2026, FUN-1193): o que aparece com
// cada opção ligada ou desligada, o ranking da Academia escondendo as
// conquistas e o que nunca sai.

const DESLIGADO = { perfilMostraAniversario: false, perfilMostraDesde: false, perfilMostraCargo: false, perfilMostraPerguntas: false, perfilPerguntas: null };
const LIGADO = { perfilMostraAniversario: true, perfilMostraDesde: true, perfilMostraCargo: true, perfilMostraPerguntas: true, perfilPerguntas: "eSocial e folha" };

function dados(parte: Partial<DadosDoCartao["usuario"]> = {}, resto: Partial<Omit<DadosDoCartao, "usuario">> = {}): DadosDoCartao {
  return {
    usuario: {
      id: "u-ana",
      name: "Ana Souza",
      photoUrl: "/fotos/ana.png",
      role: "SECTOR_USER",
      birthdayMonthDay: "03-12",
      linkedPerson: {
        isInternal: true,
        birthDate: new Date("1990-07-30T00:00:00Z"),
        admissionDate: new Date("2021-03-15T00:00:00Z"),
        dismissalDate: null,
        employmentStatus: "ATIVO",
      },
      ...DESLIGADO,
      ...parte,
    },
    setores: [{ code: "dp", label: "DP", color: "#123456" }],
    cargo: "Analista de DP",
    aparecerNoRanking: true,
    conquistas: [
      { codigo: "primeiro-teste", dia: "2026-11-01" },
      { codigo: "velocista", dia: "2026-11-20" },
      { codigo: "sequencia-60", dia: "2026-11-25" },
      { codigo: "dia-cheio", dia: "2026-11-02" },
    ],
    ...resto,
  };
}

describe("o cartão", () => {
  it("por padrão (tudo desligado): só foto, nome, setores e conquistas", () => {
    const c = montarCartao(dados(), "u-bruno");
    expect(c).toMatchObject({ id: "u-ana", ehVoce: false, nome: "Ana Souza", fotoUrl: "/fotos/ana.png", setores: [{ code: "dp", label: "DP", color: "#123456" }] });
    expect(c.aniversario).toBeNull();
    expect(c.desde).toBeNull();
    expect(c.cargo).toBeNull();
    expect(c.perguntas).toBeNull();
    expect(c.conquistas).toHaveLength(3);
  });

  it("tudo ligado: aniversário em dia/mês, desde em mês/ano, o cargo e o texto", () => {
    const c = montarCartao(dados(LIGADO), "u-bruno");
    expect(c.aniversario).toBe("12 de março");
    expect(c.desde).toBe("março de 2021");
    expect(c.cargo).toBe("Analista de DP");
    expect(c.perguntas).toBe("eSocial e folha");
  });

  it.each([
    ["perfilMostraAniversario", "aniversario", "12 de março"],
    ["perfilMostraDesde", "desde", "março de 2021"],
    ["perfilMostraCargo", "cargo", "Analista de DP"],
  ] as const)("só %s ligado mostra só o %s", (coluna, campo, valor) => {
    const c = montarCartao(dados({ [coluna]: true }), "u-bruno");
    expect(c[campo]).toBe(valor);
    for (const outro of ["aniversario", "desde", "cargo", "perguntas"] as const) if (outro !== campo) expect(c[outro]).toBeNull();
  });

  it('"pode me perguntar sobre" desligado guarda o texto e não mostra', () => {
    expect(montarCartao(dados({ perfilPerguntas: "eSocial" }), "x").perguntas).toBeNull();
    expect(montarCartao(dados({ perfilMostraPerguntas: true, perfilPerguntas: "   " }), "x").perguntas).toBeNull();
  });

  it("sem aniversário em Sua conta, vale o dia/mês do nascimento da ficha — nunca o ano", () => {
    const c = montarCartao(dados({ perfilMostraAniversario: true, birthdayMonthDay: null }), "x");
    expect(c.aniversario).toBe("30 de julho");
    expect(JSON.stringify(c)).not.toContain("1990");
  });

  it("ligado sem dado não mostra nada (sem ficha, sem cargo, desligado do escritório)", () => {
    const semFicha = montarCartao(dados({ ...LIGADO, birthdayMonthDay: null, linkedPerson: null }, { cargo: null }), "x");
    expect([semFicha.aniversario, semFicha.desde, semFicha.cargo]).toEqual([null, null, null]);
    const desligada = dados({ ...LIGADO });
    desligada.usuario.linkedPerson = { ...desligada.usuario.linkedPerson!, dismissalDate: new Date("2026-01-10T00:00:00Z"), employmentStatus: "DESLIGADO" };
    expect(montarCartao(desligada, "x").desde).toBeNull();
  });

  it("o dia da entrada nunca sai, só mês e ano", () => {
    const c = montarCartao(dados(LIGADO), "x");
    expect(JSON.stringify(c)).not.toContain("15");
    expect(JSON.stringify(c)).not.toContain("2021-03");
  });

  it("quem saiu do ranking da Academia não mostra nenhuma conquista", () => {
    expect(montarCartao(dados({}, { aparecerNoRanking: false }), "x").conquistas).toEqual([]);
  });

  it("só as chaves do cartão saem — nada de salário, CPF, ausência, ofensiva, tarefa ou chamado", () => {
    const c = montarCartao(dados(LIGADO), "x");
    expect(Object.keys(c).sort()).toEqual([...CHAVES_DO_CARTAO].sort());
    const texto = JSON.stringify(c).toLowerCase();
    for (const proibido of ["salar", "cpf", "ausenc", "ferias", "ofensiva", "sequenciaatual", "tarefa", "chamado", "birthdate", "admissiondate", "employmentstatus"]) {
      expect(texto).not.toContain(proibido);
    }
  });

  it("ehVoce só no próprio cartão", () => {
    expect(montarCartao(dados(), "u-ana").ehVoce).toBe(true);
    expect(montarCartao(dados(), "u-bruno").ehVoce).toBe(false);
  });
});

describe("as conquistas mais raras", () => {
  it("Lendária, Épica, Rara, Comum; no empate, a mais recente; no máximo 3", () => {
    const r = conquistasMaisRaras([
      { codigo: "primeiro-teste", dia: "2026-11-01" },
      { codigo: "sequencia-60", dia: "2026-11-25" },
      { codigo: "velocista", dia: "2026-11-20" },
      { codigo: "trinca-de-ouro", dia: "2026-11-28" },
      { codigo: "dia-cheio", dia: "2026-11-02" },
    ]);
    expect(r.map((c) => c.codigo)).toEqual(["trinca-de-ouro", "velocista", "sequencia-60"]);
    expect(r[0]).toEqual({ codigo: "trinca-de-ouro", titulo: "Trinca de ouro", raridade: "lendaria" });
  });

  it("código fora do catálogo e repetido não entram", () => {
    expect(conquistasMaisRaras([{ codigo: "nao-existe", dia: "2026-11-01" }, { codigo: "podio", dia: "2026-11-01" }, { codigo: "podio", dia: "2026-11-02" }]).map((c) => c.codigo)).toEqual(["podio"]);
  });
});

describe("as opções", () => {
  it("nascem desligadas", () => {
    expect(opcoesDasColunas(DESLIGADO)).toEqual(OPCOES_DESLIGADAS);
  });

  it("do formulário: '1' liga, o texto é aparado e tem teto", () => {
    const f = new FormData();
    f.set("aniversario", "1");
    f.set("desde", "0");
    f.set("perguntas", "1");
    f.set("textoDasPerguntas", "  eSocial   e folha ");
    expect(lerOpcoesDoFormulario(f)).toEqual({ opcoes: { aniversario: true, desde: false, cargo: false, perguntas: true, textoDasPerguntas: "eSocial e folha" } });
    f.set("textoDasPerguntas", "x".repeat(LIMITE_DAS_PERGUNTAS + 1));
    expect(lerOpcoesDoFormulario(f)).toHaveProperty("erro");
    f.set("textoDasPerguntas", "");
    expect(lerOpcoesDoFormulario(f)).toHaveProperty("erro");
    f.set("perguntas", "0");
    expect(lerOpcoesDoFormulario(f)).toHaveProperty("opcoes");
  });

  it("para as colunas: ligado sem texto grava desligado; o texto fica guardado desligado", () => {
    expect(colunasDasOpcoes({ ...OPCOES_DESLIGADAS, perguntas: true, textoDasPerguntas: " " })).toMatchObject({ perfilMostraPerguntas: false, perfilPerguntas: null });
    expect(colunasDasOpcoes({ ...OPCOES_DESLIGADAS, perguntas: false, textoDasPerguntas: "Excel" })).toMatchObject({ perfilMostraPerguntas: false, perfilPerguntas: "Excel" });
  });

  it("o que mudou, para a auditoria, sem o conteúdo", () => {
    const depois = { ...OPCOES_DESLIGADAS, cargo: true, perguntas: true, textoDasPerguntas: "segredo do texto" };
    const mudou = opcoesQueMudaram(OPCOES_DESLIGADAS, depois);
    expect(mudou).toEqual(["cargo", "pode me perguntar sobre"]);
    expect(JSON.stringify(mudou)).not.toContain("segredo");
    expect(opcoesQueMudaram(depois, depois)).toEqual([]);
  });

  it("mês e ano por extenso, sem o dia", () => {
    expect(mesEAnoPorExtenso("2021-03-15")).toBe("março de 2021");
    expect(mesEAnoPorExtenso("lixo")).toBeNull();
  });
});
