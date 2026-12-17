import { describe, expect, it } from "vitest";
import {
  chaveDaNfe,
  chaveDaNota,
  escopoDaRegra,
  esperaDaTentativa,
  faltasDaNfe,
  faltasDaNota,
  lerLote,
  limparParaNome,
  montarNome,
  montarNomeDaNfe,
  motivoDasFaltas,
  nomeComPrefixo,
  nomeDaPastaDoPrestador,
  podeConfigurarRegra,
  podeTentarDeNovo,
  regraDoCaminho,
  resumoDoLote,
  seloNoArquivo,
  setorPadraoDoCartao,
  setoresDoCaminho,
  tituloDoCartao,
  validarRegra,
} from "./regras";
import { DEFINICAO_DO_TIPO, GRUPOS_DE_REGRA, OPCOES_PADRAO, PADROES_DE_NOME, PADROES_NO_LOTE, TIPOS_DE_REGRA, arquivoEntraNaRegra, lerOpcoes, padraoInicial } from "./tipos";
import type { NfeLida } from "./nfe";
import type { NfseLida } from "./nfse";

const nota = (m: Partial<NfseLida> = {}): NfseLida => ({
  numero: "988",
  prestador: { nome: "EMPRESA PRESTADORA EXEMPLO LTDA", documento: "11222333000181" },
  tomador: { nome: "Cliente Tomador S/A", documento: null },
  cidade: "PINHAIS",
  valor: "2.275,00",
  valorBruto: null,
  cancelada: false,
  ...m,
});

const nfe = (m: Partial<NfeLida> = {}): NfeLida => ({
  chave: "41261211222333000181550010000012341123456780",
  numero: "1234",
  emitente: { nome: null, documento: "11222333000181" },
  destinatario: { nome: "Cliente Exemplo S/A", documento: "44555666000101" },
  valor: "2.275,00",
  cancelada: false,
  ...m,
});

const pasta = (id: string, setores: string[] = [], companyId: string | null = "emp") => ({ id, setores, companyId });

describe("o nome pelo padrão", () => {
  it("NFS - número CIDADE - valor", () => {
    expect(montarNome("nfs-cidade-valor", nota())).toBe("NFS - 988 PINHAIS - 2.275,00.pdf");
    expect(montarNome("nfs-cidade-valor", nota({ cancelada: true }))).toBe("NFS - 988 PINHAIS - 2.275,00 CANCELADA.pdf");
  });

  it("NFSE - número - TOMADOR, sem caractere proibido", () => {
    expect(montarNome("nfse-tomador", nota())).toBe("NFSE - 988 - CLIENTE TOMADOR SA.pdf");
  });

  it("falta campo: sem nome", () => {
    expect(montarNome("nfs-cidade-valor", nota({ valor: null }))).toBeNull();
    expect(montarNome("nfse-tomador", nota({ tomador: { nome: null, documento: null } }))).toBeNull();
    expect(montarNome("desconhecido", nota())).toBeNull();
  });

  it("cabe nos 160 caracteres, cortando o tomador e nunca o número", () => {
    const nome = montarNome("nfse-tomador", nota({ tomador: { nome: "X".repeat(400), documento: null }, cancelada: true }))!;
    expect(nome.length).toBeLessThanOrEqual(160);
    expect(nome.startsWith("NFSE - 988 - X")).toBe(true);
    expect(nome.endsWith(" CANCELADA.pdf")).toBe(true);
  });

  it("os exemplos da tela batem com o padrão", () => {
    expect(PADROES_NO_LOTE.map((p) => p.codigo)).toEqual(["nfs-cidade-valor", "nfse-tomador", "nfse-cnpj-valor", "nfe-destinatario", "nfe-destinatario-valor"]);
    expect(new Set(PADROES_DE_NOME.map((p) => p.codigo)).size).toBe(PADROES_DE_NOME.length);
    for (const t of TIPOS_DE_REGRA) expect(PADROES_DE_NOME.find((p) => p.codigo === padraoInicial(t))?.tipo).toBe(t);
  });

  it("limpa para nome e para pasta", () => {
    expect(limparParaNome(" a/b:c*d. ")).toBe("ABCD");
    expect(nomeDaPastaDoPrestador("Empresa: Exemplo.")).toBe("Empresa Exemplo");
    expect(nomeDaPastaDoPrestador("///")).toBe("Prestador");
  });
});

