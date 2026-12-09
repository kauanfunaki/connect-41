// Porte de `src/domain/extrato/identidade.py` do Contábil Core: o extrato enviado é mesmo da conta
// escolhida? Arquivo trocado é erro comum de escritório, e importar o extrato de uma conta na outra
// contamina as duas.
//
// Três estados (regra do original desde 07/12/2026, `0b29725`, chamado "Extrato Itau - 41 Core"):
// - DIVERGENTE: só quando o arquivo PROVA que é outra conta — banco diferente (os dois conhecidos),
//   número de conta sem relação com o cadastrado ou mais de uma conta no arquivo. Recusa, e a
//   confirmação não libera.
// - COMPATIVEL: o número da conta confere e há pelo menos duas confirmações entre banco, agência e
//   dígito.
// - CONFIRMAR: todo o resto (dado que falta, agência ou dígito diferentes com a conta batendo,
//   formato de número desconhecido, banco não mapeado). Importa só com a confirmação de quem envia,
//   e as mensagens dizem o motivo da dúvida.
//
// Formatos de número reconhecidos: só a conta, conta + dígito e agência + conta + dígito, com ou sem
// zeros no meio (Sicredi: cooperativa + zeros + conta; Itaú: agência + conta + dígito colados).

import { combinante, split } from "./unicodePy";

export type Identidade = { banco: string | null; agencia: string | null; conta: string | null; multiplasContas: boolean };
export type EstadoIdentidade = "DIVERGENTE" | "CONFIRMAR" | "COMPATIVEL";
export type ContaCadastrada = { bancoSigla: string; agencia: string; numero: string; digito: string | null };

/** Siglas aceitas por banco (o `SIGLAS` de cada adaptador em `extrato/bancos`). */
export const SIGLAS_DOS_BANCOS: Readonly<Record<string, readonly string[]>> = {
  bb: ["BB", "BANCO DO BRASIL", "001"],
  bbc: ["BBC", "BBCDIGITAL"],
  bradesco: ["BRADESCO", "237"],
  btg: ["BTG", "BTG PACTUAL", "BTGPACTUAL", "208"],
  c6: ["C6", "C6BANK", "336"],
  caixa: ["CAIXA", "CEF", "104"],
  cora: ["CORA", "403"],
  cresol: ["CRESOL", "133"],
  daycoval: ["DAYCOVAL", "707"],
  fitbank: ["FITBANK", "OMIE", "OMIE.CASH", "450"],
  grafeno: ["GRAFENO", "384", "310"],
  inter: ["INTER", "077"],
  itau: ["ITAU", "ITAÚ", "341"],
  iugu: ["IUGU", "401"],
  mercadopago: ["MERCADOPAGO", "MERCADO PAGO", "323"],
  nubank: ["NUBANK", "NU", "260"],
  safra: ["SAFRA", "422"],
  santander: ["SANTANDER", "033"],
  sicoob: ["SICOOB", "756"],
  sicredi: ["SICREDI", "748"],
  stone: ["STONE", "197"],
  unicred: ["UNICRED", "136"],
  viacredi: ["VIACREDI", "TRANSPOCRED", "AILOS", "085"],
};

/** Maiúsculas, sem acento e com espaços colapsados (`normalizar` do original). */
export function normalizar(texto: string): string {
  let sem = "";
  for (const c of texto.toUpperCase().normalize("NFKD")) if (!combinante(c)) sem += c;
  return split(sem).join(" ");
}

const soDigitos = (t: string) => /^[0-9]+$/.test(t);

/** O banco na forma canônica: "341", "ITAU" e "Itaú" viram "itau". Banco desconhecido volta normalizado. */
export function bancoCanonico(valor: string): string {
  let texto = normalizar(valor);
  if (soDigitos(texto)) texto = String(Number(texto));
  for (const [nome, siglas] of Object.entries(SIGLAS_DOS_BANCOS)) {
    const aliases = new Set(siglas.map((s) => (soDigitos(s) ? String(Number(s)) : normalizar(s))));
    if (aliases.has(texto)) return nome;
  }
  return texto;
}

function tag(texto: string, nome: string): string | null {
  const m = new RegExp(`<${nome}>\\s*([^<\\r\\n]+)`, "i").exec(texto);
  return m ? m[1].trim() : null;
}

