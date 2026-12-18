import { ajustaSoIbsCbs, chaveComoBanco, chaveCredito, chaveProduto, decimal, mesesDoPeriodo, parametrosSchema, percentual, somar, unidades, type AjusteFiscal, type ApoioEscriturado, type Classificacao, type DecisaoFiscal, type DocumentoEscriturado, type ParametrosFiscais, type ProdutoFiscal, type Obrigacao } from "./dominio";
import depara from "./depara.json";
import desempate from "./desempate.json";
import { motivoDoAjuste } from "@/lib/fiscal/finalidade";

// Movimentação temporária (comodato, conserto, ativo usado fora): sufixo do fornecedor ->
// sufixo da nossa entrada. Espelha cfop_depara.MOVIMENTACAO_TEMPORARIA (fiscal, 30/11/2026).
const MOVIMENTACAO_TEMPORARIA: Record<string, string> = { "908": "908", "909": "909", "915": "915", "916": "916", "554": "555", "555": "554" };
const SUFIXO_BONIFICACAO = "910";
/** cfop_depara.definicao_movimentacao_temporaria: 5/6 converte, 1/2 mantém o sufixo. */
export function definicaoMovimentacaoTemporaria(cfop: string | null): string | null {
  const c = (cfop ?? "").trim(), sufixo = c.slice(1);
  if (c.length !== 4 || !(sufixo in MOVIMENTACAO_TEMPORARIA)) return null;
  return "56".includes(c[0]) ? MOVIMENTACAO_TEMPORARIA[sufixo] : "12".includes(c[0]) ? sufixo : null;
}
/** cfop_depara.eh_movimentacao_temporaria (entrada ou saída). */
export const ehMovimentacaoTemporaria = (cfop: string | null) => { const c = (cfop ?? "").trim(); return c.length === 4 && "1256".includes(c[0]) && c.slice(1) in MOVIMENTACAO_TEMPORARIA; };
/** cfop_depara.eh_bonificacao: x910 (bonificação, doação ou brinde). */
export const ehBonificacao = (cfop: string | null) => { const c = (cfop ?? "").trim(); return c.length === 4 && "1256".includes(c[0]) && c.slice(1) === SUFIXO_BONIFICACAO; };
// sped_writer._SUFIXOS_CFOP_ST / _entrada_com_st.
const SUFIXOS_CFOP_ST = new Set(["401", "403", "406", "407", "408", "409", "410", "411", "414", "415"]);
export const entradaComSt = (cfop: string | null) => { const c = (cfop ?? "").trim(); return c.length === 4 && "123".includes(c[0]) && SUFIXOS_CFOP_ST.has(c.slice(1)); };
/**
 * nfe_xml.IcmsItem.tem_st, pelo CST/CSOSN do item. O Python também olha o vICMSST > 0,
 * que o item do Connect não guarda (está só na escrituração do pacote).
 */
export const temSt = (cst: string) => ["201", "202", "203", "500"].includes(cst) || ["10", "30", "70", "60"].includes(cst.padStart(2, "0"));
/**
 * O CFOP de entrada do item: a cascata de cfop_depara.Reclassificador._definicao.
 * 1. A operação antes do produto: movimentação temporária e bonificação (x910) vencem a decisão.
 * 2. A decisão do fiscal. 3. O de-para com resposta única. 4. O desempate por NCM do CFOP ambíguo.
 * 5. A regra do fiscal: monofásico 653, com ST 407, senão 126 — também para o CFOP fora do de-para.
 * A base da Domínio (item, CNPJ+NCM, NCM) que o Python consulta entre os passos 2 e 4 não
 * existe no Connect: depende da migração de dados (MIG-1162).
 * O prefixo é o do emitente (cfop_depara._prefixo_entrada); sem 5/6/7 o Python compara a UF
 * do município do emitente, que o documento do Connect não tem — aí fica "a decidir".
 * `monofasico` (adRem/qBCMono do XML) também não é guardado no item: quem não passa, não é.
 */
