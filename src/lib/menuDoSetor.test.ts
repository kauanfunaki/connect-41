import { describe, expect, it } from "vitest";
import { MAES_COM_AS_FILHAS_NAS_ABAS, MODULE_CATALOG, MODULE_ROUTES, MODULOS_DE_TODA_A_EQUIPE, MODULOS_DO_MENU_GERAL, MODULOS_FORA_DO_MENU, MODULO_NO_LUGAR_DOS_QUADROS, getModuleDef } from "@/lib/module-catalog";
import { comArquivosForaDoAtendimento, comAtendimentoAoClienteEmGrupo, lerOrdemDoMenu, montarMenuDoSetor, telasDoBloco, telasVisiveis, type BlocoDoMenu } from "./menuDoSetor";

// A regra do menu de 05/11/2026 (opção A): grupos por tema em todo setor, grupo
// de uma tela vira tela solta, e a Tela 2 fica recuada sob a Tela 1.

const telas = (...codes: string[]) => codes.map((code) => ({ code, label: MODULE_CATALOG.find((m) => m.code === code)!.label, href: MODULE_ROUTES[code]! }));
/**
 * As telas do menu de um setor como o layout entrega: na ordem do catálogo, sem
 * as de fora do menu, sem o Controle interno, que é o Quadro de tarefas do Geral, e sem
 * a Academia (10/11/2026), que é de toda a equipe e mora no topo.
 */
const doSetor = (setor: string) =>
  telas(...MODULE_CATALOG.filter((m) => m.sectorCode === setor && !MODULOS_FORA_DO_MENU.has(m.code) && !MODULOS_DE_TODA_A_EQUIPE.has(m.code) && m.code !== MODULO_NO_LUGAR_DOS_QUADROS).map((m) => m.code));
/** O menu num formato legível: "Grupo: Mãe (Filha, Filha), Outra" ou "Mãe" solta. */
const desenho = (blocos: BlocoDoMenu[]) =>
  blocos.map((b) => {
    const entrada = (e: { tela: { label: string }; filhas: { label: string }[] }) => e.tela.label + (e.filhas.length ? ` (${e.filhas.map((f) => f.label).join(", ")})` : "");
    return b.tipo === "solta" ? entrada(b.entrada) : `${b.grupo}: ${b.entradas.map(entrada).join(", ")}`;
  });

