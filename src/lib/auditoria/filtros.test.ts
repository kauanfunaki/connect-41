import { describe, expect, it } from "vitest";
import { hrefDaExportacao, hrefDaPagina, hrefDoPeriodo, hrefDosAcessosDaPessoa, lerFiltros, ondeDaPessoa, temFiltro } from "./filtros";

const HOJE = "2026-10-14";

describe("filtros da auditoria na URL", () => {
  it("sem nada: últimos 7 dias, página 1", () => {
    const f = lerFiltros({}, HOJE);
    expect(f).toMatchObject({ tipo: null, resultado: null, pessoa: null, area: null, busca: "", pagina: 1 });
    expect(f.periodo.chave).toBe("7d");
    expect(temFiltro(f)).toBe(false);
    expect(hrefDaPagina(f, 1)).toBe("/admin/auditoria");
  });

  it("valor inválido é ignorado; a página fica entre 1 e o teto", () => {
    const f = lerFiltros({ tipo: "apagou", area: "nada", resultado: "talvez", pagina: "999" }, HOJE);
    expect(f).toMatchObject({ tipo: null, area: null, resultado: null, pagina: 40 });
    expect(lerFiltros({ pagina: "-3" }, HOJE).pagina).toBe(1);
  });

  it("o 'excluiu' dos links antigos vira o tipo Exclusões", () => {
    expect(lerFiltros({ tipo: "excluiu" }, HOJE).tipo).toBe("exclusoes");
    expect(lerFiltros({ tipo: "criou" }, HOJE).tipo).toBeNull();
  });

  it("a página guarda os filtros; a exportação leva o recorte sem a página", () => {
    const f = lerFiltros({ tipo: "acesso", resultado: "recusado", area: "acesso", q: "senha", pagina: "3" }, HOJE);
    expect(temFiltro(f)).toBe(true);
    expect(hrefDaPagina(f, 2)).toBe("/admin/auditoria?tipo=acesso&resultado=recusado&area=acesso&q=senha&pagina=2");
    expect(hrefDaExportacao(f)).toBe("/admin/auditoria/exportar?tipo=acesso&resultado=recusado&area=acesso&q=senha");
  });

  it("período escolhido vai na URL; trocar de atalho tira as datas", () => {
    const f = lerFiltros({ periodo: "datas", de: "2026-10-01", ate: "2026-10-05", tipo: "arquivos" }, HOJE);
    expect(hrefDaPagina(f, 1)).toBe("/admin/auditoria?tipo=arquivos&periodo=datas&de=2026-10-01&ate=2026-10-05");
    expect(hrefDoPeriodo(f, "30d")).toBe("/admin/auditoria?tipo=arquivos&periodo=30d");
    expect(hrefDoPeriodo(f, "7d")).toBe("/admin/auditoria?tipo=arquivos");
  });

  it("o 'Ver acessos' da ficha abre os acessos da pessoa nos últimos 30 dias", () => {
    const href = hrefDosAcessosDaPessoa("u1");
    expect(href).toBe("/admin/auditoria?pessoa=u1&tipo=acesso&periodo=30d");
    const f = lerFiltros(Object.fromEntries(new URLSearchParams(href.split("?")[1])), HOJE);
    expect(f).toMatchObject({ pessoa: "u1", tipo: "acesso" });
    expect(f.periodo.chave).toBe("30d");
  });
});

describe("filtro de pessoa no banco", () => {
  it("sem pessoa, sem filtro", () => {
    expect(ondeDaPessoa(null)).toEqual({});
  });

  it("quem tem conta pelo userId; quem foi excluído pelo nome guardado", () => {
    expect(ondeDaPessoa("0b7e2c4a-5d1f-4e8b-9a3c-2f6d8e1b4c7a")).toEqual({ userId: "0b7e2c4a-5d1f-4e8b-9a3c-2f6d8e1b4c7a" });
    expect(ondeDaPessoa("nome:Rafael Souza")).toEqual({ userId: null, actorName: "Rafael Souza" });
  });

  it("'sistema': as linhas antigas de rotina, sem usuário e sem nome", () => {
    expect(ondeDaPessoa("sistema")).toEqual({ userId: null, actorName: null });
  });

  it("não colide com quem foi excluído com o nome 'Sistema' ou 'sistema'", () => {
    expect(ondeDaPessoa("nome:Sistema")).toEqual({ userId: null, actorName: "Sistema" });
    expect(ondeDaPessoa("nome:sistema")).toEqual({ userId: null, actorName: "sistema" });
  });
});
