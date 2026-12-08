// Contratos de Serviço do Omie (08/12/2026, FUN-1262; módulo 8 do plano do
// BPO no jeito do Omie, MEL-1150, fase 5). Pedido da Amanda no retorno do BPO
// de 08/12: nenhum cliente usa hoje, mas o Connect precisa ter.
//
// No Omie, a mensalidade é cadastrada uma vez (cliente, serviços, valor, dia do
// faturamento, vigência) e o Omie fatura o contrato sozinho: gera a NFS-e, a
// conta a receber e o boleto. O Connect cadastra e acompanha — não fatura por
// conta própria. **Não confundir** com os contratos e honorários do próprio
// escritório (MEL-1149).
//
// Aqui, puro (a tela importa): a tradução das respostas do Omie, as regras da
// tela (situação, próximo faturamento, resumo) e os parâmetros das gravações
// com a prévia. A leitura e o espelho estão em ./contratosServidor.ts; o fluxo
// de cada gravação, em ./contratosNoOmieFluxo.ts, pela base ./gravacaoServidor.ts.
//
// Os nomes vêm da documentação pública, lida em 08/12/2026
// (app.omie.com.br/api/v1/servicos/contrato/, …/contratofat/, …/contratolote/,
// …/contratotpfat/ e financas/mf/):
// - `servicos/contrato`: IncluirContrato, AlterarContrato, UpsertContrato,
//   ConsultarContrato (`contratoChave`), ListarContratos (`pagina`,
//   `registros_por_pagina`, `contratoCadastro[]`, `total_de_paginas`) e
//   ExcluirItem. O `contratoCadastro` tem `cabecalho` (nCodCtr, cCodIntCtr,
//   nCodCli, cNumCtr, cCodSit, dVigInicial, dVigFinal, nDiaFat, nValTotMes,
//   cTipoFat), `departamentos[]` (cCodDep, cDesDep, nValDep, nPerDep),
//   `infAdic` (cCodCateg, nCodProj, nCodCC…), `vencTextos` (cTpVenc, nDias,
//   nDiaFixo…), `itensContrato[]` (`itemCabecalho`: codItem, codIntItem, seq,
//   codServico, quant, valorUnit, valorTotal, cNaoGerarFinanceiro;
//   `itemDescrServ.descrCompleta`), `emailCliente` (cEnviarRecibo,
//   cEnviarLinkNfse, cEnviarBoleto, cEnviarPix, cUtilizarEmails) e
//   `observacoes.cObsContrato`. A gravação responde `csStatus` (cCodIntCtr,
//   nCodCtr, cCodStatus, cDescStatus).
// - `servicos/contratofat`: AtivarContrato, SuspenderContrato,
//   ReativarContrato, CancelarContrato, ValidarContrato e FaturarContrato
//   (todos com `nCodCtr`; o faturar devolve o `nCodOS` da OS gerada), e
//   ObterContratos (`cEtapa`: 20 a faturar até hoje, 30 faturados no mês).
// - `servicos/contratolote`: FaturarLoteContrato (`cCodIntLote` → nQtdeFat,
//   nIdLoteFat, cCodStatus, cDesStatus), StatusLoteContrato e
//   ListarLotesContrato.
// - `servicos/contratotpfat`: ListarTipoFatContrato (`cadastros[]` com
//   cCodigo e cDescricao, até 50 por página).
// - `financas/mf` ListarMovimentos: `detalhes.nCodCtr` e `detalhes.cNumCtr`,
//   o contrato do título.
//
// **Nada disso foi visto numa resposta real** (nenhum cliente do BPO usa
// contrato hoje, e nenhuma conta do Omie foi aberta). A leitura é defensiva:
// campo que falta vira nulo, e o contrato sem `nCodCtr` sai. NÃO CONFERIDO,
// marcado onde vale: o formato da chave do ConsultarContrato, o "0" como
// sucesso no `cCodStatus`, as datas em dd/mm/aaaa, o que o
// FaturarLoteContrato fatura (a documentação só pede o código do lote: aqui,
// os contratos "a faturar até hoje", a etapa 20 do ObterContratos), se o
// AlterarContrato aceita só os campos que mudam, e se o `cCodSit` vai na
// inclusão.
//
// O UpsertContrato não é usado: a inclusão já não duplica pelo código de
// integração (a base relê pelo código e diz "já existia"), e o upsert, numa
// repetição, alteraria em silêncio em vez de avisar.

import { addMonthsToKey } from "@/lib/agenda";
import { formatarReaisDeCentavos } from "@/lib/format";
import { montarPrevia, type PreviaDaGravacao, type ValoresDoRegistro } from "./gravacao";
import { dataDoExtrato } from "./extrato";

/** O módulo da tela (`/contratos`), em Vendas e notas do BPO, desligado por padrão. */
export const MODULO_CONTRATOS_OMIE = "bpo_contratos";

/**
 * "Faturar agora" e o faturamento do mês em lote — **desligados**. Faturar o
 * contrato no Omie emite a NFS-e na prefeitura, e a emissão pelo Connect está
 * em pausa desde 03/12/2026 (decisão C5, a pedido da Amanda, pela reforma
 * tributária). Quando a NFS-e sair da pausa, é trocar para `true` (e o
 * critério de pronto do módulo 8 pede um faturamento real conferido).
 *
 * No localhost com o Omie simulado (`OMIE_SIMULADO`), as duas ações abrem
 * mesmo assim, para o Kauan testar o caminho inteiro — nada sai para o Omie.
 */
export const FATURAR_CONTRATOS_NO_OMIE = false;

