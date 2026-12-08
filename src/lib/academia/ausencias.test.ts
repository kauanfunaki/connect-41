import { describe, expect, it } from "vitest";
import {
  MAXIMO_DE_DIAS_POR_AUSENCIA,
  ausenciasDosRegistros,
  diasDasAusencias,
  periodoDaFolgaDaEscala,
  periodoDasFeriasDoDp2,
  periodoDoAfastamento,
  type RegistrosDeAusencia,
} from "./ausencias";
import { SEM_FATOS, codigosQueTem } from "./conquistas";
import { periodoDaAusenciaDoDp } from "@/lib/dp2/ausencias";
import { quadroDaSequencia, sequenciaDeDias } from "./sequencia";

const d = (iso: string) => new Date(iso);
const HOJE = "2026-12-07";

describe("periodoDasFeriasDoDp2", () => {
  it("do início do gozo pelos dias de gozo", () => {
    expect(periodoDasFeriasDoDp2({ inicioGozo: d("2026-12-14"), diasGozo: 20 })).toEqual({ inicio: "2026-12-14", fim: "2027-01-02" });
    expect(periodoDasFeriasDoDp2({ inicioGozo: d("2026-12-14"), diasGozo: 0 })).toBeNull();
  });
});

describe("periodoDoAfastamento (S-2230 do DP)", () => {
  it("do início ao fim informado, o último dia afastado", () => {
    expect(periodoDoAfastamento({ inicio: "2026-11-10", fim: "2026-11-19" }, HOJE)).toEqual({ inicio: "2026-11-10", fim: "2026-11-19" });
  });

  it("sem fim informado vale até hoje", () => {
    expect(periodoDoAfastamento({ inicio: "2026-11-10", fim: null }, HOJE)).toEqual({ inicio: "2026-11-10", fim: HOJE });
  });

  it("um fim antes do início vira um dia só", () => {
    expect(periodoDoAfastamento({ inicio: "2026-11-10", fim: "2026-11-01" }, HOJE)).toEqual({ inicio: "2026-11-10", fim: "2026-11-10" });
    expect(periodoDoAfastamento({ inicio: "2026-12-20", fim: null }, HOJE)).toEqual({ inicio: "2026-12-20", fim: "2026-12-20" });
  });
});

describe("periodoDaFolgaDaEscala", () => {
  it("a folga da escala, fora a cancelada", () => {
    expect(periodoDaFolgaDaEscala({ date: d("2026-11-16"), dayOff: true, status: "PLANEJADA" })).toEqual({ inicio: "2026-11-16", fim: "2026-11-16" });
    expect(periodoDaFolgaDaEscala({ date: d("2026-11-16"), dayOff: true, status: "CANCELADA" })).toBeNull();
    expect(periodoDaFolgaDaEscala({ date: d("2026-11-16"), dayOff: false, status: "PLANEJADA" })).toBeNull();
  });
});

describe("diasDasAusencias", () => {
  it("junta os períodos num Set de dias", () => {
    const dias = diasDasAusencias([
      { inicio: "2026-11-30", fim: "2026-12-02" },
      { inicio: "2026-12-02", fim: "2026-12-02" },
    ]);
    expect([...dias].sort()).toEqual(["2026-11-30", "2026-12-01", "2026-12-02"]);
  });

  it("um registro torto não vira anos de folga", () => {
    expect(diasDasAusencias([{ inicio: "2020-01-01", fim: "2030-01-01" }]).size).toBe(MAXIMO_DE_DIAS_POR_AUSENCIA);
  });
});

// Notion 07/12, ponto 19.12 (FUN-1192): o registro de que a pessoa não
// trabalhou feito DEPOIS do dia. A sequência é refeita a cada leitura com os
// registros do momento — nada fica gravado —, então o lançamento retroativo
// conserta a sequência, o recorde e as conquistas de sequência.
describe("registro de ausência lançado depois do dia (19.12)", () => {
  // Novembro de 2026: segunda 09 a sexta 13 feitos e segunda 16 feita; terça 17
  // e quarta 18 sem o desafio; quinta 19 e sexta 20 feitos.
  const feitos = ["2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-16", "2026-11-19", "2026-11-20"];
  const SEM_REGISTRO: RegistrosDeAusencia = { feriasDoDp2: [], afastamentos: [], folgas: [] };
  // O S-2230 de terça e quarta, gerado em DP › eSocial na segunda seguinte.
  const atestado = { inicio: "2026-11-17", fim: "2026-11-18" };
  const ler = (r: RegistrosDeAusencia, hoje: string) => {
    const ausencias = ausenciasDosRegistros(r, hoje);
    return { seq: sequenciaDeDias(feitos, hoje, new Set(), ausencias), quadro: quadroDaSequencia(feitos, hoje, new Map(), undefined, ausencias) };
  };
  const estadoDo = (quadro: ReturnType<typeof quadroDaSequencia>, dia: string) => quadro.flatMap((s) => s.dias).find((x) => x.dia === dia)?.estado;

  it("na sexta, sem o atestado, a terça gastou a folga e a quarta zerou", () => {
    const { seq, quadro } = ler(SEM_REGISTRO, "2026-11-20");
    expect(seq).toMatchObject({ atual: 2, maior: 6 });
    expect(estadoDo(quadro, "2026-11-18")).toBe("perdido");
  });

  it("o atestado lançado na segunda seguinte conserta a sequência, o recorde e o quadro", () => {
    const { seq, quadro } = ler({ ...SEM_REGISTRO, afastamentos: [atestado] }, "2026-11-23");
    // Terça e quarta ausentes: não quebram nem gastam a folga; também não somam.
    expect(seq).toMatchObject({ atual: 8, maior: 8, folgaUsada: false });
    expect(estadoDo(quadro, "2026-11-17")).toBe("ausencia");
    expect(estadoDo(quadro, "2026-11-18")).toBe("ausencia");
  });

  it("o recorde corrigido solta a conquista de sequência na leitura seguinte", () => {
    const antes = ler(SEM_REGISTRO, "2026-11-23").seq.maior;
    const depois = ler({ ...SEM_REGISTRO, afastamentos: [atestado] }, "2026-11-23").seq.maior;
    expect(codigosQueTem({ ...SEM_FATOS, maiorSequencia: antes })).not.toContain("sequencia-7");
    expect(codigosQueTem({ ...SEM_FATOS, maiorSequencia: depois })).toContain("sequencia-7");
  });

  it("a folga marcada na escala depois do dia também conserta; cancelada, volta a quebrar", () => {
    const folga = { date: d("2026-11-18"), dayOff: true, status: "PLANEJADA" };
    expect(ler({ ...SEM_REGISTRO, folgas: [folga] }, "2026-11-23").seq).toMatchObject({ atual: 8, maior: 8 });
    expect(ler({ ...SEM_REGISTRO, folgas: [{ ...folga, status: "CANCELADA" }] }, "2026-11-23").seq).toMatchObject({ atual: 2, maior: 6 });
  });

  it("as férias gravadas depois no DP", () => {
    expect(ler({ ...SEM_REGISTRO, feriasDoDp2: [{ inicioGozo: d("2026-11-17"), diasGozo: 2 }] }, "2026-11-23").seq.atual).toBe(8);
  });
});

