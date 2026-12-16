import { describe, expect, it } from "vitest";
import {
  caminhoDaPasta,
  caminhoDoCliente,
  clienteVeCaminho,
  CHAVE_ENVIADOS,
  erroNaTrocaDeSetores,
  faixaDoVencimento,
  listasDoCaminho,
  mesmosSetores,
  MODELO_PADRAO,
  normalizarSetores,
  lerVencimento,
  textoDoVencimento,
  mapaDePastas,
  moverCriaCiclo,
  ordenarPastas,
  podeMexerNoCaminho,
  podeTirarSetor,
  podeTrocarSetoresDaPasta,
  podeVerCaminho,
  raizesDoCliente,
  situacaoDoVencimento,
  validarNomeDaPasta,
  validarNomeDoArquivo,
  type PastaDoDrive,
  type QuemPede,
} from "./regras";

const pasta = (id: string, parentId: string | null, extra: Partial<PastaDoDrive> = {}): PastaDoDrive => ({
  id,
  name: id,
  parentId,
  companyId: "emp",
  setores: [],
  systemKey: null,
  sharedWithPortal: false,
  deletedAt: null,
  ...extra,
});

const quem = (role: QuemPede["role"], sectors: string[] = [], subscriptionReadOnly = false): QuemPede => ({
  role,
  sectors,
  subscriptionReadOnly,
});

// Fiscal › 2026 › Notas;  DP (só dp) › Holerites;  Contábil (fechada) › Balanços (compartilhada)
const PASTAS = [
  pasta("fiscal", null),
  pasta("2026", "fiscal"),
  pasta("notas", "2026", { sharedWithPortal: true }),
  pasta("dp", null, { setores: ["dp"] }),
  pasta("holerites", "dp"),
  pasta("contabil", null),
  pasta("balancos", "contabil", { sharedWithPortal: true }),
  pasta("enviados", null, { systemKey: CHAVE_ENVIADOS, sharedWithPortal: true }),
];
const MAPA = mapaDePastas(PASTAS);
const caminho = (id: string) => caminhoDaPasta(id, MAPA)!;

describe("caminhoDaPasta", () => {
  it("vai da raiz até a pasta", () => {
    expect(caminho("notas").map((p) => p.id)).toEqual(["fiscal", "2026", "notas"]);
    expect(caminho("fiscal").map((p) => p.id)).toEqual(["fiscal"]);
  });

  it("devolve null quando falta a pasta ou um pai", () => {
    expect(caminhoDaPasta("nao-existe", MAPA)).toBeNull();
    expect(caminhoDaPasta("orfa", mapaDePastas([pasta("orfa", "sumiu")]))).toBeNull();
  });

  it("não entra em laço com ciclo gravado no banco", () => {
    const ciclo = mapaDePastas([pasta("a", "b"), pasta("b", "a")]);
    expect(caminhoDaPasta("a", ciclo)).toBeNull();
  });
});