describe("a NF-e de saída", () => {
  it("NF número - DESTINATÁRIO, com o valor no segundo padrão e a extensão do arquivo", () => {
    expect(montarNomeDaNfe("nfe-destinatario", nfe(), ".pdf")).toBe("NF 1234 - CLIENTE EXEMPLO SA.pdf");
    expect(montarNomeDaNfe("nfe-destinatario", nfe({ cancelada: true }), ".xml")).toBe("NF 1234 - CLIENTE EXEMPLO SA CANCELADA.xml");
    expect(montarNomeDaNfe("nfe-destinatario-valor", nfe(), ".pdf")).toBe("NF 1234 - CLIENTE EXEMPLO SA - 2.275,00.pdf");
  });

  it("corta o destinatário, nunca o número nem o valor", () => {
    const nome = montarNomeDaNfe("nfe-destinatario-valor", nfe({ destinatario: { nome: "X".repeat(400), documento: null } }), ".pdf")!;
    expect(nome).toHaveLength(160);
    expect(nome.endsWith(" - 2.275,00.pdf")).toBe(true);
  });

  it("sem campo não há nome, e a frase diz o que faltou", () => {
    const semNada = nfe({ chave: null, numero: null, destinatario: { nome: null, documento: null }, valor: null });
    expect(montarNomeDaNfe("nfe-destinatario", semNada, ".pdf")).toBeNull();
    expect(montarNomeDaNfe("nfs-cidade-valor", nfe(), ".pdf")).toBeNull();
    expect(faltasDaNfe("nfe-destinatario", semNada)).toEqual(["chave de acesso", "destinatário"]);
    expect(faltasDaNfe("nfe-destinatario-valor", nfe({ valor: null }))).toEqual(["valor"]);
    expect(motivoDasFaltas(["destinatário"], "XML")).toBe("Não achei no XML: destinatário.");
  });

  it("o XML e o PDF da mesma nota não são duplicados um do outro", () => {
    expect(chaveDaNfe("9".repeat(44), "xml")).not.toBe(chaveDaNfe("9".repeat(44), "pdf"));
    expect(chaveDaNfe("9".repeat(44), "xml")!.length).toBeLessThanOrEqual(80);
    expect(chaveDaNfe(null, "pdf")).toBeNull();
  });

  it("entram o XML e o PDF", () => {
    expect(arquivoEntraNaRegra("nfe", "nota.XML", "application/octet-stream")).toBe(true);
    expect(arquivoEntraNaRegra("nfe", "nota.pdf", "application/pdf")).toBe(true);
    expect(arquivoEntraNaRegra("nfe", "nota.zip", "application/zip")).toBe(false);
  });
});

describe("o que falta na leitura", () => {
  it("cada padrão pede os seus campos; o CNPJ só quando a regra move", () => {
    expect(faltasDaNota("nfs-cidade-valor", nota({ cidade: null, valor: null }), false)).toEqual(["cidade", "valor"]);
    expect(faltasDaNota("nfse-tomador", nota({ cidade: null }), false)).toEqual([]);
    expect(faltasDaNota("nfs-cidade-valor", nota({ prestador: { nome: null, documento: null } }), true)).toEqual(["CNPJ do prestador"]);
  });

  it("a frase do motivo", () => {
    expect(motivoDasFaltas(["número"])).toBe("Não achei no PDF: número.");
    expect(motivoDasFaltas(["número", "cidade", "valor"])).toBe("Não achei no PDF: número, cidade e valor.");
    expect(motivoDasFaltas([])).toBe("");
  });
});

