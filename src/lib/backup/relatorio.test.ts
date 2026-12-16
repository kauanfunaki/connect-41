import { describe, expect, it } from "vitest";
import {
  TAMANHO_MAXIMO_DO_RELATORIO,
  chaveBemFormada,
  chaveDoCabecalho,
  ehRotaDoServicoDeBackup,
  lerCorpoComLimite,
  lerRelatorio,
  pistaDaChave,
  textoLimpo,
} from "./relatorio";

// O relatório do serviço de backup e a chave dele (09/12/2026, FUN-1296).

// A chave montada na hora: valor literal de chave em teste barra o PR no GitGuardian.
const senha = `bkp_${"ab".repeat(32)}`;
const hex64 = (c: string) => c.repeat(64);

/** Um relatório como o backup.sh manda, com a saída do restic embutida. */
function relatorioDoBackup(extra: Record<string, unknown> = {}) {
  return {
    versao: 1,
    tipo: "backup",
    rodada: "20261209T061502Z",
    inicio: 1765260902,
    fim: 1765261562,
    ok: true,
    motivo: null,
    pedido: null,
    manifesto: { rodada: "20261209T061502Z", versao: "9.7.0", ultima_migration: "20261208060000_x", contagens: { companies: 412, users: 96 } },
    resumos: {
      mysql: { message_type: "summary", data_added: 60, data_added_packed: 46, total_bytes_processed: 1_380_000_000, snapshot_id: hex64("a") },
      volumes: { message_type: "summary", data_added_packed: 4, total_bytes_processed: 3_120_000_000 },
    },
    volumes: ["/volumes/storage", "/volumes/documents"],
    snapshots: [
      {
        id: hex64("a"),
        short_id: "aaaaaaaa",
        time: "2026-12-09T03:15:02.123456789-03:00",
        tags: ["mysql", "rodada:20261209T061502Z"],
        paths: ["/connect41.sql"],
        hostname: "connect41",
        summary: { data_added_packed: 46, total_bytes_processed: 1_380_000_000 },
      },
      { id: hex64("b"), time: "2026-12-09T03:21:40-03:00", tags: ["volumes", "rodada:20261209T061502Z"], paths: ["/volumes/storage", "/volumes/documents"] },
    ],
    estatisticas: { total_size: 4_939_212_390, total_uncompressed_size: 9_000_000_000, compression_ratio: 1.8, snapshots_count: 66 },
    configuracao: { hora: "03:15", dia_do_teste: 1, reter: { diarios: 14, semanais: 8, mensais: 12 }, destino: "R2/S3 · connect41-backup/connect41", aviso_externo: true, versao_restic: "0.18.0" },
    ...extra,
  };
}

describe("a chave do serviço", () => {
  it("bkp_ e 64 hexadecimais minúsculos, conferidos sem expressão regular", () => {
    expect(chaveBemFormada(senha)).toBe(true);
    expect(chaveBemFormada(senha.toUpperCase())).toBe(false);
    expect(chaveBemFormada(senha.slice(0, -1))).toBe(false);
    expect(chaveBemFormada(`ops_${"ab".repeat(32)}`)).toBe(false);
    expect(chaveBemFormada(`${senha}0`)).toBe(false);
  });

  it("só pelo cabeçalho Bearer; o resto é recusado", () => {
    expect(chaveDoCabecalho(`Bearer ${senha}`)).toBe(senha);
    expect(chaveDoCabecalho(senha)).toBeNull();
    expect(chaveDoCabecalho(`Basic ${senha}`)).toBeNull();
    expect(chaveDoCabecalho(null)).toBeNull();
    expect(chaveDoCabecalho(`Bearer ${"x".repeat(300)}`)).toBeNull();
  });

  it("a pista mostra o começo e o fim, nunca a chave", () => {
    expect(pistaDaChave(senha)).toBe("bkp_abab…abab");
  });

  it("o proxy só deixa passar os dois POSTs do serviço", () => {
    expect(ehRotaDoServicoDeBackup("POST", "/api/plataforma/backup/relatorio")).toBe(true);
    expect(ehRotaDoServicoDeBackup("POST", "/api/plataforma/backup/pedidos")).toBe(true);
    expect(ehRotaDoServicoDeBackup("GET", "/api/plataforma/backup/pedidos")).toBe(false);
    expect(ehRotaDoServicoDeBackup("POST", "/api/plataforma/backup/pedidos/x")).toBe(false);
    expect(ehRotaDoServicoDeBackup("POST", "/api/plataforma/backup")).toBe(false);
  });
});

