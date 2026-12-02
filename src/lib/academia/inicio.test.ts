import { describe, expect, it } from "vitest";
import { conquistasPerto, proximoPasso, type EntradaDoProximoPasso } from "./inicio";
import { SEM_FATOS, type FatosDasConquistas } from "./conquistas";
import type { Nivel, Teste } from "./regras";

const tudoDisponivel = { facil: true, medio: true, dificil: true };
const teste = (o: Partial<EntradaDoProximoPasso["testes"][Teste]> = {}) => ({ usadosHoje: [] as Nivel[], melhor: null, posicao: null, participantes: 0, ...o });

function entrada(o: Partial<EntradaDoProximoPasso> = {}): EntradaDoProximoPasso {
  return {
    podeFazer: true,
    desafio: { disponivel: true, usadoHoje: true, contaHoje: true },
    testes: { digitacao: teste(), numeros: teste(), logica: teste(), atalhos: teste() },
    disponivel: { digitacao: tudoDisponivel, numeros: tudoDisponivel, logica: tudoDisponivel, atalhos: tudoDisponivel },
    meta: null,
    ...o,
  };
}

const todosUsados: Nivel[] = ["facil", "medio", "dificil"];
const comResultado = (posicao: number | null, participantes: number, usadosHoje: Nivel[] = []) =>
  teste({ melhor: { nivel: "medio" }, posicao, participantes, usadosHoje });

describe("proximoPasso", () => {
  it("sem poder fazer teste, sem sugestão", () => {
    expect(proximoPasso(entrada({ podeFazer: false }))).toBeNull();
  });

  it("1º o desafio do dia, quando ainda não foi gasto", () => {
    expect(proximoPasso(entrada({ desafio: { disponivel: true, usadoHoje: false, contaHoje: true } }))).toEqual({ tipo: "desafio", href: "/academia/desafio" });
  });

  it("no fim de semana e no feriado o desafio não conta e não é sugerido", () => {
    expect(proximoPasso(entrada({ desafio: { disponivel: true, usadoHoje: false, contaHoje: false } }))?.tipo).toBe("estreia");
  });

  it("o desafio sem texto no banco não é sugerido", () => {
    expect(proximoPasso(entrada({ desafio: { disponivel: false, usadoHoje: false, contaHoje: true } }))?.tipo).toBe("estreia");
  });

  it("2º a meta em andamento, no nível dela", () => {
    const p = proximoPasso(entrada({ meta: { teste: "logica", nivel: "dificil", situacao: "andamento" } }));
    expect(p).toMatchObject({ tipo: "meta", teste: "logica", nivel: "dificil", href: "/academia/testes/logica?modo=valendo&nivel=dificil" });
  });

  it("a meta com o nível dela já usado hoje passa para o próximo critério", () => {
    const e = entrada({
      meta: { teste: "logica", nivel: "dificil", situacao: "andamento" },
      testes: { digitacao: teste(), numeros: teste(), logica: teste({ usadosHoje: ["dificil"] }), atalhos: teste() },
    });
    expect(proximoPasso(e)).toMatchObject({ tipo: "estreia", teste: "digitacao" });
  });

  it("meta atingida ou vencida não puxa a sugestão", () => {
    expect(proximoPasso(entrada({ meta: { teste: "atalhos", nivel: null, situacao: "atingida" } }))).toMatchObject({ tipo: "estreia", teste: "digitacao" });
    expect(proximoPasso(entrada({ meta: { teste: "atalhos", nivel: null, situacao: "vencida" } }))).toMatchObject({ tipo: "estreia", teste: "digitacao" });
  });

  it("3º o primeiro teste sem resultado no mês, na ordem das abas", () => {
    const e = entrada({ testes: { digitacao: comResultado(1, 5), numeros: comResultado(2, 5), logica: teste(), atalhos: teste() } });
    expect(proximoPasso(e)).toMatchObject({ tipo: "estreia", teste: "logica", nivel: "facil" });
  });

  it("a estreia pula o teste sem tentativa livre ou sem conteúdo", () => {
    const e = entrada({
      testes: { digitacao: teste({ usadosHoje: todosUsados }), numeros: comResultado(1, 5), logica: teste(), atalhos: comResultado(1, 5) },
      disponivel: { digitacao: tudoDisponivel, numeros: tudoDisponivel, logica: { facil: false, medio: false, dificil: false }, atalhos: tudoDisponivel },
    });
    expect(proximoPasso(e)).toMatchObject({ tipo: "subir" });
  });

  it("4º com tudo estreado, o teste em que a pessoa está mais para baixo", () => {
    const e = entrada({ testes: { digitacao: comResultado(2, 10), numeros: comResultado(9, 10), logica: comResultado(3, 4), atalhos: comResultado(1, 3) } });
    // 9/10 = 0,9 é o mais baixo; 3/4 = 0,75.
    expect(proximoPasso(e)).toMatchObject({ tipo: "subir", teste: "numeros", nivel: "medio", posicao: 9, participantes: 10 });
  });

  it("no empate, a ordem das abas; fora do ranking (sem posição) conta como zero", () => {
    const e = entrada({ testes: { digitacao: comResultado(null, 0), numeros: comResultado(null, 0), logica: comResultado(null, 0), atalhos: comResultado(null, 0) } });
    expect(proximoPasso(e)).toMatchObject({ tipo: "subir", teste: "digitacao" });
  });

  it("o nível é o do melhor do mês, se livre; senão o primeiro livre", () => {
    const e = entrada({
      testes: {
        digitacao: comResultado(5, 5, ["medio"]), numeros: comResultado(1, 5, todosUsados), logica: comResultado(1, 5, todosUsados), atalhos: comResultado(1, 5, todosUsados),
      },
    });
    expect(proximoPasso(e)).toMatchObject({ teste: "digitacao", nivel: "facil" });
  });

  it("5º tudo feito hoje: treino livre no teste da meta, ou na digitação", () => {
    const usados = { digitacao: comResultado(1, 2, todosUsados), numeros: comResultado(1, 2, todosUsados), logica: comResultado(1, 2, todosUsados), atalhos: comResultado(1, 2, todosUsados) };
    expect(proximoPasso(entrada({ testes: usados }))).toEqual({ tipo: "treino", teste: "digitacao", href: "/academia/testes/digitacao?modo=treino" });
    expect(proximoPasso(entrada({ testes: usados, meta: { teste: "atalhos", nivel: null, situacao: "andamento" } }))).toMatchObject({ tipo: "treino", teste: "atalhos" });
  });
});

