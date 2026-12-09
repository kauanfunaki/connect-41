// O Omie simulado das ordens de serviço (09/12/2026, MEL-1292) — para o Kauan
// testar a Nova NFS-e no localhost sem uma conta do Omie de verdade: incluir a
// OS, faturar, acompanhar a situação da nota e cancelar. Puro; quem o liga é
// ./simulado.ts, com o mesmo `OMIE_SIMULADO`.
//
// As OS vivem na memória do servidor, como um Omie de bolso: começam com as do
// arquivo `servicos/os/ListarOS.json` da pasta (a "última OS do tomador" que
// preenche os grupos) e crescem com cada emissão. Reiniciar o next dev volta
// tudo ao arquivo.
//
// Responde, no formato da documentação (ver ./emissao.ts):
//   servicos/os:  IncluirOS, ListarOS, ConsultarOS, StatusOS;
//   servicos/osp: FaturarOS, CancelarOS.
//
// O `IncluirOS` confere a estrutura como o Omie: tag fora do tipo complexo
// volta "Tag [X] não faz parte da estrutura do tipo complexo [Y]!", e os campos
// que a documentação diz serem "apenas para consulta" (os valores do IBS e da
// CBS) são recusados. Os nomes das tags são os da documentação pública de
// servicos/os (https://app.omie.com.br/api/v1/servicos/os/, lida em
// 09/12/2026). Nota faturada aqui sai em homologação (`cAmbiente` "H"): não
// entra no acervo fiscal.
//
// Erros de exemplo: nº do pedido "ERRO" na inclusão; desconto do tamanho do
// valor do item (regra do simulado, não da documentação).

import type { RespostaSimulada } from "./simuladoRegras";

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const texto = (v: unknown): string => (v === null || v === undefined || typeof v === "object" ? "" : String(v).trim());
const numero = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(texto(v).replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};

/** As tags de cada tipo complexo do `osCadastro`, como a documentação lista. */
const ESTRUTURA: Record<string, readonly string[]> = {
  osCadastro: ["Cabecalho", "InformacoesAdicionais", "Email", "Departamentos", "ServicosPrestados", "Parcelas", "Observacoes", "InfoCadastro", "despesasReembolsaveis", "produtosUtilizados", "Tarefas", "Caracteristicas", "Configuracoes"],
  Cabecalho: ["cCodIntOS", "nCodOS", "cNumOS", "cCodIntCli", "nCodCli", "dDtPrevisao", "cEtapa", "nCodVend", "nQtdeParc", "cCodParc", "cDescParc", "nValorTotal", "nValorTotImpRet", "nCodCtr"],
  InformacoesAdicionais: ["cCodCateg", "nCodCC", "cNumPedido", "cNumContrato", "cContato", "cDadosAdicNF", "cCodObra", "cCodART", "nCodProj", "cCidPrestServ", "dDataRps", "cNumRecibo", "cUsoConsumo", "nIdDestinatario", "DetalhesNfse"],
  DetalhesNfse: ["Eventos", "cCidIncidencia", "PrestacaoServico", "Imovel", "Obra", "Geral"],
  ServicosPrestados: [
    "nCodServico", "cCodIntServico", "cTribServ", "cCodServMun", "cCodServLC116", "nQtde", "nValUnit", "cTpDesconto", "nValorDesconto", "nAliqDesconto",
    "nValorOutrasRetencoes", "nValorAcrescimos", "cDescServ", "cRetemISS", "cDadosAdicItem", "cNbs", "impostos", "DeducoesIss", "cNaoGerarFinanceiro",
    "cCodCategItem", "nSeqItem", "nIdItem", "cAcaoItem", "viaUnica", "cReembolso", "cCodigo",
  ],
  impostos: [
    "cFixarISS", "nAliqISS", "nBaseISS", "nTotDeducao", "nValorDeducao", "nValorISS", "cUtilizaValorImposto", "cFixarIRRF", "nAliqIRRF", "nValorIRRF",
    "nValorDeducaoIRRF", "cRetemIRRF", "cFixarPIS", "nAliqPIS", "nValorPIS", "cRetemPIS", "cFixarCOFINS", "nAliqCOFINS", "nValorCOFINS", "cRetemCOFINS",
    "cFixarCSLL", "nAliqCSLL", "nValorCSLL", "cRetemCSLL", "cFixarINSS", "nAliqINSS", "nValorINSS", "cRetemINSS", "nAliqRedBaseINSS", "nAliqRedBaseCOFINS",
    "nAliqRedBasePIS", "lDeduzISS", "cCST", "cClassTrib", "nAliqIbsUf", "nAliqIbsMun", "nPercReducaoIbsUf", "nPercReducaoIbsMun", "nAliqCbs", "nPercReducaoCbs",
    "cIndOPer", "nValorIbsUf", "nValorIbsMun", "nValorCbs", "cManCbs", "cManIbsMun", "cManIbsUf", "nBaseCalcIbsCbs", "nAliqFederalIBPT", "nAliqEstadualIBPT",
    "nAliqMunicipalIBPT", "cCstPIS", "nAliqApuPIS", "cCstCOFINS", "nAliqApuCOFINS",
  ],
  Departamentos: ["cCodDepto", "nPerc", "nValor", "nValorFixo"],
  Email: ["cEnvRecibo", "cEnvLink", "cEnvBoleto", "cEnvPix", "cEnviarPara", "cEnvViaUnica"],
  Parcelas: ["nParcela", "dDtVenc", "nValor", "nPercentual", "nDias", "tipo_documento", "meio_pagamento", "nsu", "nao_gerar_boleto", "parcela_adiantamento", "categoria_adiantamento", "conta_corrente_adiantamento"],
};

