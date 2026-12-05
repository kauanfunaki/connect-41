import { describe, expect, it } from "vitest";
import type { ArquivoDoMotor, DecisaoDoMotor } from "@/lib/sped/motor";
import {
  abaDaEntrega, abaDoEnvio, arquivoDaValidacao, conteudoDoArquivo, debitoDaEntrega, entregueDaLinha, extracaoDoArquivo, linhasDeRegistro, linhasDoQueFoiEntregue, novosDaImportacao,
  nuncaPreValidados, origemDaImportacao, outraOrigem, preValidacaoDoArquivo, rotuloDoValidar, vereditoDaValidacao, vigenciaDoArquivo,
} from "./enviarEEntrega";

// Enviar documentos e Entrega do Fiscal (04/12/2026, MIG-1056, fase 2). Dados de exemplo.

const validacao = (estado: ArquivoDoMotor["validacao"]["estado"], erros: number | null = null) => ({ estado, erros, advertencias: null, id: null, iniciado_em: null, concluido_em: null, mensagem: null });

describe("Enviar documentos", () => {
  it("abre na aba de enviar quando a aba falta ou é desconhecida", () => {
    expect(abaDoEnvio(undefined)).toBe("enviar");
    expect(abaDoEnvio("quarentena")).toBe("enviar");
    expect(abaDoEnvio("importacoes")).toBe("importacoes");
    expect(abaDoEnvio("recusados")).toBe("recusados");
  });
  it("a origem do envio pela tela vira “Enviado por”; o resto fica com o texto do motor", () => {
    expect(origemDaImportacao({ origem: "connect: envio de Pessoa Exemplo", host: null, dry_run: false })).toBe("Enviado por Pessoa Exemplo");
    expect(origemDaImportacao({ origem: "busca automática do mês", host: "agente-1", dry_run: false })).toBe("busca automática do mês");
    expect(origemDaImportacao({ origem: "", host: null, dry_run: true })).toBe("— (simulação)");
  });
  it("novos são as CT-e e NF-e gravadas", () => {
    expect(novosDaImportacao({ gravados_cte: 3, gravados_nfe: 179 })).toBe(182);
  });
});

describe("Entrega › SPED gerados", () => {
  it("vigência e finalidade pelo que o motor registrou", () => {
    expect(vigenciaDoArquivo({ considerado: true, superado_por: null, retificadora: false }).map((m) => m.texto)).toEqual(["Vigente", "Original"]);
    expect(vigenciaDoArquivo({ considerado: false, superado_por: 281, retificadora: true }).map((m) => [m.tom, m.texto])).toEqual([["neutro", "Superado por #281"], ["atencao", "Retificadora"]]);
    expect(vigenciaDoArquivo({ considerado: false, superado_por: null, retificadora: null }).map((m) => m.texto)).toEqual(["Não considerado"]);
  });
  it("conteúdo: CT-e e NF-e quando contados, senão as linhas", () => {
    expect(conteudoDoArquivo({ qtd_cte: 12480, qtd_nfe: 3215, qtd_linhas: 9 })).toBe("12.480 CT-e · 3.215 NF-e");
    expect(conteudoDoArquivo({ qtd_cte: null, qtd_nfe: null, qtd_linhas: 15350 })).toBe("15.350 linhas");
    expect(conteudoDoArquivo({ qtd_cte: null, qtd_nfe: null, qtd_linhas: null })).toBe("—");
  });
  it("extração: os CT-e com erro na geração; sem contagem, nada", () => {
    expect(extracaoDoArquivo({ qtd_erros_cte: 0 })).toEqual({ tom: "sucesso", texto: "Sem erro pendente" });
    expect(extracaoDoArquivo({ qtd_erros_cte: 2 })).toEqual({ tom: "perigo", texto: "Gerado com 2 erros" });
    expect(extracaoDoArquivo({ qtd_erros_cte: null })).toBeNull();
  });
  it("pré-validação: nunca, validando, zero erros, erros e falha", () => {
    expect(preValidacaoDoArquivo({ validacao: validacao("nao_validado") })).toBeNull();
    expect(preValidacaoDoArquivo({ validacao: validacao("validando") })?.texto).toBe("Validando");
    expect(preValidacaoDoArquivo({ validacao: validacao("ok", 0) })).toEqual({ tom: "sucesso", texto: "Zero erros" });
    expect(preValidacaoDoArquivo({ validacao: validacao("ok", 3) })).toEqual({ tom: "perigo", texto: "3 erros" });
    expect(preValidacaoDoArquivo({ validacao: validacao("erro", null) })).toEqual({ tom: "perigo", texto: "Falhou" });
  });
  it("o aviso só conta o que pode ser pré-validado (o EFD Contribuições ainda não pode)", () => {
    expect(nuncaPreValidados([
      { obrigacao: "icms_ipi", validacao: validacao("nao_validado") },
      { obrigacao: "icms_ipi", validacao: validacao("ok", 0) },
      { obrigacao: "contribuicoes", validacao: validacao("nao_validado") },
    ])).toEqual({ nunca: 1, total: 2 });
  });
});

