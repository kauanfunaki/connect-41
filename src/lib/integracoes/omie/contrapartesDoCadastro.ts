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

export type CadastroDoOmie = {
  /** `codigo_cliente` (ou `codigo_cliente_omie`). */
  codigo: string;
  /** Razão social, ou o nome fantasia quando falta. */
  nome: string;
  fantasia: string | null;
  /** CNPJ ou CPF, só dígitos; nulo quando não tem 11 nem 14 dígitos. */
  documento: string | null;
};

export type ContraparteExistente = { id: string; name: string; document: string | null; omieCode: string | null };

export type PlanoDoEspelho = {
  /** Os do Omie sem par no Connect: viram contraparte. */
  criar: CadastroDoOmie[];
  /** Contrapartes do Connect que ganham o código do Omie (e o documento, quando não tinham). */
  ligar: { id: string; omieCode: string; documento: string | null }[];
  /** Já ligadas numa leitura anterior. */
  iguais: number;
  /** Cadastros do Omie que não entram: o CNPJ/CPF já está em outra contraparte, ligada a outro código. */
  repetidos: number;
};

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const texto = (v: unknown): string => (v === null || v === undefined ? "" : String(v).trim());

/** O documento só com dígitos, quando é CPF (11) ou CNPJ (14). */
export function documentoDoCadastro(v: unknown): string | null {
  const d = texto(v).replace(/\D/g, "");
  return d.length === 11 || d.length === 14 ? d : null;
}

/**
 * Os itens de `clientes_cadastro_resumido`, lidos de forma defensiva: sem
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
    lista.push({ codigo: codigo.slice(0, 30), nome, fantasia: fantasia && fantasia.slice(0, 180) !== nome ? fantasia.slice(0, 180) : null, documento: documentoDoCadastro(i.cnpj_cpf) });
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

  const plano: PlanoDoEspelho = { criar: [], ligar: [], iguais: 0, repetidos: 0 };
  const usadas = new Set<string>();
  // Os documentos e os nomes (sem documento) que esta leitura já vai criar ou dar a alguém.
  const documentosNovos = new Set<string>();
  const nomesNovos = new Set<string>();

  for (const c of cadastro) {
    const jaLigada = porCodigo.get(c.codigo);
    if (jaLigada) {
      usadas.add(jaLigada.id);
      plano.iguais++;
      continue;
    }
    if (c.documento) {
      const doc = porDocumento.get(c.documento);
      if (doc) {
        if (doc.omieCode || usadas.has(doc.id)) plano.repetidos++;
        else {
          usadas.add(doc.id);
          plano.ligar.push({ id: doc.id, omieCode: c.codigo, documento: null });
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
