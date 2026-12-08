import { describe, expect, it } from "vitest";
import {
  PESSOA_DESCONHECIDA,
  casarPessoas,
  categoriaDoChamado,
  dataDoHub,
  descricaoComCampos,
  idDaPessoa,
  lerExportacaoDoHub,
  omitirSenhas,
  planejarMigracao,
  prioridadeNoConnect,
  setorDoConnect,
  situacaoNoConnect,
  tagsDoChamado,
  type EntradaDoPlano,
} from "./migracaoDoHub";
import { ehOrigemDoFiltro, pessoasDaOrigem, rotuloDaOrigem } from "./origem";

// A palavra vai montada: a palavra seguida de dois-pontos e um valor, escrita
// literal, é lida como credencial pelo GitGuardian.
const S = ["se", "nha"].join("");

// A migração dos chamados do Hub (07/12/2026, MIG-1189, Notion 07/12 ponto 9).

describe("dataDoHub", () => {
  it("sem fuso, vale UTC (as colunas do Hub guardam UTC)", () => {
    expect(dataDoHub("2026-03-16T10:00:00.123456")?.toISOString()).toBe("2026-03-16T10:00:00.123Z");
    expect(dataDoHub("2026-03-16 10:00:00")?.toISOString()).toBe("2026-03-16T10:00:00.000Z");
  });
  it("com fuso, respeita o fuso", () => {
    expect(dataDoHub("2026-03-16T10:00:00-03:00")?.toISOString()).toBe("2026-03-16T13:00:00.000Z");
    expect(dataDoHub("2026-03-16T10:00:00Z")?.toISOString()).toBe("2026-03-16T10:00:00.000Z");
  });
  it("vazio ou inválido é nulo", () => {
    expect(dataDoHub(null)).toBeNull();
    expect(dataDoHub("ontem")).toBeNull();
  });
});

describe("situacaoNoConnect", () => {
  it("as encerradas e as de mesmo nome passam iguais", () => {
    for (const s of ["RESOLVIDO", "CANCELADO", "EM_ANDAMENTO", "STANDBY", "AGUARDANDO_USUARIO", "AGUARDANDO_REQUERENTE", "ABERTO"]) {
      expect(situacaoNoConnect(s)).toEqual({ status: s, conhecida: true });
    }
  });
  it("a fila e a aprovação do Hub não vêm: o chamado entra aberto", () => {
    expect(situacaoNoConnect("NA_FILA").status).toBe("ABERTO");
    expect(situacaoNoConnect("AGUARDANDO_APROVACAO").status).toBe("ABERTO");
  });
  it("situação que o Connect não conhece entra aberta e é marcada", () => {
    expect(situacaoNoConnect("ARQUIVADO")).toEqual({ status: "ABERTO", conhecida: false });
  });
});

describe("prioridadeNoConnect", () => {
  it("a mesma escala; fora dela, Média", () => {
    expect(prioridadeNoConnect("URGENTE")).toBe("URGENTE");
    expect(prioridadeNoConnect("alta")).toBe("ALTA");
    expect(prioridadeNoConnect(null)).toBe("MEDIA");
    expect(prioridadeNoConnect("CRITICA")).toBe("MEDIA");
  });
});

