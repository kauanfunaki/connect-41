import { describe, expect, it } from "vitest";
import {
  etapaInicial,
  etapaPossivel,
  MOTIVO_SEM_CONEXAO,
  MOTIVO_SEM_PREVIA,
  MOTIVO_VIRADA,
  passosDoOmie,
  regraDasEtapas,
  situacaoDaConta,
  type EstadoDaEmpresaNoOmie,
} from "./etapasDaEmpresa";

const base: EstadoDaEmpresaNoOmie = { saude: "ok", virada: false, previaFeita: false, importou: false };
const liberadas = (e: EstadoDaEmpresaNoOmie) => regraDasEtapas(e).map((r) => r.liberada);

// As etapas do Omie por empresa (09/12/2026, MEL-1287): o que habilita cada uma.
describe("regraDasEtapas", () => {
  it("Testar abre sempre; sem conexão, Prévia e Importar ficam fechadas com o motivo", () => {
    for (const saude of ["nunca_rodou", "com_erro", "desligada", "parada"] as const) {
      const r = regraDasEtapas({ ...base, saude });
      expect(r.map((x) => x.liberada)).toEqual([true, false, false]);
      expect(r[1].motivo).toBe(MOTIVO_SEM_CONEXAO);
      expect(r[2].motivo).toBe(MOTIVO_SEM_CONEXAO);
    }
  });

  it("conectada, a Prévia abre e o Importar espera a prévia", () => {
    const r = regraDasEtapas(base);
    expect(r.map((x) => x.liberada)).toEqual([true, true, false]);
    expect(r[1].motivo).toBeUndefined();
    expect(r[2].motivo).toBe(MOTIVO_SEM_PREVIA);
  });

  it("com a prévia vista, o Importar abre", () => {
    expect(liberadas({ ...base, previaFeita: true })).toEqual([true, true, true]);
  });

  it("virada para o Connect: só o Testar, mesmo com a prévia vista", () => {
    const r = regraDasEtapas({ ...base, virada: true, previaFeita: true, importou: true });
    expect(r.map((x) => x.liberada)).toEqual([true, false, false]);
    expect(r[1].motivo).toBe(MOTIVO_VIRADA);
    expect(r[2].motivo).toBe(MOTIVO_VIRADA);
  });

  it("feita e com erro", () => {
    expect(regraDasEtapas(base)[0]).toMatchObject({ feita: true, comErro: false });
    expect(regraDasEtapas({ ...base, saude: "com_erro" })[0]).toMatchObject({ feita: false, comErro: true });
    expect(regraDasEtapas({ ...base, previaFeita: true, importou: true }).map((r) => r.feita)).toEqual([true, true, true]);
  });
});

describe("etapaInicial e etapaPossivel", () => {
  it("abre na prévia quando a conexão está em dia; senão, no Testar", () => {
    expect(etapaInicial(base)).toBe("previa");
    expect(etapaInicial({ ...base, saude: "nunca_rodou" })).toBe("testar");
    expect(etapaInicial({ ...base, virada: true })).toBe("testar");
  });

  it("a etapa pedida que fechou (o teste falhou) volta ao Testar", () => {
    expect(etapaPossivel(base, "previa")).toBe("previa");
    expect(etapaPossivel({ ...base, saude: "com_erro" }, "previa")).toBe("testar");
    expect(etapaPossivel(base, "importar")).toBe("testar");
    expect(etapaPossivel({ ...base, previaFeita: true }, "importar")).toBe("importar");
  });
});

describe("passosDoOmie", () => {
  it("a atual em destaque e o Importar desabilitado com o motivo na dica", () => {
    expect(passosDoOmie(base, "previa")).toEqual([
      { label: "Testar a conexão", status: "done", disabled: false },
      { label: "Ver a prévia", status: "current", disabled: false },
      { label: "Importar", status: "upcoming", disabled: true, dica: MOTIVO_SEM_PREVIA },
    ]);
  });

  it("teste com erro marca a primeira etapa", () => {
    const p = passosDoOmie({ ...base, saude: "com_erro" }, "previa");
    // A pedida fechou: quem chama passa a etapa possível; aqui só o status.
    expect(p[0].status).toBe("error");
    expect(p[1].disabled).toBe(true);
  });
});

describe("situacaoDaConta", () => {
  const conta = { saude: "ok" as const, lastError: null, viradaEm: null, importouAsContas: false };

  it("um selo só: o erro vence, depois a virada, depois a saúde", () => {
    expect(situacaoDaConta({ ...conta, saude: "com_erro", lastError: "Chave inválida", viradaEm: "02/12/2026" })).toEqual({
      rotulo: "Com erro",
      tom: "perigo",
      dica: "Chave inválida",
    });
    expect(situacaoDaConta({ ...conta, viradaEm: "02/12/2026" })).toMatchObject({ rotulo: "Virou para o Connect", tom: "sucesso" });
    expect(situacaoDaConta({ ...conta, saude: "nunca_rodou" })).toEqual({ rotulo: "Não testada", tom: "marca" });
  });

  it("conectada: a dica diz se as contas já vêm do Omie", () => {
    expect(situacaoDaConta(conta).dica).toBe("Contas ainda não importadas.");
    expect(situacaoDaConta({ ...conta, importouAsContas: true }).dica).toBe("Contas lidas do Omie a cada 6 horas.");
  });
});