export const PAUSA_DO_FATURAMENTO =
  "Faturar pelo Connect está em pausa: faturar o contrato emite a NFS-e na prefeitura, e a emissão de NFS-e pelo Connect espera a reforma tributária (decisão C5). Enquanto isso, o Omie fatura no dia do contrato, como sempre.";

// ─── Situação e frequência ──────────────────────────────────────────────────

export type SituacaoDoContrato = "preparacao" | "ativo" | "suspenso" | "cancelado" | "outra";

/** `cCodSit` do Omie → a situação da tela. */
export const SITUACAO_DO_CODIGO: Readonly<Record<string, SituacaoDoContrato>> = { "00": "preparacao", "10": "ativo", "90": "suspenso", "99": "cancelado" };

export const ROTULO_DA_SITUACAO: Readonly<Record<SituacaoDoContrato, string>> = {
  preparacao: "Em preparação",
  ativo: "Ativo",
  suspenso: "Suspenso",
  cancelado: "Cancelado",
  outra: "Outra situação",
};

/** A ordem da lista e do resumo: o que fatura primeiro. */
export const ORDEM_DAS_SITUACOES: readonly SituacaoDoContrato[] = ["ativo", "preparacao", "suspenso", "cancelado", "outra"];

export function situacaoDoContrato(codigo: string | null | undefined): SituacaoDoContrato {
  return SITUACAO_DO_CODIGO[(codigo ?? "").trim()] ?? "outra";
}

/** As frequências da documentação, quando o `contratotpfat` da empresa não foi lido. */
export const FREQUENCIAS_PADRAO: Readonly<Record<string, string>> = { "01": "Mensal", "02": "Bimestral", "03": "Trimestral", "06": "Semestral", "12": "Anual" };

/** De quantos em quantos meses o contrato fatura (o código do Omie é o número de meses). */
export function mesesDaFrequencia(codigo: string | null | undefined): number {
  const n = Number((codigo ?? "").trim());
  return Number.isInteger(n) && n >= 1 && n <= 12 ? n : 1;
}

// ─── A tradução das respostas ───────────────────────────────────────────────

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : v && typeof v === "object" ? [v] : []);
const texto = (v: unknown): string => (v === null || v === undefined || typeof v === "object" ? "" : String(v).trim());

function numero(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const t = texto(v);
  if (!t) return null;
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) ? n : null;
}

const centavosDe = (v: unknown): number | null => {
  const n = numero(v);
  return n === null ? null : Math.round(n * 100);
};

/** Id numérico do Omie como texto ("0" e vazio contam como sem id). */
function idDoOmie(v: unknown, max = 20): string | null {
  const t = texto(v);
  return t && t !== "0" ? t.slice(0, max) : null;
}

const sim = (v: unknown) => (typeof v === "boolean" ? v : texto(v).toUpperCase() === "S");

const paginas = (v: unknown) => {
  const n = Number(v ?? 1);
  return Number.isFinite(n) && n > 0 ? n : 1;
};

export type ItemDoContrato = {
  /** `codItem`: o item no Omie (nulo no item ainda não gravado). */
  codigo: string | null;
  seq: number;
  /** `codServico`: o serviço do cadastro do Omie. */
  servico: string | null;
  descricao: string;
  quantidade: number;
  valorUnitarioCentavos: number;
  /** `valorTotal`, que o Omie calcula; sem ele, quantidade × unitário. */
  valorTotalCentavos: number;
};

export type DepartamentoDoContrato = { codigo: string; descricao: string | null; percentual: number | null; valorCentavos: number | null };

export type EmailDoContrato = { boleto: boolean; pix: boolean; linkNfse: boolean; recibo: boolean; enderecos: string | null };

export type VencimentoDoContrato = { tipo: "dias" | "fixo" | null; dias: number | null; diaFixo: number | null };

export type ContratoDoOmie = {
  /** `nCodCtr`. */
  id: string;
  codigoDeIntegracao: string | null;
  numero: string | null;
  clienteCodigo: string | null;
  /** `cCodSit` como veio ("00", "10"…). */
  situacaoCodigo: string;
  vigenciaInicio: string | null;
  vigenciaFim: string | null;
  diaDoFaturamento: number | null;
  frequencia: string | null;
  /** `nValTotMes`; sem ele, a soma dos itens. */
  valorMensalCentavos: number | null;
  categoria: string | null;
  projetoCodigo: string | null;
  contaCorrente: string | null;
  vencimento: VencimentoDoContrato;
  departamentos: DepartamentoDoContrato[];
  itens: ItemDoContrato[];
  email: EmailDoContrato;
  observacao: string | null;
};