/** Banco, agência e conta declarados no `<BANKACCTFROM>` do OFX. */
export function identidadeDoOfx(conteudo: string): Identidade {
  const r: Identidade = { banco: null, agencia: null, conta: null, multiplasContas: false };
  if (!conteudo.toUpperCase().includes("<BANKACCTFROM>")) return r;
  const blocos = [...conteudo.matchAll(/<BANKACCTFROM>([\s\S]*?)(?:<\/BANKACCTFROM>|<BANKTRANLIST>)/gi)].map((m) => m[1]);
  const identidades = new Map<string, [string | null, string | null, string | null]>();
  for (const b of blocos) {
    const t: [string | null, string | null, string | null] = [tag(b, "BANKID"), tag(b, "BRANCHID"), tag(b, "ACCTID")];
    identidades.set(JSON.stringify(t), t);
  }
  if (identidades.size > 1) r.multiplasContas = true;
  const primeira = identidades.values().next().value;
  if (primeira) [r.banco, r.agencia, r.conta] = primeira;
  return r;
}

const CONTA_RE = /\b(?:CONTA(?: CORRENTE)?|C\/C)\s*[:;]?\s*([\d.]+(?:-[\dX])?)/g;
const AGENCIA_RE = /\b(?:AGENCIA|AG\.)\s*[:;]?\s*([\d.]+(?:-[\dX])?)/g;
const BANCOS_NO_TEXTO: [string, string][] = [
  ["BANCO DO BRASIL", "BB"], ["ITAU", "ITAU"], ["BRADESCO", "BRADESCO"], ["SICREDI", "SICREDI"], ["SICOOB", "SICOOB"],
  ["SANTANDER", "SANTANDER"], ["GRAFENO", "GRAFENO"], ["CAIXA ECONOMICA", "CAIXA"], ["NUBANK", "NUBANK"],
];
// Corta o cabeçalho no início da tabela, para não tomar uma contraparte como titular.
const INICIO_DA_TABELA = /^\s*(?:Data\s*$|\d{2}[./-]\d{2}(?:[./-]\d{2,4})?\b)/im;

/**
 * O caminho do PDF de `extrair`: o topo de cada página (até 230 pontos ou 32% da altura), cortado
 * no início da tabela. O original lê esse topo com o PyMuPDF; aqui vem do mesmo texto que os
 * leitores usam, recortado na mesma altura (as linhas podem sair agrupadas de outro jeito, mas o que
 * se procura são os rótulos "Agência", "Conta" e o nome do banco).
 */
export function identidadeDoPdf(topos: readonly string[]): Identidade {
  const cabecalhos: string[] = [];
  const contas = new Set<string>();
  for (const topo of topos) {
    const m = INICIO_DA_TABELA.exec(topo);
    const trecho = m ? topo.slice(0, m.index) : topo;
    cabecalhos.push(trecho);
    for (const c of normalizar(trecho).matchAll(CONTA_RE)) contas.add(numero(c[1]));
  }
  return identidadeDoTexto(cabecalhos.join("\n"), contas.size > 1);
}

/**
 * O caminho da planilha de `extrair`: as linhas de cada folha antes do cabeçalho da tabela (até 80),
 * ou, no CSV, o texto antes da linha que começa com "data;" (até 3000 caracteres). Aqui vale a
 * folha que o leitor do extrato lê, a primeira (o original olhava todas).
 */
export function identidadeDaPlanilha(linhas: readonly (readonly string[])[] | null, textoCsv: string | null): Identidade {
  if (textoCsv !== null) {
    const m = /^\s*data[;,\t]/im.exec(textoCsv);
    return identidadeDoTexto([...(m ? textoCsv.slice(0, m.index) : textoCsv)].slice(0, 3000).join(""), false);
  }
  const antes: string[] = [];
  for (const celulas of (linhas ?? []).slice(0, 80)) {
    const chave = normalizar(celulas.join(" "));
    if (chave.includes("DATA") && ["VALOR", "DEBITO", "CREDITO"].some((c) => chave.includes(c))) break;
    antes.push(celulas.join(" "));
  }
  return identidadeDoTexto(antes.join("\n"), false);
}