describe("montarMenuDoSetor", () => {
  // O pedido do Kauan de 09/11/2026, na ordem dele.
  // Avisos da Junta entrou em Operação em 06/12/2026 (MEL-1148), entre Painel e Órgãos; o Acompanhamento dos processos (MEL-1147), no fim.
  it("Societário: Operação e Regularização como grupos; Exigências e prazos, Relatórios e Tarefas automáticas avulsas", () => {
    const esperado = [
      "Operação: Processos, Painel, Avisos da Junta, Órgãos, Acompanhamento dos processos",
      "Regularização: Licenças, Certidões",
      "Exigências e prazos",
      "Relatórios",
      "Tarefas automáticas",
    ];
    const menu = montarMenuDoSetor(doSetor("societario"), undefined, "societario");
    expect(desenho(menu)).toEqual(esperado);
    expect(menu[0]).toMatchObject({ tipo: "grupo", telas: 5 });
    expect(menu[1]).toMatchObject({ tipo: "grupo", telas: 2 });
    // A ordem global dos grupos já dá a mesma: a do setor só a deixa escrita.
    expect(desenho(montarMenuDoSetor(doSetor("societario")))).toEqual(esperado);
  });

  // 16/11/2026 (melhoria-706): as Entregas da Tech saíram do menu — são uma
  // visão do Controle interno, que fica no Geral.
  it("Tech: Orquestrador, Produtividade, Ceci, Chamados e Certificados digitais, todos avulsos", () => {
    const menu = montarMenuDoSetor(doSetor("tech"), undefined, "tech");
    expect(desenho(menu)).toEqual(["Orquestrador", "Produtividade", "Ceci", "Chamados", "Certificados digitais"]);
    expect(menu.every((b) => b.tipo === "solta")).toBe(true);
    expect(doSetor("tech").map((t) => t.href)).not.toContain("/controle-interno/entregas");
    // Sem o setor, valeria a ordem global dos grupos — por isso a do Tech fica escrita.
    expect(desenho(montarMenuDoSetor(doSetor("tech")))[1]).not.toBe("Produtividade");
  });

  it("Tech: o Controle interno não vem na lista do setor — é o Quadro de tarefas do Geral", () => {
    expect(doSetor("tech").map((t) => t.code)).not.toContain(MODULO_NO_LUGAR_DOS_QUADROS);
    expect(MODULE_CATALOG.find((m) => m.code === MODULO_NO_LUGAR_DOS_QUADROS)?.sectorCode).toBe("tech");
  });

  // 06/12/2026 (MEL-1150, menu A do paralelo com o Omie): o Finanças do Omie
  // num grupo só, na ordem do menu dele, com a DRE no fim — um item só, "DRE e
  // orçamento": Competência, Análises e Orçamento são abas da tela, e não filhas no menu.
  it("BPO: Finanças num grupo, na ordem do Omie, com a DRE num item só", () => {
    const menu = montarMenuDoSetor(telas("bpo_dre", "bpo_contas_pagar", "bpo_contas_receber", "bpo_lancamentos", "bpo_fluxo_caixa", "bpo_conciliacao", "bpo_cobranca", "dre_economica", "dre_analises", "dre_orcamento"), undefined, "bpo");
    expect(desenho(menu)).toEqual([
      "Finanças: Contas a pagar, Contas a receber, Lançamentos, Cobrança, Conciliação bancária, Fluxo de caixa, DRE e orçamento",
    ]);
  });

  it("BPO: o menu inteiro nos grupos dos módulos do Omie", () => {
    const menu = desenho(montarMenuDoSetor(doSetor("bpo").filter((t) => !MODULOS_DO_MENU_GERAL.has(t.code)), undefined, "bpo"));
    const grupos = menu.map((linha) => linha.split(":")[0]);
    expect(grupos[0]).toBe("Prévia de fechamento");
    expect(grupos[1]).toBe("Finanças");
    // Vendas e notas com a Emitir NFS-e, as Notas emitidas e os Pedidos de venda;
    // Compras com as Notas a receber e os Pedidos de compra (08/12/2026, módulo 5 do plano do BPO).
    // A Produção (08/12/2026, FUN-1227) logo depois do Estoque, como no Omie.
    expect(grupos.slice(2)).toEqual(["Vendas e notas", "Compras", getModuleDef("bpo_estoque_omie")!.label, getModuleDef("bpo_producao")!.label, "Relatórios", "Cliente", "Cadastros financeiros"]);
    // Os Contratos de serviço (08/12/2026, FUN-1262) depois dos Pedidos de venda.
    expect(menu[2]).toBe("Vendas e notas: Emitir NFS-e, Notas emitidas, Pedidos de venda, Contratos de serviço");
    expect(menu[3]).toBe("Compras: Notas a receber, Pedidos de compra");
  });

  it("BPO: a ordem escolhida no organizador vence a ordem das telas do setor", () => {
    const menu = montarMenuDoSetor(telas("bpo_contas_pagar", "bpo_conciliacao", "bpo_fluxo_caixa"), { grupos: [], telas: ["bpo_fluxo_caixa"] }, "bpo");
    expect(desenho(menu)).toEqual(["Finanças: Fluxo de caixa, Contas a pagar, Conciliação bancária"]);
  });

  it("filha sem a mãe no menu (desligada ou em outro setor) aparece como tela comum", () => {
    expect(desenho(montarMenuDoSetor(telas("dre_economica")))).toEqual(["DRE econômica"]);
  });

  it("toda tela entra uma vez só", () => {
    const todas = telas(...MODULE_CATALOG.map((m) => m.code).filter((c) => MODULE_ROUTES[c]));
    const menu = montarMenuDoSetor(todas);
    // Menos as filhas que abrem pelas abas da mãe (a DRE, 06/12/2026): com a mãe no menu, elas não entram.
    const nasAbas = (c: string) => MAES_COM_AS_FILHAS_NAS_ABAS.has(MODULE_CATALOG.find((m) => m.code === c)?.telaMae ?? "");
    expect(menu.flatMap(telasDoBloco).map((t) => t.code).sort()).toEqual(todas.map((t) => t.code).filter((c) => !nasAbas(c)).sort());
  });
});