/** Um `contratoCadastro` (da lista ou do ConsultarContrato). Sem `nCodCtr`, `null`. */
export function lerContrato(item: unknown): ContratoDoOmie | null {
  const c = obj(item);
  const cab = obj(c.cabecalho);
  const id = idDoOmie(cab.nCodCtr);
  if (!id) return null;
  const inf = obj(c.infAdic);
  const venc = obj(c.vencTextos);
  const email = obj(c.emailCliente);
  const itens: ItemDoContrato[] = [];
  for (const [i, bruto] of lista(c.itensContrato).entries()) {
    const it = obj(bruto);
    const ic = obj(it.itemCabecalho);
    const quantidade = numero(ic.quant) ?? 1;
    const unitario = centavosDe(ic.valorUnit) ?? 0;
    itens.push({
      codigo: idDoOmie(ic.codItem),
      seq: numero(ic.seq) ?? i + 1,
      servico: idDoOmie(ic.codServico),
      descricao: (texto(obj(it.itemDescrServ).descrCompleta) || "Serviço sem descrição").slice(0, 300),
      quantidade,
      valorUnitarioCentavos: unitario,
      valorTotalCentavos: centavosDe(ic.valorTotal) ?? Math.round(quantidade * unitario),
    });
  }
  const departamentos: DepartamentoDoContrato[] = [];
  for (const bruto of lista(c.departamentos)) {
    const d = obj(bruto);
    const codigo = texto(d.cCodDep).slice(0, 40);
    if (codigo) departamentos.push({ codigo, descricao: texto(d.cDesDep).slice(0, 50) || null, percentual: numero(d.nPerDep), valorCentavos: centavosDe(d.nValDep) });
  }
  const tpVenc = texto(venc.cTpVenc);
  const somaDosItens = itens.reduce((s, i) => s + i.valorTotalCentavos, 0);
  return {
    id,
    codigoDeIntegracao: texto(cab.cCodIntCtr).slice(0, 20) || null,
    numero: texto(cab.cNumCtr).slice(0, 60) || null,
    clienteCodigo: idDoOmie(cab.nCodCli),
    situacaoCodigo: texto(cab.cCodSit).slice(0, 2) || "00",
    vigenciaInicio: dataDoExtrato(cab.dVigInicial),
    vigenciaFim: dataDoExtrato(cab.dVigFinal),
    diaDoFaturamento: numero(cab.nDiaFat),
    frequencia: texto(cab.cTipoFat).slice(0, 2) || null,
    valorMensalCentavos: centavosDe(cab.nValTotMes) ?? (itens.length > 0 ? somaDosItens : null),
    categoria: texto(inf.cCodCateg).slice(0, 20) || null,
    projetoCodigo: idDoOmie(inf.nCodProj),
    contaCorrente: idDoOmie(inf.nCodCC),
    vencimento: {
      tipo: tpVenc === "001" ? "dias" : tpVenc === "002" ? "fixo" : null,
      dias: numero(venc.nDias),
      diaFixo: numero(venc.nDiaFixo),
    },
    departamentos,
    itens,
    email: {
      boleto: sim(email.cEnviarBoleto),
      pix: sim(email.cEnviarPix),
      linkNfse: sim(email.cEnviarLinkNfse),
      recibo: sim(email.cEnviarRecibo),
      enderecos: texto(email.cUtilizarEmails).slice(0, 500) || null,
    },
    observacao: texto(obj(c.observacoes).cObsContrato).slice(0, 1000) || null,
  };
}

/** Uma página do `ListarContratos`. */
export function lerPaginaDeContratos(corpo: unknown): { contratos: ContratoDoOmie[]; totalDePaginas: number } {
  const o = obj(corpo);
  const contratos: ContratoDoOmie[] = [];
  for (const item of lista(o.contratoCadastro)) {
    const c = lerContrato(item);
    if (c) contratos.push(c);
  }
  return { contratos, totalDePaginas: paginas(o.total_de_paginas) };
}

/** O `ConsultarContrato` responde o `contratoCadastro` (às vezes embrulhado nele). NÃO CONFERIDO. */
export function contratoDaConsulta(corpo: unknown): ContratoDoOmie | null {
  const o = obj(corpo);
  return lerContrato(o.cabecalho ? o : (lista(o.contratoCadastro)[0] ?? o));
}

/** Uma página do `ListarTipoFatContrato`: código → nome ("01" → "Mensal"). */
export function lerTiposDeFaturamento(corpo: unknown): { tipos: Map<string, string>; totalDePaginas: number } {
  const o = obj(corpo);
  const tipos = new Map<string, string>();
  for (const item of lista(o.cadastros)) {
    const t = obj(item);
    const codigo = texto(t.cCodigo).slice(0, 2);
    const nome = texto(t.cDescricao).slice(0, 40);
    if (codigo && nome) tipos.set(codigo, nome);
  }
  return { tipos, totalDePaginas: paginas(o.total_de_paginas) };
}

/** Os contratos de uma etapa do `ObterContratos` (os `nCodCtr`). */
export function contratosDaEtapa(corpo: unknown): string[] {
  const ids: string[] = [];
  for (const item of lista(obj(corpo).listaContratos)) {
    const id = idDoOmie(obj(item).nCodCtr);
    if (id) ids.push(id);
  }
  return ids;
}

/** A chave do ConsultarContrato (o tipo `contratoChave`). NÃO CONFERIDO: o formato vem da documentação. */
export function chaveDoContrato(p: { id?: string | null; codigoDeIntegracao?: string | null }): Record<string, unknown> {
  return { contratoChave: p.id ? { nCodCtr: Number(p.id) } : { cCodIntCtr: p.codigoDeIntegracao } };
}

// ─── As regras da tela ──────────────────────────────────────────────────────

const mesDe = (key: string) => key.slice(0, 7);

function diaNoMes(mes: string, dia: number): string {
  const [ano, m] = mes.split("-").map(Number);
  const ultimo = new Date(Date.UTC(ano!, m!, 0)).getUTCDate();
  return `${mes}-${String(Math.min(Math.max(1, dia), ultimo)).padStart(2, "0")}`;
}

/**
 * O próximo faturamento do contrato ativo, como o Omie faria: no dia do
 * faturamento, de tantos em tantos meses a contar do mês do início da
 * vigência (ou do último mês faturado, `faturadoNoMes`, quando se sabe), dentro
 * da vigência. O mês já faturado passa para o seguinte do ciclo; o dia que já
 * passou sem faturar continua sendo o próximo
 * (`atrasado`). Fora da situação ativa, ou sem dia, `null`. É estimativa: o
 * Omie pode faturar fora do dia (antecipar, postergar fim de semana).
 */