// Atestados e faltas lançados em DP › Colaboradores (08/12/2026, decisão do
// Kauan: "é feito dentro do DP"). O servidor lê `Dp2Ausencia` e passa os
// períodos do atestado e da falta abonada (`ausenciasDoDpDasPessoas`); a
// falta injustificada não vira período e quebra a sequência.
describe("atestado e falta lançados no DP", () => {
  // O mesmo novembro do bloco de cima: terça 17 e quarta 18 sem o desafio.
  const feitos = ["2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-16", "2026-11-19", "2026-11-20"];
  const SEM_REGISTRO: RegistrosDeAusencia = { feriasDoDp2: [], afastamentos: [], folgas: [] };
  const dia = (s: string) => new Date(`${s}T00:00:00Z`);
  /** O que o DP gravou, como a leitura do servidor entrega (só o que conta vira período). */
  const doDp = (...linhas: { tipo: "ATESTADO" | "FALTA"; abonada: boolean; inicio: string; fim: string }[]) =>
    linhas.flatMap((l) => {
      const p = periodoDaAusenciaDoDp({ ...l, inicio: dia(l.inicio), fim: dia(l.fim) });
      return p ? [p] : [];
    });
  const sequencia = (atestadosEFaltasAbonadas: ReturnType<typeof doDp>, hoje = "2026-11-23") =>
    sequenciaDeDias(feitos, hoje, new Set(), ausenciasDosRegistros({ ...SEM_REGISTRO, atestadosEFaltasAbonadas }, hoje));

  it("sem lançamento, a terça gastou a folga e a quarta zerou", () => {
    expect(sequencia([])).toMatchObject({ atual: 2, maior: 6 });
  });

  it("o atestado de terça e quarta, lançado no DP na segunda seguinte, perdoa", () => {
    expect(sequencia(doDp({ tipo: "ATESTADO", abonada: true, inicio: "2026-11-17", fim: "2026-11-18" }))).toMatchObject({ atual: 8, maior: 8, folgaUsada: false });
  });

  it("a falta abonada perdoa o dia dela", () => {
    expect(
      sequencia(
        doDp(
          { tipo: "FALTA", abonada: true, inicio: "2026-11-17", fim: "2026-11-17" },
          { tipo: "FALTA", abonada: true, inicio: "2026-11-18", fim: "2026-11-18" },
        ),
      ),
    ).toMatchObject({ atual: 8, maior: 8 });
  });

  it("a falta injustificada não perdoa: a sequência segue quebrada", () => {
    const injustificadas = doDp(
      { tipo: "FALTA", abonada: false, inicio: "2026-11-17", fim: "2026-11-17" },
      { tipo: "FALTA", abonada: false, inicio: "2026-11-18", fim: "2026-11-18" },
    );
    expect(injustificadas).toEqual([]);
    expect(sequencia(injustificadas)).toMatchObject({ atual: 2, maior: 6 });
  });

  it("atestado na terça e falta injustificada na quarta: a terça é ausência, a quarta não", () => {
    const hoje = "2026-11-23";
    const ausencias = ausenciasDosRegistros(
      { ...SEM_REGISTRO, atestadosEFaltasAbonadas: doDp({ tipo: "ATESTADO", abonada: true, inicio: "2026-11-17", fim: "2026-11-17" }, { tipo: "FALTA", abonada: false, inicio: "2026-11-18", fim: "2026-11-18" }) },
      hoje,
    );
    expect(ausencias.has("2026-11-17")).toBe(true);
    expect(ausencias.has("2026-11-18")).toBe(false);
    const estado = (d: string) => quadroDaSequencia(feitos, hoje, new Map(), undefined, ausencias).flatMap((x) => x.dias).find((x) => x.dia === d)?.estado;
    expect(estado("2026-11-17")).toBe("ausencia");
    expect(estado("2026-11-18")).not.toBe("ausencia");
  });
});
