import { describe, expect, it } from "vitest";
import {
  codigoDeCopiaValido,
  comandosDaCopia,
  custoNoR2,
  frasesDoCusto,
  horaValida,
  motivosDaRetencao,
  nomeDaPasta,
  passosAtrasados,
  pastasQueFaltam,
  pedidoPerdido,
  proximaCopia,
  proximoTeste,
  quandoCurto,
  resumoDaTira,
  situacaoDoBackup,
  situacaoDosPassos,
  tiraDosDias,
  type RodadaResumida,
} from "./regras";

// A regra da tela de backup (09/12/2026, FUN-1296): a frase de situação, a
// tira dos 14 dias, a retenção, os passos à mão e os comandos do notebook.

const em = (iso: string) => new Date(iso);
const AGORA = em("2026-12-09T15:00:00-03:00");
const backup = (iso: string, ok = true, motivo: string | null = null): RodadaResumida => ({ tipo: "backup", ok, terminadaEm: em(iso), motivo });
const teste = (iso: string, ok = true, motivo: string | null = null): RodadaResumida => ({ tipo: "teste", ok, terminadaEm: em(iso), motivo });

describe("a frase de situação", () => {
  it("sem relatório nenhum: neutra, com o caminho do backup manual", () => {
    const s = situacaoDoBackup({ agora: AGORA, rodadas: [], passosAtrasados: 0 });
    expect(s.tom).toBe("neutro");
    expect(s.titulo).toContain("Nenhum relatório");
  });

  it("tudo em dia: a cópia de hoje e o teste que passou", () => {
    const s = situacaoDoBackup({ agora: AGORA, rodadas: [backup("2026-12-09T03:26:00-03:00"), teste("2026-12-01T03:41:00-03:00")], passosAtrasados: 0 });
    expect(s).toEqual({ tom: "sucesso", titulo: "Tudo em dia.", frase: "A cópia de hoje terminou às 03:26 e o teste de restauração de 01/12 passou." });
  });

  it("a última cópia falhou: perigo, com o motivo e a última boa", () => {
    const s = situacaoDoBackup({
      agora: AGORA,
      rodadas: [backup("2026-12-08T03:26:00-03:00"), backup("2026-12-09T03:20:00-03:00", false, "não conectou no MySQL"), teste("2026-12-01T03:41:00-03:00")],
      passosAtrasados: 0,
    });
    expect(s.tom).toBe("perigo");
    expect(s.titulo).toBe("A cópia de 09/12, 03:20 falhou.");
    expect(s.frase).toBe("Motivo: não conectou no MySQL. A última cópia boa é de 08/12, 03:26.");
  });

  it(`sem cópia boa há mais de 26 horas: o serviço pode ter parado`, () => {
    const s = situacaoDoBackup({ agora: AGORA, rodadas: [backup("2026-12-08T03:26:00-03:00"), teste("2026-12-01T03:41:00-03:00")], passosAtrasados: 0 });
    expect(s.tom).toBe("perigo");
    expect(s.titulo).toBe("Sem cópia nova há 35 horas.");
    expect(s.frase).toContain("Healthchecks");
  });

  it("até 26 horas ainda está em dia (a cópia de ontem, antes das 03:15 de hoje)", () => {
    const manha = em("2026-12-09T02:00:00-03:00");
    const s = situacaoDoBackup({ agora: manha, rodadas: [backup("2026-12-08T03:26:00-03:00"), teste("2026-12-01T03:41:00-03:00")], passosAtrasados: 0 });
    expect(s.tom).toBe("sucesso");
    expect(s.frase).toContain("A última cópia terminou em 08/12, 03:26");
  });

  it("o teste falhou: perigo, mesmo com a cópia em dia", () => {
    const s = situacaoDoBackup({ agora: AGORA, rodadas: [backup("2026-12-09T03:26:00-03:00"), teste("2026-12-01T03:41:00-03:00", false, "contagens não bateram")], passosAtrasados: 0 });
    expect(s.tom).toBe("perigo");
    expect(s.titulo).toBe("O teste de restauração de 01/12 falhou.");
  });

  it("sem teste bom nos últimos 35 dias: atenção", () => {
    const s = situacaoDoBackup({ agora: AGORA, rodadas: [backup("2026-12-09T03:26:00-03:00"), teste("2026-10-01T03:41:00-03:00")], passosAtrasados: 0 });
    expect(s.tom).toBe("atencao");
    expect(s.titulo).toContain("teste de restauração atrasado");
  });

  it("o automático em dia e passos à mão atrasados: atenção, com a contagem", () => {
    const rodadas = [backup("2026-12-09T03:26:00-03:00"), teste("2026-12-01T03:41:00-03:00")];
    expect(situacaoDoBackup({ agora: AGORA, rodadas, passosAtrasados: 1 }).titulo).toBe("O automático está em dia; um passo à mão está atrasado.");
    expect(situacaoDoBackup({ agora: AGORA, rodadas, passosAtrasados: 3 })).toMatchObject({ tom: "atencao", titulo: "O automático está em dia; 3 passos à mão estão atrasados." });
  });
});