function identidadeDoTexto(bruto: string, multiplas: boolean): Identidade {
  const r: Identidade = { banco: null, agencia: null, conta: null, multiplasContas: multiplas };
  const texto = normalizar(bruto);
  const agencias = [...texto.matchAll(AGENCIA_RE)].map((m) => m[1]);
  const todasContas = [...texto.matchAll(CONTA_RE)].map((m) => m[1]);
  r.agencia = agencias[0] ?? null;
  r.conta = todasContas[0] ?? null;
  r.multiplasContas ||= new Set(todasContas.map((c) => numero(c))).size > 1 || new Set(agencias.map((a) => numero(a.split("-")[0]))).size > 1;
  const encontrados = new Set(BANCOS_NO_TEXTO.filter(([rotulo]) => new RegExp(`\\b${rotulo}\\b`).test(texto)).map(([, sigla]) => sigla));
  r.multiplasContas ||= encontrados.size > 1;
  if (encontrados.size === 1) r.banco = [...encontrados][0];
  return r;
}

/** Só os dígitos (e X de dígito verificador), sem zeros à esquerda: "0001.234-X" → "1234X". */
export function numero(valor: string | null | undefined): string {
  const t = normalizar((valor ?? "").replace(/[^\dXx]/g, "")).replace(/^0+/, "");
  return t || "0";
}

function particao(t: string): [string, string] {
  const i = t.indexOf("-");
  return i < 0 ? [t, ""] : [t.slice(0, i), t.slice(i + 1)];
}

export type Conferencia = { estado: EstadoIdentidade; identidade: Identidade; mensagens: string[] };

function bancoConhecido(valor: string): boolean {
  return bancoCanonico(valor) in SIGLAS_DOS_BANCOS;
}

/**
 * A conta (com dígito) de um número que traz a agência na frente, ou nulo (`_conta_apos_agencia`).
 *
 * Alguns OFX não têm `<BRANCHID>`: a agência vem dentro do `<ACCTID>`. Dois formatos medidos:
 * - Sicredi (maio/2026): cooperativa, zeros de preenchimento, conta e dígito — cooperativa 730,
 *   conta 91236 vinha como `7300000000912363`;
 * - Itaú (dez/2026): agência, conta e dígito colados, sem zeros — agência 8488, conta 16428-9 vinha
 *   como `8488164289`.
 *
 * Com zeros, basta a agência cadastrada no começo. Sem zeros, só com agência de 4 posições: uma
 * agência curta ("4", "50") casaria por acaso com o começo de outra conta.
 */
export function contaAposAgencia(valor: string, agenciaCadastrada: string | null): string | null {
  const agencia = (agenciaCadastrada ?? "").split("-")[0];
  const prefixo = numero(agencia);
  if (prefixo === "0") return null;
  const n = numero(valor);
  const esc = prefixo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const comZeros = new RegExp(`^${esc}0+(\\d+)$`).exec(n);
  if (comZeros) return comZeros[1];
  if (agencia.replace(/\D/g, "").length >= 4) {
    const colado = new RegExp(`^${esc}(\\d+)$`).exec(n);
    if (colado) return colado[1];
  }
  return null;
}

type AnaliseDaConta = { situacao: "CONFERE" | "DUVIDA" | "OUTRA"; dvVerificado: boolean; agenciaEmbutida: boolean; motivo: string | null };