describe("a leitura do relatório", () => {
  it("o relatório do backup: rodada, tamanhos, cópias pela etiqueta e o que entrou de novo", () => {
    const r = lerRelatorio(relatorioDoBackup());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const l = r.relatorio;
    expect(l).toMatchObject({ tipo: "backup", rodada: "20261209T061502Z", ok: true, motivo: null, pedidoId: null, tamanhoNoDestino: 4_939_212_390, novoNoDestino: 50 });
    expect(l.iniciadaEm.toISOString()).toBe(new Date(1765260902 * 1000).toISOString());
    expect(l.detalhes.duracaoSeg).toBe(660);
    expect(l.detalhes.volumes).toEqual(["/volumes/storage", "/volumes/documents"]);
    expect(l.copias).toHaveLength(2);
    expect(l.copias![0]).toMatchObject({ codigo: "aaaaaaaa", parte: "mysql", rodada: "20261209T061502Z", tamanho: 1_380_000_000, novo: 46 });
    // Sem short_id, o código é o começo do id; sem resumo, tamanho nulo.
    expect(l.copias![1]).toMatchObject({ codigo: "bbbbbbbb", parte: "volumes", tamanho: null, caminhos: ["/volumes/storage", "/volumes/documents"] });
    // Os campos que o Connect não usa ficam de fora (hostname, compression_ratio…).
    expect(JSON.stringify(l)).not.toContain("hostname");
  });

  it("a falha: o motivo vai limpo e cortado em 500 letras", () => {
    const r = lerRelatorio(relatorioDoBackup({ ok: false, motivo: `não conectou\nno MySQL ${"x".repeat(900)}`, snapshots: null, estatisticas: null }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.relatorio.ok).toBe(false);
    expect(r.relatorio.motivo).toHaveLength(500);
    expect(r.relatorio.motivo!.startsWith("não conectou no MySQL")).toBe(true);
    expect(r.relatorio.copias).toBeNull();
  });

  it("o relatório do teste: as contagens conferidas e o pedido que ele atendeu", () => {
    const pedido = "0b6f3c1e-8d2a-4c6b-9f1e-2a3b4c5d6e7f";
    const r = lerRelatorio({
      versao: 1,
      tipo: "teste",
      rodada: "20261209T130200Z",
      inicio: 1765285320,
      fim: 1765286340,
      ok: true,
      pedido,
      teste: { copia: "20261209T061502Z", snapshot: "aaaaaaaa", tabelas: 312, contagens: { companies: { esperado: 412, obtido: 412 } }, problemas: [] },
    });
    expect(r.ok && r.relatorio).toMatchObject({ tipo: "teste", pedidoId: pedido, detalhes: { teste: { tabelas: 312 } } });
  });

  it.each([
    ["versão desconhecida", { versao: 2 }],
    ["tipo desconhecido", { tipo: "restaurar" }],
    ["rodada com caractere estranho", { rodada: "2026'; DROP" }],
    ["pedido que não é uuid", { pedido: "1" }],
    ["fim antes do início", { inicio: 1765261562, fim: 1765260902 }],
    ["cópia com id que não é hexadecimal", { snapshots: [{ id: hex64("z"), time: "2026-12-09T03:15:02-03:00" }] }],
    ["lista de cópias acima do teto", { snapshots: Array.from({ length: 2001 }, () => ({ id: hex64("a"), time: "2026-12-09T03:15:02-03:00" })) }],
  ])("recusa: %s", (_, extra) => {
    const r = lerRelatorio(relatorioDoBackup(extra));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro.startsWith("Relatório inválido")).toBe(true);
  });

  it("recusa o que não é objeto", () => {
    expect(lerRelatorio(null).ok).toBe(false);
    expect(lerRelatorio([relatorioDoBackup()]).ok).toBe(false);
  });

  it("a cópia do bucket dos Arquivos (MIG-1120): opcional, com os números, desligada (null) ou falha", () => {
    // O serviço antigo não manda o campo: o relatório continua valendo e os detalhes ficam sem ele.
    const antigo = lerRelatorio(relatorioDoBackup());
    if (!antigo.ok) throw new Error(antigo.erro);
    expect("arquivos" in antigo.relatorio.detalhes).toBe(false);

    const ligada = lerRelatorio(relatorioDoBackup({ arquivos: { ok: true, arquivos: 12_345, bytes: 3_400_000_000, apagadosHoje: 4, bucket: "connect41-arquivos-copia" } }));
    if (!ligada.ok) throw new Error(ligada.erro);
    expect(ligada.relatorio.detalhes.arquivos).toEqual({ ok: true, arquivos: 12_345, bytes: 3_400_000_000, apagadosHoje: 4, bucket: "connect41-arquivos-copia" });

    const desligada = lerRelatorio(relatorioDoBackup({ arquivos: null }));
    if (!desligada.ok) throw new Error(desligada.erro);
    expect(desligada.relatorio.detalhes.arquivos).toBeNull();

    // Na falha, o motivo vem no da rodada; os números do rclone, null.
    const falhou = lerRelatorio(relatorioDoBackup({ ok: false, motivo: "cópia dos Arquivos: o rclone sync parou", arquivos: { ok: false, arquivos: null, bytes: null, apagadosHoje: null, bucket: "connect41-arquivos-copia" } }));
    if (!falhou.ok) throw new Error(falhou.erro);
    expect(falhou.relatorio.motivo).toBe("cópia dos Arquivos: o rclone sync parou");
    expect(falhou.relatorio.detalhes.arquivos).toEqual({ ok: false, arquivos: null, bytes: null, apagadosHoje: null, bucket: "connect41-arquivos-copia" });

    // A rodada parou antes da cópia: ok null.
    const naoRodou = lerRelatorio(relatorioDoBackup({ ok: false, arquivos: { ok: null, bucket: "connect41-arquivos-copia" } }));
    if (!naoRodou.ok) throw new Error(naoRodou.erro);
    expect(naoRodou.relatorio.detalhes.arquivos?.ok).toBeNull();

    expect(lerRelatorio(relatorioDoBackup({ arquivos: { ok: true, arquivos: -1 } })).ok).toBe(false);
    expect(lerRelatorio(relatorioDoBackup({ arquivos: { ok: "sim" } })).ok).toBe(false);
  });

  it("a última cópia do bucket do SPED, como o copiar-sped.sh manda: com a hora, o motivo, desligada e sem o campo", () => {
    const lido = (sped?: unknown) => {
      const r = lerRelatorio(relatorioDoBackup(sped === undefined ? {} : { sped }));
      if (!r.ok) throw new Error(r.erro);
      return r.relatorio.detalhes;
    };
    expect(lido(JSON.parse('{"ok":true,"arquivos":3,"bytes":600000,"apagadosHoje":0,"bucket":"sped-xml-vault-copia","em":1797428357,"motivo":null}')).sped).toEqual({
      ok: true,
      arquivos: 3,
      bytes: 600_000,
      apagadosHoje: 0,
      bucket: "sped-xml-vault-copia",
      em: new Date(1_797_428_357_000).toISOString(),
      motivo: null,
    });
    expect(lido({ ok: false, bucket: "sped-xml-vault-copia", em: 1_797_428_357, motivo: "cópia do SPED: não consegui listar o bucket sped-xml-vault " }).sped).toMatchObject({ ok: false, motivo: "cópia do SPED: não consegui listar o bucket sped-xml-vault" });
    expect(lido({ ok: null, arquivos: null, bytes: null, apagadosHoje: null, bucket: "sped-xml-vault-copia" }).sped).toMatchObject({ ok: null, em: null, motivo: null });
    expect(lido(null).sped).toBeNull();
    expect("sped" in lido()).toBe(false);
    expect(lerRelatorio(relatorioDoBackup({ sped: { ok: true, em: "ontem" } })).ok).toBe(false);
  });

  it("texto limpo: sem controle, cortado com reticências", () => {
    expect(textoLimpo("a\tb\u0000c", 10)).toBe("a b c");
    expect(textoLimpo("abcdef", 4)).toBe("abc…");
  });
});