export function proximoFaturamento(
  c: Pick<ContratoDoOmie, "situacaoCodigo" | "diaDoFaturamento" | "frequencia" | "vigenciaInicio" | "vigenciaFim">,
  hojeKey: string,
  faturadoNoMes: string | null
): { dataKey: string; atrasado: boolean } | null {
  if (situacaoDoContrato(c.situacaoCodigo) !== "ativo" || !c.diaDoFaturamento) return null;
  const passo = mesesDaFrequencia(c.frequencia);
  // O ciclo conta do último mês faturado, quando se sabe; senão, do início da vigência.
  const ancora = faturadoNoMes ?? (c.vigenciaInicio ? mesDe(c.vigenciaInicio) : mesDe(hojeKey));
  const meses = (a: string, b: string) => {
    const [ya, ma] = a.split("-").map(Number);
    const [yb, mb] = b.split("-").map(Number);
    return (yb! - ya!) * 12 + (mb! - ma!);
  };
  let mes = mesDe(hojeKey);
  if (meses(ancora, mes) < 0) mes = ancora;
  // O primeiro mês do ciclo a partir de hoje.
  const resto = ((meses(ancora, mes) % passo) + passo) % passo;
  if (resto !== 0) mes = mesDe(addMonthsToKey(`${mes}-01`, passo - resto));
  if (faturadoNoMes && faturadoNoMes >= mes) mes = mesDe(addMonthsToKey(`${faturadoNoMes}-01`, passo));
  let data = diaNoMes(mes, c.diaDoFaturamento);
  if (c.vigenciaInicio && data < c.vigenciaInicio) {
    mes = mesDe(addMonthsToKey(`${mes}-01`, passo));
    data = diaNoMes(mes, c.diaDoFaturamento);
  }
  if (c.vigenciaFim && data > c.vigenciaFim) return null;
  return { dataKey: data, atrasado: data < hojeKey };
}

export type ContratoNaTela = ContratoDoOmie & {
  situacao: SituacaoDoContrato;
  cliente: string;
  clienteDocumento: string | null;
  frequenciaRotulo: string;
  proximo: { dataKey: string; atrasado: boolean } | null;
  /** O mês que o Omie disse já faturado (`ObterContratos`, etapa 30). */
  faturadoNoMes: string | null;
  /** A vigência termina nos próximos 60 dias. */
  venceEmBreve: boolean;
};

export function contratoNaTela(
  c: ContratoDoOmie,
  extra: { cliente: string; clienteDocumento: string | null; frequenciaRotulo: string | null; faturadoNoMes: string | null },
  hojeKey: string
): ContratoNaTela {
  const situacao = situacaoDoContrato(c.situacaoCodigo);
  const limite = addMonthsToKey(hojeKey, 2);
  return {
    ...c,
    situacao,
    cliente: extra.cliente,
    clienteDocumento: extra.clienteDocumento,
    frequenciaRotulo: extra.frequenciaRotulo ?? (c.frequencia ? (FREQUENCIAS_PADRAO[c.frequencia] ?? `Tipo ${c.frequencia}`) : "—"),
    proximo: proximoFaturamento(c, hojeKey, extra.faturadoNoMes),
    faturadoNoMes: extra.faturadoNoMes,
    venceEmBreve: situacao === "ativo" && !!c.vigenciaFim && c.vigenciaFim >= hojeKey && c.vigenciaFim <= limite,
  };
}

export type ResumoDosContratos = {
  porSituacao: Record<SituacaoDoContrato, number>;
  /** A soma do valor mensal dos ativos. */
  ativosCentavos: number;
  /** Ativos com o próximo faturamento neste mês (ainda não faturados). */
  aFaturarNoMes: number;
  aFaturarNoMesCentavos: number;
  atrasados: number;
  venceEmBreve: number;
};

export function resumoDosContratos(contratos: readonly ContratoNaTela[], hojeKey: string): ResumoDosContratos {
  const porSituacao: Record<SituacaoDoContrato, number> = { preparacao: 0, ativo: 0, suspenso: 0, cancelado: 0, outra: 0 };
  let ativosCentavos = 0;
  let aFaturarNoMes = 0;
  let aFaturarNoMesCentavos = 0;
  let atrasados = 0;
  let venceEmBreve = 0;
  for (const c of contratos) {
    porSituacao[c.situacao]++;
    if (c.situacao !== "ativo") continue;
    ativosCentavos += c.valorMensalCentavos ?? 0;
    if (c.proximo && mesDe(c.proximo.dataKey) <= mesDe(hojeKey)) {
      aFaturarNoMes++;
      aFaturarNoMesCentavos += c.valorMensalCentavos ?? 0;
    }
    if (c.proximo?.atrasado) atrasados++;
    if (c.venceEmBreve) venceEmBreve++;
  }
  return { porSituacao, ativosCentavos, aFaturarNoMes, aFaturarNoMesCentavos, atrasados, venceEmBreve };
}

export type FiltroDosContratos = { situacao: SituacaoDoContrato | null; prazo: "a-faturar" | "atrasados" | "vence-em-breve" | null; busca: string };

export function lerFiltroDosContratos(p: { situacao?: string; prazo?: string; q?: string }): FiltroDosContratos {
  const situacao = ORDEM_DAS_SITUACOES.includes(p.situacao as SituacaoDoContrato) ? (p.situacao as SituacaoDoContrato) : null;
  const prazo = p.prazo === "a-faturar" || p.prazo === "atrasados" || p.prazo === "vence-em-breve" ? p.prazo : null;
  return { situacao, prazo, busca: (p.q ?? "").trim() };
}

