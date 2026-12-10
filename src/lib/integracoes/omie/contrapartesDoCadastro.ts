// O cadastro de clientes e fornecedores do Omie → contrapartes da empresa
// (09/12/2026, BUG-1294). Regra pura; quem grava é a leitura das contas
// (`sincronizacaoFinanceiro.ts`).
//
// Até aqui a leitura das contas lia o cadastro inteiro (`geral/clientes`
// `ListarClientesResumido`) só para dar nome à contraparte dos títulos: quem
// estava cadastrado no Omie e não tinha título na janela da leitura não virava
// contraparte, e o seletor do novo lançamento (que lista `finance_counterparties`)
// não o oferecia. Agora todo o cadastro vira contraparte, com o código do Omie.
//
// Como cada um do Omie acha o seu par no Connect, nesta ordem:
// 1. pelo código do Omie já guardado (`omieCode`) — a leitura anterior ligou;
// 2. pelo CNPJ/CPF, só dígitos — o mesmo unique da tabela;
// 3. pelo nome (sem diferença de maiúsculas), só quando a contraparte do
//    Connect não tem documento: com documento diferente, é outra pessoa.
// Sem par, a contraparte é criada. Uma contraparte do Connect liga a um
// cadastro só; o segundo cadastro do Omie com o mesmo CNPJ fica de fora (o
// unique não deixa duas contrapartes com o mesmo documento).
//
// O nome da contraparte que já existe não muda: pode ter sido corrigido no
// Connect. Quem não tem documento ganha o do Omie quando liga pelo nome.
//
// ─── Dados fiscais (09/12/2026, MEL-1295) ───────────────────────────────────
// A leitura passou a usar o `ListarClientes` (o completo): o resumido não traz
// `inscricao_estadual`, `contribuinte` nem `optante_simples_nacional`
// (https://app.omie.com.br/api/v1/geral/clientes/, lida em 09/12/2026). O
// Omie não tem o `indIEDest` da NF-e; o caminho de volta do de
// `cadastroDoCliente.ts` (Connect → Omie):
//
// - IE "ISENTO" → 2 (contribuinte isento), sem IE; com `contribuinte` "N", 9;
// - `contribuinte` "N" → 9, com a IE quando há;
// - IE com `contribuinte` "S" → 1; IE sem `contribuinte` também (é a regra da
//   ficha: quem informou a inscrição é contribuinte);
// - `contribuinte` "S" sem IE → não informado: o 1 do Connect pede a IE.
//
// A IE é normalizada e conferida no formato da UF do cadastro do Omie
// (`inscricaoEstadual.ts`). Fora do formato, a IE não vem (o 9 vem sem ela; o
// 1 não vem): gravada, a ficha recusaria a próxima edição por um erro que veio
// de lá.
//
// Do Simples só vem o "S": o Omie grava "N" quando o campo chega vazio, e o
// "N" de lá não diz se alguém conferiu. O "Não" do Connect vem da busca do
// CNPJ na Receita (`opcao_pelo_simples`) ou de quem digitou.
//
// **O que foi digitado no Connect vence:** o Omie só preenche campo vazio. A
// IE e o contribuinte andam juntos — um depende do outro, e metade de cada
// lado daria uma ficha que a validação recusa (IE com "isento", por exemplo):
// vêm os dois quando os dois estão vazios no Connect.

import { erroDoFormatoDaIe, normalizarIe, type DadosFiscais, type IndicadorDoIcms } from "@/lib/financeiro/inscricaoEstadual";

export type CadastroDoOmie = {
  /** `codigo_cliente` (ou `codigo_cliente_omie`). */
  codigo: string;
  /** Razão social, ou o nome fantasia quando falta. */
  nome: string;
  fantasia: string | null;
  /** CNPJ ou CPF, só dígitos; nulo quando não tem 11 nem 14 dígitos. */
  documento: string | null;
  /** IE, contribuinte e Simples do cadastro do Omie; ausente quando o Omie não traz nenhum dos três. */
  fiscal?: DadosFiscais;
  /** A IE do Omie não está no formato da UF e ficou de fora. */
  ieForaDoFormato?: true;
};