export function cfopEfetivo(cfop: string | null, ncm: string, sentido: "entrada" | "saida", fonte: "xml" | "txt", decisao: Classificacao | null, item: { cst?: string; monofasico?: boolean } = {}): string | null {
  if (!cfop) return null;
  if (sentido === "saida") return cfop;
  // CFOP que já é de entrada (a nota de entrada de emissão própria, 06/11/2026) vale como veio, como no TXT:
  // o de-para converte o CFOP de saída do fornecedor, e não tem o que converter aqui.
  const comoVeio = fonte === "txt" || /^[123]/.test(cfop);
  const prefixo = comoVeio ? cfop[0] : ({ "5": "1", "6": "2", "7": "3" } as Record<string, string>)[cfop[0]];
  if (!prefixo) return null;
  const temporaria = definicaoMovimentacaoTemporaria(cfop);
  if (temporaria) return prefixo + temporaria;
  if (ehBonificacao(cfop)) return prefixo + SUFIXO_BONIFICACAO;
  if (decisao?.definicao) return prefixo + decisao.definicao;
  if (comoVeio) return cfop;
  const candidatas = Object.entries(depara.definicoes).filter(([, v]) => (v.cfops as string[]).includes(cfop)).map(([d]) => d);
  if (candidatas.length === 1) return prefixo + candidatas[0];
  if (candidatas.length > 1) {
    const regras = Object.entries(desempate.definicao_por_ncm).flatMap(([d, prefixos]) => prefixos.map(p => ({ d, p }))).sort((a, b) => b.p.length - a.p.length);
    const porNcm = regras.find(r => ncm.startsWith(r.p) && candidatas.includes(r.d));
    if (porNcm) return prefixo + porNcm.d;
  }
  // Regra do fiscal (cfop_depara.py, fim de _definicao), no lugar do `definicao_padrao`.
  if (item.monofasico) return prefixo + "653";
  return prefixo + (temSt(item.cst ?? "") ? "407" : "126");
}
/**
 * O crédito decidido (total do produto na competência) repartido entre as ocorrências:
 * proporcional ao ICMS do XML, ou ao valor quando todos são zero, ou igual quando nem isso;
 * o resíduo dos centavos vai na última. Espelha sped_writer._aplicar_creditos_decididos.
 */