describe("a regra que vale para a pasta", () => {
  const regras = [
    { id: "r1", folderId: "a", incluirSubpastas: true },
    { id: "r2", folderId: "c", incluirSubpastas: false },
  ];
  it("a da própria pasta, senão a de cima que vale para as subpastas", () => {
    expect(regraDoCaminho(regras, ["a"])?.id).toBe("r1");
    expect(regraDoCaminho(regras, ["a", "b"])?.id).toBe("r1");
    expect(regraDoCaminho(regras, ["a", "c"])?.id).toBe("r2");
    // A de cima mais perto manda: "c" não vale para as subpastas, e a de "a" não passa por cima dela.
    expect(regraDoCaminho(regras, ["a", "c", "d"])).toBeNull();
    expect(regraDoCaminho(regras, ["x"])).toBeNull();
    expect(regraDoCaminho(regras, [])).toBeNull();
  });

  it("cada tipo pega os formatos que lê", () => {
    expect(arquivoEntraNaRegra("nfs", "nota.PDF", "application/octet-stream")).toBe(true);
    expect(arquivoEntraNaRegra("nfs", "x", "application/pdf")).toBe(true);
    expect(arquivoEntraNaRegra("nfs", "nota.xml", "text/xml")).toBe(true);
    expect(arquivoEntraNaRegra("nfs", "nota.zip", "application/zip")).toBe(false);
    expect(arquivoEntraNaRegra("dominio-txt", "lancamentos.XLS", "application/octet-stream")).toBe(true);
    expect(arquivoEntraNaRegra("folha", "folha.xlsx", "x")).toBe(false);
    expect(arquivoEntraNaRegra("tipo-que-saiu", "nota.pdf", "application/pdf")).toBe(false);
  });
});

describe("quem configura (R1)", () => {
  const base = { subscriptionReadOnly: false };
  it("quem coordena um dos setores da pasta", () => {
    const caminho = [pasta("a", ["bpo"]), pasta("b", ["fiscal"])];
    expect(podeConfigurarRegra({ ...base, role: "SECTOR_ADMIN", sectors: ["bpo"] }, caminho)).toBe(true);
    expect(podeConfigurarRegra({ ...base, role: "SECTOR_ADMIN", sectors: ["dp"] }, caminho)).toBe(false);
    expect(podeConfigurarRegra({ ...base, role: "SECTOR_USER", sectors: ["bpo"] }, caminho)).toBe(false);
    expect(podeConfigurarRegra({ ...base, role: "ADMIN", sectors: [] }, caminho)).toBe(true);
  });

  it("pasta sem setor: quem coordena algum setor; pasta do escritório: a Controladoria", () => {
    expect(podeConfigurarRegra({ ...base, role: "SECTOR_ADMIN", sectors: ["dp"] }, [pasta("a")])).toBe(true);
    expect(podeConfigurarRegra({ ...base, role: "SECTOR_USER", sectors: ["dp"] }, [pasta("a")])).toBe(false);
    const doEscritorio = [pasta("a", [], null)];
    expect(podeConfigurarRegra({ ...base, role: "SECTOR_ADMIN", sectors: ["controladoria"] }, doEscritorio)).toBe(true);
    expect(podeConfigurarRegra({ ...base, role: "SECTOR_ADMIN", sectors: ["fiscal"] }, doEscritorio)).toBe(false);
    // A pasta do escritório que é de um setor é dele, e não da Controladoria.
    const doBpo = [pasta("a", ["bpo"], null), pasta("b", [], null)];
    expect(podeConfigurarRegra({ ...base, role: "SECTOR_ADMIN", sectors: ["bpo"] }, doBpo)).toBe(true);
    expect(podeConfigurarRegra({ ...base, role: "SECTOR_ADMIN", sectors: ["controladoria"] }, doBpo)).toBe(false);
    expect(setorPadraoDoCartao(doBpo, ["dp"])).toBe("bpo");
  });

  it("a Diretoria e a assinatura em leitura não configuram", () => {
    expect(podeConfigurarRegra({ subscriptionReadOnly: false, role: "READONLY", sectors: [] }, [pasta("a")])).toBe(false);
    expect(podeConfigurarRegra({ subscriptionReadOnly: true, role: "ADMIN", sectors: [] }, [pasta("a")])).toBe(false);
    expect(podeConfigurarRegra({ ...base, role: "ADMIN", sectors: [] }, [])).toBe(false);
  });

  it("os setores do caminho, o da pasta mais funda primeiro, e o setor do cartão", () => {
    const caminho = [pasta("a", ["bpo"]), pasta("b", ["fiscal", "bpo"])];
    expect(setoresDoCaminho(caminho)).toEqual(["fiscal", "bpo"]);
    expect(setorPadraoDoCartao(caminho, ["dp"])).toBe("fiscal");
    expect(setorPadraoDoCartao([pasta("a")], ["dp"])).toBe("dp");
    expect(setorPadraoDoCartao([pasta("a", [], null)], ["dp"])).toBe("controladoria");
  });
});