describe("quem vê e quem mexe", () => {
  it("pasta sem setor: todo mundo da equipe vê, e o READONLY não mexe", () => {
    expect(podeVerCaminho(quem("SECTOR_USER", ["bpo"]), caminho("notas"))).toBe(true);
    expect(podeMexerNoCaminho(quem("SECTOR_USER", ["bpo"]), caminho("notas"))).toBe(true);
    expect(podeVerCaminho(quem("READONLY"), caminho("notas"))).toBe(true);
    expect(podeMexerNoCaminho(quem("READONLY"), caminho("notas"))).toBe(false);
  });

  it("pasta do DP: só o DP e quem vê tudo, e vale para o que está dentro", () => {
    expect(podeVerCaminho(quem("SECTOR_USER", ["dp"]), caminho("holerites"))).toBe(true);
    expect(podeVerCaminho(quem("SECTOR_ADMIN", ["fiscal"]), caminho("holerites"))).toBe(false);
    expect(podeMexerNoCaminho(quem("SECTOR_USER", ["fiscal"]), caminho("holerites"))).toBe(false);
    expect(podeVerCaminho(quem("ADMIN"), caminho("holerites"))).toBe(true);
    expect(podeMexerNoCaminho(quem("ADMIN"), caminho("holerites"))).toBe(true);
  });

  it("assinatura vencida trava a escrita de todos, o admin inclusive", () => {
    expect(podeMexerNoCaminho(quem("ADMIN", [], true), caminho("notas"))).toBe(false);
    expect(podeVerCaminho(quem("ADMIN", [], true), caminho("notas"))).toBe(true);
  });

  it("só restringe a pasta a um setor quem age nele", () => {
    expect(podeTirarSetor(quem("SECTOR_USER", ["dp"]), "dp")).toBe(true);
    expect(podeTirarSetor(quem("SECTOR_USER", ["dp"]), "fiscal")).toBe(false);
    expect(podeTirarSetor(quem("ADMIN"), "fiscal")).toBe(true);
    expect(podeTirarSetor(quem("READONLY"), "fiscal")).toBe(false);
  });
});

// Pasta com mais de um setor (11/12/2026, MIG-1120, passo B):
// Contrato com a 41 (controladoria, societario)
// Débitos (societario, fiscal) › Parcelamentos
// Societário (aberta) › Sócios (societario) › IRPF (societario)
// Controladoria (controladoria) › Débitos internos (societario, fiscal)
const LISTAS = mapaDePastas([
  pasta("contrato", null, { setores: ["controladoria", "societario"] }),
  pasta("debitos", null, { setores: ["societario", "fiscal"] }),
  pasta("parcelamentos", "debitos"),
  pasta("societario", null),
  pasta("socios", "societario", { setores: ["societario"] }),
  pasta("irpf", "socios", { setores: ["societario"] }),
  pasta("controladoria", null, { setores: ["controladoria"] }),
  pasta("debitos-internos", "controladoria", { setores: ["societario", "fiscal"] }),
]);
const naLista = (id: string) => caminhoDaPasta(id, LISTAS)!;