describe("a tira dos 14 dias", () => {
  it("do mais antigo a hoje, por dia de Brasília: certa, falhou, faltou e hoje", () => {
    const rodadas = [
      // 28/11: só falha. 30/11: falha e depois a certa (o dia conta como certo).
      { tipo: "backup", ok: false, terminadaEm: em("2026-11-28T03:20:00-03:00") },
      { tipo: "backup", ok: false, terminadaEm: em("2026-11-30T03:20:00-03:00") },
      { tipo: "backup", ok: true, terminadaEm: em("2026-11-30T10:00:00-03:00") },
      // 02/12 às 23:30 de Brasília é 03/12 em UTC: conta no dia 02.
      { tipo: "backup", ok: true, terminadaEm: em("2026-12-02T23:30:00-03:00") },
      // O teste não conta na tira.
      { tipo: "teste", ok: true, terminadaEm: em("2026-12-05T03:40:00-03:00") },
    ];
    const tira = tiraDosDias(rodadas, AGORA);
    expect(tira).toHaveLength(14);
    expect(tira[0]!.dia).toBe("2026-11-26");
    expect(tira[13]).toEqual({ dia: "2026-12-09", estado: "hoje", rotulo: "09/12: ainda não rodou" });
    const estado = (dia: string) => tira.find((d) => d.dia === dia)?.estado;
    expect(estado("2026-11-28")).toBe("falhou");
    expect(estado("2026-11-30")).toBe("certa");
    expect(estado("2026-12-02")).toBe("certa");
    expect(estado("2026-12-03")).toBe("faltou");
    expect(estado("2026-12-05")).toBe("faltou");
  });

  it("o resumo ao lado: um problema pelo dia, vários pela contagem", () => {
    const noite = (i: number, ok = true) => ({ tipo: "backup", ok, terminadaEm: new Date(em("2026-11-26T03:26:00-03:00").getTime() + i * 86_400_000) });
    const todas = Array.from({ length: 14 }, (_, i) => noite(i));
    expect(resumoDaTira(tiraDosDias(todas, AGORA))).toBe("14 de 14 certas");
    expect(resumoDaTira(tiraDosDias(todas.map((r, i) => (i === 2 ? noite(2, false) : r)), AGORA))).toBe("28/11 falhou");
    expect(resumoDaTira(tiraDosDias([], AGORA))).toBe("13 noites com problema");
  });
});

