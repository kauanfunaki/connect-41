import { describe, expect, it } from "vitest";
import {
  casarEmpresa,
  cnpjLimpo,
  formatarIE,
  ieDoPr,
  lerLinha,
  mesLegivel,
  motivoParaRecusar,
  motivoPelaCarteira,
  situacaoDoCodigo,
  tentativaDaVez,
  type Achados,
  type LinhaDoArquivo,
  type RodadaAnterior,
} from "./regras";
import { parteDaEmpresa, textoDaLeitura, type LeituraGravada } from "./tela";

const CNPJ = "11222333000181";
const OUTRO = "11444777000161";
const linha = (ie: string, extra: Partial<LinhaDoArquivo> = {}): LinhaDoArquivo => ({ ie, cnpj: CNPJ, mes: "202001", codigo: "11011000", situacao: "ATIVA", ...extra });
const achados = (linhas: LinhaDoArquivo[]): Achados => ({
  porIE: new Map(linhas.map((l) => [l.ie, l])),
  porCnpj: new Map([...new Set(linhas.map((l) => l.cnpj))].map((c) => [c, linhas.filter((l) => l.cnpj === c)])),
});

describe("a linha do arquivo", () => {
  it("lê os seis campos, com o mês vazio e o CNPJ com letras", () => {
    expect(lerLinha("0123456789;11222333000181;202001;11011000;80000;4711302", "ativos")).toEqual(linha("0123456789"));
    expect(lerLinha("0123456789;11222333000181;;91011000;80000;4711302", "cancelados")).toMatchObject({ mes: null, situacao: "CANCELADA" });
    expect(lerLinha("0123456789;12ABC34501DE35;202607;11011000;80000;4711302", "ativos")?.cnpj).toBe("12ABC34501DE35");
  });

  it("recusa o que foge do formato e o código no arquivo errado", () => {
    for (const ruim of [
      "123456789;11222333000181;202001;11011000;80000;4711302",
      "0123456789;11222333000181;202001;11011000;80000",
      "0123456789;11222333000181;202001;11011000;80000;4711302;x",
      "0123456789;11222333000181;2020;11011000;80000;4711302",
      "<html>",
      "0123456789;11222333000181;202001;91011000;80000;4711302",
      "0123456789;11222333000181;202001;51011000;80000;4711302",
    ]) {
      expect(lerLinha(ruim, "ativos")).toBeNull();
    }
    expect(lerLinha("0123456789;11222333000181;202001;11011000;80000;4711302", "cancelados")).toBeNull();
  });

  it("o primeiro dígito é a situação em todos os prefixos da tabela da Receita", () => {
    // Os 36 prefixos de dois dígitos dos 4.169 códigos da tabela publicada (16/12/2026).
    const tabela = { ATIVA: "1", PARALISADA: "7", BAIXADA: "8", CANCELADA: "9" } as const;
    for (const [situacao, d] of Object.entries(tabela)) {
      for (let regime = 1; regime <= 9; regime++) expect(situacaoDoCodigo(`${d}${regime}011000`)).toBe(situacao);
    }
    expect(situacaoDoCodigo("01011000")).toBeNull();
  });

  it("mês legível só quando o mês existe", () => {
    expect(mesLegivel("202308")).toBe("08/2023");
    expect(mesLegivel("202313")).toBeNull();
    expect(mesLegivel(null)).toBeNull();
  });
});

describe("o cadastro", () => {
  it("a inscrição vira dez dígitos, com os zeros à esquerda", () => {
    expect(ieDoPr("90123456-78")).toBe("9012345678");
    expect(ieDoPr("990000743")).toBe("0990000743");
    expect(ieDoPr("ISENTO")).toBeNull();
    expect(ieDoPr("123.456.789.110")).toBeNull();
    expect(ieDoPr("0")).toBeNull();
    expect(formatarIE("9012345678")).toBe("90123456-78");
  });

  it("o CNPJ perde a pontuação e guarda as letras", () => {
    expect(cnpjLimpo("11.222.333/0001-81")).toBe(CNPJ);
    expect(cnpjLimpo("12.abc.345/01de-35")).toBe("12ABC34501DE35");
    expect(cnpjLimpo("123")).toBeNull();
  });
});

