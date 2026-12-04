import { describe, expect, it } from "vitest";
import {
  agruparCategorias, chaveDoGrupo, chaveNova, filtrarGrupos, daListaPadrao, filhaDaListaPadrao, gruposEscolhiveis, horasNoCampo, horasParaMinutos, lerHoras,
  minutosParaHoras, opcoesDoTexto, problemaDaCategoria, resumoDaAprovacao, resumoDasPerguntas, resumoDoGrupo, somaDoGrupo,
} from "./configuracaoDaTela";
import { categoriasClassificaveis } from "./catalogo";
import { SLA_PADRAO } from "./sla";

const cat = (id: string, name: string, parentId: string | null = null, active = true) => ({ id, name, parentId, active });

describe("prazos em horas úteis (melhoria-964)", () => {
  it("converte minutos em horas e volta", () => {
    expect(minutosParaHoras(60)).toBe(1);
    expect(minutosParaHoras(90)).toBe(1.5);
    expect(minutosParaHoras(50)).toBe(0.83);
    expect(horasParaMinutos(1.5)).toBe(90);
    expect(horasParaMinutos(0.83)).toBe(50);
    for (const p of Object.values(SLA_PADRAO)) {
      expect(horasParaMinutos(minutosParaHoras(p.firstResponseMinutes))).toBe(p.firstResponseMinutes);
      expect(horasParaMinutos(minutosParaHoras(p.resolutionMinutes))).toBe(p.resolutionMinutes);
    }
  });
  it("mostra com vírgula e lê com vírgula ou ponto", () => {
    expect(horasNoCampo(4320)).toBe("72");
    expect(horasNoCampo(90)).toBe("1,5");
    expect(lerHoras("1,5")).toBe(1.5);
    expect(lerHoras(" 8 ")).toBe(8);
    expect(lerHoras("2.25")).toBe(2.25);
  });
  it("recusa vazio, zero, negativo e texto", () => {
    for (const t of ["", "0", "-1", "abc", "1,2,3", "1e3"]) expect(lerHoras(t)).toBeNull();
  });
});

describe("tabela das categorias", () => {
  const arvore = [
    cat("sup", "Suporte"), cat("dev", "Desenvolvimento"), cat("bug", "Bug | Correção", "dev"), cat("dash", "Novo Dashboard | BI", "dev", false),
    cat("treino", "Treinamento", "sup"), cat("ac", "A classificar"), cat("solta", "Compras"),
  ];
  it("agrupa pelo grupo, em ordem de nome, com as sem grupo no fim", () => {
    const grupos = agruparCategorias(arvore);
    expect(grupos.map(g => g.grupo?.name ?? null)).toEqual(["Desenvolvimento", "Suporte", null]);
    expect(grupos[0].categorias.map(c => c.id)).toEqual(["bug", "dash"]);
    expect(grupos[2].categorias.map(c => c.id)).toEqual(["ac", "solta"]);
  });
  it("árvore mais funda vai para o grupo da raiz", () => {
    const grupos = agruparCategorias([cat("r", "Raiz"), cat("m", "Meio", "r"), cat("f", "Folha", "m")]);
    expect(grupos).toHaveLength(1);
    expect(grupos[0].categorias.map(c => c.id)).toEqual(["f", "m"]);
  });
  it("soma os chamados do grupo", () => {
    const [dev] = agruparCategorias(arvore);
    expect(somaDoGrupo(dev, { bug: 3, dash: 2, treino: 9, dev: 1 })).toBe(6);
  });
  it("o seletor de grupo oferece só os grupos, sem A classificar", () => {
    expect(gruposEscolhiveis(arvore).map(g => g.id)).toEqual(["dev", "sup"]);
  });
  it("a categoria criada num grupo entra na triagem e no Novo chamado", () => {
    const comNova = [...arvore, cat("nova", "Conciliação bancária", "sup")];
    expect(categoriasClassificaveis(comNova).map(c => c.id)).toContain("nova");
    expect(categoriasClassificaveis([...arvore, cat("nova", "Conciliação bancária", "sup", false)]).map(c => c.id)).not.toContain("nova");
  });
  it("reconhece a lista padrão", () => {
    expect(daListaPadrao("Suporte")).toBe(true);
    expect(daListaPadrao("Bug | Correção")).toBe(true);
    expect(daListaPadrao("A classificar")).toBe(true);
    expect(daListaPadrao("Compras")).toBe(false);
    expect(filhaDaListaPadrao("Bug | Correção")).toBe(true);
    expect(filhaDaListaPadrao("Suporte")).toBe(false);
  });
});