export function ratearCreditoNasOcorrencias(total: string, ocorrencias: { icms: string; valor: string }[]): string[] {
  const soma = (v: bigint[]) => v.reduce((s, x) => s + x, BigInt(0));
  let pesos = ocorrencias.map(o => unidades(o.icms));
  if (soma(pesos) <= BigInt(0)) pesos = ocorrencias.map(o => unidades(o.valor));
  let denominador = soma(pesos);
  if (denominador <= BigInt(0)) { pesos = ocorrencias.map(() => BigInt(1)); denominador = BigInt(ocorrencias.length); }
  const t = unidades(total);
  let acumulado = BigInt(0);
  return ocorrencias.map((_, i) => {
    if (i === ocorrencias.length - 1) return decimal(t - acumulado);
    const parcela = (BigInt(2) * t * pesos[i] + denominador) / (BigInt(2) * denominador);
    acumulado += parcela;
    return decimal(parcela);
  });
}
export function produtosDaBase(documentos: DocumentoEscriturado[], decisoes: DecisaoFiscal[]): ProdutoFiscal[] {
  // Procuradas como o banco do gerador compara (sem caixa e sem acento) — ver `chaveComoBanco`.
  const decisoesPorChave = new Map(decisoes.filter(d => d.tipo === "classificacao").map(d => [chaveComoBanco(d.chave), d.dados as Classificacao]));
  const creditos = new Map(decisoes.filter(d => d.tipo === "credito_icms").map(d => [chaveComoBanco(d.chave), String(d.dados.valor)]));
  const produtos = new Map<string, ProdutoFiscal>();
  const creditosDoProduto = new Map<string, Map<string, string>>();
  // A nota de crédito/débito (finNFe 5/6) não é compra de produto: ajusta só IBS/CBS (19/11/2026).
  for (const doc of documentos.filter(d => d.sentido === "entrada" && !d.cancelado && !ajustaSoIbsCbs(d))) for (const item of doc.itens) {
    const chave = chaveProduto(doc.emitente, item.codigo);
    const classificacao = decisoesPorChave.get(chaveComoBanco(chave)) ?? null;
    const credito = creditos.get(chaveComoBanco(chaveCredito(doc.cnpjEmpresa, doc.competencia, chave)));
    let p = produtos.get(chave);
    if (!p) {
      p = { chave, fornecedor: doc.emitente, codigo: item.codigo, descricao: item.descricao, ncm: item.ncm, tipoItem: classificacao?.tipoItem ?? item.tipoItem, cfop: cfopEfetivo(item.cfop, item.ncm, "entrada", doc.fonte, classificacao, { cst: item.icms.cst }), valor: "0.00", icms: "0.00", decidido: !!classificacao, simples: false, ocorrencias: 0, meses: {}, documentos: [], classificacao, creditoDecidido: null };
      produtos.set(chave, p);
    }
    p.valor = somar([p.valor, item.valor]); p.icms = somar([p.icms, item.icms.valor ?? "0"]); p.ocorrencias++;
    p.simples ||= item.icms.cst.length === 3 && ["101", "102", "103", "201", "202", "203", "300", "400", "500", "900"].includes(item.icms.cst);
    p.meses[doc.competencia] = somar([p.meses[doc.competencia] ?? "0", item.icms.valor ?? "0"]);
    if (!p.documentos.includes(doc.id)) p.documentos.push(doc.id);
    // Um crédito é por produto/mês, não por ocorrência.
    if (credito !== undefined) { const mapa = creditosDoProduto.get(chave) ?? new Map<string, string>(); mapa.set(chaveCredito(doc.cnpjEmpresa, doc.competencia, chave), credito); creditosDoProduto.set(chave, mapa); p.creditoDecidido = somar([...mapa.values()]); }
  }
  return [...produtos.values()].sort((a, b) => a.descricao.localeCompare(b.descricao, "pt-BR"));
}
export type LinhaFiscal = { documentoId: string; empresaId: string; competencia: string; numero: string; sentido: string; fornecedor: string; descricao: string; cfop: string | null; cst: string; aliquota: string | null; valor: string; base: string | null; imposto: string | null; tributos: Record<string, string | null>; bases: Record<string, string | null>; csts: Record<string, string>; aliquotas: Record<string, string | null>; isentas: string; outras: string };
export type ResumoTributo = { tributo: string; debitos: string; creditos: string; saldoAnterior: string | null; recolher: string | null; transportar: string | null };
/**
 * Uma nota de crédito ou de débito da reforma (finNFe 5/6, 19/11/2026): ajusta só
 * IBS/CBS da nota referenciada. Fica fora das `linhas`, dos tributos e dos totais de
 * entradas e saídas, e é informada aqui, à parte — ver src/lib/fiscal/finalidade.ts.
 */