describe("casar a empresa", () => {
  it("a inscrição do mesmo CNPJ traz a situação", () => {
    expect(casarEmpresa({ stateRegistration: "901234567-8", cnpj: CNPJ }, achados([linha("9012345678")]))).toMatchObject({ resultado: "ENCONTRADA", situacao: "ATIVA", sugestao: null });
  });

  it("a inscrição de outro CNPJ não muda a situação e pede conferência", () => {
    const r = casarEmpresa({ stateRegistration: "9012345678", cnpj: OUTRO }, achados([linha("9012345678")]));
    expect(r).toMatchObject({ resultado: "OUTRO_CNPJ", situacao: null });
  });

  it("fora dos dois arquivos é não encontrada, e não irregular", () => {
    expect(casarEmpresa({ stateRegistration: "9012345678", cnpj: CNPJ }, achados([]))).toMatchObject({ resultado: "AUSENTE", situacao: "AUSENTE" });
  });

  it("sem inscrição: sugere a ativa do CNPJ, e nada quando não há ou há duas", () => {
    expect(casarEmpresa({ stateRegistration: null, cnpj: CNPJ }, achados([linha("9012345678")]))).toMatchObject({ resultado: "SEM_INSCRICAO", situacao: null, sugestao: "9012345678" });
    expect(casarEmpresa({ stateRegistration: "ISENTO", cnpj: CNPJ }, achados([]))).toBeNull();
    expect(casarEmpresa({ stateRegistration: null, cnpj: CNPJ }, achados([linha("9012345678"), linha("9012345679")]))).toBeNull();
    expect(casarEmpresa({ stateRegistration: null, cnpj: CNPJ }, achados([linha("9012345678", { situacao: "CANCELADA" })]))).toBeNull();
  });

  it("a cancelada com outra ativa no CNPJ leva a sugestão", () => {
    const a = achados([linha("9012345678", { situacao: "CANCELADA", codigo: "91011000" }), linha("9099999999")]);
    expect(casarEmpresa({ stateRegistration: "9012345678", cnpj: CNPJ }, a)).toMatchObject({ situacao: "CANCELADA", sugestao: "9099999999" });
  });

  it("número fora do padrão e cadastro sem CNPJ pedem conferência", () => {
    expect(casarEmpresa({ stateRegistration: "123.456.789.110", cnpj: CNPJ }, achados([]))?.resultado).toBe("FORA_DO_PADRAO");
    expect(casarEmpresa({ stateRegistration: "9012345678", cnpj: null }, achados([linha("9012345678")]))?.resultado).toBe("SEM_CNPJ");
  });

  it("a inscrição repetida no arquivo não decide nada", () => {
    expect(casarEmpresa({ stateRegistration: "9012345678", cnpj: CNPJ }, { porIE: new Map([["9012345678", "CONFLITO"]]), porCnpj: new Map() })).toBeNull();
  });
});

describe("as travas", () => {
  const agora = new Date("2026-12-17T10:00:00Z");
  const hoje = new Date("2026-12-17T08:00:00Z");
  const contagem = (ativos = 484_518, cancelados = 118_757, extra: { estranhas?: number; de?: Date } = {}) => ({
    ativos: { linhas: ativos, estranhas: extra.estranhas ?? 0, arquivoDe: extra.de ?? hoje },
    cancelados: { linhas: cancelados, estranhas: 0, arquivoDe: hoje },
  });
  const ontem: RodadaAnterior = { linhasAtivos: 484_400, linhasCancelados: 118_700, arquivoDe: new Date("2026-12-16T08:00:00Z"), em: new Date("2026-12-16T10:00:00Z") };

  it("o arquivo normal passa, com ou sem a rodada de ontem", () => {
    expect(motivoParaRecusar(contagem(), null, agora)).toBeNull();
    expect(motivoParaRecusar(contagem(), ontem, agora)).toBeNull();
  });

  it("recusa arquivo curto, fora do formato, antigo ou com data no futuro", () => {
    expect(motivoParaRecusar(contagem(1000), null, agora)).toContain("menos do que o mínimo");
    expect(motivoParaRecusar(contagem(undefined, undefined, { estranhas: 21 }), null, agora)).toContain("fora do formato");
    expect(motivoParaRecusar(contagem(undefined, undefined, { de: new Date("2026-12-10T08:00:00Z") }), ontem, agora)).toContain("mais antigo");
    expect(motivoParaRecusar(contagem(undefined, undefined, { de: new Date("2027-01-10T08:00:00Z") }), null, agora)).toContain("futuro");
  });

  it("recusa a mudança brusca, e a folga cresce com os dias parados", () => {
    expect(motivoParaRecusar(contagem(440_000), ontem, agora)).toContain("mudança grande demais");
    expect(motivoParaRecusar(contagem(484_518, 150_000), ontem, agora)).toContain("cancelados");
    expect(motivoParaRecusar(contagem(440_000), { ...ontem, em: new Date("2026-10-01T10:00:00Z") }, agora)).toBeNull();
  });

  it("clientes demais saindo de ativa de uma vez param a rodada", () => {
    expect(motivoPelaCarteira({ comInscricao: 300, achadas: 290, ativasAntes: 280, saindoDeAtiva: 28 })).toBeNull();
    expect(motivoPelaCarteira({ comInscricao: 300, achadas: 290, ativasAntes: 280, saindoDeAtiva: 29 })).toContain("29 empresas");
    expect(motivoPelaCarteira({ comInscricao: 30, achadas: 30, ativasAntes: 30, saindoDeAtiva: 10 })).toBeNull();
    expect(motivoPelaCarteira({ comInscricao: 300, achadas: 20, ativasAntes: 0, saindoDeAtiva: 0 })).toContain("Só 20");
  });
});