/** Compara o número de conta do arquivo com o cadastro (`_analisar_conta`). */
function analisarConta(contaDoArquivo: string, cadastro: ContaCadastrada): AnaliseDaConta {
  const [num, digito] = particao(contaDoArquivo);
  const [cadastrado, dvNoNumero] = particao(cadastro.numero);
  const dv = cadastro.digito || dvNoNumero;
  const cad = numero(cadastrado);
  const cadDv = dv ? numero(cadastrado + dv) : null;

  const formas: [string, boolean][] = [[num, false]];
  const semAgencia = contaAposAgencia(num, cadastro.agencia);
  if (semAgencia !== null) formas.push([semAgencia, true]);

  let duvida: string | null = null;
  for (const [forma, embutida] of formas) {
    const n = numero(forma);
    if (digito) {
      if (n === cad) {
        if (!dv || numero(digito) === numero(dv)) return { situacao: "CONFERE", dvVerificado: Boolean(dv), agenciaEmbutida: embutida, motivo: null };
        duvida ??= `O dígito da conta no arquivo (${digito}) é diferente do cadastrado (${dv}).`;
      }
      continue;
    }
    if (cadDv && n === cadDv) return { situacao: "CONFERE", dvVerificado: true, agenciaEmbutida: embutida, motivo: null };
    if (n === cad) return { situacao: "CONFERE", dvVerificado: false, agenciaEmbutida: embutida, motivo: null };
    if (n.slice(0, -1) === cad) {
      duvida ??=
        `O número da conta no arquivo (${contaDoArquivo}) pode ser a conta ${cadastro.numero} com dígito ${n.slice(-1)}` +
        (dv ? `, mas o dígito cadastrado é ${dv}.` : ", mas não há dígito cadastrado.");
    }
  }

  if (duvida) return { situacao: "DUVIDA", dvVerificado: false, agenciaEmbutida: false, motivo: duvida };
  const completo = numero(num + digito);
  if (cad.length >= 4 && (completo.endsWith(cad) || (cadDv !== null && completo.endsWith(cadDv)))) {
    return {
      situacao: "DUVIDA",
      dvVerificado: false,
      agenciaEmbutida: false,
      motivo: `O número da conta no arquivo (${contaDoArquivo}) termina com a conta cadastrada (${cadastro.numero}), mas num formato não reconhecido.`,
    };
  }
  return { situacao: "OUTRA", dvVerificado: false, agenciaEmbutida: false, motivo: null };
}

/** Confronta a identidade do arquivo com a conta cadastrada (`conferir`). */
export function conferirIdentidade(identidade: Identidade, conta: ContaCadastrada): Conferencia {
  const divergencias: string[] = [];
  const duvidas: string[] = [];
  if (identidade.multiplasContas) divergencias.push("O arquivo contém mais de uma conta bancária.");

  let bancoOk = false;
  if (identidade.banco) {
    if (bancoCanonico(identidade.banco) === bancoCanonico(conta.bancoSigla)) bancoOk = true;
    else if (bancoConhecido(identidade.banco) && bancoConhecido(conta.bancoSigla)) {
      divergencias.push(`Banco do arquivo: ${identidade.banco}; cadastrado: ${conta.bancoSigla}.`);
    } else {
      duvidas.push(`Não foi possível conferir o banco do arquivo (${identidade.banco}) com o cadastrado (${conta.bancoSigla}).`);
    }
  }

  let agenciaOk = false;
  if (identidade.agencia) {
    if (numero(identidade.agencia.split("-")[0]) === numero(conta.agencia.split("-")[0])) agenciaOk = true;
    else duvidas.push(`A agência do arquivo (${identidade.agencia}) é diferente da cadastrada (${conta.agencia}).`);
  }

  let situacao: AnaliseDaConta["situacao"] | null = null;
  let dvOk = false;
  if (identidade.conta) {
    const a = analisarConta(identidade.conta, conta);
    situacao = a.situacao;
    dvOk = a.dvVerificado;
    if (a.situacao === "OUTRA") {
      const dv = conta.digito || particao(conta.numero)[1];
      const cadastrada = conta.numero + (dv && !conta.numero.includes("-") ? `-${dv}` : "");
      divergencias.push(`Conta do arquivo: ${identidade.conta}; cadastrada: ${cadastrada}.`);
    } else if (a.situacao === "DUVIDA") duvidas.push(a.motivo!);
    // A agência estava dentro do número e bateu com a cadastrada.
    else if (a.agenciaEmbutida && !identidade.agencia) agenciaOk = true;
  } else {
    duvidas.push("O arquivo não informa o número da conta.");
  }

  if (divergencias.length) return { estado: "DIVERGENTE", identidade, mensagens: divergencias };
  const confirmacoes = Number(bancoOk) + Number(agenciaOk) + Number(dvOk);
  if (situacao === "CONFERE" && !duvidas.length && confirmacoes >= 2) return { estado: "COMPATIVEL", identidade, mensagens: [] };
  if (situacao === "CONFERE" && !duvidas.length) {
    const faltas: string[] = [];
    if (!bancoOk) faltas.push("o banco");
    if (!agenciaOk) faltas.push("a agência");
    if (!dvOk) faltas.push("o dígito da conta");
    duvidas.push(`A conta confere, mas o arquivo não permite conferir ${faltas.join(" nem ")}.`);
  }
  return { estado: "CONFIRMAR", identidade, mensagens: duvidas };
}