const fatos = (o: Partial<FatosDasConquistas> = {}): FatosDasConquistas => ({
  ...SEM_FATOS, temResultado: true, desafiosFeitos: 3, maiorSequencia: 3, ...o,
});

describe("conquistasPerto", () => {
  it("as que faltam, das mais perto para as mais longe", () => {
    const p = conquistasPerto(fatos({ maiorPpm: 54, maiorAcertoNosAtalhos: 17 }), 5);
    expect(p.map((c) => c.codigo)).toEqual(["ppm-60", "atalhos-20", "sequencia-7"]);
    expect(p[0]).toMatchObject({ titulo: "60 PPM", atual: 54, alvo: 60, unidade: "PPM", pct: 90 });
  });

  it("só a primeira que falta de cada número (40 antes de 60 e 80)", () => {
    const p = conquistasPerto(fatos({ maiorPpm: 30 }), 0);
    expect(p.map((c) => c.codigo)).toEqual(["ppm-40"]);
  });

  it("a sequência mede a de agora, e a de 30 entra depois da de 7", () => {
    expect(conquistasPerto(fatos({ maiorSequencia: 9 }), 4)).toEqual([
      { codigo: "sequencia-30", titulo: "Um mês firme", atual: 4, alvo: 30, unidade: "dias", pct: 13 },
    ]);
  });

  it("sem progresso nenhum, nada; e no máximo três", () => {
    expect(conquistasPerto(fatos(), 0)).toEqual([]);
    expect(conquistasPerto(fatos({ maiorPpm: 10, maiorAcertoNosAtalhos: 1 }), 1, 2)).toHaveLength(2);
  });

  it("o que já tem não aparece", () => {
    const p = conquistasPerto(fatos({ maiorPpm: 85, maiorAcertoNosAtalhos: 20, maiorSequencia: 200 }), 2);
    expect(p).toEqual([]);
  });

  it("depois da de 30 dias, a sequência mira a de 60 e a de 200 (7C)", () => {
    expect(conquistasPerto(fatos({ maiorSequencia: 30 }), 12).map((c) => [c.codigo, c.alvo])).toEqual([["sequencia-60", 60]]);
    expect(conquistasPerto(fatos({ maiorSequencia: 61 }), 61).map((c) => [c.codigo, c.alvo])).toEqual([["sequencia-200", 200]]);
  });
});
