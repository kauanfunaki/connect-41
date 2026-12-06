import { describe, expect, it } from "vitest";
import {
  RESPONSAVEL_EU,
  RESPONSAVEL_NENHUM,
  RESPONSAVEL_TODOS,
  agruparPorTipo,
  contarPorTipo,
  filtrarItens,
  lerFiltrosDoPainel,
  lerRecorte,
  opcoesDosFiltros,
  ordenarFila,
  textoDoPrazoEmDias,
  type ItemDaFila,
} from "./painelDoSetor";

// O painel do Societário (04/11/2026, lote D dos ajustes de 03/11).

const item = (p: Partial<ItemDaFila> & Pick<ItemDaFila, "chave" | "tipo">): ItemDaFila => ({
  titulo: p.chave,
  detalhe: "",
  selo: "",
  tom: "atencao",
  href: "/",
  peso: 0,
  ...p,
});

describe("a fila do dia", () => {
  it("parado e exigência vencida primeiro; depois estourado, exigência da semana, licença vencida, certidão e licença a renovar", () => {
    const fila = ordenarFila([
      item({ chave: "licenca-renovar", tipo: "licenca", peso: 20 }),
      item({ chave: "certidao", tipo: "certidao" }),
      item({ chave: "licenca-vencida", tipo: "licenca", peso: -3, urgente: true }),
      item({ chave: "exigencia-semana", tipo: "exigencia", peso: 4 }),
      item({ chave: "estourado", tipo: "estourado", peso: 2 }),
      item({ chave: "exigencia-hoje", tipo: "exigencia", peso: 0, urgente: true }),
      item({ chave: "parado-17", tipo: "parado", peso: 17 }),
      item({ chave: "parado-25", tipo: "parado", peso: 25 }),
    ]);
    expect(fila.map((i) => i.chave)).toEqual([
      "parado-25",
      "parado-17",
      "exigencia-hoje",
      "estourado",
      "exigencia-semana",
      "licenca-vencida",
      "certidao",
      "licenca-renovar",
    ]);
  });

  it("o prazo em dias", () => {
    expect(textoDoPrazoEmDias(0)).toBe("vence hoje");
    expect(textoDoPrazoEmDias(1)).toBe("vence em 1 dia");
    expect(textoDoPrazoEmDias(5)).toBe("vence em 5 dias");
    expect(textoDoPrazoEmDias(-1)).toBe("venceu há 1 dia");
    expect(textoDoPrazoEmDias(-4)).toBe("venceu há 4 dias");
  });
});