const semAcento = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** Os contratos do recorte, na ordem da tela: situação, depois o próximo faturamento, depois o cliente. */
export function contratosDoRecorte(contratos: readonly ContratoNaTela[], f: FiltroDosContratos, hojeKey: string): ContratoNaTela[] {
  const palavras = semAcento(f.busca).split(" ").filter(Boolean);
  return contratos
    .filter((c) => {
      if (f.situacao && c.situacao !== f.situacao) return false;
      if (f.prazo === "a-faturar" && !(c.situacao === "ativo" && c.proximo && mesDe(c.proximo.dataKey) <= mesDe(hojeKey))) return false;
      if (f.prazo === "atrasados" && !c.proximo?.atrasado) return false;
      if (f.prazo === "vence-em-breve" && !c.venceEmBreve) return false;
      if (palavras.length === 0) return true;
      const alvo = semAcento(`${c.cliente} ${c.numero ?? ""} ${c.clienteDocumento ?? ""} ${c.itens.map((i) => i.descricao).join(" ")}`);
      return palavras.every((p) => alvo.includes(p));
    })
    .sort(
      (a, b) =>
        ORDEM_DAS_SITUACOES.indexOf(a.situacao) - ORDEM_DAS_SITUACOES.indexOf(b.situacao) ||
        (a.proximo?.dataKey ?? "9999").localeCompare(b.proximo?.dataKey ?? "9999") ||
        a.cliente.localeCompare(b.cliente, "pt-BR")
    );
}

// ─── O formulário e as gravações ────────────────────────────────────────────

/** O que a tela manda para incluir ou alterar (texto, como veio do formulário). */
export type FormularioDoContrato = {
  companyId: string;
  /** `nCodCtr` do contrato a alterar; vazio na inclusão. */
  contratoId?: string | null;
  /** O cliente do Connect (com CNPJ/CPF), só na inclusão: é por ele que o Connect acha o cliente no Omie. */
  contraparteId?: string | null;
  numero: string;
  diaDoFaturamento: string;
  frequencia: string;
  vigenciaInicio: string;
  vigenciaFim: string;
  vencimentoTipo: "dias" | "fixo";
  vencimentoDias: string;
  categoriaId: string;
  projetoId: string | null;
  centroId: string | null;
  contaBancariaId: string | null;
  itens: { codigo?: string | null; servico: string; descricao: string; quantidade: string; valorUnitario: string }[];
  email: { boleto: boolean; pix: boolean; linkNfse: boolean; recibo: boolean; enderecos: string };
  observacao: string;
};

export type ItemValidado = { codigo: string | null; servico: string; descricao: string; quantidade: number; valorUnitarioCentavos: number };

export type ContratoValidado = {
  numero: string | null;
  diaDoFaturamento: number;
  frequencia: string;
  vigenciaInicio: string;
  vigenciaFim: string | null;
  vencimento: { tipo: "dias" | "fixo"; valor: number };
  itens: ItemValidado[];
  email: EmailDoContrato;
  observacao: string | null;
};

const RE_DATA = /^(\d{4})-(\d{2})-(\d{2})$/;
function data(t: string): string | null {
  const m = RE_DATA.exec((t ?? "").trim());
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]) ? m[0] : null;
}

