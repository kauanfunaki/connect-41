// As guias estaduais e municipais (30/11/2026, funcionalidade-901). Puro.
//
// O ICMS (GR-PR, DARE, DAE, GNRE) e o ISS (DARM e as guias das prefeituras)
// não têm uma API única como o Serpro: cada UF e cada município tem o seu
// portal, e a guia sai de lá. Como a GFD do FGTS Digital no DP 2, quem gera a
// guia no portal anexa o PDF aqui; o Connect lê a linha digitável, confere os
// dígitos e tira dela o valor, e a guia entra na lista de guias (`Guia`, com
// origem "PORTAL") e na pasta Guias da empresa — daí o envio ao cliente pelo
// portal e o "pago" são os mesmos das federais.
//
// A linha digitável vem em dois formatos:
// - a de arrecadação (FEBRABAN, órgãos públicos): 48 dígitos, começa com 8,
//   quatro blocos de 11 com um dígito cada. O 3º dígito diz se o valor está no
//   código (6 e 8 = valor efetivo; 7 e 9 = referência) e qual o módulo do
//   dígito (6 e 7 = módulo 10; 8 e 9 = módulo 11). É a da GR-PR, da GNRE e da
//   maioria das guias municipais.
// - a de boleto bancário: 47 dígitos, com o vencimento (fator) e o valor no
//   fim. Algumas prefeituras emitem o ISS por banco.

import { UFS } from "@/lib/obrigacoes/formulario";

export const TIPOS_DO_PORTAL = ["ICMS", "ICMS_ST", "ICMS_ANTECIPADO", "ICMS_DIFAL", "FECOP", "GNRE", "ISS", "ISS_RETIDO"] as const;
export type TipoDoPortal = (typeof TIPOS_DO_PORTAL)[number];

export const ROTULO_DO_TIPO_DO_PORTAL: Record<TipoDoPortal, string> = {
  ICMS: "ICMS próprio",
  ICMS_ST: "ICMS substituição tributária",
  ICMS_ANTECIPADO: "ICMS antecipado",
  ICMS_DIFAL: "ICMS diferencial de alíquota",
  FECOP: "Fundo de combate à pobreza (FECOP/FCP)",
  GNRE: "GNRE (ICMS devido a outra UF)",
  ISS: "ISS próprio",
  ISS_RETIDO: "ISS retido",
};

export const ESFERA_DO_TIPO: Record<TipoDoPortal, "ESTADUAL" | "MUNICIPAL"> = {
  ICMS: "ESTADUAL",
  ICMS_ST: "ESTADUAL",
  ICMS_ANTECIPADO: "ESTADUAL",
  ICMS_DIFAL: "ESTADUAL",
  FECOP: "ESTADUAL",
  GNRE: "ESTADUAL",
  ISS: "MUNICIPAL",
  ISS_RETIDO: "MUNICIPAL",
};

export const ehTipoDoPortal = (v: unknown): v is TipoDoPortal => typeof v === "string" && (TIPOS_DO_PORTAL as readonly string[]).includes(v);

/** O nome da guia estadual na UF da empresa; fora das conhecidas, "guia estadual". */
const GUIA_DA_UF: Partial<Record<string, string>> = { PR: "GR-PR", SP: "DARE-SP", MG: "DAE-MG", RJ: "DARJ", SC: "DARE-SC" };

/** "GR-PR", "GNRE", "Guia do ISS"… — o nome do documento que se gera no portal. */
export function nomeDoDocumento(tipo: TipoDoPortal, ufDaEmpresa: string | null): string {
  if (tipo === "GNRE") return "GNRE";
  if (ESFERA_DO_TIPO[tipo] === "MUNICIPAL") return "Guia do ISS";
  return (ufDaEmpresa && GUIA_DA_UF[ufDaEmpresa.toUpperCase()]) || "Guia estadual";
}