// Organizar menu (05/11/2026): o super admin escolhe a ordem dos grupos e das telas.
describe("a ordem escolhida", () => {
  const soc = doSetor("societario");

  it("grupos e telas na ordem escolhida; o que não está na lista vem depois, na ordem de sempre", () => {
    const menu = montarMenuDoSetor(soc, { grupos: ["Regularização", "Automação"], telas: ["societario_certidoes", "societario_orgaos"] }, "societario");
    expect(desenho(menu)).toEqual([
      "Regularização: Certidões, Licenças",
      "Tarefas automáticas",
      // A tela nova que a ordem gravada não cita vem depois das escolhidas, na ordem de sempre.
      "Operação: Órgãos, Processos, Painel, Avisos da Junta, Acompanhamento dos processos",
      "Exigências e prazos",
      "Relatórios",
    ]);
  });

  it("a ordem escolhida vence a do setor, e o resto segue a do setor", () => {
    const menu = montarMenuDoSetor(doSetor("tech"), { grupos: ["Atendimento"], telas: [] }, "tech");
    expect(desenho(menu)).toEqual(["Chamados", "Orquestrador", "Produtividade", "Ceci", "Certificados digitais"]);
  });

  // A ordem gravada antes de 16/11/2026 pode citar as Entregas da Tech, que
  // saíram do catálogo (melhoria-706): o código que não existe mais não muda nada.
  it("código de tela que saiu do catálogo, na ordem gravada, é ignorado", () => {
    const gravada = lerOrdemDoMenu('{"grupos":[],"telas":["tech_entregas","tech_ceci"],"ocultas":["tech_entregas"]}');
    expect(desenho(montarMenuDoSetor(telasVisiveis(doSetor("tech"), gravada), gravada, "tech"))).toEqual(desenho(montarMenuDoSetor(doSetor("tech"), undefined, "tech")));
  });

  it("uma tela não sai do grupo dela nem a filha sai de baixo da mãe, mesmo pedindo", () => {
    const menu = montarMenuDoSetor(soc, { grupos: [], telas: ["societario_painel", "societario_licencas"] });
    expect(desenho(menu).slice(0, 2)).toEqual(["Operação: Painel, Processos, Avisos da Junta, Órgãos, Acompanhamento dos processos", "Regularização: Licenças, Certidões"]);
    const bpo = montarMenuDoSetor(telas("bpo_contas_pagar", "bpo_dre", "dre_economica", "dre_analises"), { grupos: [], telas: ["dre_analises", "bpo_contas_pagar"] });
    // Desde 06/12/2026 (MEL-1150) as duas ficam em Finanças, e as filhas da DRE ficam nas abas dela.
    expect(desenho(bpo)).toEqual(["Finanças: Contas a pagar, DRE e orçamento"]);
  });

  it("sem ordem, o menu de antes", () => {
    expect(montarMenuDoSetor(soc, { grupos: [], telas: [] })).toEqual(montarMenuDoSetor(soc));
  });

  it("a ordem gravada estranha vira a ordem padrão; repetidos e não-texto saem", () => {
    expect(lerOrdemDoMenu(null)).toEqual({ grupos: [], telas: [] });
    expect(lerOrdemDoMenu("não é json")).toEqual({ grupos: [], telas: [] });
    expect(lerOrdemDoMenu('{"grupos":["Contas","Contas",3],"telas":"x"}')).toEqual({ grupos: ["Contas"], telas: [] });
  });

  // MEL-1270 (CodeQL, remote-property-injection): a chave do "dentro" vem do JSON gravado.
  it('"__proto__" no "dentro" gravado vira chave comum e não troca o protótipo', () => {
    const lida = lerOrdemDoMenu('{"grupos":[],"telas":[],"dentro":{"__proto__":["x"],"apoio":["manuais"],"vazio":[]}}');
    expect(Object.getPrototypeOf(lida.dentro)).toBe(Object.prototype);
    expect(Object.keys(lida.dentro ?? {})).toEqual(["__proto__", "apoio"]);
    expect(lida.dentro?.apoio).toEqual(["manuais"]);
  });
});