describe("duplicado, fila e lote", () => {
  it("a chave da nota e o escopo", () => {
    expect(chaveDaNota("nfs", "11222333000181", "988")).toBe("nfs:11222333000181:988");
    expect(chaveDaNota("nfs", null, "988")).toBeNull();
    expect(escopoDaRegra("emp")).toBe("c:emp");
    expect(escopoDaRegra(null)).toBe("escritorio");
  });

  it("o lote é um UUID; o resto vira lote sozinho", () => {
    expect(lerLote("1B4E28BA-2FA1-11D2-883F-0016D3CCA427")).toBe("1b4e28ba-2fa1-11d2-883f-0016d3cca427");
    expect(lerLote("x' OR 1=1")).toBeNull();
    expect(lerLote(undefined)).toBeNull();
  });

  it("a espera cresce até 15 minutos", () => {
    expect([1, 2, 3, 9].map(esperaDaTentativa)).toEqual([60_000, 300_000, 900_000, 900_000]);
  });

  it("o resumo do lote", () => {
    expect(resumoDoLote([{ situacao: "FEITO" }, { situacao: "FEITO" }, { situacao: "REVISAO" }])).toBe("3 arquivos: 2 prontos e 1 precisa de revisão.");
    expect(resumoDoLote([{ situacao: "DUPLICADO" }])).toBe("1 arquivo: 1 duplicado.");
    expect(resumoDoLote([{ situacao: "PENDENTE" }, { situacao: "PROCESSANDO" }])).toBe("2 arquivos: 2 na fila.");
  });

  it("o selo e o “Tentar de novo” só no que pede atenção", () => {
    expect(["REVISAO", "DUPLICADO"].every(seloNoArquivo)).toBe(true);
    expect(["FEITO", "PENDENTE", "IGNORADO"].some(seloNoArquivo)).toBe(false);
    expect(podeTentarDeNovo("REVISAO")).toBe(true);
    expect(podeTentarDeNovo("FEITO")).toBe(false);
  });

  it("o título do cartão cabe em 200", () => {
    expect(tituloDoCartao(1, "Notas de serviço", "Empresa")).toBe("1 arquivo precisa de revisão em Notas de serviço — Empresa");
    expect(tituloDoCartao(3, "BPO", null)).toBe("3 arquivos precisam de revisão em BPO");
    expect(tituloDoCartao(2, "x".repeat(300), null)).toHaveLength(200);
  });
});