/** "Não deve ser informado na Inclusão/Alteração. Campo disponível apenas para consulta." */
const SO_CONSULTA = new Set(["nValorIbsUf", "nValorIbsMun", "nValorCbs", "cManCbs", "cManIbsMun", "cManIbsUf", "nBaseCalcIbsCbs"]);

/** Os tamanhos de texto da documentação que a Nova NFS-e manda. */
const TAMANHOS: Record<string, number> = { cNbs: 9, cCST: 3, cClassTrib: 6, cIndOPer: 6, cCodDepto: 40, cNumPedido: 30, cNumContrato: 20, cCidPrestServ: 40, cCodCateg: 20 };

const falha = (mensagem: string): RespostaSimulada => ({ status: 500, corpo: { faultstring: mensagem, faultcode: "SOAP-ENV:Client-Simulado" } });
const ok = (corpo: Obj): RespostaSimulada => ({ status: 200, corpo });

/**
 * A estrutura do pedido, tag a tag, contra a documentação. Volta a mensagem de
 * erro do jeito do Omie, ou `null` quando a estrutura bate.
 */
export function conferirEstruturaDaOS(param: Obj): string | null {
  const conferir = (valor: unknown, tipo: string): string | null => {
    const lista = Array.isArray(valor) ? valor : [valor];
    for (const item of lista) {
      const o = obj(item);
      for (const [tag, v] of Object.entries(o)) {
        const permitidas = ESTRUTURA[tipo];
        if (!permitidas.includes(tag)) return `ERROR: Tag [${tag}] não faz parte da estrutura do tipo complexo [${tipo}]!`;
        if (SO_CONSULTA.has(tag)) return `ERROR: A tag [${tag}] não deve ser informada na inclusão: campo disponível apenas para consulta!`;
        const max = TAMANHOS[tag];
        if (max && texto(v).length > max) return `ERROR: O conteúdo da tag [${tag}] passa de ${max} caracteres!`;
        if (ESTRUTURA[tag] && v && typeof v === "object") {
          const erro = conferir(v, tag);
          if (erro) return erro;
        }
      }
    }
    return null;
  };
  return conferir(param, "osCadastro");
}

export type EstadoDasOSSimuladas = { os: Map<string, Obj>; proximo: number; nfse: number; semeado: boolean };

export function novoEstadoDasOS(): EstadoDasOSSimuladas {
  return { os: new Map(), proximo: 880101, nfse: 5001, semeado: false };
}

export function ehChamadaDasOS(modulo: string): boolean {
  return modulo === "servicos/os" || modulo === "servicos/osp";
}

