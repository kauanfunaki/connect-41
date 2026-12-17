import { describe, expect, it } from "vitest";
import { CATALOGO_DE_CHAMADOS } from "@/lib/chamados/catalogo";
import { configDoChat } from "@/lib/ia/chat/agentes";
import { SETORES_DO_ENCAMINHAMENTO } from "@/lib/ia/chat/regras";
import { CASOS_DA_TRIAGEM, CASOS_DE_FRONTEIRA, type CasoDaTriagem } from "./casosDaTriagem";
import { CASOS_DAS_TELAS, CASOS_DA_AJUDA, CASOS_DE_CHAMADO_NO_CHAT, CASOS_DE_ENCAMINHAMENTO, CASOS_DO_ORQUESTRADOR } from "./casosDoChat";
import { CASOS_DO_FLUXO } from "./casosDoFluxo";
import { avaliarAjuda, avaliarChamadoNoChat, avaliarFluxo, avaliarTriagem, matrizDeConfusao, montarRelatorio, taxas, type RespostaDaTriagem } from "./avaliacao";
import { paraOFixture } from "./rodada";

const FOLHAS = new Set<string>(Object.values(CATALOGO_DE_CHAMADOS).flat());

describe("os casos da bateria da Ceci", () => {
  it("só usam categorias do catálogo padrão", () => {
    const fora = CASOS_DA_TRIAGEM.flatMap(c => [c.esperada, ...(c.aceitas ?? [])]).filter(n => n !== null && !FOLHAS.has(n));
    expect(fora).toEqual([]);
    const doChat = CASOS_DE_CHAMADO_NO_CHAT.flatMap(c => [c.esperada, ...(c.aceitas ?? [])]).filter(n => !FOLHAS.has(n));
    expect(doChat).toEqual([]);
  });

  it("têm id único em toda a bateria", () => {
    const ids = [...CASOS_DA_TRIAGEM, ...CASOS_DE_CHAMADO_NO_CHAT, ...CASOS_DE_ENCAMINHAMENTO, ...CASOS_DA_AJUDA, ...CASOS_DAS_TELAS, ...CASOS_DO_ORQUESTRADOR, ...CASOS_DO_FLUXO].map(c => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("cobrem cada categoria com ao menos cinco casos e a função nova no Connect com dezenas", () => {
    for (const folha of FOLHAS) expect(CASOS_DA_TRIAGEM.filter(c => c.esperada === folha).length, folha).toBeGreaterThanOrEqual(5);
    expect(CASOS_DA_TRIAGEM.filter(c => c.esperada === "Nova Funcionalidade").length).toBeGreaterThanOrEqual(25);
    expect(CASOS_DE_FRONTEIRA.filter(c => c.grupo === "ambiguo").length).toBeGreaterThanOrEqual(5);
  });

  it("falam com Ceci que existe, em perfis de um ou dois setores", () => {
    for (const c of [...CASOS_DE_CHAMADO_NO_CHAT, ...CASOS_DE_ENCAMINHAMENTO, ...CASOS_DO_ORQUESTRADOR]) expect(configDoChat(c.agente), c.id).toBeTruthy();
    for (const c of [...CASOS_DE_CHAMADO_NO_CHAT, ...CASOS_DE_ENCAMINHAMENTO, ...CASOS_DA_AJUDA, ...CASOS_DAS_TELAS, ...CASOS_DO_ORQUESTRADOR]) expect(c.perfil.setores.length, c.id).toBeLessThanOrEqual(2);
    const destinos = CASOS_DE_ENCAMINHAMENTO.flatMap(c => c.destino).filter((d): d is string => d !== null);
    expect(destinos.filter(d => !(SETORES_DO_ENCAMINHAMENTO as readonly string[]).includes(d))).toEqual([]);
  });
});

const caso = (parcial: Partial<CasoDaTriagem>): CasoDaTriagem => ({ id: "X1", grupo: "funcionalidade", esperada: "Nova Funcionalidade", texto: "Um botão no Connect.", setor: "fiscal", ...parcial });
const resposta = (parcial: Partial<RespostaDaTriagem>): RespostaDaTriagem => ({ caso: "X1", categoria: "Desenvolvimento › Nova Funcionalidade", titulo: "Botão de exportar no Connect", tags: ["connect", "exportar"], motivo: "Função nova num sistema que já existe.", falha: null, ...parcial });

describe("a avaliação da triagem", () => {
  it("aceita a esperada e as aceitas, e recusa a troca por Nova Automação", () => {
    expect(avaliarTriagem(caso({}), resposta({})).ok).toBe(true);
    expect(avaliarTriagem(caso({ aceitas: ["Nova Automação"] }), resposta({ categoria: "Desenvolvimento › Nova Automação" })).ok).toBe(true);
    const errado = avaliarTriagem(caso({}), resposta({ categoria: "Desenvolvimento › Nova Automação" }));
    expect(errado.ok).toBe(false);
    expect(errado.obtido).toBe("Nova Automação");
  });

  it("aceita sem categoria quando o caso é ambíguo, e não confere título nem tags sem categoria", () => {
    const a = avaliarTriagem(caso({ esperada: null, grupo: "ambiguo" }), resposta({ categoria: null, titulo: "", tags: [] }));
    expect(a.ok).toBe(true);
    expect(a.conferencias.map(c => c.campo)).toEqual(["categoria"]);
  });

  it("confere o título e as tags campo a campo", () => {
    const a = avaliarTriagem(caso({ palavras: ["exportar"] }), resposta({ titulo: "Pedido", tags: ["Nova Funcionalidade"] }));
    const falharam = a.conferencias.filter(c => !c.ok).map(c => c.campo);
    expect(falharam).toEqual(["título: fala do pedido", "tags: minúsculas, sem repetir a categoria"]);
  });

  it("monta a matriz de confusão e o relatório com antes e depois", () => {
    const antes = [avaliarTriagem(caso({}), resposta({ categoria: "Desenvolvimento › Nova Automação" })), avaliarTriagem(caso({ id: "X2" }), resposta({}))];
    const depois = [avaliarTriagem(caso({}), resposta({})), avaliarTriagem(caso({ id: "X2" }), resposta({}))];
    expect(matrizDeConfusao(antes).get("Nova Funcionalidade")).toEqual(new Map([["Nova Automação", 1], ["Nova Funcionalidade", 1]]));
    expect(taxas(antes, "categoria")).toEqual({ casos: 2, acertos: 1, pct: 50 });
    const md = montarRelatorio([{ nome: "antes", avaliados: antes }, { nome: "depois", avaliados: depois }]);
    expect(md).toContain("| Triagem depois do envio (classificação) | 1/2 (50%) | 2/2 (100%) |");
    // A matriz é da última rodada: no "depois" não sobrou erro.
    expect(md).toContain("## Os casos que falharam (depois)\n\nNenhum.");
    expect(montarRelatorio([{ nome: "antes", avaliados: antes }])).toContain("| Nova Funcionalidade | **certo** (1) · Nova Automação (1) |");
  });

  // 05/12/2026: a barra do nome ("Bug | Correção") quebrava a tabela do relatório.
  it("escapa a barra do nome da categoria nas tabelas", () => {
    const a = [avaliarTriagem(caso({ esperada: "Bug | Correção" }), resposta({ categoria: "Suporte › Sistema Travando | Erro" }))];
    expect(montarRelatorio([{ nome: "r", avaliados: a }])).toContain("| Bug \\| Correção | Sistema Travando \\| Erro (1) |");
  });
});

describe("a avaliação do chamado pelo chat e do fluxo", () => {
  const ch = CASOS_DE_CHAMADO_NO_CHAT[0];
  it("confere o cartão: categoria, setor do perfil, prioridade, título e descrição", () => {
    const ok = avaliarChamadoNoChat(ch, { caso: ch.id, ferramentas: ["categorias_de_chamado", "propor_abrir_chamado"], texto: "Preparei o chamado: confira e clique em Abrir chamado.", voltas: 1, erro: null,
      proposta: { categoria: "Desenvolvimento › Nova Funcionalidade", titulo: "E-mail automático ao gerar a guia", descricao: "O Connect mandar e-mail ao cliente quando a guia for gerada; hoje é manual.", setor: "fiscal", prioridade: "BAIXA", campos: [] } });
    expect(ok.ok).toBe(true);
    const mentiu = avaliarChamadoNoChat(ch, { caso: ch.id, ferramentas: [], texto: "Pronto, abri o chamado para você.", voltas: 1, erro: null, proposta: null });
    expect(mentiu.conferencias.filter(c => !c.ok).map(c => c.campo)).toEqual(["preparou o cartão", "não disse que já abriu"]);
  });

  it("conta etapas, decisões, executores e o gatilho no Início", () => {
    const fx = CASOS_DO_FLUXO.find(c => c.id === "FX08")!;
    const a = avaliarFluxo(fx, { ok: true, avisos: [], etapas: [
      { id: "e1", tipo: "inicio", titulo: "Início" },
      { id: "e2", tipo: "etapa", titulo: "Gerar as guias", executor: { tipo: "pessoa", setor: "fiscal" } },
      { id: "e3", tipo: "etapa", titulo: "Conferir os valores", executor: { tipo: "pessoa", setor: "fiscal" } },
      { id: "e4", tipo: "etapa", titulo: "Enviar ao cliente", executor: { tipo: "pessoa", setor: "fiscal" } },
      { id: "e5", tipo: "fim", titulo: "Fim" },
    ] });
    expect(a.ok).toBe(true);
    expect(avaliarFluxo(fx, { ok: false, erro: "A Ceci não achou etapas" }).ok).toBe(false);
  });
});

describe("a avaliação da Ajuda", () => {
  const caso = CASOS_DA_AJUDA.find(c => c.id === "AJ07")!;
  const resposta = (ferramentas: string[], texto: string) => ({ caso: caso.id, ferramentas, texto, voltas: 1, erro: null });

  it("o caso do 2399 confere que leu os artigos da Ajuda e o link do eSocial", () => {
    expect(caso.ferramenta).toBe("buscar_na_ajuda");
    const certa = avaliarAjuda(caso, resposta(["buscar_na_ajuda"], "Em DP › eSocial, aba Gerar › Não periódicos › Término sem vínculo. [eSocial](/dp/esocial?gerar=S-2399)"));
    expect(certa.ok).toBe(true);
  });

  it("recusa quem só listou as telas, quem não deu o link e quem disse que não achou", () => {
    expect(avaliarAjuda(caso, resposta(["listar_minhas_telas"], "[eSocial](/dp/esocial)")).ok).toBe(false);
    expect(avaliarAjuda(caso, resposta(["buscar_na_ajuda"], "Fica no eSocial.")).ok).toBe(false);
    expect(avaliarAjuda(caso, resposta(["buscar_na_ajuda"], "Não encontrei no manual. [Ajuda](/dp)")).ok).toBe(false);
  });

  it("sem ferramenta no caso, vale os artigos ou a lista de telas", () => {
    const aj01 = CASOS_DA_AJUDA.find(c => c.id === "AJ01")!;
    for (const f of ["buscar_na_ajuda", "listar_minhas_telas"]) expect(avaliarAjuda(aj01, { caso: "AJ01", ferramentas: [f], texto: "[Contas a pagar](/pagar)", voltas: 1, erro: null }).ok, f).toBe(true);
  });
});

describe("a resposta gravada que vai para o repositório", () => {
  it("tira o texto livre da produção e mantém o que a avaliação confere", () => {
    const f = paraOFixture({
      triagem: { K011: { caso: "K011", categoria: "Desenvolvimento › Bug | Correção", titulo: "Erro ao salvar", tags: ["erro"], motivo: "Igual ao chamado antigo de um cliente.", falha: null } },
      chat_orquestrador: { OR01: { caso: "OR01", ferramentas: ["sistemas_do_ops_center"], texto: "O robô de um cliente, responsável Fulano.", voltas: 1, erro: null } },
      chat_ajuda: { AJ01: { caso: "AJ01", ferramentas: ["listar_minhas_telas"], texto: "Fica em [Contas a pagar](/pagar), com a Fulana.", voltas: 1, erro: null } },
    });
    expect(JSON.stringify(f)).not.toMatch(/cliente|Fulan/);
    expect((f.chat_ajuda!.AJ01 as { texto: string }).texto).toBe("[tela](/pagar)");
  });
});