describe("pasta com uma lista de setores", () => {
  it("lista com dois setores: basta alcançar um deles", () => {
    expect(podeVerCaminho(quem("SECTOR_USER", ["controladoria"]), naLista("contrato"))).toBe(true);
    expect(podeVerCaminho(quem("SECTOR_USER", ["societario"]), naLista("contrato"))).toBe(true);
    expect(podeVerCaminho(quem("SECTOR_USER", ["fiscal"]), naLista("contrato"))).toBe(false);
    expect(podeMexerNoCaminho(quem("SECTOR_ADMIN", ["societario"]), naLista("contrato"))).toBe(true);
    expect(podeMexerNoCaminho(quem("SECTOR_ADMIN", ["dp"]), naLista("contrato"))).toBe(false);
  });

  it("quem tem dois setores e só um deles na lista vê e mexe", () => {
    const fiscalEDp = quem("SECTOR_USER", ["fiscal", "dp"]);
    expect(podeVerCaminho(fiscalEDp, naLista("debitos"))).toBe(true);
    expect(podeMexerNoCaminho(fiscalEDp, naLista("parcelamentos"))).toBe(true);
    expect(podeVerCaminho(fiscalEDp, naLista("contrato"))).toBe(false);
  });

  it("a lista vale para o que está dentro da pasta", () => {
    expect(podeVerCaminho(quem("SECTOR_USER", ["fiscal"]), naLista("parcelamentos"))).toBe(true);
    expect(podeVerCaminho(quem("SECTOR_USER", ["bpo"]), naLista("parcelamentos"))).toBe(false);
  });

  it("lista com um setor dentro de pasta aberta: só o setor (docs dos sócios e IRPF)", () => {
    expect(podeVerCaminho(quem("SECTOR_USER", ["societario"]), naLista("irpf"))).toBe(true);
    expect(podeVerCaminho(quem("SECTOR_USER", ["fiscal"]), naLista("irpf"))).toBe(false);
    expect(podeVerCaminho(quem("SECTOR_USER", ["fiscal"]), naLista("societario"))).toBe(true);
  });

  it("duas pastas com lista no caminho: cada uma exige a sua", () => {
    // Controladoria › Débitos internos: precisa de controladoria E de societário ou fiscal.
    expect(podeVerCaminho(quem("SECTOR_USER", ["controladoria"]), naLista("debitos-internos"))).toBe(false);
    expect(podeVerCaminho(quem("SECTOR_USER", ["societario"]), naLista("debitos-internos"))).toBe(false);
    expect(podeVerCaminho(quem("SECTOR_USER", ["controladoria", "fiscal"]), naLista("debitos-internos"))).toBe(true);
    expect(podeMexerNoCaminho(quem("SECTOR_USER", ["controladoria", "societario"]), naLista("debitos-internos"))).toBe(true);
    expect(podeVerCaminho(quem("SECTOR_USER", ["controladoria"]), naLista("controladoria"))).toBe(true);
  });

  it("administrador vê e mexe em tudo; a Diretoria (READONLY) vê tudo e não mexe", () => {
    for (const id of ["contrato", "parcelamentos", "irpf", "debitos-internos"]) {
      expect(podeVerCaminho(quem("ADMIN"), naLista(id))).toBe(true);
      expect(podeMexerNoCaminho(quem("ADMIN"), naLista(id))).toBe(true);
      expect(podeVerCaminho(quem("READONLY"), naLista(id))).toBe(true);
      expect(podeMexerNoCaminho(quem("READONLY"), naLista(id))).toBe(false);
    }
  });

  it("as listas do caminho, de cima para baixo", () => {
    expect(listasDoCaminho(naLista("debitos-internos"))).toEqual([["controladoria"], ["societario", "fiscal"]]);
    expect(listasDoCaminho(naLista("parcelamentos"))).toEqual([["societario", "fiscal"]]);
    expect(listasDoCaminho(caminho("notas"))).toEqual([]);
  });

  it("normaliza a lista: sem vazio e sem repetição", () => {
    expect(normalizarSetores([" fiscal", "fiscal", "", null, "dp"])).toEqual(["fiscal", "dp"]);
    expect(normalizarSetores(undefined)).toEqual([]);
  });
});