export type AjusteIbsCbs = { documentoId: string; empresaId: string; competencia: string; numero: string; sentido: string; finalidade: "5" | "6"; tipoAjuste: string; motivo: string | null; valor: string; valorIbs: string | null; valorCbs: string | null; referenciadas: string[] };
export type ApuracaoLocal = { obrigacao: Obrigacao; linhas: LinhaFiscal[]; tributos: ResumoTributo[]; pendencias: string[]; ajustes: AjusteFiscal[]; totalEntradas: string; totalSaidas: string; ajustesIbsCbs?: AjusteIbsCbs[] };
/** As notas 5/6 não canceladas, para `ajustesIbsCbs`. */
export function ajustesIbsCbsDe(documentos: DocumentoEscriturado[]): AjusteIbsCbs[] {
  return documentos.filter(d => !d.cancelado && ajustaSoIbsCbs(d)).map(d => ({ documentoId: d.id, empresaId: d.companyId, competencia: d.competencia, numero: d.numero, sentido: d.sentido, finalidade: d.finalidadeNfe as "5" | "6", tipoAjuste: d.tipoAjuste, motivo: motivoDoAjuste(d.finalidadeNfe, d.tipoAjuste), valor: d.valor, valorIbs: d.valorIbs, valorCbs: d.valorCbs, referenciadas: d.referenciadas }));
}
export function apurarBase(documentos: DocumentoEscriturado[], decisoes: DecisaoFiscal[], ajustes: AjusteFiscal[], parametros: ParametrosFiscais, obrigacao: Obrigacao, apoios: ApoioEscriturado[] = []): ApuracaoLocal {
  const tributos = obrigacao === "icms_ipi" ? ["icms", "ipi"] as const : ["pis", "cofins"] as const;
  const linhas: LinhaFiscal[] = [], pendencias = new Set<string>();
  // Procuradas como o banco do gerador compara (sem caixa e sem acento) — ver `chaveComoBanco`.
  const classificacoes = new Map(decisoes.filter(d => d.tipo === "classificacao").map(d => [chaveComoBanco(d.chave), d.dados as Classificacao]));
  const creditosIcms = new Map(decisoes.filter(d => d.tipo === "credito_icms").map(d => [chaveComoBanco(d.chave), String(d.dados.valor)]));
  const tributacoes = new Map(decisoes.filter(d => d.tipo === "tributacao").map(d => [d.chave, d.dados]));
  const somas = Object.fromEntries(tributos.map(t => [t, { debitos: BigInt(0), creditos: BigInt(0) }]));
  const incompletos = new Set<string>();
  if (!documentos.length && !parametros.semMovimento) pendencias.add("Sem documentos fiscais importados. Confira a cobertura ou confirme o período sem movimento.");
  // Notas de crédito/débito (finNFe 5/6) ficam fora do ICMS/IPI/PIS/COFINS, das linhas e dos totais (19/11/2026).
  const escriturados = documentos.filter(d => !ajustaSoIbsCbs(d));
  // O crédito de ICMS decidido é o TOTAL do produto na competência: repartido entre as
  // ocorrências de entrada, como o sped_writer._aplicar_creditos_decididos (antes ia todo na 1ª).
  const parcelasDoCredito = new Map<string, string>();
  if (tributos[0] === "icms" && creditosIcms.size) {
    const ocorrencias = new Map<string, { id: string; icms: string; valor: string }[]>();
    for (const doc of escriturados.filter(d => !d.cancelado && d.sentido === "entrada")) for (const item of doc.itens) {
      const chave = chaveComoBanco(chaveCredito(doc.cnpjEmpresa, doc.competencia, chaveProduto(doc.emitente, item.codigo)));
      if (creditosIcms.has(chave)) ocorrencias.set(chave, [...(ocorrencias.get(chave) ?? []), { id: `${doc.id}|${item.ordem}`, icms: item.icms.valor ?? "0", valor: item.valor }]);
    }
    for (const [chave, lista] of ocorrencias) ratearCreditoNasOcorrencias(creditosIcms.get(chave)!, lista).forEach((parcela, i) => parcelasDoCredito.set(lista[i].id, parcela));
  }
  for (const doc of escriturados.filter(d => !d.cancelado)) {
    if (!doc.completo) pendencias.add(`Documento ${doc.numero}: dados fiscais incompletos.`);
    for (const item of doc.itens) {
      const produto = chaveProduto(doc.emitente, item.codigo), decisao = classificacoes.get(chaveComoBanco(produto)) ?? null;
      const cfop = cfopEfetivo(item.cfop, item.ncm, doc.sentido, doc.fonte, decisao, { cst: item.icms.cst });
      if (!cfop && doc.tipo !== "NFSE") pendencias.add(`Documento ${doc.numero}, item ${item.codigo}: CFOP a decidir.`);
      for (const tributo of tributos) {
        const tributacao = tributacoes.get(`${doc.cnpjEmpresa}|${doc.competencia}|${doc.id}|${item.ordem}`);
        const decidido = tributacao?.[tributo] as typeof item.icms | undefined;
        const t = decidido ?? item[tributo];
        let valor = t.valor, base = t.base, aliquota = t.aliquota;
        if (doc.sentido === "entrada") {
          if (tributo === "icms") {
            const parcela = parcelasDoCredito.get(`${doc.id}|${item.ordem}`);
            if (parcela !== undefined) valor = parcela;
            // As regras que tiram o crédito, na ordem do sped_writer.build (depois do crédito
            // decidido): entrada com ST (x407...), movimentação temporária e bonificação (x910)
            // sem crédito decidido. Base e alíquota saem zeradas também, como lá — só quando
            // havia ICMS ou base (item já zerado fica como veio).
            if (entradaComSt(cfop) || ehMovimentacaoTemporaria(cfop) || (ehBonificacao(cfop) && parcela === undefined)) {
              const naoZero = (v: string | null) => v !== null && unidades(v) !== BigInt(0);
              if (naoZero(valor) || naoZero(base)) { base = "0.00"; aliquota = "0.00"; }
              valor = "0.00";
            }
          }
          if (["pis", "cofins"].includes(tributo) && decisao?.creditoPisCofins === "N") valor = "0.00";
          // Nunca concede crédito por simples presença de PIS/COFINS no XML do fornecedor.
          if (["pis", "cofins"].includes(tributo) && doc.fonte === "xml" && decisao?.creditoPisCofins !== "N" && (!decidido || decisao?.creditoPisCofins !== "S")) {
            valor = null; pendencias.add(`Produto ${item.codigo}: confirmar crédito de PIS/COFINS.`);
          }
        }
        if (valor === null) { incompletos.add(tributo); pendencias.add(`Documento ${doc.numero}: ${tributo.toUpperCase()} não levantado.`); }
        else somas[tributo][doc.sentido === "entrada" ? "creditos" : "debitos"] += unidades(valor);
        if (tributo === tributos[0]) {
          const fora = unidades(item.valor) - unidades(base ?? "0");
          const isenta = ["40", "41", "50"].includes(t.cst.slice(-2));
          linhas.push({ documentoId: doc.id, empresaId: doc.companyId, competencia: doc.competencia, numero: doc.numero, sentido: doc.sentido, fornecedor: doc.emitente, descricao: item.descricao, cfop, cst: t.cst, aliquota: aliquota, valor: item.valor, base: base, imposto: valor, tributos: { [tributo]: valor }, bases: { [tributo]: base }, csts: { [tributo]: t.cst }, aliquotas: { [tributo]: aliquota }, isentas: decimal(isenta && fora > BigInt(0) ? fora : BigInt(0)), outras: decimal(!isenta && fora > BigInt(0) ? fora : BigInt(0)) });
        } else { const l = linhas[linhas.length - 1]; l.tributos[tributo] = valor; l.bases[tributo] = base; l.csts[tributo] = t.cst; l.aliquotas[tributo] = aliquota; }
      }
    }
  }
  const derivados: AjusteFiscal[] = [];
  if (obrigacao === "contribuicoes") {
    if (parametros.receitaBruta === null) pendencias.add("Informar a receita bruta do período (registro 0111).");
    const grupos = new Map<string, ApoioEscriturado[]>();
    for (const apoio of apoios.filter(a => a.decisao === "aceito" && a.credito === "S" && a.categoria !== "contrato_locacao")) {
      const presumido = apoio.documento.length === 11;
      if (presumido && !["rpa", "recibo_motorista", "contrato_motorista"].includes(apoio.categoria)) { pendencias.add(`Documento ${apoio.identidade}: pessoa física fora das categorias de transporte confirmadas na origem.`); continue; }
      if (!apoio.natureza) { pendencias.add(`Documento ${apoio.identidade}: informe a natureza da base de crédito.`); continue; }
      const chave = `${apoio.companyId}|${apoio.competencia}|${apoio.categoria}|${presumido ? "presumido" : "comum"}`;
      grupos.set(chave, [...(grupos.get(chave) ?? []), apoio]);
    }
    for (const [chave, grupo] of grupos) for (const tributo of ["pis", "cofins"] as const) {
      const presumido = grupo[0].documento.length === 11;
      const aliquota = presumido ? tributo === "pis" ? parametros.aliquotaMotoristaPis : parametros.aliquotaMotoristaCofins : tributo === "pis" ? parametros.aliquotaApoioPis : parametros.aliquotaApoioCofins;
      if (aliquota === null) { pendencias.add(`Informe a alíquota de ${tributo.toUpperCase()} de ${presumido ? "motorista autônomo" : "documentos de apoio"} da competência.`); incompletos.add(tributo); continue; }
      const base = somar(grupo.map(a => a.bruto)), valor = percentual(base, aliquota);
      derivados.push({ id: `apoio:${chave}:${tributo}`, companyId: grupo[0].companyId, competencia: grupo[0].competencia, obrigacao, tributo, codigo: "05", descricao: `Crédito de ${grupo[0].categoria} — derivado dos documentos`, natureza: "credito", valor, camposEstaduais: { origem: "documentos", base_calculo: base, aliquota, documentos: grupo.map(a => a.id).join(",") } });
    }
  }
  const aplicaveis = [...ajustes.filter(a => a.obrigacao === obrigacao), ...derivados];
  for (const a of aplicaveis) {
    const s = somas[a.tributo]; if (!s) continue;
    if (["debito", "estorno_credito", "debito_especial"].includes(a.natureza)) s.debitos += unidades(a.valor);
    else s.creditos += unidades(a.valor);
  }
  const saldos = { icms: parametros.saldoIcms, ipi: parametros.saldoIpi, pis: parametros.saldoPis, cofins: parametros.saldoCofins };
  const resultado = tributos.map(t => {
    const saldo = saldos[t]; if (saldo === null) pendencias.add(`Informar ou conferir o saldo anterior de ${t.toUpperCase()}.`);
    const diferenca = somas[t].debitos - somas[t].creditos - unidades(saldo ?? "0");
    return { tributo: t, debitos: decimal(somas[t].debitos), creditos: decimal(somas[t].creditos), saldoAnterior: saldo, recolher: saldo === null || incompletos.has(t) ? null : decimal(diferenca > BigInt(0) ? diferenca : BigInt(0)), transportar: saldo === null || incompletos.has(t) ? null : decimal(diferenca < BigInt(0) ? -diferenca : BigInt(0)) };
  });
  return { obrigacao, linhas, tributos: resultado, pendencias: [...pendencias], ajustes: aplicaveis, totalEntradas: somar(escriturados.filter(d => !d.cancelado && d.sentido === "entrada").map(d => d.valor)), totalSaidas: somar(escriturados.filter(d => !d.cancelado && d.sentido === "saida").map(d => d.valor)), ajustesIbsCbs: ajustesIbsCbsDe(documentos) };
}
export function quadroPorCfop(linhas: LinhaFiscal[]) {
  const grupos = new Map<string, { cfop: string | null; sentido: string; cst: string; aliquota: string | null; valor: string; base: string | null; imposto: string | null; registros: number }>();
  const somaNullable = (a: string | null, b: string | null) => a === null || b === null ? null : somar([a, b]);
  for (const l of linhas) {
    const chave = [l.sentido, l.cfop, l.cst, l.aliquota].join("|");
    const g = grupos.get(chave);
    if (!g) grupos.set(chave, { cfop: l.cfop, sentido: l.sentido, cst: l.cst, aliquota: l.aliquota, valor: l.valor, base: l.base, imposto: l.imposto, registros: 1 });
    else { g.valor = somar([g.valor, l.valor]); g.base = somaNullable(g.base, l.base); g.imposto = somaNullable(g.imposto, l.imposto); g.registros++; }
  }
  return [...grupos.values()].sort((a, b) => String(a.cfop).localeCompare(String(b.cfop)));
}
/** Apura cada competência antes de consolidar: saldos nunca são somados como movimento. */
export function apurarPeriodos(documentos: DocumentoEscriturado[], decisoes: DecisaoFiscal[], ajustes: AjusteFiscal[], periodos: { companyId: string; competencia: string; dados: ParametrosFiscais }[], obrigacao: Obrigacao, apoios: ApoioEscriturado[], periodo: string, empresas: string[], matrizId: string, consolidado: boolean): ApuracaoLocal {
  const meses = mesesDoPeriodo(periodo), sujeitos = consolidado && obrigacao === "contribuicoes" ? [matrizId] : empresas;
  const resultados: ApuracaoLocal[] = [], primeiros: ResumoTributo[][] = [], ultimos: ResumoTributo[][] = [];
  for (const empresa of sujeitos) {
    let anterior: ResumoTributo[] | null = null;
    for (const [indice, mes] of meses.entries()) {
      const p = { ...(periodos.find(p => p.companyId === empresa && p.competencia === mes)?.dados ?? parametrosSchema.parse({})) };
      if (anterior) for (const t of anterior) {
        const campo = ({ icms: "saldoIcms", ipi: "saldoIpi", pis: "saldoPis", cofins: "saldoCofins" } as const)[t.tributo as "icms" | "ipi" | "pis" | "cofins"];
        if (p[campo] === null && t.transportar !== null) p[campo] = t.transportar;
      }
      const pertence = (id: string) => consolidado && obrigacao === "contribuicoes" || id === empresa;
      const r = apurarBase(documentos.filter(d => pertence(d.companyId) && d.competencia === mes), decisoes, ajustes.filter(a => pertence(a.companyId) && a.competencia === mes), p, obrigacao, apoios.filter(a => pertence(a.companyId) && a.competencia === mes));
      r.pendencias = r.pendencias.map(p => `${mes}: ${p}`);
      if (anterior) for (const t of r.tributos) {
        const ant = anterior.find(a => a.tributo === t.tributo);
        if (ant?.transportar !== null && ant?.transportar !== undefined && t.saldoAnterior !== null && unidades(ant.transportar) !== unidades(t.saldoAnterior)) r.pendencias.push(`${mes}: saldo anterior de ${t.tributo.toUpperCase()} diverge da competência anterior.`);
      }
      if (indice === 0) primeiros.push(r.tributos);
      if (indice === meses.length - 1) ultimos.push(r.tributos);
      anterior = r.tributos; resultados.push(r);
    }
  }
  const somarNullable = (valores: (string | null)[]) => valores.some(v => v === null) ? null : somar(valores as string[]);
  const tributos = resultados[0]?.tributos.map(t => ({ tributo: t.tributo,
    debitos: somar(resultados.flatMap(r => r.tributos.filter(j => j.tributo === t.tributo).map(j => j.debitos))),
    creditos: somar(resultados.flatMap(r => r.tributos.filter(j => j.tributo === t.tributo).map(j => j.creditos))),
    saldoAnterior: somarNullable(primeiros.flatMap(r => r.filter(j => j.tributo === t.tributo).map(j => j.saldoAnterior))),
    recolher: somarNullable(resultados.flatMap(r => r.tributos.filter(j => j.tributo === t.tributo).map(j => j.recolher))),
    transportar: somarNullable(ultimos.flatMap(r => r.filter(j => j.tributo === t.tributo).map(j => j.transportar))),
  })) ?? [];
  return { obrigacao, tributos, linhas: resultados.flatMap(r => r.linhas), pendencias: [...new Set(resultados.flatMap(r => r.pendencias))], ajustes: resultados.flatMap(r => r.ajustes), totalEntradas: somar(resultados.map(r => r.totalEntradas)), totalSaidas: somar(resultados.map(r => r.totalSaidas)), ajustesIbsCbs: resultados.flatMap(r => r.ajustesIbsCbs ?? []) };
}
export function conferirApoios(apoios: ApoioEscriturado[]) {
  const grupos = new Map<string, ApoioEscriturado[]>();
  for (const a of apoios.filter(a => a.categoria !== "contrato_locacao" && a.decisao !== "rejeitado")) {
    const chave = [a.companyId, a.documento, a.categoria, a.competencia, a.dataPagamento, a.bruto].join("|");
    grupos.set(chave, [...(grupos.get(chave) ?? []), a]);
  }
  return { pendentes: apoios.filter(a => a.decisao === "pendente"), duplicatas: [...grupos.values()].filter(g => g.length > 1), contratos: apoios.filter(a => a.categoria === "contrato_locacao_imovel" && !a.contratoInformado), bruto: somar(apoios.filter(a => a.categoria !== "contrato_locacao" && a.decisao !== "rejeitado").map(a => a.bruto)) };
}