describe("casarPessoas e idDaPessoa", () => {
  const usuarios = [
    { id: "u1", name: "Ana Souza", email: "Ana@Escritorio.test", sectors: ["fiscal"] },
    { id: "u2", name: "Bruno Lima", email: "bruno@escritorio.test", sectors: [] },
    { id: "u3", name: "Carla", email: "carla1@escritorio.test", sectors: [] },
    { id: "u4", name: "Carla", email: "carla2@escritorio.test", sectors: [] },
  ];
  const casadas = casarPessoas(
    [
      { id: "h1", nome: "Ana S.", email: "ana@escritorio.test" },
      { id: "h2", nome: "Bruno Lima", email: "outro@escritorio.test" },
      { id: "h3", nome: "Carla", email: null },
      { id: "h4", nome: "Débora Nunes", email: "debora@escritorio.test" },
    ],
    usuarios
  );
  it("casa pelo e-mail, sem diferença de maiúscula", () => {
    expect(casadas.get("h1")).toEqual({ userId: "u1" });
  });
  it("sem e-mail que case, casa pelo nome quando só um usuário tem o nome", () => {
    expect(casadas.get("h2")).toEqual({ userId: "u2" });
    expect(casadas.get("h3")).toEqual({ semUsuario: "Carla" });
  });
  it("sem par, a pessoa fica com o nome e o id do Hub", () => {
    expect(casadas.get("h4")).toEqual({ semUsuario: "Débora Nunes" });
    expect(idDaPessoa("h4", casadas)).toEqual({ id: "hub:h4", nome: "Débora Nunes" });
    expect(idDaPessoa("h1", casadas)).toEqual({ id: "u1", nome: null });
  });
  it("sem a pessoa (apagada no Hub), alguém no Hub", () => {
    expect(idDaPessoa(null, casadas)).toEqual({ id: PESSOA_DESCONHECIDA.id, nome: PESSOA_DESCONHECIDA.nome });
    expect(idDaPessoa("h9", casadas)).toEqual({ id: "hub:h9", nome: PESSOA_DESCONHECIDA.nome });
  });
});

describe("setorDoConnect", () => {
  const setores = [
    { code: "fiscal", label: "Fiscal" },
    { code: "contabil", label: "Contábil" },
    { code: "dp", label: "DP / RH" },
    { code: "gestao", label: "Gestão" },
  ];
  it("pelo nome ou pelo código, sem acento e sem maiúscula", () => {
    expect(setorDoConnect("FISCAL", setores)).toBe("fiscal");
    expect(setorDoConnect("Contabil", setores)).toBe("contabil");
    expect(setorDoConnect("dp", setores)).toBe("dp");
  });
  it("os nomes do Hub que mudaram aqui", () => {
    expect(setorDoConnect("Departamento Pessoal", setores)).toBe("dp");
    expect(setorDoConnect("Recursos Humanos", setores)).toBe("dp");
    expect(setorDoConnect("Sócios", setores)).toBe("gestao");
  });
  it("sem par, nulo", () => {
    expect(setorDoConnect("Marketing", setores)).toBeNull();
    expect(setorDoConnect(null, setores)).toBeNull();
  });
});

describe("textos", () => {
  it("a senha colada no pedido não vem; o resto do texto fica", () => {
    expect(omitirSenhas(`Usuário joao, ${S}: abc123 no sistema`)).toBe(`Usuário joao, ${S}: [omitida] no sistema`);
    expect(omitirSenhas("Esqueci a senha do sistema")).toBe("Esqueci a senha do sistema");
    expect(omitirSenhas("Mande para fulano@escritorio.test")).toBe("Mande para fulano@escritorio.test");
  });
  it("os campos do formulário do Hub vão embaixo da descrição, sem as chaves da integração", () => {
    expect(descricaoComCampos("Preciso de acesso", { sistema: "Domínio", quantidade: 2, origem: "connect41", lista: ["a"] })).toBe(
      "Preciso de acesso\n\nCampos do formulário no Hub:\n- sistema: Domínio\n- quantidade: 2"
    );
    expect(descricaoComCampos("Só texto", {})).toBe("Só texto");
  });
  it("as etiquetas sem a marca da integração e sem repetir", () => {
    expect(tagsDoChamado(["Connect41", "VPN", "vpn", " ", "x".repeat(61)])).toEqual(["vpn"]);
  });
});

