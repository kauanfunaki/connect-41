// Leitura de XML fiscal do layout nacional da SEFAZ: NF-e, NFC-e e CT-e.
//
// Etapa 2 da Fase 2. O protótipo do 41-BPO tem um extrator equivalente e ele se
// declara descartável no próprio comentário — lê meia dúzia de tags por posição
// de bloco. Isto aqui é a versão que fica: XML de verdade, com namespace, com
// as armadilhas do layout tratadas e com o dado conferido contra si mesmo.
//
// NFS-e entrou depois (etapa 5), e continua sendo outra história: não tem chave
// de acesso nacional, cada município monta o XML do seu jeito, e a adesão ao
// padrão nacional é parcial. O que dá para fazer de forma determinística está
// aqui — as duas famílias de layout que cobrem quase tudo (ABRASF e padrão
// nacional). O resíduo municipal é onde a IA entra, numa etapa posterior, e não
// aqui: chutar campo em parser é como se lê o número do lote achando que é o
// número da nota.

import { XMLParser } from "fast-xml-parser";
import { hojeIso } from "@/lib/datas/calendario";
import { centavosDaDuplicata, duplicatasParaGravar, type DuplicataDaNota } from "./duplicatas";
import { ajustaSoIbsCbs, ehFinalidade, type FinalidadeNfe } from "./finalidade";
import { reformaDaNfe, reformaDaNfse, reformaDoCte, valorParaOAcervo, type ReformaDaNota } from "./reforma";

export type TipoDocumentoFiscal = "NFE" | "NFCE" | "CTE" | "NFSE";

export type ParteDoDocumento = {
  nome: string | null;
  /** CNPJ (14) ou CPF (11), só dígitos. */
  documento: string | null;
};

/** Os tributos que o tomador retém na fonte — os mesmos de `lib/financeiro/retencoes.ts`. */
export type TributoDaNota = "IRRF" | "PIS" | "COFINS" | "CSLL" | "INSS" | "ISS";

/** Tributo retido → valor em decimal ("15.00"). Só os que a nota retém. */
export type RetencoesPorTributo = Partial<Record<TributoDaNota, string>>;