export type ContraparteExistente = {
  id: string;
  name: string;
  document: string | null;
  omieCode: string | null;
  stateRegistration?: string | null;
  icmsTaxpayer?: string | null;
  simplesNacional?: string | null;
};

export type PlanoDoEspelho = {
  /** Os do Omie sem par no Connect: viram contraparte. */
  criar: CadastroDoOmie[];
  /** Contrapartes do Connect que ganham o código do Omie (e o documento, quando não tinham). */
  ligar: { id: string; omieCode: string; documento: string | null }[];
  /** Contrapartes do Connect (ligadas agora ou antes) com dado fiscal vazio que o Omie preenche. */
  completar: { id: string; dados: Partial<DadosFiscais> }[];
  /** Já ligadas numa leitura anterior. */
  iguais: number;
  /** Cadastros do Omie que não entram: o CNPJ/CPF já está em outra contraparte, ligada a outro código. */
  repetidos: number;
};

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const texto = (v: unknown): string => (v === null || v === undefined ? "" : String(v).trim());
const simNao = (v: unknown): "S" | "N" | null => {
  const t = texto(v).toUpperCase();
  return t === "S" ? "S" : t === "N" ? "N" : null;
};

/** IE, contribuinte e Simples de um item de `clientes_cadastro`, no formato do Connect. Ver o cabeçalho. */
export function fiscalDoCadastroDoOmie(item: unknown): { dados: DadosFiscais; ieForaDoFormato: boolean } {
  const i = obj(item);
  const contribuinte = simNao(i.contribuinte);
  let ie: string | null = normalizarIe(texto(i.inscricao_estadual)) || null;
  let indicador: IndicadorDoIcms | null = null;
  let ieForaDoFormato = false;
  if (ie === "ISENTO") {
    ie = null;
    indicador = contribuinte === "N" ? "9" : "2";
  } else if (ie && erroDoFormatoDaIe(ie, texto(i.estado))) {
    ie = null;
    ieForaDoFormato = true;
  }
  if (!indicador) {
    if (contribuinte === "N") indicador = "9";
    else if (ie) indicador = "1";
  }
  return {
    dados: { stateRegistration: indicador ? ie : null, icmsTaxpayer: indicador, simplesNacional: simNao(i.optante_simples_nacional) === "S" ? "S" : null },
    ieForaDoFormato,
  };
}

const vazio = (v: string | null | undefined) => !v || !v.trim();

/**
 * O que o cadastro do Omie preenche numa contraparte que já existe: só o campo
 * vazio no Connect. IE e contribuinte vêm juntos, e só com os dois vazios.
 * Nulo quando não há nada a preencher.
 */
export function fiscalParaCompletar(atual: Pick<ContraparteExistente, "stateRegistration" | "icmsTaxpayer" | "simplesNacional">, doOmie: DadosFiscais | undefined): Partial<DadosFiscais> | null {
  if (!doOmie) return null;
  const dados: Partial<DadosFiscais> = {};
  if (doOmie.icmsTaxpayer && vazio(atual.stateRegistration) && vazio(atual.icmsTaxpayer)) {
    dados.icmsTaxpayer = doOmie.icmsTaxpayer;
    dados.stateRegistration = doOmie.stateRegistration;
  }
  if (doOmie.simplesNacional && vazio(atual.simplesNacional)) dados.simplesNacional = doOmie.simplesNacional;
  return Object.keys(dados).length ? dados : null;
}

/** O documento só com dígitos, quando é CPF (11) ou CNPJ (14). */
export function documentoDoCadastro(v: unknown): string | null {
  const d = texto(v).replace(/\D/g, "");
  return d.length === 11 || d.length === 14 ? d : null;
}

/**
 * Os itens de `clientes_cadastro` (`ListarClientes`; o resumido também
 * serve, sem os dados fiscais), lidos de forma defensiva: sem
 * código ou sem nome, o item não entra. Código repetido fica com o primeiro.
 */