describe("retenção: por que cada cópia ficou", () => {
  it("a conta do restic forget: a primeira de cada dia, semana ISO e mês, da mais nova para a mais velha", () => {
    const copias = [
      { id: "qua09", tiradaEm: em("2026-12-09T03:15:00-03:00") },
      { id: "ter08", tiradaEm: em("2026-12-08T03:15:00-03:00") },
      { id: "seg07", tiradaEm: em("2026-12-07T03:15:00-03:00") },
      { id: "dom06", tiradaEm: em("2026-12-06T03:15:00-03:00") },
      { id: "ter01", tiradaEm: em("2026-12-01T03:15:00-03:00") },
      { id: "dom29", tiradaEm: em("2026-11-29T03:15:00-03:00") },
    ];
    const m = motivosDaRetencao(copias);
    expect(m.get("qua09")).toEqual(["diaria", "semanal", "mensal"]);
    expect(m.get("ter08")).toEqual(["diaria"]);
    expect(m.get("dom06")).toEqual(["diaria", "semanal"]);
    expect(m.get("ter01")).toEqual(["diaria"]);
    expect(m.get("dom29")).toEqual(["diaria", "semanal", "mensal"]);
  });

  it("respeita a quantidade de cada regra e o dia de Brasília", () => {
    const copias = [
      { id: "a", tiradaEm: em("2026-12-09T01:00:00-03:00") },
      // 23:30 de Brasília do dia 08 (02:30 UTC do dia 09): outro dia.
      { id: "b", tiradaEm: em("2026-12-08T23:30:00-03:00") },
    ];
    expect(motivosDaRetencao(copias, { diarios: 1, semanais: 0, mensais: 0 })).toEqual(new Map([["a", ["diaria"]], ["b", []]]));
    expect(motivosDaRetencao(copias, { diarios: 2, semanais: 0, mensais: 0 }).get("b")).toEqual(["diaria"]);
  });
});

describe("passos à mão", () => {
  it("nunca feito é atrasado; feito dentro do prazo vence depois dos meses do passo", () => {
    const passos = situacaoDosPassos(
      [
        { passo: "snapshot_vps", feitoEm: em("2026-12-01T10:00:00-03:00"), feitoPorNome: "Kauan" },
        { passo: "snapshot_vps", feitoEm: em("2026-10-01T10:00:00-03:00"), feitoPorNome: "Antigo" },
        { passo: "teste_dia_ruim", feitoEm: em("2026-08-01T10:00:00-03:00"), feitoPorNome: "Kauan" },
        { passo: "senha_com_duas_pessoas", feitoEm: em("2026-07-01T10:00:00-03:00"), feitoPorNome: "Kauan" },
      ],
      AGORA,
    );
    const por = (chave: string) => passos.find((p) => p.chave === chave)!;
    expect(por("snapshot_vps")).toMatchObject({ atrasado: false, quem: "Kauan" });
    expect(por("snapshot_vps").venceEm?.toISOString()).toBe(em("2027-01-01T10:00:00-03:00").toISOString());
    expect(por("copia_cifrada_fora")).toMatchObject({ atrasado: true, ultimaVez: null, venceEm: null });
    // 01/08 + 3 meses = 01/11, antes de 09/12.
    expect(por("teste_dia_ruim").atrasado).toBe(true);
    // 01/07 + 6 meses = 01/01/2027.
    expect(por("senha_com_duas_pessoas").atrasado).toBe(false);
    expect(passosAtrasados(passos)).toBe(2);
  });
});