describe("trocar a lista de setores", () => {
  const caminhoDe = (setores: string[]) => [pasta("x", null, { setores })];

  it("pôr qualquer setor pode, com o seu na lista; tirar pede agir nele (MEL-1394)", () => {
    const societario = quem("SECTOR_USER", ["societario"]);
    expect(erroNaTrocaDeSetores(societario, caminhoDe([]), ["societario"])).toBeNull();
    expect(erroNaTrocaDeSetores(societario, caminhoDe([]), ["societario", "fiscal"])).toBeNull();
    expect(erroNaTrocaDeSetores(societario, caminhoDe(["societario"]), ["societario", "fiscal", "contabil"])).toBeNull();
    expect(erroNaTrocaDeSetores(societario, caminhoDe([]), ["fiscal"])).toMatch(/sem acesso/);
    expect(erroNaTrocaDeSetores(societario, caminhoDe(["controladoria", "societario"]), ["societario"])).toMatch(/setor em que trabalha/);
  });

  it("o setor que fica não pede nada", () => {
    const societarioEFiscal = quem("SECTOR_USER", ["societario", "fiscal"]);
    expect(erroNaTrocaDeSetores(societarioEFiscal, caminhoDe(["controladoria", "societario"]), ["controladoria", "societario", "fiscal"])).toBeNull();
  });

  it("abrir a pasta (lista vazia) pede agir em todos os setores que saem", () => {
    expect(erroNaTrocaDeSetores(quem("SECTOR_USER", ["dp"]), caminhoDe(["dp"]), [])).toBeNull();
    expect(erroNaTrocaDeSetores(quem("SECTOR_USER", ["societario"]), caminhoDe(["controladoria", "societario"]), [])).toMatch(/setor em que trabalha/);
  });

  it("ninguém se tranca para fora sem querer", () => {
    const fiscalESocietario = quem("SECTOR_USER", ["fiscal", "societario"]);
    // Tirar o Fiscal deixa a pasta com o Societário, de que ele também é: pode.
    expect(erroNaTrocaDeSetores(fiscalESocietario, caminhoDe(["societario", "fiscal"]), ["societario"])).toBeNull();
    // Quem é só do Fiscal tira o Fiscal e ficaria de fora: não pode.
    expect(erroNaTrocaDeSetores(quem("SECTOR_USER", ["fiscal"]), caminhoDe(["societario", "fiscal"]), ["societario"])).toMatch(/sem acesso/);
  });

  it("a pasta do modelo, só o administrador; a dos envios, ninguém", () => {
    const comum = { systemKey: null };
    const doModelo = { systemKey: "modelo:1" };
    const enviados = { systemKey: CHAVE_ENVIADOS };
    expect(podeTrocarSetoresDaPasta(quem("SECTOR_USER", ["fiscal"]), comum)).toBe(true);
    expect(podeTrocarSetoresDaPasta(quem("SECTOR_ADMIN", ["fiscal"]), doModelo)).toBe(false);
    expect(podeTrocarSetoresDaPasta(quem("ADMIN"), doModelo)).toBe(true);
    expect(podeTrocarSetoresDaPasta(quem("ADMIN"), enviados)).toBe(false);
    expect(podeTrocarSetoresDaPasta(quem("READONLY"), comum)).toBe(false);
    expect(podeTrocarSetoresDaPasta(quem("ADMIN", [], true), doModelo)).toBe(false);
  });

  it("compara as listas sem olhar a ordem", () => {
    expect(mesmosSetores(["fiscal", "dp"], ["dp", "fiscal"])).toBe(true);
    expect(mesmosSetores([], [])).toBe(true);
    expect(mesmosSetores(["fiscal"], ["fiscal", "dp"])).toBe(false);
    expect(mesmosSetores(["fiscal"], ["dp"])).toBe(false);
  });

  it("o administrador troca qualquer lista; a Diretoria e a assinatura vencida não trocam", () => {
    expect(erroNaTrocaDeSetores(quem("ADMIN"), caminhoDe(["dp"]), ["controladoria", "societario"])).toBeNull();
    expect(erroNaTrocaDeSetores(quem("READONLY"), caminhoDe([]), ["fiscal"])).not.toBeNull();
    expect(erroNaTrocaDeSetores(quem("ADMIN", [], true), caminhoDe([]), ["fiscal"])).not.toBeNull();
  });
});

describe("modelo padrão", () => {
  it("traz Contrato com a 41 e Débitos e parcelamentos com dois setores, e o DP só do DP", () => {
    const porNome = new Map(MODELO_PADRAO.map((m) => [m.name, m.setores]));
    expect(porNome.get("Contrato com a 41")).toEqual(["controladoria", "societario"]);
    expect(porNome.get("Débitos e parcelamentos")).toEqual(["societario", "fiscal"]);
    expect(porNome.get("Departamento Pessoal")).toEqual(["dp"]);
    expect(MODELO_PADRAO.flatMap((m) => m.setores)).not.toContain("dp2");
    expect(new Set(MODELO_PADRAO.map((m) => m.name)).size).toBe(MODELO_PADRAO.length);
  });
});