export function lerCadastroDoOmie(itens: readonly unknown[]): CadastroDoOmie[] {
  const vistos = new Set<string>();
  const lista: CadastroDoOmie[] = [];
  for (const i of itens.map(obj)) {
    const codigo = texto(i.codigo_cliente) || texto(i.codigo_cliente_omie);
    const razao = texto(i.razao_social);
    const fantasia = texto(i.nome_fantasia);
    const nome = (razao || fantasia).slice(0, 180);
    if (!codigo || !nome || vistos.has(codigo)) continue;
    vistos.add(codigo);
    const lido: CadastroDoOmie = { codigo: codigo.slice(0, 30), nome, fantasia: fantasia && fantasia.slice(0, 180) !== nome ? fantasia.slice(0, 180) : null, documento: documentoDoCadastro(i.cnpj_cpf) };
    const { dados, ieForaDoFormato } = fiscalDoCadastroDoOmie(i);
    if (dados.icmsTaxpayer || dados.simplesNacional) lido.fiscal = dados;
    if (ieForaDoFormato) lido.ieForaDoFormato = true;
    lista.push(lido);
  }
  return lista;
}

const chaveDoNome = (nome: string) => nome.trim().toLowerCase();

/** O que a leitura faz com cada cliente/fornecedor do cadastro do Omie. Ver o cabeçalho. */
export function planoDoEspelho(cadastro: readonly CadastroDoOmie[], existentes: readonly ContraparteExistente[]): PlanoDoEspelho {
  const porCodigo = new Map<string, ContraparteExistente>();
  const porDocumento = new Map<string, ContraparteExistente>();
  const semDocumentoPorNome = new Map<string, ContraparteExistente>();
  for (const e of existentes) {
    if (e.omieCode && !porCodigo.has(e.omieCode)) porCodigo.set(e.omieCode, e);
    if (e.document) porDocumento.set(e.document, e);
    else if (!semDocumentoPorNome.has(chaveDoNome(e.name))) semDocumentoPorNome.set(chaveDoNome(e.name), e);
  }

  const plano: PlanoDoEspelho = { criar: [], ligar: [], completar: [], iguais: 0, repetidos: 0 };
  const usadas = new Set<string>();
  // Os documentos e os nomes (sem documento) que esta leitura já vai criar ou dar a alguém.
  const documentosNovos = new Set<string>();
  const nomesNovos = new Set<string>();
  const completar = (e: ContraparteExistente, c: CadastroDoOmie) => {
    const dados = fiscalParaCompletar(e, c.fiscal);
    if (dados) plano.completar.push({ id: e.id, dados });
  };

  for (const c of cadastro) {
    const jaLigada = porCodigo.get(c.codigo);
    if (jaLigada) {
      usadas.add(jaLigada.id);
      plano.iguais++;
      completar(jaLigada, c);
      continue;
    }
    if (c.documento) {
      const doc = porDocumento.get(c.documento);
      if (doc) {
        if (doc.omieCode || usadas.has(doc.id)) plano.repetidos++;
        else {
          usadas.add(doc.id);
          plano.ligar.push({ id: doc.id, omieCode: c.codigo, documento: null });
          completar(doc, c);
        }
        continue;
      }
      if (documentosNovos.has(c.documento)) {
        plano.repetidos++;
        continue;
      }
    }
    const pelo = semDocumentoPorNome.get(chaveDoNome(c.nome));
    if (pelo && !pelo.omieCode && !usadas.has(pelo.id)) {
      usadas.add(pelo.id);
      if (c.documento) documentosNovos.add(c.documento);
      plano.ligar.push({ id: pelo.id, omieCode: c.codigo, documento: c.documento });
      completar(pelo, c);
      continue;
    }
    if (c.documento) documentosNovos.add(c.documento);
    else {
      // Dois sem documento e com o mesmo nome no Omie: a primeira vira contraparte, a segunda é a mesma.
      if (nomesNovos.has(chaveDoNome(c.nome))) {
        plano.repetidos++;
        continue;
      }
      nomesNovos.add(chaveDoNome(c.nome));
    }
    plano.criar.push(c);
  }
  return plano;
}