describe("o corpo com limite", () => {
  const pedido = (corpo: BodyInit | null, cabecalhos: Record<string, string> = {}) => new Request("http://x/api", { method: "POST", body: corpo, headers: cabecalhos });

  it("lê até o limite", async () => {
    expect(await lerCorpoComLimite(pedido('{"a":"é"}'), 100)).toEqual({ ok: true, texto: '{"a":"é"}' });
  });

  it("passou do limite pelo que chega, mesmo sem Content-Length", async () => {
    const grande = new ReadableStream({
      start(c) {
        c.enqueue(new Uint8Array(TAMANHO_MAXIMO_DO_RELATORIO));
        c.enqueue(new Uint8Array(10));
        c.close();
      },
    });
    const r = new Request("http://x/api", { method: "POST", body: grande, duplex: "half" } as RequestInit);
    expect(await lerCorpoComLimite(r, TAMANHO_MAXIMO_DO_RELATORIO)).toEqual({ ok: false, motivo: "grande" });
  });

  it("recusa pelo Content-Length declarado, antes de ler", async () => {
    expect(await lerCorpoComLimite(pedido("{}", { "content-length": String(TAMANHO_MAXIMO_DO_RELATORIO + 1) }), TAMANHO_MAXIMO_DO_RELATORIO)).toEqual({ ok: false, motivo: "grande" });
  });

  it("corpo vazio", async () => {
    expect(await lerCorpoComLimite(pedido(null), 100)).toEqual({ ok: false, motivo: "vazio" });
  });
});