// Filtros e recorte (06/12/2026, MEL-1148 — escolha A do ponto 18).
describe("os filtros e o recorte do painel", () => {
  const ana = { id: "u-ana", nome: "Ana" };
  const bia = { id: "u-bia", nome: "Bia" };
  const alteracao = { id: "t-alt", nome: "Alteração contratual" };
  const baixa = { id: "t-bai", nome: "Baixa" };
  const junta = { id: "o-junta", nome: "Junta Comercial" };
  const prefeitura = { id: "o-pref", nome: "Prefeitura" };
  const empresaA = { id: "c-a", nome: "Empresa A" };
  const empresaB = { id: "c-b", nome: "Empresa B" };

  const itens: ItemDaFila[] = [
    item({ chave: "parado-ana", tipo: "parado", peso: 12, responsavel: ana, tipoDoProcesso: alteracao, orgao: junta, empresa: empresaA }),
    item({ chave: "exigencia-bia", tipo: "exigencia", peso: 2, responsavel: bia, tipoDoProcesso: baixa, orgao: prefeitura, empresa: empresaB }),
    item({ chave: "estourado-sem-dono", tipo: "estourado", peso: 3, responsavel: null, tipoDoProcesso: alteracao, orgao: null, empresa: empresaB }),
    item({ chave: "licenca", tipo: "licenca", peso: 10, orgao: prefeitura, empresa: empresaA }),
    item({ chave: "certidao", tipo: "certidao", empresa: empresaB }),
  ];
  const chaves = (l: ItemDaFila[]) => l.map((i) => i.chave);
  const filtros = (p: Record<string, string>) => lerFiltrosDoPainel(p);

  it("abre em \"Eu e sem responsável\": o que é da pessoa e o que não é de ninguém", () => {
    expect(lerFiltrosDoPainel({}).responsavel).toBe(RESPONSAVEL_EU);
    expect(chaves(filtrarItens(itens, filtros({}), ana.id))).toEqual(["parado-ana", "estourado-sem-dono", "licenca", "certidao"]);
    expect(chaves(filtrarItens(itens, filtros({}), bia.id))).toEqual(["exigencia-bia", "estourado-sem-dono", "licenca", "certidao"]);
  });

  it("Todos, Sem responsável e uma pessoa", () => {
    expect(filtrarItens(itens, filtros({ responsavel: RESPONSAVEL_TODOS }), ana.id)).toHaveLength(5);
    expect(chaves(filtrarItens(itens, filtros({ responsavel: RESPONSAVEL_NENHUM }), ana.id))).toEqual(["estourado-sem-dono", "licenca", "certidao"]);
    expect(chaves(filtrarItens(itens, filtros({ responsavel: bia.id }), ana.id))).toEqual(["exigencia-bia"]);
  });

  it("tipo, órgão e empresa tiram o item que não tem o campo", () => {
    const todos = { responsavel: RESPONSAVEL_TODOS };
    expect(chaves(filtrarItens(itens, filtros({ ...todos, tipo: alteracao.id }), null))).toEqual(["parado-ana", "estourado-sem-dono"]);
    expect(chaves(filtrarItens(itens, filtros({ ...todos, orgao: prefeitura.id }), null))).toEqual(["exigencia-bia", "licenca"]);
    expect(chaves(filtrarItens(itens, filtros({ ...todos, empresa: empresaB.id }), null))).toEqual(["exigencia-bia", "estourado-sem-dono", "certidao"]);
    expect(chaves(filtrarItens(itens, filtros({ ...todos, empresa: empresaB.id, tipo: alteracao.id }), null))).toEqual(["estourado-sem-dono"]);
  });

  it("os números contam o que passou nos filtros", () => {
    expect(contarPorTipo(filtrarItens(itens, filtros({ responsavel: RESPONSAVEL_NENHUM }), null))).toEqual({ parado: 0, exigencia: 0, estourado: 1, licenca: 1, certidao: 1 });
  });

  it("o recorte é um dos números; o resto não vale", () => {
    expect(lerRecorte("parado")).toBe("parado");
    expect(lerRecorte(["licenca", "parado"])).toBe("licenca");
    expect(lerRecorte("robo")).toBeNull();
    expect(lerRecorte(undefined)).toBeNull();
  });

  it("sem recorte, a lista vem agrupada por tipo, na ordem dos números", () => {
    const grupos = agruparPorTipo([...itens].reverse());
    expect(grupos.map((g) => g.tipo)).toEqual(["parado", "exigencia", "estourado", "licenca", "certidao"]);
    expect(agruparPorTipo([itens[3], itens[0]]).map((g) => g.tipo)).toEqual(["parado", "licenca"]);
  });

  it("as opções dos filtros vêm dos itens, sem repetir, em ordem alfabética", () => {
    const o = opcoesDosFiltros(itens);
    expect(o.responsaveis.map((r) => r.nome)).toEqual(["Ana", "Bia"]);
    expect(o.tipos.map((t) => t.nome)).toEqual(["Alteração contratual", "Baixa"]);
    expect(o.orgaos.map((t) => t.nome)).toEqual(["Junta Comercial", "Prefeitura"]);
    expect(o.empresas.map((t) => t.nome)).toEqual(["Empresa A", "Empresa B"]);
  });
});