// Grupos recolhíveis (04/12/2026, Ajustes Gerais 2, ponto 13).
describe("grupos recolhíveis e busca", () => {
  const grupos = agruparCategorias([
    cat("sup", "Suporte"), cat("dev", "Desenvolvimento"), cat("bug", "Bug | Correção", "dev"), cat("dash", "Novo Dashboard | BI", "dev", false),
    cat("treino", "Treinamento", "sup"), cat("ac", "A classificar"),
  ]);
  it("a chave do grupo é o id, e as sem grupo dividem uma só", () => {
    expect(grupos.map(chaveDoGrupo)).toEqual(["dev", "sup", "sem-grupo"]);
  });
  it("o resumo diz quantas categorias e quantas desligadas", () => {
    expect(resumoDoGrupo(grupos[0])).toBe("2 categorias · 1 desligada");
    expect(resumoDoGrupo(grupos[1])).toBe("1 categoria");
  });
  it("a busca acha sem acento e sem maiúscula, e o grupo sem nada sai", () => {
    const achados = filtrarGrupos(grupos, "correcao");
    expect(achados.map(chaveDoGrupo)).toEqual(["dev"]);
    expect(achados[0].categorias.map(c => c.id)).toEqual(["bug"]);
  });
  it("o grupo cujo nome casa vem inteiro; sem termo, a lista volta como veio", () => {
    expect(filtrarGrupos(grupos, "suporte")[0].categorias.map(c => c.id)).toEqual(["treino"]);
    expect(filtrarGrupos(grupos, "  ")).toBe(grupos);
  });
});

describe("o que a IA pergunta", () => {
  it("resume os rótulos em até três", () => {
    expect(resumoDasPerguntas([])).toBe("—");
    expect(resumoDasPerguntas([{ label: "Sistema" }, { label: "Empresa" }])).toBe("Sistema, Empresa");
    expect(resumoDasPerguntas([{ label: "A" }, { label: "B" }, { label: "C" }, { label: "D" }, { label: "E" }])).toBe("A, B, C +2");
  });
  it("lê as opções separadas por ponto e vírgula, sem repetir", () => {
    expect(opcoesDoTexto(" Sim; Não ;; Sim ")).toEqual(["Sim", "Não"]);
  });
  it("gera chave sem acento e sem repetir", () => {
    expect(chaveNova("Número da nota", [])).toBe("numero_da_nota");
    expect(chaveNova("Número da nota", ["numero_da_nota", "numero_da_nota_2"])).toBe("numero_da_nota_3");
    expect(chaveNova("???", [])).toBe("campo");
    expect(chaveNova("x".repeat(100), [])).toHaveLength(60);
  });
});

describe("aprovação", () => {
  const nomes = new Map([["a", "Ana"], ["b", "Bruno"], ["c", "Carla"]]);
  const nome = (id: string) => nomes.get(id);
  it("resume o modo e as pessoas", () => {
    expect(resumoDaAprovacao({ requiresApproval: false, approvalMode: "SPECIFIC_USERS", approvalUserIds: ["a"] }, nome)).toBe("Nenhuma");
    expect(resumoDaAprovacao({ requiresApproval: true, approvalMode: "REQUESTER_COORDINATOR", approvalUserIds: [] }, nome)).toBe("Coordenação de quem pede");
    expect(resumoDaAprovacao({ requiresApproval: true, approvalMode: "SPECIFIC_USERS", approvalUserIds: ["a"] }, nome)).toBe("Ana");
    expect(resumoDaAprovacao({ requiresApproval: true, approvalMode: "SPECIFIC_USERS", approvalUserIds: ["a", "b"] }, nome)).toBe("Ana e Bruno");
    expect(resumoDaAprovacao({ requiresApproval: true, approvalMode: "SPECIFIC_USERS", approvalUserIds: ["a", "b", "c"] }, nome)).toBe("Ana e mais 2");
    expect(resumoDaAprovacao({ requiresApproval: true, approvalMode: "SPECIFIC_USERS", approvalUserIds: ["x"] }, nome)).toBe("Pessoa sem acesso");
  });
});

describe("conferência do painel", () => {
  const base = { name: "Compras", campos: [], anexos: [], aprovacao: "NENHUMA" as const, aprovadores: [] };
  it("passa a categoria completa", () => expect(problemaDaCategoria(base)).toBeNull());
  it("aponta o que falta", () => {
    expect(problemaDaCategoria({ ...base, name: "  " })).toBe("Informe o nome da categoria.");
    expect(problemaDaCategoria({ ...base, campos: [{ label: "", type: "text", opcoes: "" }] })).toBe("Dê um rótulo a cada pergunta.");
    expect(problemaDaCategoria({ ...base, campos: [{ label: "Banco", type: "select", opcoes: " ; " }] })).toBe("Informe as opções de Banco.");
    expect(problemaDaCategoria({ ...base, anexos: [{ label: "" }] })).toBe("Dê um rótulo a cada anexo.");
    expect(problemaDaCategoria({ ...base, aprovacao: "SPECIFIC_USERS" })).toBe("Escolha quem aprova.");
  });
});