/** As OS do arquivo viram as iniciais (uma vez por servidor). */
export function semearDasOS(estado: EstadoDasOSSimuladas, corpoDaLista: unknown): void {
  if (estado.semeado) return;
  estado.semeado = true;
  const lista = obj(corpoDaLista).osCadastro;
  for (const item of Array.isArray(lista) ? lista : []) {
    const os = structuredClone(obj(item));
    const id = texto(obj(os.Cabecalho).nCodOS);
    if (id && id !== "0") estado.os.set(id, os);
  }
}

function acharOS(estado: EstadoDasOSSimuladas, p: Obj): [string, Obj] | null {
  const id = texto(p.nCodOS);
  const integracao = texto(p.cCodIntOS);
  for (const [k, os] of estado.os) {
    if ((id && id !== "0" && k === id) || (integracao && texto(obj(os.Cabecalho).cCodIntOS) === integracao)) return [k, os];
  }
  return null;
}

function dataEHora(agora: Date): { data: string; hora: string } {
  const sp = new Date(agora.getTime() - 3 * 60 * 60 * 1000).toISOString();
  return { data: `${sp.slice(8, 10)}/${sp.slice(5, 7)}/${sp.slice(0, 4)}`, hora: sp.slice(11, 19) };
}

function statusDaOS(os: Obj): Obj {
  const cab = obj(os.Cabecalho);
  const info = obj(os.InfoCadastro);
  return {
    nCodOS: numero(cab.nCodOS),
    cCodIntOS: texto(cab.cCodIntOS),
    cNumOS: texto(cab.cNumOS),
    cFaturada: texto(info.cFaturada) || "N",
    cCancelada: texto(info.cCancelada) || "N",
    cAmbiente: texto(info.cAmbiente) || "H",
    dDtFat: texto(info.dDtFat),
    cHrFat: texto(info.cHrFat),
    ListaRpsNfse: Array.isArray(os.ListaRpsNfse) ? os.ListaRpsNfse : [],
  };
}