function centavosDoTexto(t: string): number | null {
  let s = (t ?? "").replace(/R\$/gi, "").replace(/\s/g, "");
  if (!s || s.startsWith("-")) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

const ENDERECO = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

/** Confere o formulário. As mensagens dizem o campo, como a tela mostra. */
export function validarContrato(f: FormularioDoContrato): { ok: true; dados: ContratoValidado } | { ok: false; erro: string } {
  const dia = Number(f.diaDoFaturamento);
  if (!Number.isInteger(dia) || dia < 1 || dia > 31) return { ok: false, erro: "Dia do faturamento: de 1 a 31." };
  const frequencia = (f.frequencia ?? "").trim();
  if (!/^\d{2}$/.test(frequencia)) return { ok: false, erro: "Escolha a frequência do faturamento." };
  const inicio = data(f.vigenciaInicio);
  if (!inicio) return { ok: false, erro: "Informe o início da vigência." };
  const fim = f.vigenciaFim ? data(f.vigenciaFim) : null;
  if (f.vigenciaFim && !fim) return { ok: false, erro: "O fim da vigência está ilegível." };
  if (fim && fim < inicio) return { ok: false, erro: "O fim da vigência é antes do início." };
  const venc = Number(f.vencimentoDias);
  if (f.vencimentoTipo === "fixo" && (!Number.isInteger(venc) || venc < 1 || venc > 31)) return { ok: false, erro: "Vencimento: o dia fixo vai de 1 a 31." };
  if (f.vencimentoTipo === "dias" && (!Number.isInteger(venc) || venc < 0 || venc > 365)) return { ok: false, erro: "Vencimento: de 0 a 365 dias depois do faturamento." };
  if (!f.itens || f.itens.length === 0) return { ok: false, erro: "Inclua pelo menos um serviço." };
  if (f.itens.length > 30) return { ok: false, erro: "Até 30 serviços por contrato." };
  const itens: ItemValidado[] = [];
  for (const [i, it] of f.itens.entries()) {
    const n = f.itens.length > 1 ? ` (linha ${i + 1})` : "";
    if (!/^\d{1,20}$/.test((it.servico ?? "").trim())) return { ok: false, erro: `Escolha o serviço do cadastro do Omie${n}.` };
    const quantidade = Number((it.quantidade ?? "").replace(",", "."));
    if (!Number.isFinite(quantidade) || quantidade <= 0) return { ok: false, erro: `Quantidade${n}: maior que zero.` };
    const valor = centavosDoTexto(it.valorUnitario);
    if (valor === null || valor <= 0) return { ok: false, erro: `Valor do serviço${n}: use, por exemplo, 1.234,56.` };
    const descricao = (it.descricao ?? "").trim().slice(0, 300);
    if (!descricao) return { ok: false, erro: `Descreva o serviço${n}: é o texto que vai na nota.` };
    itens.push({ codigo: (it.codigo ?? "").trim() || null, servico: it.servico.trim(), descricao, quantidade, valorUnitarioCentavos: valor });
  }
  const enderecos = (f.email?.enderecos ?? "")
    .split(/[,;\s]+/)
    .map((e) => e.trim())
    .filter(Boolean);
  const invalido = enderecos.find((e) => !ENDERECO.test(e));
  if (invalido) return { ok: false, erro: `E-mail ilegível: ${invalido}.` };
  return {
    ok: true,
    dados: {
      numero: (f.numero ?? "").trim().slice(0, 60) || null,
      diaDoFaturamento: dia,
      frequencia,
      vigenciaInicio: inicio,
      vigenciaFim: fim,
      vencimento: { tipo: f.vencimentoTipo === "fixo" ? "fixo" : "dias", valor: venc },
      itens,
      email: {
        boleto: !!f.email?.boleto,
        pix: !!f.email?.pix,
        linkNfse: !!f.email?.linkNfse,
        recibo: !!f.email?.recibo,
        enderecos: enderecos.join(", ").slice(0, 500) || null,
      },
      observacao: (f.observacao ?? "").trim().slice(0, 1000) || null,
    },
  };
}

const omieData = (key: string) => `${key.slice(8, 10)}/${key.slice(5, 7)}/${key.slice(0, 4)}`;
const sn = (b: boolean) => (b ? "S" : "N");
const valorOmie = (centavos: number) => Math.round(centavos) / 100;

/** Os códigos do Omie que o contrato leva (do Connect, pelo `omieCode` de cada cadastro). */
export type CodigosDoContrato = {
  clienteCodigo: string | null;
  categoria: string;
  projeto: string | null;
  departamento: string | null;
  contaCorrente: string | null;
};

/**
 * O `contratoCadastro` da inclusão (com o código de integração do Connect e a
 * situação "em preparação": o contrato só fatura depois de ativado, com a
 * prévia) ou da alteração (pelo `nCodCtr`, com a situação de lá intocada).
 * Na alteração, o item que já existe vai com o `codItem`; o que é novo, sem.
 */
export function paramDoContrato(
  p: { tipo: "incluir"; codigoDeIntegracao: string } | { tipo: "alterar"; id: string },
  d: ContratoValidado,
  codigos: CodigosDoContrato
): Record<string, unknown> {
  const cabecalho: Record<string, unknown> = {
    ...(p.tipo === "incluir" ? { cCodIntCtr: p.codigoDeIntegracao, cCodSit: "00" } : { nCodCtr: Number(p.id) }),
    ...(codigos.clienteCodigo ? { nCodCli: Number(codigos.clienteCodigo) } : {}),
    cNumCtr: d.numero ?? "",
    dVigInicial: omieData(d.vigenciaInicio),
    dVigFinal: d.vigenciaFim ? omieData(d.vigenciaFim) : "",
    nDiaFat: d.diaDoFaturamento,
    cTipoFat: d.frequencia,
  };
  return {
    cabecalho,
    departamentos: codigos.departamento ? [{ cCodDep: codigos.departamento, nPerDep: 100 }] : [],
    infAdic: {
      cCodCateg: codigos.categoria,
      ...(codigos.projeto ? { nCodProj: Number(codigos.projeto) } : {}),
      ...(codigos.contaCorrente ? { nCodCC: Number(codigos.contaCorrente) } : {}),
    },
    vencTextos: d.vencimento.tipo === "fixo" ? { cTpVenc: "002", nDiaFixo: d.vencimento.valor } : { cTpVenc: "001", nDias: d.vencimento.valor },
    itensContrato: d.itens.map((i, n) => ({
      itemCabecalho: {
        ...(i.codigo ? { codItem: Number(i.codigo) } : {}),
        seq: n + 1,
        codServico: Number(i.servico),
        quant: i.quantidade,
        valorUnit: valorOmie(i.valorUnitarioCentavos),
        cNaoGerarFinanceiro: "N",
      },
      itemDescrServ: { descrCompleta: i.descricao },
    })),
    emailCliente: {
      cEnviarBoleto: sn(d.email.boleto),
      cEnviarPix: sn(d.email.pix),
      cEnviarLinkNfse: sn(d.email.linkNfse),
      cEnviarRecibo: sn(d.email.recibo),
      cUtilizarEmails: d.email.enderecos ?? "",
    },
    observacoes: { cObsContrato: d.observacao ?? "" },
  };
}

// ─── A prévia ───────────────────────────────────────────────────────────────

export const ROTULOS_DO_CONTRATO: Readonly<Record<string, string>> = {
  cliente: "Cliente",
  numero: "Número do contrato",
  situacao: "Situação",
  servicos: "Serviços",
  valorMensal: "Valor por faturamento",
  frequencia: "Frequência",
  dia: "Dia do faturamento",
  vigencia: "Vigência",
  vencimento: "Vencimento da conta a receber",
  categoria: "Categoria",
  projeto: "Projeto",
  departamento: "Departamento",
  contaCorrente: "Conta corrente",
  email: "Vai por e-mail",
  enderecos: "E-mails",
  observacao: "Observação",
};

const dataBr = (key: string) => key.split("-").reverse().join("/");
const reais = (c: number) => formatarReaisDeCentavos(c);

export function textoDaVigencia(inicio: string | null, fim: string | null): string | null {
  if (!inicio && !fim) return null;
  return `${inicio ? dataBr(inicio) : "—"} a ${fim ? dataBr(fim) : "sem fim"}`;
}

export function textoDoVencimento(v: { tipo: "dias" | "fixo" | null; valor: number | null }): string | null {
  if (v.tipo === "fixo" && v.valor) return `todo dia ${v.valor}`;
  if (v.tipo === "dias" && v.valor !== null) return v.valor === 0 ? "no dia do faturamento" : `${v.valor} dias depois do faturamento`;
  return null;
}

export function textoDoEmail(e: Pick<EmailDoContrato, "boleto" | "pix" | "linkNfse" | "recibo">): string | null {
  const partes = [e.recibo ? "recibo (no lugar da NFS-e)" : e.linkNfse ? "link da NFS-e" : null, e.boleto ? "boleto" : null, e.pix ? "PIX" : null].filter(Boolean);
  return partes.length ? partes.join(", ") : null;
}

export function textoDosServicos(itens: readonly { descricao: string; quantidade: number; valorUnitarioCentavos: number }[]): string | null {
  if (itens.length === 0) return null;
  return itens.map((i) => `${i.descricao.slice(0, 60)} · ${String(i.quantidade).replace(".", ",")} × ${reais(i.valorUnitarioCentavos)}`).join("; ");
}

export const valorDosItens = (itens: readonly { quantidade: number; valorUnitarioCentavos: number }[]) =>
  itens.reduce((s, i) => s + Math.round(i.quantidade * i.valorUnitarioCentavos), 0);

/** Os nomes que a prévia mostra, já resolvidos pelo Connect. */
export type NomesDoContrato = {
  cliente: string;
  categoria: string | null;
  projeto: string | null;
  departamento: string | null;
  contaCorrente: string | null;
  frequencia: string;
};

/** O contrato em texto, campo a campo, para a prévia comparar. */
export function valoresDoContrato(
  d: Pick<ContratoValidado, "numero" | "diaDoFaturamento" | "vigenciaInicio" | "vigenciaFim" | "itens" | "email" | "observacao"> & {
    vencimento: { tipo: "dias" | "fixo" | null; valor: number | null };
  },
  nomes: NomesDoContrato,
  situacao?: string | null
): ValoresDoRegistro {
  return {
    cliente: nomes.cliente,
    numero: d.numero,
    situacao: situacao ?? null,
    servicos: textoDosServicos(d.itens),
    valorMensal: d.itens.length ? reais(valorDosItens(d.itens)) : null,
    frequencia: nomes.frequencia,
    dia: d.diaDoFaturamento ? `dia ${d.diaDoFaturamento}` : null,
    vigencia: textoDaVigencia(d.vigenciaInicio, d.vigenciaFim),
    vencimento: textoDoVencimento(d.vencimento),
    categoria: nomes.categoria,
    projeto: nomes.projeto,
    departamento: nomes.departamento,
    contaCorrente: nomes.contaCorrente,
    email: textoDoEmail(d.email),
    enderecos: d.email.enderecos,
    observacao: d.observacao,
  };
}

/** O contrato lido em `ContratoValidado`-like, para ser o "antes" da alteração. */
export function validadoDoLido(c: ContratoDoOmie): Parameters<typeof valoresDoContrato>[0] {
  return {
    numero: c.numero,
    diaDoFaturamento: c.diaDoFaturamento ?? 0,
    vigenciaInicio: c.vigenciaInicio ?? "",
    vigenciaFim: c.vigenciaFim,
    vencimento: { tipo: c.vencimento.tipo, valor: c.vencimento.tipo === "fixo" ? c.vencimento.diaFixo : c.vencimento.dias },
    itens: c.itens.map((i) => ({ codigo: i.codigo, servico: i.servico ?? "", descricao: i.descricao, quantidade: i.quantidade, valorUnitarioCentavos: i.valorUnitarioCentavos })),
    email: c.email,
    observacao: c.observacao,
  };
}

/** Uma linha do contrato: "Cliente X · nº 12 · R$ 1.000,00 mensal". */
export function linhaDoContrato(p: { cliente: string; numero: string | null; valorCentavos: number | null; frequencia: string }): string {
  return [p.cliente, p.numero ? `nº ${p.numero}` : null, p.valorCentavos !== null ? `${reais(p.valorCentavos)} ${p.frequencia.toLowerCase()}` : null].filter(Boolean).join(" · ");
}

export function previaDaInclusaoDoContrato(p: { codigoDeIntegracao: string; dados: ContratoValidado; nomes: NomesDoContrato }): PreviaDaGravacao {
  const depois = valoresDoContrato(p.dados, p.nomes, ROTULO_DA_SITUACAO.preparacao);
  return montarPrevia({
    acao: "contrato.incluir",
    tipo: "incluir",
    titulo: "Incluir o contrato de serviço no Omie",
    registro: linhaDoContrato({ cliente: p.nomes.cliente, numero: p.dados.numero, valorCentavos: valorDosItens(p.dados.itens), frequencia: p.nomes.frequencia }),
    antes: null,
    depois,
    rotulos: ROTULOS_DO_CONTRATO,
    codigoDeIntegracao: p.codigoDeIntegracao,
    avisos: [
      "O contrato entra em preparação: o Omie só fatura depois de ativado (\"Ativar no Omie\", com a prévia).",
      "O valor de cada faturamento é a soma dos serviços; o Omie recalcula com os impostos do cadastro do serviço.",
    ],
  });
}

export function previaDaAlteracaoDoContrato(p: {
  codigoDeIntegracao: string;
  antes: ValoresDoRegistro;
  dados: ContratoValidado;
  nomes: NomesDoContrato;
  avisos?: string[];
}): PreviaDaGravacao {
  return montarPrevia({
    acao: "contrato.alterar",
    tipo: "alterar",
    titulo: "Alterar o contrato de serviço no Omie",
    registro: linhaDoContrato({ cliente: p.nomes.cliente, numero: p.dados.numero, valorCentavos: valorDosItens(p.dados.itens), frequencia: p.nomes.frequencia }),
    antes: { ...p.antes, situacao: null },
    depois: valoresDoContrato(p.dados, p.nomes, null),
    rotulos: ROTULOS_DO_CONTRATO,
    codigoDeIntegracao: p.codigoDeIntegracao,
    avisos: p.avisos ?? [],
  });
}

// ─── Mudar a situação e faturar ─────────────────────────────────────────────

export type AcaoDeSituacao = "ativar" | "suspender" | "reativar";

/** O método do `servicos/contratofat`, de que situação sai e para qual vai. */
export const ACOES_DE_SITUACAO: Readonly<Record<AcaoDeSituacao, { metodo: string; de: readonly SituacaoDoContrato[]; para: SituacaoDoContrato; titulo: string; rotulo: string }>> = {
  ativar: { metodo: "AtivarContrato", de: ["preparacao"], para: "ativo", titulo: "Ativar o contrato no Omie", rotulo: "Ativar no Omie" },
  suspender: { metodo: "SuspenderContrato", de: ["ativo"], para: "suspenso", titulo: "Suspender o contrato no Omie", rotulo: "Suspender no Omie" },
  reativar: { metodo: "ReativarContrato", de: ["suspenso"], para: "ativo", titulo: "Reativar o contrato no Omie", rotulo: "Reativar no Omie" },
};

export function acoesDaSituacao(s: SituacaoDoContrato): AcaoDeSituacao[] {
  return (Object.keys(ACOES_DE_SITUACAO) as AcaoDeSituacao[]).filter((a) => ACOES_DE_SITUACAO[a].de.includes(s));
}

export function previaDaSituacao(p: { acao: AcaoDeSituacao; codigoDeIntegracao: string; registro: string; de: SituacaoDoContrato; proximo: string | null }): PreviaDaGravacao {
  const a = ACOES_DE_SITUACAO[p.acao];
  const avisos =
    p.acao === "suspender"
      ? ["Suspenso, o Omie não fatura o contrato até ser reativado. Nada do que já foi faturado muda."]
      : [`Ativo, o Omie fatura o contrato no dia do faturamento${p.proximo ? ` (o próximo: ${p.proximo})` : ""}: sai a NFS-e, a conta a receber e o boleto. Se a empresa fatura os contratos automaticamente no Omie, a nota sai sozinha nesse dia.`];
  return montarPrevia({
    acao: `contrato.${p.acao}`,
    tipo: "alterar",
    titulo: a.titulo,
    registro: p.registro,
    antes: { situacao: ROTULO_DA_SITUACAO[p.de] },
    depois: { situacao: ROTULO_DA_SITUACAO[a.para] },
    rotulos: { situacao: "Situação" },
    codigoDeIntegracao: p.codigoDeIntegracao,
    avisos,
  });
}

export function previaDoFaturamento(p: { codigoDeIntegracao: string; registro: string; valorCentavos: number | null; mes: string }): PreviaDaGravacao {
  return montarPrevia({
    acao: "contrato.faturar",
    tipo: "faturar",
    titulo: "Faturar o contrato agora no Omie",
    registro: p.registro,
    antes: null,
    depois: { mes: `${p.mes.slice(5, 7)}/${p.mes.slice(0, 4)}`, valor: p.valorCentavos !== null ? reais(p.valorCentavos) : null },
    rotulos: { mes: "Faturamento de", valor: "Valor" },
    codigoDeIntegracao: p.codigoDeIntegracao,
    avisos: ["O Omie gera a ordem de serviço, emite a NFS-e na prefeitura e cria a conta a receber (e o boleto, se a conta corrente emite). Não dá para desfazer por aqui: cancelar a nota é no Omie."],
  });
}

export function previaDoLote(p: { codigoDeIntegracao: string; contratos: { registro: string; valorCentavos: number | null }[]; mes: string }): PreviaDaGravacao {
  const total = p.contratos.reduce((s, c) => s + (c.valorCentavos ?? 0), 0);
  return montarPrevia({
    acao: "contrato.faturar_lote",
    tipo: "faturar",
    titulo: `Faturar ${p.contratos.length === 1 ? "1 contrato" : `${p.contratos.length} contratos`} do mês no Omie`,
    registro: `Faturamento de ${p.mes.slice(5, 7)}/${p.mes.slice(0, 4)} · ${reais(total)}`,
    antes: null,
    depois: { contratos: p.contratos.map((c) => c.registro).join("; "), total: reais(total) },
    rotulos: { contratos: "Contratos a faturar", total: "Total" },
    codigoDeIntegracao: p.codigoDeIntegracao,
    avisos: [
      "São os contratos que o Omie diz que estão a faturar até hoje. O Omie fatura o lote em segundo plano: cada contrato gera a sua NFS-e, a conta a receber e o boleto.",
      "Não dá para desfazer por aqui: cancelar uma nota é no Omie.",
    ],
  });
}