describe("o que o cliente vê", () => {
  it("vê a pasta compartilhada e o que está dentro dela", () => {
    expect(clienteVeCaminho(caminho("notas"))).toBe(true);
    expect(clienteVeCaminho([...caminho("notas"), pasta("sub", "notas")])).toBe(true);
  });

  it("não vê a pasta de cima que não foi compartilhada", () => {
    expect(clienteVeCaminho(caminho("2026"))).toBe(false);
    expect(clienteVeCaminho(caminho("contabil"))).toBe(false);
  });

  it("nada que esteja na lixeira, nem dentro de pasta na lixeira", () => {
    const mapa = mapaDePastas([pasta("a", null, { deletedAt: new Date() }), pasta("b", "a", { sharedWithPortal: true })]);
    expect(clienteVeCaminho(caminhoDaPasta("b", mapa)!)).toBe(false);
  });

  it("o caminho do cliente começa na primeira pasta compartilhada", () => {
    expect(caminhoDoCliente(caminho("balancos")).map((p) => p.id)).toEqual(["balancos"]);
    expect(caminhoDoCliente([...caminho("notas"), pasta("sub", "notas")]).map((p) => p.id)).toEqual(["notas", "sub"]);
    expect(caminhoDoCliente(caminho("fiscal"))).toEqual([]);
  });

  it("as raízes do cliente são as compartilhadas que não estão dentro de outra compartilhada", () => {
    const dentro = pasta("dentro", "notas", { sharedWithPortal: true });
    expect(raizesDoCliente([...PASTAS, dentro]).map((p) => p.id).sort()).toEqual(["balancos", "enviados", "notas"]);
  });
});

describe("validarNomeDaPasta", () => {
  it("apara e junta espaços", () => {
    expect(validarNomeDaPasta("  Notas   de   entrada ")).toEqual({ ok: true, nome: "Notas de entrada" });
  });

  it("recusa vazio, barra, só pontos e nome longo", () => {
    expect(validarNomeDaPasta("   ").ok).toBe(false);
    expect(validarNomeDaPasta("2026/01").ok).toBe(false);
    expect(validarNomeDaPasta("a\\b").ok).toBe(false);
    expect(validarNomeDaPasta("..").ok).toBe(false);
    expect(validarNomeDaPasta("x".repeat(121)).ok).toBe(false);
    expect(validarNomeDaPasta("x".repeat(120)).ok).toBe(true);
  });

  it("troca caractere de controle por espaço", () => {
    const tab = String.fromCharCode(9);
    expect(validarNomeDaPasta(`Folha${tab}2026`)).toEqual({ ok: true, nome: "Folha 2026" });
  });
});

describe("validarNomeDoArquivo", () => {
  it("mantém a extensão do arquivo", () => {
    expect(validarNomeDoArquivo("contrato assinado", "contrato.pdf")).toEqual({ ok: true, nome: "contrato assinado.pdf" });
    expect(validarNomeDoArquivo("contrato assinado.pdf", "contrato.pdf")).toEqual({ ok: true, nome: "contrato assinado.pdf" });
    expect(validarNomeDoArquivo("contrato assinado.PDF", "contrato.pdf")).toEqual({ ok: true, nome: "contrato assinado.pdf" });
  });

  it("outra extensão digitada fica no nome, sem trocar o tipo", () => {
    expect(validarNomeDoArquivo("planilha.xlsx", "relatorio.pdf")).toEqual({ ok: true, nome: "planilha.xlsx.pdf" });
  });

  it("recusa vazio", () => {
    expect(validarNomeDoArquivo("  ", "a.pdf").ok).toBe(false);
  });
});

describe("moverCriaCiclo", () => {
  it("não deixa a pasta ir para dentro dela mesma nem de uma filha", () => {
    expect(moverCriaCiclo("fiscal", "fiscal", MAPA)).toBe(true);
    expect(moverCriaCiclo("fiscal", "notas", MAPA)).toBe(true);
  });

  it("deixa ir para outra pasta ou para o primeiro nível", () => {
    expect(moverCriaCiclo("notas", "contabil", MAPA)).toBe(false);
    expect(moverCriaCiclo("notas", null, MAPA)).toBe(false);
  });

  it("destino que não existe conta como ciclo, para a ação recusar", () => {
    expect(moverCriaCiclo("notas", "sumiu", MAPA)).toBe(true);
  });
});