// 26/11/2026 (melhoria-871): Solicitações e Atendimento viraram o grupo
// "Atendimento" (chave `clientes`) do Geral. A ordem gravada com elas soltas é
// lida no jeito novo.
describe("a ordem gravada com Solicitações e Atendimento soltos", () => {
  it("o grupo entra no lugar da primeira, e a outra sai do Geral", () => {
    const ordem = comAtendimentoAoClienteEmGrupo({ grupos: [], telas: [], geral: ["cadastros", "quadros", "solicitacoes", "chamados", "atendimento", "apoio"] });
    expect(ordem.geral).toEqual(["cadastros", "quadros", "clientes", "chamados", "apoio"]);
    // A ordem em que o setor as tinha vira a de dentro do grupo.
    expect(ordem.dentro).toEqual({ clientes: ["solicitacoes", "atendimento"] });
  });

  it("a escondida pelo olho no Geral continua escondida, agora dentro do grupo", () => {
    const ordem = comAtendimentoAoClienteEmGrupo({ grupos: [], telas: [], geral: ["solicitacoes", "atendimento", "agenda"], ocultasGeral: ["agenda", "atendimento"] });
    expect(ordem.geral).toEqual(["clientes", "agenda"]);
    expect(ordem.ocultasGeral).toEqual(["agenda"]);
    expect(ordem.ocultasDentro).toEqual({ clientes: ["atendimento"] });
  });

  it("a ordem de dentro que o setor já escolheu no grupo vence, e o resto da ordem fica igual", () => {
    const ordem = comAtendimentoAoClienteEmGrupo({
      grupos: ["Contas"],
      telas: ["bpo_contas_pagar"],
      ocultas: ["bpo_dre"],
      geral: ["cadastros", "clientes", "solicitacoes", "atendimento"],
      dentro: { clientes: ["atendimento", "solicitacoes"], apoio: ["manuais", "senhas"] },
    });
    expect(ordem).toEqual({
      grupos: ["Contas"],
      telas: ["bpo_contas_pagar"],
      ocultas: ["bpo_dre"],
      geral: ["cadastros", "clientes"],
      dentro: { clientes: ["atendimento", "solicitacoes"], apoio: ["manuais", "senhas"] },
    });
  });

  it("sem nenhuma na ordem gravada, nada muda — o grupo vai para o fim, como item novo", () => {
    const gravada = { grupos: [], telas: [], geral: ["cadastros", "agenda"], ocultasGeral: ["agenda"] };
    expect(comAtendimentoAoClienteEmGrupo(gravada)).toBe(gravada);
  });
});

// 17/12/2026 (MEL-1418): os Arquivos saíram do grupo e voltaram a ser um item do Geral.
describe("a ordem gravada com os Arquivos dentro do Atendimento", () => {
  it("entram no Geral logo depois dos Cadastros, e saem de dentro do grupo", () => {
    const ordem = comArquivosForaDoAtendimento({ grupos: [], telas: [], geral: ["quadros", "cadastros", "clientes"], dentro: { clientes: ["arquivos", "solicitacoes"], apoio: ["senhas"] } });
    expect(ordem).toEqual({ grupos: [], telas: [], geral: ["quadros", "cadastros", "arquivos", "clientes"], dentro: { clientes: ["solicitacoes"], apoio: ["senhas"] } });
  });

  it("escondidos no grupo, continuam escondidos no Geral", () => {
    expect(comArquivosForaDoAtendimento({ grupos: [], telas: [], ocultasDentro: { clientes: ["arquivos"] } })).toEqual({ grupos: [], telas: [], ocultasGeral: ["arquivos"] });
  });

  it("sem Cadastros na ordem, vão para o começo; sem ordem do Geral, nada muda", () => {
    expect(comArquivosForaDoAtendimento({ grupos: [], telas: [], geral: ["agenda"] }).geral).toEqual(["arquivos", "agenda"]);
    const padrao = { grupos: ["Contas"], telas: [] };
    expect(comArquivosForaDoAtendimento(padrao)).toBe(padrao);
  });

  it("vale na leitura da ordem gravada, e ler de novo o que foi convertido não muda nada", () => {
    const lida = lerOrdemDoMenu(JSON.stringify({ grupos: [], telas: [], geral: ["cadastros", "quadros", "clientes"], dentro: { clientes: ["atendimento", "arquivos"] }, ocultasDentro: { clientes: ["arquivos"] } }));
    expect(lida).toEqual({ grupos: [], telas: [], geral: ["cadastros", "arquivos", "quadros", "clientes"], dentro: { clientes: ["atendimento"] }, ocultasGeral: ["arquivos"] });
    expect(lerOrdemDoMenu(JSON.stringify(lida))).toEqual(lida);
  });
});