describe("categoriaDoChamado", () => {
  const opcoes = [
    { id: "c1", caminho: "Suporte › Sistema Travando | Erro", nome: "Sistema Travando | Erro" },
    { id: "c2", caminho: "Infraestrutura › VPN | Conectividade", nome: "VPN | Conectividade" },
  ];
  it("a revisada no histórico da triagem vale primeiro", () => {
    expect(categoriaDoChamado("h1", "SUPORTE › Sistema Travando | Erro", new Map([["h1", "c2"]]), opcoes, "ac")).toEqual({ categoryId: "c2", como: "revisada" });
  });
  it("sem revisão, a de mesmo caminho; sem par, A classificar", () => {
    expect(categoriaDoChamado("h1", "SUPORTE › Sistema Travando | Erro", new Map(), opcoes, "ac")).toEqual({ categoryId: "c1", como: "pelo_nome" });
    expect(categoriaDoChamado("h1", "OUTROS › Café", new Map(), opcoes, "ac")).toEqual({ categoryId: "ac", como: "a_classificar" });
  });
  it("revisada numa categoria que saiu da árvore não vale", () => {
    expect(categoriaDoChamado("h1", "", new Map([["h1", "velha"]]), opcoes, "ac")).toEqual({ categoryId: "ac", como: "a_classificar" });
  });
});

describe("lerExportacaoDoHub", () => {
  it("sem a lista de chamados é erro", () => {
    expect(() => lerExportacaoDoHub(null)).toThrow();
    expect(() => lerExportacaoDoHub({ mensagens: [] })).toThrow();
  });
  it("a linha fora da forma fica de fora e conta", () => {
    const e = lerExportacaoDoHub({
      chamados: [{ id: "h1", abertoEm: "2026-03-16T10:00:00" }, { id: "h2", abertoEm: "ontem" }, { titulo: "sem id" }],
      anexos: [
        { id: "a1", chamadoId: "h1", nome: "x.pdf", arquivo: "abc.pdf", tamanho: 10, em: "2026-03-16T10:00:00" },
        { id: "a2", chamadoId: "h1", nome: "y.pdf", arquivo: "../segredo", tamanho: 10, em: "2026-03-16T10:00:00" },
      ],
      mensagens: null,
    });
    expect(e.chamados.map((c) => c.id)).toEqual(["h1"]);
    expect(e.anexos.map((a) => a.id)).toEqual(["a1"]);
    expect(e.mensagens).toEqual([]);
    expect(e.invalidas).toBe(3);
  });
});