describe("ordenarPastas", () => {
  it("modelo na ordem do modelo, depois Enviados pelo cliente, depois o resto por nome", () => {
    const pastas = [
      { name: "zeta", systemKey: null },
      { name: "Enviados pelo cliente", systemKey: CHAVE_ENVIADOS },
      { name: "Guias", systemKey: "modelo:g" },
      { name: "alfa", systemKey: null },
      { name: "Fiscal", systemKey: "modelo:f" },
      { name: "Pasta 10", systemKey: null },
      { name: "Pasta 2", systemKey: null },
    ];
    const posicao = new Map([["modelo:f", 0], ["modelo:g", 1]]);
    expect(ordenarPastas(pastas, posicao).map((p) => p.name)).toEqual([
      "Fiscal",
      "Guias",
      "Enviados pelo cliente",
      "alfa",
      "Pasta 2",
      "Pasta 10",
      "zeta",
    ]);
  });
});

describe("vencimento", () => {
  it("lê a data do campo, e vazio tira o vencimento", () => {
    expect(lerVencimento("2026-11-30")).toBe("2026-11-30");
    expect(lerVencimento("  ")).toBeNull();
    expect(lerVencimento(null)).toBeNull();
  });

  it("recusa o que não é data de verdade", () => {
    expect(lerVencimento("30/11/2026")).toBeUndefined();
    expect(lerVencimento("2026-02-30")).toBeUndefined();
    expect(lerVencimento("2026-13-01")).toBeUndefined();
  });

  it("vencido, vence logo (até 30 dias) ou em dia", () => {
    expect(situacaoDoVencimento(null, "2026-10-09")).toBeNull();
    expect(situacaoDoVencimento("2026-10-08", "2026-10-09")).toBe("vencido");
    expect(situacaoDoVencimento("2026-10-09", "2026-10-09")).toBe("vence-logo");
    expect(situacaoDoVencimento("2026-11-08", "2026-10-09")).toBe("vence-logo");
    expect(situacaoDoVencimento("2026-11-09", "2026-10-09")).toBe("em-dia");
  });

  it("atravessa a virada do ano sem fuso no meio", () => {
    expect(situacaoDoVencimento("2027-01-10", "2026-12-20")).toBe("vence-logo");
  });
});

describe("alerta de vencimento", () => {
  it("faixas de 30, 7 e 0 dias, e vencido depois", () => {
    expect(faixaDoVencimento("2026-12-31", "2026-10-09")).toBeNull();
    expect(faixaDoVencimento("2026-11-08", "2026-10-09")).toBe(30);
    expect(faixaDoVencimento("2026-10-19", "2026-10-09")).toBe(30);
    expect(faixaDoVencimento("2026-10-16", "2026-10-09")).toBe(7);
    expect(faixaDoVencimento("2026-10-09", "2026-10-09")).toBe(0);
    expect(faixaDoVencimento("2026-10-08", "2026-10-09")).toBe("vencido");
  });

  it("o texto diz quando vence, com a data no formato daqui", () => {
    expect(textoDoVencimento({ arquivo: "Alvará.pdf", onde: "Padaria Pão Bom", venceEm: "2026-10-16", hoje: "2026-10-09" })).toBe(
      "“Alvará.pdf” (Padaria Pão Bom) vence em 7 dia(s), 16/10/2026."
    );
    expect(textoDoVencimento({ arquivo: "a.pdf", onde: "X", venceEm: "2026-10-09", hoje: "2026-10-09" })).toContain("vence hoje");
    expect(textoDoVencimento({ arquivo: "a.pdf", onde: "X", venceEm: "2026-10-01", hoje: "2026-10-09" })).toContain("venceu em 01/10/2026");
  });
});