describe("a hora da rotina", () => {
  const agora = new Date("2026-12-17T15:00:00Z");
  const ha = (minutos: number, status = "FALHOU", automatica = true) => ({ status, automatica, createdAt: new Date(agora.getTime() - minutos * 60_000) });

  it("uma rodada boa por dia, a partir das 7h, até três tentativas espaçadas", () => {
    expect(tentativaDaVez([], 6, agora)).toBeNull();
    expect(tentativaDaVez([], 7, agora)).toBe(1);
    expect(tentativaDaVez([ha(60)], 12, agora)).toBeNull();
    expect(tentativaDaVez([ha(121)], 12, agora)).toBe(2);
    expect(tentativaDaVez([ha(500), ha(300), ha(130)], 12, agora)).toBeNull();
  });

  it("a feita à mão vale pelo dia, a que anda segura, e a que morreu no meio não", () => {
    expect(tentativaDaVez([ha(200, "CONCLUIDA", false)], 12, agora)).toBeNull();
    expect(tentativaDaVez([ha(5, "RODANDO")], 12, agora)).toBeNull();
    expect(tentativaDaVez([ha(130, "RODANDO")], 12, agora)).toBe(2);
  });
});

describe("o que a tela diz", () => {
  const leitura = (extra: Partial<LeituraGravada>): LeituraGravada => ({ inscricao: "9012345678", resultado: "ENCONTRADA", mes: "202308", sugestao: null, arquivoDe: new Date(), lidaEm: new Date(), ...extra });

  it("cada resultado numa parte só, e o cadastro mudado espera a próxima", () => {
    expect(parteDaEmpresa(leitura({}), "ATIVA", "90123456-78")).toBe("ativas");
    expect(parteDaEmpresa(leitura({}), "PARALISADA", "90123456-78")).toBe("irregulares");
    expect(parteDaEmpresa(leitura({ resultado: "AUSENTE" }), "AUSENTE", "9012345678")).toBe("ausentes");
    expect(parteDaEmpresa(leitura({ resultado: "OUTRO_CNPJ" }), "ATIVA", "9012345678")).toBe("conferir");
    expect(parteDaEmpresa(leitura({ resultado: "SEM_INSCRICAO", inscricao: null }), null, "ISENTO")).toBe("sem_inscricao");
    expect(parteDaEmpresa(leitura({}), "ATIVA", "9099999999")).toBeNull();
    expect(parteDaEmpresa(null, "ATIVA", "9012345678")).toBeNull();
  });

  it("a frase leva o mês e a sugestão, e a ausente não é chamada de irregular", () => {
    expect(textoDaLeitura(leitura({ sugestao: "9099999999" }), "CANCELADA")).toEqual({
      selo: "cancelada",
      tom: "perigo",
      frase: "Mês no arquivo: 08/2023. Há uma inscrição ativa neste CNPJ: 90999999-99.",
    });
    const ausente = textoDaLeitura(leitura({ resultado: "AUSENTE" }), "AUSENTE");
    expect(ausente.frase).toContain("baixa a pedido");
    expect(ausente.frase).not.toContain("irregular");
  });
});