/** Onde gerar, por tipo e UF: só os endereços que conferimos; o resto vai sem link. */
export function ondeGerar(tipo: TipoDoPortal, ufDaEmpresa: string | null, cidade: string | null): { texto: string; url: string | null } {
  if (tipo === "GNRE") return { texto: "Portal GNRE (todas as UF)", url: "https://www.gnre.pe.gov.br" };
  if (ESFERA_DO_TIPO[tipo] === "MUNICIPAL") return { texto: cidade ? `Portal da prefeitura de ${cidade}` : "Portal da prefeitura do município", url: null };
  if ((ufDaEmpresa ?? "").toUpperCase() === "PR") return { texto: "Receita/PR (SEFA-PR)", url: "https://receita.pr.gov.br" };
  return { texto: ufDaEmpresa ? `Portal da SEFAZ de ${ufDaEmpresa.toUpperCase()}` : "Portal da SEFAZ da UF", url: null };
}

// ─── Linha digitável ────────────────────────────────────────────────────────

const so = (v: string) => v.replace(/\D/g, "");

function modulo10(digitos: string): number {
  let soma = 0;
  let peso = 2;
  for (let i = digitos.length - 1; i >= 0; i--) {
    const p = Number(digitos[i]) * peso;
    soma += p > 9 ? Math.floor(p / 10) + (p % 10) : p;
    peso = peso === 2 ? 1 : 2;
  }
  return (10 - (soma % 10)) % 10;
}