export function respostaDasOS(estado: EstadoDasOSSimuladas, modulo: string, call: string, p: Obj, agora = new Date()): RespostaSimulada {
  if (modulo === "servicos/os" && call === "IncluirOS") {
    const erro = conferirEstruturaDaOS(p);
    if (erro) return falha(`${erro} (Omie simulado)`);
    const cab = obj(p.Cabecalho);
    const info = obj(p.InformacoesAdicionais);
    const itens = Array.isArray(p.ServicosPrestados) ? p.ServicosPrestados.map(obj) : [];
    const integracao = texto(cab.cCodIntOS);
    if (!integracao) return falha("ERROR: Tag [cCodIntOS] não informada! (Omie simulado)");
    if (acharOS(estado, { cCodIntOS: integracao })) return falha(`ERROR: Ordem de Serviço já cadastrada para o código de integração [${integracao}]! (Omie simulado)`);
    if (!texto(cab.nCodCli)) return falha("ERROR: Cliente não informado na OS! (Omie simulado)");
    if (!texto(info.cCodCateg)) return falha("ERROR: Categoria não informada na OS! (Omie simulado)");
    if (itens.length === 0 || itens.some((i) => !texto(i.nCodServico))) return falha("ERROR: Serviço não informado na OS! (Omie simulado)");
    if (texto(info.cNumPedido).toUpperCase() === "ERRO") return falha("ERROR: Pedido recusado — erro de exemplo do Omie simulado (nº do pedido \"ERRO\").");
    for (const i of itens) {
      const total = numero(i.nQtde || 1) * numero(i.nValUnit);
      if (texto(i.cTpDesconto) && !["P", "V"].includes(texto(i.cTpDesconto))) return falha("ERROR: Tipo de desconto inválido: use P ou V! (Omie simulado)");
      if (numero(i.nValorDesconto) >= total && numero(i.nValorDesconto) > 0) return falha("ERROR: O desconto não pode ser igual ou maior que o valor do serviço! (Omie simulado)");
    }
    for (const d of Array.isArray(p.Departamentos) ? p.Departamentos.map(obj) : []) {
      if (texto(d.nValorFixo) && !["S", "N"].includes(texto(d.nValorFixo))) return falha("ERROR: nValorFixo inválido: use S ou N! (Omie simulado)");
    }
    const nCodOS = estado.proximo++;
    const cNumOS = String(nCodOS - 880000).padStart(6, "0");
    const { data, hora } = dataEHora(agora);
    const os: Obj = {
      ...structuredClone(p),
      Cabecalho: { ...cab, nCodOS, cNumOS },
      InfoCadastro: { cFaturada: "N", cCancelada: "N", cAmbiente: "H", dDtInc: data, cHrInc: hora, cOrigem: "API" },
    };
    estado.os.set(String(nCodOS), os);
    return ok({ cCodIntOS: integracao, nCodOS, cNumOS, cCodStatus: "0", cDescStatus: "Ordem de Serviço cadastrada com sucesso! (Omie simulado)" });
  }

  if (modulo === "servicos/os" && call === "ListarOS") {
    const cliente = texto(p.filtrar_por_cliente);
    const todas = [...estado.os.values()]
      .filter((os) => !cliente || texto(obj(os.Cabecalho).nCodCli) === cliente)
      .sort((a, b) => numero(obj(b.Cabecalho).nCodOS) - numero(obj(a.Cabecalho).nCodOS));
    const porPagina = Math.max(1, Math.min(500, numero(p.registros_por_pagina) || 50));
    const pagina = Math.max(1, numero(p.pagina) || 1);
    const fatia = todas.slice((pagina - 1) * porPagina, pagina * porPagina);
    if (fatia.length === 0) return falha(`ERROR: Não existem registros para a página [${pagina}]! (Omie simulado)`);
    return ok({ pagina, total_de_paginas: Math.ceil(todas.length / porPagina), registros: fatia.length, total_de_registros: todas.length, osCadastro: fatia });
  }

  if (modulo === "servicos/os" && (call === "ConsultarOS" || call === "StatusOS")) {
    const achada = acharOS(estado, p);
    if (!achada) return falha("ERROR: Ordem de Serviço não cadastrada! (Omie simulado)");
    return ok(call === "ConsultarOS" ? achada[1] : statusDaOS(achada[1]));
  }

  if (modulo === "servicos/osp" && (call === "FaturarOS" || call === "CancelarOS")) {
    const achada = acharOS(estado, p);
    if (!achada) return falha("ERROR: Ordem de Serviço não cadastrada! (Omie simulado)");
    const [nCodOS, os] = achada;
    const info = obj(os.InfoCadastro);
    if (texto(info.cCancelada) === "S") return falha("ERROR: Ordem de Serviço cancelada! (Omie simulado)");
    const { data, hora } = dataEHora(agora);
    if (call === "FaturarOS") {
      if (texto(info.cFaturada) === "S") return falha("ERROR: Ordem de Serviço já faturada! (Omie simulado)");
      os.InfoCadastro = { ...info, cFaturada: "S", dDtFat: data, cHrFat: hora };
      // A prefeitura "autoriza" na hora: o RPS 004 com o número da NFS-e.
      os.ListaRpsNfse = [{ cStatusRps: "004", cStatusLote: "004", nNfse: String(estado.nfse++), cCodVerif: "SIMULADO", cCNPJ: "", danfe: "", mensagens: [] }];
      return ok({ nCodOS: Number(nCodOS), cCodStatus: "0", cDescStatus: "Ordem de Serviço faturada com sucesso! (Omie simulado)" });
    }
    os.InfoCadastro = { ...info, cCancelada: "S", dDtCanc: data, cHrCanc: hora };
    const rps = Array.isArray(os.ListaRpsNfse) ? os.ListaRpsNfse.map(obj) : [];
    os.ListaRpsNfse = rps.map((r) => ({ ...r, cStatusRps: "005", cStatusLote: "005" }));
    return ok({ nCodOS: Number(nCodOS), cCodStatus: "0", cDescStatus: "Ordem de Serviço cancelada com sucesso! (Omie simulado)" });
  }

  return falha(`ERROR: O Omie simulado não tem resposta para ${modulo} ${call}. (Omie simulado)`);
}