describe("Entrega › Validação", () => {
  it("abre em SPED gerados sem aba ou com aba desconhecida; ?aba=entregas continua valendo", () => {
    expect(abaDaEntrega(undefined)).toBe("arquivos");
    expect(abaDaEntrega("dominio")).toBe("arquivos");
    expect(abaDaEntrega("validacao")).toBe("validacao");
    expect(abaDaEntrega("entregas")).toBe("entregas");
  });
  it("o arquivo aberto: o pedido, senão o primeiro vigente, senão o primeiro; só ICMS/IPI", () => {
    const lista = [
      { id: 10, obrigacao: "contribuicoes" as const, considerado: true },
      { id: 11, obrigacao: "icms_ipi" as const, considerado: false },
      { id: 12, obrigacao: "icms_ipi" as const, considerado: true },
    ];
    expect(arquivoDaValidacao(lista, 11)?.id).toBe(11);
    expect(arquivoDaValidacao(lista, 10)?.id).toBe(12);
    expect(arquivoDaValidacao(lista, null)?.id).toBe(12);
    expect(arquivoDaValidacao([lista[1]], null)?.id).toBe(11);
    expect(arquivoDaValidacao([lista[0]], null)).toBeNull();
  });
  it("o veredito com as palavras do SPED Generator", () => {
    expect(vereditoDaValidacao(null)).toBeNull();
    expect(vereditoDaValidacao({ estado: "nao_validado" })).toBeNull();
    expect(vereditoDaValidacao({ estado: "validando" })?.tom).toBe("marca");
    expect(vereditoDaValidacao({ estado: "ok", erros: 0 })).toEqual({ tom: "sucesso", texto: "Pronto pro PVA nas checagens conhecidas" });
    expect(vereditoDaValidacao({ estado: "ok", erros: 3 })).toEqual({ tom: "perigo", texto: "Não mande pro PVA ainda" });
    expect(vereditoDaValidacao({ estado: "erro", erros: 2 })?.texto).toBe("Não mande pro PVA ainda");
    expect(vereditoDaValidacao({ estado: "erro", erros: null })?.texto).toBe("A validação falhou");
  });
  it("linhas de registro: as da rodada; sem elas, as do arquivo", () => {
    expect(linhasDeRegistro({ total_registros: 48112 }, { qtd_linhas: 9 })).toBe(48112);
    expect(linhasDeRegistro({ total_registros: "x" }, { qtd_linhas: 9 })).toBe(9);
    expect(linhasDeRegistro(null, { qtd_linhas: null })).toBeNull();
  });
  it("Validar na primeira vez, Revalidar depois", () => {
    expect(rotuloDoValidar({ validacao: validacao("nao_validado") })).toBe("Validar");
    expect(rotuloDoValidar({ validacao: validacao("ok", 0) })).toBe("Revalidar");
  });
});

describe("Entrega › O que foi entregue", () => {
  const estabs = [{ cnpj: "11222333000181", uf: "SP", companyNome: "Exemplo Matriz" }, { cnpj: "11222333000262", uf: "PR", companyNome: "Exemplo Filial" }];
  const decisao = (cnpj: string, competencia: string, valor: Record<string, unknown>, decidido_por: string | null = null): DecisaoDoMotor => ({ chave: { obrigacao: "icms_ipi", cnpj, competencia }, valor, decidido_por, atualizado_em: null });
  it("uma linha por decisão dos estabelecimentos visíveis, com o débito do E110 guardado", () => {
    const linhas = linhasDoQueFoiEntregue([
      decisao("11222333000262", "2026-10", { origem: "dominio", motivo: "escolha do fiscal", arquivo: "Domínio #77", automatico: false, numeros: null }, "Pessoa Exemplo"),
      decisao("11222333000181", "2026-10", { origem: "nosso", motivo: "regra: nosso sem erro", arquivo: "SPED gerado #281", automatico: true, numeros: { e110: { VL_TOT_DEBITOS: 79240.1 } } }),
      decisao("99888777000100", "2026-10", { origem: "nosso" }),
    ], estabs);
    expect(linhas.map((l) => [l.uf, l.origem, l.arquivo, l.debito, l.automatico, l.decididoPor])).toEqual([
      ["PR", "dominio", "Domínio #77", null, false, "Pessoa Exemplo"],
      ["SP", "nosso", "SPED gerado #281", 79240.1, true, null],
    ]);
  });
  it("o débito só é lido: número ou texto decimal; o resto fica sem valor", () => {
    expect(debitoDaEntrega({ e110: { VL_TOT_DEBITOS: "145248.00" } })).toBe(145248);
    expect(debitoDaEntrega({ e110: { VL_TOT_DEBITOS: "abc" } })).toBeNull();
    expect(debitoDaEntrega({ cte: 3 })).toBeNull();
    expect(debitoDaEntrega(null)).toBeNull();
  });
  it("o selo e o “marcar” do outro lado", () => {
    expect(entregueDaLinha("nosso").texto).toBe("Nosso");
    expect(entregueDaLinha("dominio").texto).toBe("Domínio");
    expect(entregueDaLinha("nenhum").texto).toBe("Não entregue");
    expect([outraOrigem("nosso"), outraOrigem("dominio"), outraOrigem("nenhum")]).toEqual(["dominio", "nosso", null]);
  });
});