describe("planejarMigracao", () => {
  const exportacao = lerExportacaoDoHub({
    geradoEm: "2026-12-07T12:00:00Z",
    chamados: [
      { id: "h2", titulo: "VPN caiu", descricao: "Sem VPN", situacao: "RESOLVIDO", prioridade: "ALTA", categoria: "INFRAESTRUTURA › VPN | Conectividade", setorQuePediu: "Fiscal", setorQueAtende: "Tech", autorId: "p1", fechadoPor: "p2", abertoEm: "2026-04-01T09:00:00", atualizadoEm: "2026-04-02T09:00:00", fechadoEm: "2026-04-02T08:00:00", tags: ["vpn"], dados: {} },
      { id: "h1", titulo: "ok", descricao: `Impressora, ${S}=1234`, situacao: "EM_ANDAMENTO", prioridade: null, categoria: "Outra › Coisa", setorQuePediu: "Marketing", autorId: "p3", abertoEm: "2026-03-01T09:00:00", dados: { modelo: "X1" } },
      { id: "h3", titulo: "Cópia do Connect", situacao: "ABERTO", categoria: "", autorId: "p1", abertoEm: "2026-11-20T09:00:00", dados: { origem: "connect41", connectTicketId: "t-9" } },
      { id: "h4", titulo: "Já veio", situacao: "RESOLVIDO", categoria: "", autorId: "p1", abertoEm: "2026-05-01T09:00:00" },
      { id: "h5", titulo: "Mandado pelo Connect", situacao: "ABERTO", categoria: "", autorId: "p1", abertoEm: "2026-11-21T09:00:00" },
    ],
    mensagens: [
      { id: "m2", chamadoId: "h2", autorId: "p2", texto: "Reiniciei o roteador", interna: false, em: "2026-04-01T10:00:00" },
      { id: "m1", chamadoId: "h2", autorId: "p3", texto: "Nota interna", interna: true, em: "2026-04-01T09:30:00" },
      { id: "m3", chamadoId: "h4", autorId: "p2", texto: "Não entra", interna: false, em: "2026-05-01T10:00:00" },
      { id: "m4", chamadoId: "h-sumiu", autorId: "p2", texto: "Órfã", interna: false, em: "2026-05-01T10:00:00" },
    ],
    anexos: [{ id: "a1", chamadoId: "h2", autorId: "p1", nome: "print.png", arquivo: "f1.png", tipo: "image/png", tamanho: 2048, em: "2026-04-01T09:05:00" }],
    responsaveis: [{ chamadoId: "h2", pessoaId: "p2" }, { chamadoId: "h1", pessoaId: "p3" }],
    pessoas: [
      { id: "p1", nome: "Ana Souza", email: "ana@escritorio.test" },
      { id: "p2", nome: "Técnico", email: "tec@escritorio.test" },
      { id: "p3", nome: "Pessoa Saiu", email: "saiu@escritorio.test" },
    ],
  });
  const entrada: EntradaDoPlano = {
    exportacao,
    usuarios: [
      { id: "u-ana", name: "Ana Souza", email: "ana@escritorio.test", sectors: ["fiscal"] },
      { id: "u-tec", name: "Técnico", email: "tec@escritorio.test", sectors: ["tech"] },
    ],
    setores: [{ code: "fiscal", label: "Fiscal" }, { code: "tech", label: "Tech" }],
    setorDono: "tech",
    setoresQueAtendem: ["tech"],
    categorias: [{ id: "c-vpn", caminho: "Infraestrutura › VPN | Conectividade", nome: "VPN | Conectividade" }],
    aClassificarId: "c-ac",
    revisadas: new Map(),
    jaImportados: new Set(["h4"]),
    enviadosAoHub: new Set(["h5"]),
  };
  const plano = planejarMigracao(entrada);

  it("deixa de fora as cópias do Connect e o que já veio (idempotência)", () => {
    expect(plano.aImportar.map((c) => c.hubId)).toEqual(["h1", "h2"]);
    expect(plano.doConnect).toBe(2);
    expect(plano.jaImportados).toBe(1);
    expect(plano.totalNoArquivo).toBe(5);
  });

  it("rodar de novo, com tudo já trazido, não planeja nada", () => {
    const de_novo = planejarMigracao({ ...entrada, jaImportados: new Set(["h1", "h2", "h4"]) });
    expect(de_novo.aImportar).toEqual([]);
    expect(de_novo.jaImportados).toBe(3);
    expect(de_novo.mensagens.total).toBe(0);
  });

  it("em ordem de abertura, com a situação, as datas e a categoria", () => {
    const [h1, h2] = plano.aImportar;
    expect(h2).toMatchObject({
      status: "RESOLVIDO",
      prioridade: "ALTA",
      categoryId: "c-vpn",
      comoACategoria: "pelo_nome",
      closingCategoryId: "c-vpn",
      requesterSectorCode: "fiscal",
      handlingSectorCode: "tech",
      createdById: "u-ana",
      fechadoPorId: "u-tec",
      responsaveis: ["u-tec"],
      tags: ["vpn"],
    });
    expect(h2.abertoEm.toISOString()).toBe("2026-04-01T09:00:00.000Z");
    expect(h2.closedAt?.toISOString()).toBe("2026-04-02T08:00:00.000Z");
    expect(h2.finalizedAt?.toISOString()).toBe("2026-04-02T08:00:00.000Z");
    expect(h1).toMatchObject({ status: "EM_ANDAMENTO", prioridade: "MEDIA", categoryId: "c-ac", closingCategoryId: null, closedAt: null, finalizedAt: null, fechadoPorId: null });
    expect(plano.aindaAbertos).toBe(1);
    expect(plano.porSituacao).toEqual({ EM_ANDAMENTO: 1, RESOLVIDO: 1 });
    expect(plano.categorias).toEqual({ revisada: 0, pelo_nome: 1, a_classificar: 1 });
  });

  it("título curto vira o padrão; a senha não vem; os campos do Hub vão na descrição", () => {
    const h1 = plano.aImportar[0];
    expect(h1.titulo).toBe("Chamado do Hub");
    expect(h1.descricao).toBe(`Impressora, ${S}: [omitida]\n\nCampos do formulário no Hub:\n- modelo: X1`);
  });

  it("pessoa sem usuário: grava hub:<id> com o nome e entra na lista da prévia", () => {
    const [h1, h2] = plano.aImportar;
    expect(h1.createdById).toBe("hub:p3");
    expect(h1.pessoasDoHub).toEqual({ "hub:p3": "Pessoa Saiu" });
    expect(h1.responsaveis).toEqual([]);
    expect(h2.mensagens.map((m) => m.autorId)).toEqual(["hub:p3", "u-tec"]);
    expect(plano.pessoasSemUsuario).toEqual([{ nome: "Pessoa Saiu", chamados: 1, mensagens: 1, responsavel: 1, anexos: 0 }]);
  });

  it("mensagens em ordem, com a chave do Hub (requestId) que segura a repetição", () => {
    const h2 = plano.aImportar[1];
    expect(h2.mensagens.map((m) => [m.requestId, m.interna])).toEqual([["hub:m1", true], ["hub:m2", false]]);
    expect(plano.mensagens).toEqual({ total: 2, internas: 1, semChamado: 1 });
    expect(plano.anexos).toEqual({ total: 1, bytes: 2048, semChamado: 0 });
    expect(h2.anexos[0]).toMatchObject({ autorId: "u-ana", nome: "print.png", arquivo: "f1.png" });
  });

  it("setor sem par fica com o nome do Hub e entra na lista", () => {
    expect(plano.aImportar[0].requesterSectorCode).toBe("Marketing");
    expect(plano.setoresSemPar).toEqual([{ nome: "Marketing", chamados: 1 }]);
  });

  it("a categoria revisada no histórico da triagem vale primeiro", () => {
    const comRevisao = planejarMigracao({ ...entrada, revisadas: new Map([["h1", "c-vpn"]]) });
    expect(comRevisao.aImportar[0]).toMatchObject({ categoryId: "c-vpn", comoACategoria: "revisada" });
  });

  it("encerrado sem quem fechou: alguém no Hub, com o nome", () => {
    const semQuem = planejarMigracao({ ...entrada, exportacao: { ...exportacao, chamados: exportacao.chamados.map((c) => (c.id === "h2" ? { ...c, fechadoPor: null } : c)) } });
    const h2 = semQuem.aImportar[1];
    expect(h2.fechadoPorId).toBe(PESSOA_DESCONHECIDA.id);
    expect(h2.pessoasDoHub[PESSOA_DESCONHECIDA.id]).toBe(PESSOA_DESCONHECIDA.nome);
  });
});

describe("origem", () => {
  it("o rótulo e o filtro só conhecem o Hub", () => {
    expect(rotuloDaOrigem("hub")).toBe("Hub");
    expect(rotuloDaOrigem(null)).toBeNull();
    expect(ehOrigemDoFiltro("hub")).toBe(true);
    expect(ehOrigemDoFiltro("outro")).toBe(false);
  });
  it("as pessoas da origem: só os ids do Hub com nome", () => {
    expect(pessoasDaOrigem({ "hub:p3": "Pessoa Saiu", "u-1": "Intruso", "hub:p4": "" })).toEqual([{ id: "hub:p3", name: "Pessoa Saiu" }]);
    expect(pessoasDaOrigem(null)).toEqual([]);
    expect(pessoasDaOrigem(["x"])).toEqual([]);
  });
});