export type DocumentoFiscalExtraido = {
  tipo: TipoDocumentoFiscal;
  /**
   * 44 dígitos, já conferida contra o dígito verificador.
   *
   * **`null` em NFS-e**, sempre: ela é municipal e não tem chave nacional. É por
   * isso que a identidade do acervo é a `dedupKey` e não esta coluna — ver
   * `chaveDeDeduplicacao` em src/lib/fiscal/documentos.ts.
   */
  chaveAcesso: string | null;
  numero: string;
  serie: string;
  emitidoEm: Date;
  /**
   * O dia da emissão, "AAAA-MM-DD", **no fuso da própria nota** (bug-473,
   * 11/11/2026).
   *
   * `emitidoEm` é o instante, e em UTC uma NF-e de 30/09 às 22h (-03:00) já é
   * 01/10. A competência e a data da escrituração são o dia local: é o que está
   * impresso no DANFE e o mês que o contador fecha. Vem dos 10 primeiros
   * caracteres de `dhEmi`/`dEmi`/`DataEmissao`, que já trazem o fuso de quem
   * emitiu (AM e AC inclusive). Ver `competenciaDaEmissao` em
   * src/lib/fiscal/documentos.ts.
   */
  emitidoEmLocal: string;
  emitente: ParteDoDocumento;
  destinatario: ParteDoDocumento;
  /**
   * Valor total **como string**, exatamente como veio do XML.
   *
   * Nunca `number`: dinheiro no Connect é `Decimal(12,2)`, e passar por float
   * para depois voltar é como o protótipo perde centavo. A string vai direto
   * para o Prisma, que a entrega ao MySQL sem intermediário binário.
   */
  valorTotal: string;
  /**
   * O que a conta a pagar deve usar — bruto menos retenções e descontos.
   *
   * **`null` quando a nota não retém nada**, e não uma cópia do bruto: nulo diz
   * "esta nota não tem o que subtrair", enquanto um número igual ao bruto diria
   * "alguém calculou e deu no mesmo". Quem lança faz `valorLiquido ?? valorTotal`
   * e os dois casos caem no lugar certo.
   *
   * Regra confirmada pelo BPO (Amanda, 10/09/2026): **com retenção paga-se pelo
   * líquido**; sem retenção nem desconto os dois números são iguais e tanto faz.
   * O acervo continua guardando o bruto em `valorTotal`, que é o que está
   * impresso no DANFSE — quem muda é a conta, não a nota.
   *
   * Só NFS-e. NF-e e CT-e vêm `null`: retenção de NF-e vive nos tributos por
   * item, não num total declarado, e não foi levantada.
   */
  valorLiquido: string | null;
  /**
   * Quanto foi retido, somado. Existe para a tela poder **explicar** a
   * diferença em vez de só exibir dois números — sem isto, "1.000 virou 875"
   * não tem resposta na ficha do documento.
   */
  retencoesTotal: string | null;
  /**
   * As retenções por tributo (lote D, 20/10), em decimal como o XML — o que a
   * conta a pagar usa para gerar a conta de cada imposto. Só NFS-e, e só quando
   * o líquido é confiável e os tributos cabem no que foi retido; senão `null`,
   * e as retenções se informam à mão na edição da conta.
   */
  retencoesPorTributo: RetencoesPorTributo | null;
  /**
   * Competência declarada no XML, "AAAA-MM", quando existe.
   *
   * Só NFS-e tem. E importa: o serviço prestado em agosto pode ser faturado em
   * setembro, e o ABRASF traz `<Competencia>` exatamente para dizer a qual mês
   * a nota pertence. Derivar da data de emissão jogaria essa nota na
   * competência errada — que é o mês que o contador fecha.
   */
  competenciaDeclarada: string | null;
  /**
   * A nota já nasce cancelada no arquivo.
   *
   * O ABRASF entrega `<NfseCancelamento>` dentro do mesmo `<CompNfse>`. Ignorar
   * isso colocaria uma nota cancelada no acervo como autorizada, e ela entraria
   * na fila de lançamento.
   */
  cancelada: boolean;
  /**
   * As duplicatas da NF-e/NFC-e (`<cobr><dup>`, 23/10/2026), no formato do
   * motor — ver src/lib/fiscal/duplicatas.ts. `[]` é nota sem cobrança; `null`
   * é duplicata ilegível (tudo ou nada) e, em CT-e e NFS-e, "não se aplica".
   * Sem `<dup>` e com o `<pag>` todo à vista, uma duplicata vencendo na
   * emissão — a mesma regra do motor, para as duas origens concordarem.
   */
  duplicatas?: DuplicataDaNota[] | null;
  /**
   * Os CFOPs da NF-e (`det/prod/CFOP`) e do CT-e (`ide/CFOP`), em ordem e sem
   * repetição (29/10/2026). É o que o de-para contábil procura junto do
   * fornecedor. NFS-e não tem CFOP: fica de fora (`undefined`).
   */
  cfops?: string[];
  /**
   * A finalidade da NF-e/NFC-e (`ide/finNFe`, 19/11/2026): "1" normal, "2"
   * complementar, "3" ajuste, "4" devolução, "5" nota de crédito, "6" nota de
   * débito — ver src/lib/fiscal/finalidade.ts. Ausente no XML é "1" (o campo é
   * obrigatório no leiaute). CT-e e NFS-e não têm: `undefined`.
   */
  finalidade?: FinalidadeNfe;
  /**
   * O motivo da nota de crédito (`ide/tpNFCredito`) ou de débito
   * (`ide/tpNFDebito`), "01".."08". Só nas finalidades 5 e 6; `null` nas outras.
   */
  tipoAjuste?: string | null;
  /**
   * As notas que esta referencia (`ide/NFref/refNFe` e, na nota de débito de
   * pagamento antecipado, `ide/gPagAntecipado/refNFe`): chaves de 44 dígitos
   * conferidas, em ordem e sem repetir. **Nunca** a chave desta nota — ver
   * `chaveDoId`.
   */
  chavesReferenciadas?: string[];
  /**
   * O total de IBS e de CBS da nota (`total/IBSCBSTot/gIBS/vIBS` e
   * `total/IBSCBSTot/gCBS/vCBS`), em decimal como veio. `null` quando o grupo
   * não existe — nota anterior à reforma ou sem IBS/CBS.
   */
  valorIbs?: string | null;
  valorCbs?: string | null;
  /**
   * IBS, CBS e Imposto Seletivo da nota, item a item e nos totais
   * (melhoria-1002, 03/12/2026) — ver src/lib/fiscal/reforma.ts. `null` quando
   * a nota não traz nenhum grupo da reforma; ausente em NFS-e municipal (ABRASF).
   * Na NFS-e nacional e no CT-e, `valorIbs`/`valorCbs` saem dos totais daqui.
   */
  ibsCbs?: ReformaDaNota | null;
};

export type MotivoRecusa =
  | "xml_invalido"
  | "documento_desconhecido"
  | "chave_ausente"
  | "chave_invalida"
  | "campo_obrigatorio_ausente";

export type ResultadoLeitura =
  | { ok: true; documento: DocumentoFiscalExtraido }
  | { ok: false; motivo: MotivoRecusa; detalhe: string };

function recusa(motivo: MotivoRecusa, detalhe: string): ResultadoLeitura {
  return { ok: false, motivo, detalhe };
}

// `removeNSPrefix` tira o `nfe:`/`ns2:` que cada emissor põe do seu jeito.
// `ignoreAttributes: false` é obrigatório: a chave de acesso mora num ATRIBUTO.
// `parseTagValue: false` mantém tudo como string — é o que preserva "1234.50"
// sem virar 1234.5, e o número da nota "000123" sem virar 123.
const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
});

type No = Record<string, unknown>;