describe("datas da faixa", () => {
  it("a próxima cópia: hoje se a hora não passou, senão amanhã", () => {
    expect(proximaCopia(em("2026-12-09T02:00:00-03:00"), "03:15").toISOString()).toBe(em("2026-12-09T03:15:00-03:00").toISOString());
    expect(proximaCopia(AGORA, "03:15").toISOString()).toBe(em("2026-12-10T03:15:00-03:00").toISOString());
    expect(proximaCopia(AGORA, "25:99").toISOString()).toBe(em("2026-12-10T03:15:00-03:00").toISOString());
  });

  it("o próximo teste: no dia do mês, ou no mês seguinte (virando o ano)", () => {
    expect(proximoTeste(AGORA, 1).toISOString()).toBe(em("2027-01-01T03:15:00-03:00").toISOString());
    expect(proximoTeste(AGORA, 15).toISOString()).toBe(em("2026-12-15T03:15:00-03:00").toISOString());
  });

  it("hora HH:MM conferida sem expressão regular", () => {
    expect(horaValida("03:15")).toBe(true);
    for (const h of ["3:15", "24:00", "03:60", "0a:15", "03-15", ""]) expect(horaValida(h), h).toBe(false);
  });

  it("quando curto: hoje, ontem, amanhã ou o dia", () => {
    expect(quandoCurto(em("2026-12-09T03:26:00-03:00"), AGORA)).toBe("Hoje, 03:26");
    expect(quandoCurto(em("2026-12-08T03:26:00-03:00"), AGORA)).toBe("Ontem, 03:26");
    expect(quandoCurto(em("2026-12-10T03:15:00-03:00"), AGORA)).toBe("Amanhã, 03:15");
    expect(quandoCurto(em("2026-12-01T03:26:00-03:00"), AGORA)).toBe("01/12, 03:26");
    expect(quandoCurto(em("2025-12-01T03:26:00-03:00"), AGORA)).toBe("01/12/2025, 03:26");
  });
});

describe("pastas, custo, pedidos e comandos", () => {
  it("as seis pastas esperadas, a que falta pelo nome do fim do caminho", () => {
    expect(nomeDaPasta("/volumes/manual-covers/")).toBe("manual-covers");
    expect(pastasQueFaltam(["/volumes/storage", "/volumes/avatars", "/volumes/companies", "/volumes/workspaces", "/volumes/manual-covers"])).toEqual(["documents"]);
    expect(pastasQueFaltam([])).toHaveLength(6);
  });

  it("o R2: até 10 GB é grátis, depois US$ 0,015 por GB ao mês", () => {
    expect(custoNoR2(4.6 * 1024 ** 3)).toBe(0);
    expect(frasesDoCusto(4.6 * 1024 ** 3)).toBe("US$ 0,00/mês (até 10 GB é grátis)");
    expect(custoNoR2(30 * 1024 ** 3)).toBeCloseTo(0.3);
    expect(frasesDoCusto(30 * 1024 ** 3)).toBe("US$ 0,30/mês, estimado");
  });

  it("pedido em andamento além de 3 horas é perdido", () => {
    expect(pedidoPerdido({ situacao: "EM_ANDAMENTO", pegoEm: em("2026-12-09T11:00:00-03:00") }, AGORA)).toBe(true);
    expect(pedidoPerdido({ situacao: "EM_ANDAMENTO", pegoEm: em("2026-12-09T13:00:00-03:00") }, AGORA)).toBe(false);
    expect(pedidoPerdido({ situacao: "PENDENTE", pegoEm: null }, AGORA)).toBe(false);
  });

  it("os comandos do notebook levam o código da cópia, e só código hexadecimal entra", () => {
    const cmds = comandosDaCopia({ banco: "4f2a91c3", pastas: "c3d9f710" });
    expect(cmds).toHaveLength(3);
    expect(cmds[1]!.codigo).toContain("restic dump 4f2a91c3 connect41.sql > /out/connect41_4f2a91c3.sql");
    expect(cmds[1]!.codigo).toContain(`-v "${"$"}{PWD}:/out"`);
    expect(cmds[2]!.codigo).toContain("restic restore c3d9f710 --target /out/arquivos_c3d9f710");
    expect(comandosDaCopia({ banco: "abc; rm -rf /", pastas: null })).toHaveLength(1);
    expect(codigoDeCopiaValido("4F2A91C3")).toBe(false);
    expect(codigoDeCopiaValido("4f2a91c")).toBe(false);
  });
});