/** Módulo 11 da arrecadação: pesos 2 a 9 da direita; resto 0 ou 1 dá 0. */
function modulo11Arrecadacao(digitos: string): number {
  let soma = 0;
  let peso = 2;
  for (let i = digitos.length - 1; i >= 0; i--) {
    soma += Number(digitos[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const resto = soma % 11;
  return resto <= 1 ? 0 : 11 - resto;
}

/** Módulo 11 do boleto (dígito geral): pesos 2 a 9; 0, 10 e 11 dão 1. */
function modulo11Boleto(digitos: string): number {
  let soma = 0;
  let peso = 2;
  for (let i = digitos.length - 1; i >= 0; i--) {
    soma += Number(digitos[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const dv = 11 - (soma % 11);
  return dv === 0 || dv === 10 || dv === 11 ? 1 : dv;
}

export type LinhaLida = {
  formato: "ARRECADACAO" | "BOLETO";
  /** Só os dígitos (48 ou 47). */
  digitos: string;
  /** Em blocos, como se imprime. */
  formatada: string;
  /** O valor que o código traz; nulo quando é de referência ou zero. */
  valorCentavos: number | null;
  /** "AAAA-MM-DD", só no boleto com fator de vencimento. */
  vencimento: string | null;
};

function lerArrecadacao(d: string): LinhaLida | null {
  if (d.length !== 48 || d[0] !== "8") return null;
  const id = d[2];
  if (!"6789".includes(id)) return null;
  const dv = id === "6" || id === "7" ? modulo10 : modulo11Arrecadacao;
  const blocos = [0, 1, 2, 3].map((i) => d.slice(i * 12, i * 12 + 12));
  for (const b of blocos) if (dv(b.slice(0, 11)) !== Number(b[11])) return null;
  const codigo = blocos.map((b) => b.slice(0, 11)).join("");
  // O dígito geral (4ª posição do código) confere sobre os outros 43.
  if (dv(codigo.slice(0, 3) + codigo.slice(4)) !== Number(codigo[3])) return null;
  const valor = Number(codigo.slice(4, 15));
  return {
    formato: "ARRECADACAO",
    digitos: d,
    formatada: blocos.map((b) => `${b.slice(0, 11)}-${b[11]}`).join(" "),
    valorCentavos: (id === "6" || id === "8") && valor > 0 ? valor : null,
    vencimento: null,
  };
}

/** O fator de vencimento recomeçou em 1000 no dia 22/02/2025 (Febraban). */
const BASE_DO_FATOR = Date.UTC(2025, 1, 22);

function lerBoleto(d: string): LinhaLida | null {
  if (d.length !== 47) return null;
  const c1 = d.slice(0, 10);
  const c2 = d.slice(10, 21);
  const c3 = d.slice(21, 32);
  if (modulo10(c1.slice(0, 9)) !== Number(c1[9])) return null;
  if (modulo10(c2.slice(0, 10)) !== Number(c2[10])) return null;
  if (modulo10(c3.slice(0, 10)) !== Number(c3[10])) return null;
  const geral = d[32];
  const fatorEValor = d.slice(33);
  // O código de barras: banco+moeda, dígito geral, fator+valor, campo livre.
  const codigo = c1.slice(0, 4) + geral + fatorEValor + c1.slice(4, 9) + c2.slice(0, 10) + c3.slice(0, 10);
  if (modulo11Boleto(codigo.slice(0, 4) + codigo.slice(5)) !== Number(geral)) return null;
  const fator = Number(fatorEValor.slice(0, 4));
  const valor = Number(fatorEValor.slice(4));
  const vencimento = fator >= 1000 ? new Date(BASE_DO_FATOR + (fator - 1000) * 86_400_000).toISOString().slice(0, 10) : null;
  return {
    formato: "BOLETO",
    digitos: d,
    formatada: `${c1.slice(0, 5)}.${c1.slice(5)} ${c2.slice(0, 5)}.${c2.slice(5)} ${c3.slice(0, 5)}.${c3.slice(5)} ${geral} ${fatorEValor}`,
    valorCentavos: valor > 0 ? valor : null,
    vencimento,
  };
}

/** A linha digitável conferida, ou nulo se os dígitos não fecham. Aceita com pontos, traços e espaços. */
export function lerLinhaDigitavel(texto: string): LinhaLida | null {
  const d = so(texto);
  return lerArrecadacao(d) ?? lerBoleto(d);
}

// ─── O texto do PDF ─────────────────────────────────────────────────────────

export type LeituraDoPdf = {
  linha: LinhaLida | null;
  valorCentavos: number | null;
  vencimento: string | null;
  competencia: string | null;
};

/** "1.234,56" → 123456; o que não for valor em reais, nulo. */
export function centavosDoTexto(v: string): number | null {
  const t = v.trim().replace(/^R\$\s*/i, "");
  if (!/^\d{1,3}(\.\d{3})*,\d{2}$|^\d+,\d{2}$/.test(t)) return null;
  return Number(t.replace(/\./g, "").replace(",", ""));
}

const dataIso = (dd: string, mm: string, aaaa: string) => {
  const iso = `${aaaa}-${mm}-${dd}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null;
};

/**
 * O que dá para tirar do texto da guia: a linha digitável (a primeira que
 * confere), o valor (o do código; senão o do rótulo de total), o vencimento
 * (o do rótulo; senão o do fator do boleto) e a competência (o rótulo de
 * referência ou período). Nada é inventado: o que não achar volta nulo.
 */
export function lerTextoDaGuia(texto: string): LeituraDoPdf {
  let linha: LinhaLida | null = null;
  for (const m of texto.matchAll(/\d[\d .\-]{44,90}\d/g)) {
    const d = so(m[0]);
    for (let i = 0; i + 47 <= d.length && !linha; i++) {
      linha = (d[i] === "8" && i + 48 <= d.length ? lerArrecadacao(d.slice(i, i + 48)) : null) ?? lerBoleto(d.slice(i, i + 47));
    }
    if (linha) break;
  }

  const plano = texto.replace(/[ \t]+/g, " ");
  let vencimento: string | null = null;
  const v = plano.match(/venc[a-zçã]*\.?\s*(?:em|:)?\s*(?:\n\s*)?(\d{2})\/(\d{2})\/(\d{4})/i);
  if (v) vencimento = dataIso(v[1], v[2], v[3]);
  vencimento ??= linha?.vencimento ?? null;

  let valorCentavos = linha?.valorCentavos ?? null;
  if (valorCentavos === null) {
    const t = plano.match(/(?:valor\s+total|total\s+a\s+(?:recolher|pagar)|valor\s+a\s+(?:recolher|pagar)|valor\s+do\s+documento)\s*:?\s*(?:\n\s*)?(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})/i);
    if (t) valorCentavos = centavosDoTexto(t[1]);
  }

  let competencia: string | null = null;
  const c = plano.match(/(?:refer[êe]ncia|per[íi]odo(?:\s+de\s+refer[êe]ncia)?|compet[êe]ncia)\s*:?\s*(?:\n\s*)?(0[1-9]|1[0-2])\/(\d{4})/i);
  if (c) competencia = `${c[2]}-${c[1]}`;

  return { linha, valorCentavos, vencimento, competencia };
}

// ─── O pedido ───────────────────────────────────────────────────────────────

export type PedidoDaGuiaDoPortal = {
  tipo: TipoDoPortal;
  competencia: string;
  vencimento: string;
  valorCentavos: number;
  linha: LinhaLida | null;
  /** Só na GNRE: a UF a quem o ICMS é devido. */
  ufFavorecida: string | null;
  /** Só no ISS: o município da guia. */
  municipio: string | null;
};

const reais = (c: number) => Number(c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/\s/g, " ");

/** Os campos do formulário → o pedido, ou a frase do erro. `hoje` é "AAAA-MM-DD". */
export function lerPedidoDaGuiaDoPortal(
  campos: Record<string, string | undefined>,
  hoje: string
): { ok: true; pedido: PedidoDaGuiaDoPortal } | { ok: false; erro: string } {
  const tipo = campos.tipo;
  if (!ehTipoDoPortal(tipo)) return { ok: false, erro: "Escolha o tipo da guia." };
  const competencia = (campos.competencia ?? "").trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(competencia)) return { ok: false, erro: "Informe a competência da guia." };
  if (competencia.slice(0, 7) > hoje.slice(0, 7)) return { ok: false, erro: "A competência não pode ser de um mês que ainda não chegou." };
  const venc = (campos.vencimento ?? "").trim();
  const m = venc.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const vencimento = m ? dataIso(m[3], m[2], m[1]) : null;
  if (!vencimento) return { ok: false, erro: "Informe o vencimento da guia." };
  const valorCentavos = centavosDoTexto(campos.valor ?? "");
  if (valorCentavos === null || valorCentavos <= 0) return { ok: false, erro: "Informe o valor da guia, como 1.234,56." };

  let linha: LinhaLida | null = null;
  const textoDaLinha = (campos.linhaDigitavel ?? "").trim();
  if (textoDaLinha) {
    linha = lerLinhaDigitavel(textoDaLinha);
    if (!linha) return { ok: false, erro: "A linha digitável não confere: falta dígito ou algum está errado. Copie de novo do PDF." };
    if (linha.valorCentavos !== null && linha.valorCentavos !== valorCentavos) {
      return { ok: false, erro: `O valor informado (${reais(valorCentavos)}) não bate com o da linha digitável (${reais(linha.valorCentavos)}).` };
    }
  }

  let ufFavorecida: string | null = null;
  if (tipo === "GNRE") {
    const uf = (campos.ufFavorecida ?? "").trim().toUpperCase();
    if (!(UFS as readonly string[]).includes(uf)) return { ok: false, erro: "Na GNRE, escolha a UF a quem o ICMS é devido." };
    ufFavorecida = uf;
  }
  const municipio = ESFERA_DO_TIPO[tipo] === "MUNICIPAL" ? (campos.municipio ?? "").trim().slice(0, 80) || null : null;

  return { ok: true, pedido: { tipo, competencia, vencimento, valorCentavos, linha, ufFavorecida, municipio } };
}

const mesBr = (aaaaMm: string) => `${aaaaMm.slice(5, 7)}/${aaaaMm.slice(0, 4)}`;

/** "GR-PR · ICMS próprio · 10/2026", "GNRE para SP · ICMS … · 10/2026", "Guia do ISS de Curitiba · ISS retido · 10/2026". */
export function descricaoDaGuiaDoPortal(p: PedidoDaGuiaDoPortal, ufDaEmpresa: string | null): string {
  let doc = nomeDoDocumento(p.tipo, ufDaEmpresa);
  if (p.tipo === "GNRE" && p.ufFavorecida) doc += ` para ${p.ufFavorecida}`;
  if (p.municipio) doc += ` de ${p.municipio}`;
  const rotulo = p.tipo === "GNRE" ? "ICMS de outra UF" : ROTULO_DO_TIPO_DO_PORTAL[p.tipo];
  return `${doc} · ${rotulo} · ${mesBr(p.competencia)}`.slice(0, 160);
}

/** O nome do PDF guardado na pasta Guias. */
export function nomeDoArquivoDaGuia(p: PedidoDaGuiaDoPortal, ufDaEmpresa: string | null, empresa: string): string {
  const doc = nomeDoDocumento(p.tipo, ufDaEmpresa).replace(/[\\/:*?"<>|]/g, "-");
  const limpo = empresa.replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  return `${doc} ${ROTULO_DO_TIPO_DO_PORTAL[p.tipo].split(" (")[0]} ${p.competencia.slice(5, 7)}-${p.competencia.slice(0, 4)} - ${limpo}.pdf`;
}