function ehObjeto(v: unknown): v is No {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Primeiro filho com este nome. Array vira o primeiro item — emissor repete tag. */
function filho(no: unknown, nome: string): unknown {
  if (!ehObjeto(no)) return undefined;
  const v = no[nome];
  return Array.isArray(v) ? v[0] : v;
}

/** Navega um caminho de tags. Qualquer degrau ausente devolve undefined. */
function caminho(raiz: unknown, ...nomes: string[]): unknown {
  let atual: unknown = raiz;
  for (const n of nomes) {
    atual = filho(atual, n);
    if (atual === undefined) return undefined;
  }
  return atual;
}

function texto(v: unknown): string | null {
  if (typeof v === "string") return v.trim() || null;
  if (typeof v === "number") return String(v);
  // Tag com atributo vira objeto e o conteúdo cai em "#text".
  if (ehObjeto(v) && typeof v["#text"] === "string") return v["#text"].trim() || null;
  return null;
}

function digitos(v: unknown): string | null {
  const t = texto(v);
  if (!t) return null;
  const d = t.replace(/\D/g, "");
  return d || null;
}

/**
 * Confere o 44º dígito da chave de acesso (módulo 11, pesos 2..9 da direita).
 *
 * Vale a pena porque a chave é a identidade do documento em todo o módulo — é
 * ela que deduplica. Chave corrompida que passasse aqui viraria um documento
 * novo a cada reenvio do mesmo arquivo, e ninguém perceberia até o acervo estar
 * cheio de duplicata.
 */
export function chaveDeAcessoValida(chave: string): boolean {
  if (!/^\d{44}$/.test(chave)) return false;
  let peso = 2;
  let soma = 0;
  for (let i = 42; i >= 0; i--) {
    soma += Number(chave[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const resto = 11 - (soma % 11);
  const dv = resto >= 10 ? 0 : resto;
  return dv === Number(chave[43]);
}

/** O modelo fiscal vive nas posições 21-22 da chave. 55 = NF-e, 65 = NFC-e, 57 = CT-e. */
export function modeloDaChave(chave: string): string {
  return chave.slice(20, 22);
}

/**
 * Chave de acesso a partir do atributo `Id` do bloco de informações.
 *
 * **Não** se lê de uma tag `<chNFe>`, e essa é a armadilha central deste
 * layout: `<chNFe>` também aparece dentro de `<NFref>` (nota referenciada, em
 * devolução e complemento) e dentro da lista de documentos transportados de um
 * CT-e. Pegar a primeira ocorrência daria a chave de OUTRO documento — é o
 * mesmo erro de casar `<Numero>` e levar `<NumeroLote>`, um nível mais fundo e
 * bem mais caro, porque a chave é o que deduplica o acervo.
 *
 * O `Id` vem como "NFe4126…" ou "CTe4126…"; o prefixo sai, sobram 44 dígitos.
 */
function chaveDoId(inf: unknown): string | null {
  const id = texto(filho(inf, "@Id"));
  if (!id) return null;
  const d = id.replace(/\D/g, "");
  return d.length === 44 ? d : null;
}

function parte(no: unknown): ParteDoDocumento {
  return {
    nome: texto(filho(no, "xNome")),
    documento: digitos(filho(no, "CNPJ")) ?? digitos(filho(no, "CPF")),
  };
}

/**
 * Data de emissão. O layout usa `dhEmi` (ISO com fuso) desde a NF-e 3.10 e
 * `dEmi` (só data) antes disso; CT-e usa `dhEmi`. Data inválida é recusa, não
 * "hoje": documento fiscal sem data é documento que não dá para competenciar.
 */
/** Todos os filhos com este nome — o `filho` pega só o primeiro. */
function filhos(no: unknown, nome: string): unknown[] {
  if (!ehObjeto(no)) return [];
  const v = no[nome];
  return v === undefined ? [] : Array.isArray(v) ? v : [v];
}

/**
 * `<cobr><dup>` da NF-e; sem ele, o `<pag>` à vista. Ver `duplicatas` no tipo.
 *
 * O `<pag>` não é cobrança, é informação complementar: valor ruim ali não
 * invalida nada, só não vira duplicata. A data do à vista é a da emissão como
 * está escrita no XML (os dez primeiros caracteres do `dhEmi`), e não o
 * instante convertido, que em UTC pode cair no dia seguinte.
 */
function duplicatasDaNfe(inf: unknown, ide: unknown): DuplicataDaNota[] | null {
  const dups = filhos(filho(inf, "cobr"), "dup");
  if (dups.length > 0) {
    return duplicatasParaGravar(
      dups.map((d) => ({ numero: texto(filho(d, "nDup")), vencimento: texto(filho(d, "dVenc")), valor: texto(filho(d, "vDup")) }))
    ) ?? null;
  }
  const pag = filho(inf, "pag");
  const formas = filhos(pag, "detPag");
  if (formas.length === 0) return [];
  let centavos = 0;
  for (const f of formas) {
    if (texto(filho(f, "indPag")) !== "0" || texto(filho(f, "tPag")) === "90") return [];
    const c = centavosDaDuplicata(texto(filho(f, "vPag")));
    if (c === null) return [];
    centavos += c;
  }
  const troco = texto(filho(pag, "vTroco"));
  if (troco) {
    const c = centavosDaDuplicata(troco);
    if (c === null) return [];
    centavos -= c;
  }
  if (centavos <= 0) return [];
  const emissao = (texto(filho(ide, "dhEmi")) ?? texto(filho(ide, "dEmi")) ?? "").slice(0, 10);
  const valor = `${Math.trunc(centavos / 100)}.${String(centavos % 100).padStart(2, "0")}`;
  return duplicatasParaGravar([{ numero: null, vencimento: emissao, valor }]) ?? [];
}

function dataDeEmissao(ide: unknown): { instante: Date; local: string } | null {
  const bruto = texto(filho(ide, "dhEmi")) ?? texto(filho(ide, "dEmi"));
  if (!bruto) return null;
  const d = new Date(bruto);
  return Number.isNaN(d.getTime()) ? null : { instante: d, local: diaLocalDaEmissao(bruto, d) };
}

/**
 * O dia da emissão no fuso da nota, "AAAA-MM-DD" — ver `emitidoEmLocal`.
 *
 * O texto do XML já está no fuso de quem emitiu ("2026-09-30T22:00:00-03:00"),
 * então o corte é a resposta, sem converter nada. Só quando o texto não começa
 * por uma data ISO (formato que `new Date` ainda aceitou) cai no horário de
 * Brasília, que é o fuso da maior parte das notas do escritório.
 */
export function diaLocalDaEmissao(bruto: string, instante: Date): string {
  const recorte = bruto.trim().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(recorte)) return recorte;
  return hojeIso(instante);
}

/**
 * Documento de uma parte no ABRASF.
 *
 * O CNPJ vem embrulhado em `<CpfCnpj>` com `<Cnpj>` ou `<Cpf>` dentro — o
 * embrulho existe justamente porque o prestador pode ser pessoa física. Alguns
 * municípios entregam `<Cnpj>` solto, sem o embrulho; os dois caminhos são
 * tentados, nessa ordem.
 */
function documentoAbrasf(no: unknown): string | null {
  const cpfCnpj = filho(no, "CpfCnpj");
  return (
    digitos(filho(cpfCnpj, "Cnpj")) ??
    digitos(filho(cpfCnpj, "Cpf")) ??
    digitos(filho(no, "Cnpj")) ??
    digitos(filho(no, "Cpf"))
  );
}

/**
 * "AAAA-MM" a partir do que o XML chama de competência.
 *
 * Vem em formatos diferentes conforme a versão do ABRASF: data ISO completa
 * ("2026-08-01T00:00:00"), só data ("2026-08-01") ou já "AAAA-MM". Os três
 * começam com ano-mês, então o corte é suficiente — e mais seguro que `new
 * Date()`, que interpreta "2026-08" como UTC e pode voltar julho em fuso
 * negativo.
 */
function competenciaDeclarada(bruto: string | null): string | null {
  if (!bruto || bruto.length < 7) return null;
  const recorte = bruto.slice(0, 7);
  return recorte.length === 7 && recorte[4] === "-" ? recorte : null;
}

/**
 * NFS-e — ABRASF e padrão nacional.
 *
 * As duas famílias entram pela mesma porta porque a diferença entre elas é de
 * nome de tag, não de conceito: as duas têm número, série, emissão, prestador,
 * tomador e valor. O que muda é onde cada um mora, e é isso que os `??` em
 * cascata resolvem.
 *
 * Não há chave de acesso, e é o ponto: a identidade sai da `dedupKey` composta.
 */
/**
 * Dinheiro em centavos inteiros, para somar sem passar por float.
 *
 * `0.1 + 0.2` é o exemplo de manual, e aqui ele custaria centavo numa conta a
 * pagar. Inteiro comum e não `bigint`: o campo é `Decimal(12,2)`, cujo teto em
 * centavos é 1e12 — três ordens de grandeza abaixo do inteiro seguro do
 * JavaScript, e `bigint` ainda esbarraria no `target` do projeto.
 *
 * `null` para o que não é número — campo ausente e campo com lixo caem no mesmo
 * lugar, que é "não contribui para a soma".
 */
function centavos(valor: string | null | undefined): number | null {
  if (!valor) return null;
  const limpo = valor.trim().replace(/\s/g, "");
  if (!/^-?\d+(\.\d{1,2})?$/.test(limpo)) return null;
  const negativo = limpo.startsWith("-");
  const [inteira, decimal = ""] = limpo.replace("-", "").split(".");
  const cents = Number(inteira) * 100 + Number(decimal.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents)) return null;
  return negativo ? -cents : cents;
}

function deCentavos(cents: number): string {
  const negativo = cents < 0;
  const abs = Math.abs(cents);
  return `${negativo ? "-" : ""}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/**
 * Retenções e descontos de uma NFS-e ABRASF, somados.
 *
 * Os nomes são os do bloco `<Servico><Valores>`. `ValorIss` só entra quando
 * `IssRetido` é 1 — ISS devido pelo prestador não sai do que o tomador paga, e
 * somá-lo sempre subtrairia imposto que ninguém reteve. `ValorDeducoes` fica de
 * fora de propósito: é base de cálculo (material empregado), não retenção, e
 * abatê-lo do pagamento faria a conta pagar menos do que o contratado.
 */
const CAMPOS_RETIDOS = [
  "ValorPis",
  "ValorCofins",
  "ValorInss",
  "ValorIr",
  "ValorCsll",
  "OutrasRetencoes",
  "DescontoIncondicionado",
  "DescontoCondicionado",
] as const;

function retencoesDaNfse(valores: unknown): number {
  let soma = 0;
  for (const campo of CAMPOS_RETIDOS) {
    soma += centavos(texto(filho(valores, campo))) ?? 0;
  }
  // 1 = retido pelo tomador; 2 = devido pelo prestador. Qualquer outra coisa
  // (campo ausente, valor estranho) é tratada como não retido: subtrair por
  // engano tira dinheiro de quem recebe.
  const issRetido = texto(filho(valores, "IssRetido"))?.trim();
  if (issRetido === "1") soma += centavos(texto(filho(valores, "ValorIss"))) ?? 0;
  return soma;
}

type TributosEmCentavos = Partial<Record<TributoDaNota, number>>;

function lerTributo(saida: TributosEmCentavos, no: unknown, campo: string, tributo: TributoDaNota) {
  const c = centavos(texto(filho(no, campo)));
  if (c !== null && c > 0) saida[tributo] = (saida[tributo] ?? 0) + c;
}

/**
 * Os tributos retidos de uma NFS-e ABRASF, um a um (lote D, 20/10) — os
 * mesmos campos de `retencoesDaNfse`, menos os descontos, que não são tributo.
 */
function tributosDaNfseAbrasf(valores: unknown): TributosEmCentavos {
  const saida: TributosEmCentavos = {};
  lerTributo(saida, valores, "ValorIr", "IRRF");
  lerTributo(saida, valores, "ValorPis", "PIS");
  lerTributo(saida, valores, "ValorCofins", "COFINS");
  lerTributo(saida, valores, "ValorCsll", "CSLL");
  lerTributo(saida, valores, "ValorInss", "INSS");
  if (texto(filho(valores, "IssRetido"))?.trim() === "1") lerTributo(saida, valores, "ValorIss", "ISS");
  return saida;
}

/**
 * Os tributos retidos de uma NFS-e do padrão nacional, pelo leiaute da DPS:
 * em `trib > tribFed`, o `vRetIRRF`, o `vRetCSLL` e o `vRetCP` (o INSS), e o
 * PIS/COFINS quando `tpRetPisCofins` é 1 (retido); o ISS quando `tpRetISSQN`
 * é 2 ou 3 (retido pelo tomador ou pelo intermediário), pelo `vISSQN` da nota.
 * Código que não se conhece é "não retido" — subtrair por engano tira dinheiro
 * de quem recebe, e a retenção que faltar se informa na edição da conta.
 *
 * **Conferido contra o leiaute**, ainda não contra uma nota nacional real com
 * retenção.
 */
function tributosDaNfseNacional(inf: unknown, dps: unknown): TributosEmCentavos {
  const saida: TributosEmCentavos = {};
  const federais = caminho(dps, "valores", "trib", "tribFed");
  lerTributo(saida, federais, "vRetIRRF", "IRRF");
  lerTributo(saida, federais, "vRetCSLL", "CSLL");
  lerTributo(saida, federais, "vRetCP", "INSS");
  const pisCofins = filho(federais, "piscofins");
  if (texto(filho(pisCofins, "tpRetPisCofins"))?.trim() === "1") {
    lerTributo(saida, pisCofins, "vPis", "PIS");
    lerTributo(saida, pisCofins, "vCofins", "COFINS");
  }
  const retencaoDoIss = texto(caminho(dps, "valores", "trib", "tribMun", "tpRetISSQN"))?.trim();
  if (retencaoDoIss === "2" || retencaoDoIss === "3") lerTributo(saida, filho(inf, "valores"), "vISSQN", "ISS");
  return saida;
}

const somaDosTributos = (t: TributosEmCentavos) => Object.values(t).reduce((s, c) => s + (c ?? 0), 0);

function lerNfse(comp: unknown, raiz: unknown): ResultadoLeitura {
  // ABRASF: CompNfse > Nfse > InfNfse. Padrão nacional: NFSe > infNFSe.
  const inf =
    caminho(comp, "Nfse", "InfNfse") ?? filho(comp, "InfNfse") ?? filho(comp, "infNFSe") ?? comp;

  // A declaração de prestação (ABRASF 2.x) guarda RPS, competência e serviço.
  const decl = caminho(inf, "DeclaracaoPrestacaoServico", "InfDeclaracaoPrestacaoServico");
  // Padrão nacional: os dados de origem ficam no DPS.
  const dps = caminho(inf, "DPS", "infDPS");

  const numero =
    texto(filho(inf, "Numero")) ?? texto(filho(inf, "nNFSe")) ?? texto(caminho(dps, "nDPS"));
  if (!numero) return recusa("campo_obrigatorio_ausente", "número da NFS-e ausente");

  const serie =
    texto(caminho(decl, "Rps", "IdentificacaoRps", "Serie")) ??
    texto(filho(inf, "Serie")) ??
    texto(filho(dps, "serie"));

  const emissaoBruta =
    texto(filho(inf, "DataEmissao")) ??
    texto(filho(inf, "dhProc")) ??
    texto(filho(dps, "dhEmi")) ??
    texto(caminho(decl, "Competencia"));
  if (!emissaoBruta) return recusa("campo_obrigatorio_ausente", "data de emissão da NFS-e ausente");
  const emitidoEm = new Date(emissaoBruta);
  if (Number.isNaN(emitidoEm.getTime())) {
    return recusa("campo_obrigatorio_ausente", `data de emissão inválida: ${emissaoBruta}`);
  }

  // Valor do serviço, não o líquido.
  //
  // `ValorLiquidoNfse` é o serviço menos as retenções, e retenção é assunto do
  // lançamento, não do documento: o valor da nota é o que foi contratado. Usar o
  // líquido faria o acervo divergir do que está impresso no DANFSE.
  const valorTotal =
    texto(caminho(inf, "Servico", "Valores", "ValorServicos")) ??
    texto(caminho(decl, "Servico", "Valores", "ValorServicos")) ??
    // Padrão nacional: `valores` é irmão de `serv` dentro do infDPS (o layout
    // real, conferido nas 1.760 notas recusadas de 10/11/2026, bug-627). O
    // caminho dentro de `serv` fica por compatibilidade com o que já era lido.
    texto(caminho(dps, "valores", "vServPrest", "vServ")) ??
    texto(caminho(dps, "serv", "valores", "vServPrest", "vServ")) ??
    texto(caminho(inf, "valores", "vServ"));
  if (!valorTotal) return recusa("campo_obrigatorio_ausente", "valor do serviço ausente");

  // ── Líquido: o que a conta a pagar usa ────────────────────────────────────
  //
  // Duas fontes, nesta ordem. A nota que declara `ValorLiquidoNfse` ganha: foi
  // o município que calculou, com a regra dele, e recalcular por cima seria
  // discordar da prefeitura por conta própria. Só quando ela não declara é que
  // somamos as retenções e subtraímos.
  //
  // O resultado só vira valor quando **difere do bruto**: nota sem retenção
  // nenhuma sai com `null`, que é como quem lança sabe que não há nada a
  // subtrair (ver `valorLiquido` no tipo).
  const valores = caminho(inf, "Servico", "Valores") ?? caminho(decl, "Servico", "Valores");
  const brutoCents = centavos(valorTotal);
  // `ValorLiquidoNfse` aparece em dois lugares conforme a versão do ABRASF:
  // dentro de `<Servico><Valores>` (v1) e num `<ValoresNfse>` irmão da
  // declaração (v2, que é o que os municípios daqui emitem). Ler só um dos dois
  // faz metade das notas voltarem sem líquido — e "sem líquido" cai no bruto em
  // silêncio, que é o erro caro.
  const liquidoDeclarado = centavos(
    texto(filho(valores, "ValorLiquidoNfse")) ??
      texto(caminho(inf, "ValoresNfse", "ValorLiquidoNfse")) ??
      texto(caminho(dps, "valores", "vLiq")) ??
      texto(caminho(dps, "serv", "valores", "vLiq")) ??
      // O padrão nacional declara o líquido nos valores da própria nota.
      texto(caminho(inf, "valores", "vLiq"))
  );
  // Os tributos um a um (lote D, 20/10): o ABRASF nos `<Valores>` do serviço;
  // o nacional, na DPS. Sem `<Valores>` ABRASF, é nota nacional.
  const tributos = valores ? tributosDaNfseAbrasf(valores) : tributosDaNfseNacional(inf, dps);
  const retidoCents = valores ? retencoesDaNfse(valores) : somaDosTributos(tributos);
  const liquidoCents =
    liquidoDeclarado ?? (brutoCents !== null && retidoCents > 0 ? brutoCents - retidoCents : null);

  // Líquido igual ao bruto não é retenção — é a nota sem nada a subtrair, e
  // guardá-lo faria a ficha exibir dois números idênticos como se fossem
  // informação. Líquido maior que o bruto, ou negativo, é XML inconsistente: aí
  // a conta cai no bruto, que ao menos está impresso no DANFSE. Pagar a mais
  // por causa de um cálculo nosso é pior que não calcular.
  const confiavel =
    liquidoCents !== null &&
    brutoCents !== null &&
    liquidoCents > 0 &&
    liquidoCents < brutoCents;
  const valorLiquido = confiavel ? deCentavos(liquidoCents as number) : null;
  const retencoesTotal = confiavel
    ? deCentavos((brutoCents as number) - (liquidoCents as number))
    : null;
  // Os tributos só valem com o líquido confiável e cabendo no que foi retido
  // (o resto da diferença são descontos). Passando disso, o XML se contradiz,
  // e gerar conta de imposto em cima dele seria pagar o que ninguém reteve.
  const somaRetida = somaDosTributos(tributos);
  const retencoesPorTributo: RetencoesPorTributo | null =
    confiavel && somaRetida > 0 && somaRetida <= (brutoCents as number) - (liquidoCents as number)
      ? Object.fromEntries(Object.entries(tributos).map(([t, c]) => [t, deCentavos(c as number)]))
      : null;

  const prestador =
    filho(inf, "PrestadorServico") ?? filho(decl, "Prestador") ?? filho(inf, "emit") ?? filho(dps, "prest");
  const tomador =
    filho(inf, "TomadorServico") ?? filho(decl, "Tomador") ?? filho(dps, "toma");

  const emitente: ParteDoDocumento = {
    nome: texto(filho(prestador, "RazaoSocial")) ?? texto(filho(prestador, "xNome")),
    documento: documentoAbrasf(filho(prestador, "IdentificacaoPrestador")) ??
      documentoAbrasf(prestador) ??
      digitos(filho(prestador, "CNPJ")),
  };
  const destinatario: ParteDoDocumento = {
    nome: texto(filho(tomador, "RazaoSocial")) ?? texto(filho(tomador, "xNome")),
    documento: documentoAbrasf(filho(tomador, "IdentificacaoTomador")) ??
      documentoAbrasf(tomador) ??
      digitos(filho(tomador, "CNPJ")),
  };

  if (!emitente.documento) return recusa("campo_obrigatorio_ausente", "prestador sem CNPJ/CPF");

  // IBS/CBS: só a NFS-e do padrão nacional tem (o ABRASF não tem o grupo).
  const ibsCbs = reformaDaNfse(inf, dps);

  return {
    ok: true,
    documento: {
      tipo: "NFSE",
      chaveAcesso: null,
      numero,
      serie: serie ?? "",
      emitidoEm,
      emitidoEmLocal: diaLocalDaEmissao(emissaoBruta, emitidoEm),
      emitente,
      destinatario,
      valorTotal,
      valorLiquido,
      retencoesTotal,
      retencoesPorTributo,
      competenciaDeclarada:
        competenciaDeclarada(texto(filho(inf, "Competencia"))) ??
        competenciaDeclarada(texto(filho(decl, "Competencia"))) ??
        competenciaDeclarada(texto(filho(dps, "dCompet"))),
      // O cancelamento vem no mesmo envelope, ao lado da nota — e não dentro
      // dela. Por isso a raiz é conferida, não o bloco de informações.
      cancelada:
        filho(raiz, "NfseCancelamento") !== undefined ||
        filho(comp, "NfseCancelamento") !== undefined,
      ...(ibsCbs
        ? { ibsCbs, valorIbs: valorParaOAcervo(ibsCbs.totais.ibs), valorCbs: valorParaOAcervo(ibsCbs.totais.cbs) }
        : {}),
    },
  };
}

/** Lê um XML de NF-e, NFC-e, CT-e ou NFS-e. Não lança: devolve o motivo da recusa. */
export function lerXmlFiscal(xml: string): ResultadoLeitura {
  if (!xml || !xml.trim()) return recusa("xml_invalido", "arquivo vazio");

  let arvore: unknown;
  try {
    arvore = parser.parse(xml);
  } catch (err) {
    return recusa("xml_invalido", err instanceof Error ? err.message : "não foi possível ler o XML");
  }
  if (!ehObjeto(arvore)) return recusa("xml_invalido", "raiz não é um elemento");

  // O arquivo distribuído pela SEFAZ vem embrulhado em `nfeProc`/`cteProc`; o
  // gerado pelo emissor, não. Os dois são válidos e chegam na entrada.
  const nfe = caminho(arvore, "nfeProc", "NFe") ?? filho(arvore, "NFe");
  const cte = caminho(arvore, "cteProc", "CTe") ?? filho(arvore, "CTe");

  if (nfe !== undefined) return lerNfe(nfe);
  if (cte !== undefined) return lerCte(cte);

  // NFS-e, nas formas que aparecem na prática: o envelope de consulta
  // (`ConsultarNfseResposta` > `ListaNfse` > `CompNfse`), o `CompNfse` solto, o
  // `Nfse` sozinho, e o padrão nacional (`NFSe`).
  const nfse =
    caminho(arvore, "ConsultarNfseResposta", "ListaNfse", "CompNfse") ??
    caminho(arvore, "ConsultarNfseRpsResposta", "CompNfse") ??
    caminho(arvore, "ListaNfse", "CompNfse") ??
    filho(arvore, "CompNfse") ??
    filho(arvore, "Nfse") ??
    filho(arvore, "NFSe");
  if (nfse !== undefined) return lerNfse(nfse, arvore);

  return recusa(
    "documento_desconhecido",
    `raiz "${Object.keys(arvore).filter((k) => k !== "?xml")[0] ?? "?"}" não é NF-e, NFC-e, CT-e nem NFS-e`
  );
}

function lerNfe(nfe: unknown): ResultadoLeitura {
  const inf = filho(nfe, "infNFe");
  if (inf === undefined) return recusa("campo_obrigatorio_ausente", "infNFe ausente");

  const chave = chaveDoId(inf);
  if (!chave) return recusa("chave_ausente", "atributo Id de infNFe sem 44 dígitos");
  if (!chaveDeAcessoValida(chave)) return recusa("chave_invalida", `dígito verificador não confere: ${chave}`);

  const ide = filho(inf, "ide");
  const numero = texto(filho(ide, "nNF"));
  const serie = texto(filho(ide, "serie"));
  const emissao = dataDeEmissao(ide);
  if (!numero) return recusa("campo_obrigatorio_ausente", "ide/nNF ausente");
  if (!emissao) return recusa("campo_obrigatorio_ausente", "ide/dhEmi ausente ou inválida");

  // O total fica em ICMSTot/vNF. `vProd` é só a soma das mercadorias, sem
  // frete, seguro nem desconto — usar ele daria uma nota mais barata do que a
  // que o cliente pagou.
  const valorTotal = texto(caminho(inf, "total", "ICMSTot", "vNF"));
  if (!valorTotal) return recusa("campo_obrigatorio_ausente", "total/ICMSTot/vNF ausente");

  // O modelo sai da chave, não da tag `mod`: a chave é o dado conferido pelo
  // dígito verificador, e as duas discordarem significa arquivo adulterado.
  const modelo = modeloDaChave(chave);
  const tipo: TipoDocumentoFiscal = modelo === "65" ? "NFCE" : "NFE";

  return {
    ok: true,
    documento: {
      tipo,
      chaveAcesso: chave,
      numero,
      serie: serie ?? "0",
      emitidoEm: emissao.instante,
      emitidoEmLocal: emissao.local,
      emitente: parte(filho(inf, "emit")),
      // NFC-e ao consumidor não identificado não tem `dest` — é venda de
      // balcão, e isso é normal, não erro.
      destinatario: parte(filho(inf, "dest")),
      valorTotal,
      // Retenção de NF-e/CT-e vive nos tributos por item, não num total
      // declarado como no ABRASF — não foi levantada, e inventar aqui erraria
      // o valor da conta em vez de deixá-lo no bruto conhecido.
      valorLiquido: null,
      retencoesTotal: null,
      retencoesPorTributo: null,
      // NF-e não declara competência: ela é o mês da emissão, e o chamador
      // deriva. E cancelamento de NF-e vem em evento separado, não no XML da
      // nota — por isso é sempre falso aqui, nunca "não sei".
      competenciaDeclarada: null,
      cancelada: false,
      duplicatas: duplicatasDaNfe(inf, ide),
      cfops: cfopsUnicos(filhos(inf, "det").map((d) => texto(caminho(d, "prod", "CFOP")))),
      ...finalidadeDaNfe(inf, ide, chave),
      ibsCbs: reformaDaNfe(inf),
    },
  };
}

/** Decimal do grupo de IBS/CBS que cabe no `Decimal(12,2)` do acervo; outro formato vira nulo. */
function valorDoTotal(v: unknown): string | null {
  const t = texto(v);
  return t && /^\d{1,10}(\.\d{1,2})?$/.test(t) ? t : null;
}

/**
 * Finalidade, motivo do ajuste, notas referenciadas e totais de IBS/CBS
 * (funcionalidade-793, 19/11/2026) — ver src/lib/fiscal/finalidade.ts.
 *
 * As referenciadas saem **só** de `NFref/refNFe` (e de `gPagAntecipado/refNFe`),
 * nunca de um `<chNFe>` solto, e a chave desta nota fica fora da lista: é a
 * mesma armadilha de `chaveDoId`, ao contrário.
 */
function finalidadeDaNfe(inf: unknown, ide: unknown, propria: string) {
  const lida = texto(filho(ide, "finNFe"));
  // O campo é obrigatório no leiaute; ausente (emissor antigo) ou fora da
  // lista vale como normal, que é o que a nota sempre foi para o Connect.
  const finalidade: FinalidadeNfe = ehFinalidade(lida) ? lida : "1";
  const tipo = ajustaSoIbsCbs(finalidade)
    ? texto(filho(ide, finalidade === "5" ? "tpNFCredito" : "tpNFDebito"))
    : null;
  const referenciadas = [
    ...filhos(ide, "NFref").map((r) => digitos(filho(r, "refNFe"))),
    ...filhos(filho(ide, "gPagAntecipado"), "refNFe").map((r) => digitos(r)),
  ].filter((c): c is string => !!c && c !== propria && chaveDeAcessoValida(c));
  const totais = caminho(inf, "total", "IBSCBSTot");
  return {
    finalidade,
    tipoAjuste: tipo && /^\d{2}$/.test(tipo) ? tipo : null,
    chavesReferenciadas: [...new Set(referenciadas)],
    valorIbs: valorDoTotal(caminho(totais, "gIBS", "vIBS")),
    valorCbs: valorDoTotal(caminho(totais, "gCBS", "vCBS")),
  };
}

function lerCte(cte: unknown): ResultadoLeitura {
  const inf = filho(cte, "infCte");
  if (inf === undefined) return recusa("campo_obrigatorio_ausente", "infCte ausente");

  const chave = chaveDoId(inf);
  if (!chave) return recusa("chave_ausente", "atributo Id de infCte sem 44 dígitos");
  if (!chaveDeAcessoValida(chave)) return recusa("chave_invalida", `dígito verificador não confere: ${chave}`);

  const ide = filho(inf, "ide");
  const numero = texto(filho(ide, "nCT"));
  const serie = texto(filho(ide, "serie"));
  const emissao = dataDeEmissao(ide);
  if (!numero) return recusa("campo_obrigatorio_ausente", "ide/nCT ausente");
  if (!emissao) return recusa("campo_obrigatorio_ausente", "ide/dhEmi ausente ou inválida");

  const valorTotal = texto(caminho(inf, "vPrest", "vTPrest"));
  if (!valorTotal) return recusa("campo_obrigatorio_ausente", "vPrest/vTPrest ausente");

  // No CT-e o par que importa para o financeiro é emitente (transportadora) e
  // **tomador** do serviço. `dest` existe e é o destinatário da carga, que
  // frequentemente não é quem paga — usar ele penduraria o frete na empresa
  // errada. O tomador vem em `toma3/toma` como código; quando o XML traz o
  // bloco `toma4`, os dados estão lá direto.
  const tomador = filho(inf, "toma4") ?? filho(filho(inf, "toma3"), "toma4");
  const ibsCbs = reformaDoCte(inf);

  return {
    ok: true,
    documento: {
      tipo: "CTE",
      chaveAcesso: chave,
      numero,
      serie: serie ?? "0",
      emitidoEm: emissao.instante,
      emitidoEmLocal: emissao.local,
      emitente: parte(filho(inf, "emit")),
      destinatario: tomador !== undefined ? parte(tomador) : parte(filho(inf, "dest")),
      valorTotal,
      // Retenção de NF-e/CT-e vive nos tributos por item, não num total
      // declarado como no ABRASF — não foi levantada, e inventar aqui erraria
      // o valor da conta em vez de deixá-lo no bruto conhecido.
      valorLiquido: null,
      retencoesTotal: null,
      retencoesPorTributo: null,
      competenciaDeclarada: null,
      cancelada: false,
      cfops: cfopsUnicos([texto(filho(ide, "CFOP"))]),
      ...(ibsCbs
        ? { ibsCbs, valorIbs: valorParaOAcervo(ibsCbs.totais.ibs), valorCbs: valorParaOAcervo(ibsCbs.totais.cbs) }
        : {}),
    },
  };
}

/** Os CFOPs de quatro dígitos, em ordem e sem repetição. */
function cfopsUnicos(lidos: (string | null)[]): string[] {
  return [...new Set(lidos.filter((c): c is string => !!c && /^\d{4}$/.test(c)))].sort();
}