describe("validarRegra", () => {
  const ok = { tipo: "nfs", padrao: "nfs-cidade-valor", incluirSubpastas: true, moverParaPrestador: true, abrirCartao: true, setorDoCartao: "bpo", ativa: true, opcoes: OPCOES_PADRAO };
  it("aceita a regra completa", () => {
    expect(validarRegra(ok, ["bpo"])).toEqual({ ok: true, regra: ok });
  });
  it("recusa tipo, padrão e setor fora do lugar", () => {
    expect(validarRegra({ ...ok, tipo: "" }, ["bpo"])).toEqual({ ok: false, erro: "Escolha o que a regra faz." });
    // O padrão de um tipo não serve para o outro.
    expect(validarRegra({ ...ok, tipo: "nfe" }, ["bpo"])).toEqual({ ok: false, erro: "Escolha o padrão do nome." });
    expect(validarRegra({ ...ok, tipo: "nfe", padrao: "nfe-destinatario" }, ["bpo"]).ok).toBe(true);
    expect(validarRegra({ ...ok, padrao: "x" }, ["bpo"])).toEqual({ ok: false, erro: "Escolha o padrão do nome." });
    expect(validarRegra({ ...ok, setorDoCartao: null }, ["bpo"])).toEqual({ ok: false, erro: "Escolha o setor do quadro que recebe o cartão." });
    expect(validarRegra({ ...ok, setorDoCartao: "dp" }, ["bpo"])).toEqual({ ok: false, erro: "Esse setor não pode receber o cartão desta pasta." });
  });
  it("sem cartão, o setor é descartado", () => {
    const r = validarRegra({ ...ok, abrirCartao: false, setorDoCartao: "qualquer" }, []);
    expect(r.ok && r.regra.setorDoCartao).toBeNull();
  });

  const validar = (m: Partial<typeof ok>) => validarRegra({ ...ok, ...m }, ["bpo"]);
  it("guarda só os ajustes que valem para o tipo", () => {
    const tudo = { prefixo: "  MATRIZ ", subpasta: "Prontos", tetoIaCentavos: 5_000, lerTudo: false, modeloId: "m1", omieCategoria: "Vendas", omieConta: "Conta", omieProjeto: "" };
    const recebida = validar({ tipo: "nota-recebida", padrao: "recebida-numero-fornecedor", opcoes: tudo });
    expect(recebida).toMatchObject({ ok: true, regra: { moverParaPrestador: false, opcoes: { ...OPCOES_PADRAO, prefixo: "MATRIZ", subpasta: "Prontos", tetoIaCentavos: 5_000, lerTudo: false } } });
    expect(validar({ tipo: "xml-cnpj", padrao: "xml-cnpj-mes", opcoes: tudo })).toMatchObject({ regra: { opcoes: OPCOES_PADRAO } });
    // Quem move para a pasta da empresa não guarda também numa subpasta.
    expect(validar({ opcoes: tudo })).toMatchObject({ regra: { moverParaPrestador: true, opcoes: { subpasta: "" } } });
    expect(validar({ moverParaPrestador: false, opcoes: tudo })).toMatchObject({ regra: { opcoes: { subpasta: "Prontos" } } });
  });
  it("o Omie pede a categoria e a conta; a subpasta não leva barra", () => {
    const omie = { tipo: "fatura-omie", padrao: "planilha-omie" };
    expect(validar(omie)).toMatchObject({ ok: false, erro: expect.stringContaining("categoria") });
    expect(validar({ ...omie, opcoes: { ...OPCOES_PADRAO, omieCategoria: "Vendas" } })).toMatchObject({ ok: false, erro: expect.stringContaining("conta corrente") });
    expect(validar({ moverParaPrestador: false, opcoes: { ...OPCOES_PADRAO, subpasta: "a/b" } }).ok).toBe(false);
  });
});

describe("o catálogo dos tipos", () => {
  it("todo tipo está num grupo da tela, e os ajustes lidos do banco têm padrão e limite", () => {
    const grupos = GRUPOS_DE_REGRA.map((g) => g.codigo);
    for (const t of TIPOS_DE_REGRA) expect(grupos, t).toContain(DEFINICAO_DO_TIPO[t].grupo);
    expect(lerOpcoes(null)).toEqual(OPCOES_PADRAO);
    expect(lerOpcoes({ prefixo: 1, tetoIaCentavos: "x", modeloId: "" })).toEqual(OPCOES_PADRAO);
    expect(lerOpcoes({ tetoIaCentavos: 99_999_999 }).tetoIaCentavos).toBe(50_000);
  });
  it("o nome com o começo escolhido, sem o que o Windows não aceita e nos 160 caracteres", () => {
    expect(nomeComPrefixo("", ["NF 1", "A/B: C."])).toBe("NF 1 - A B C.pdf");
    expect(nomeComPrefixo("X", ["y".repeat(300)])).toHaveLength(160);
  });
});
