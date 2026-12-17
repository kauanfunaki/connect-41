// O DACTE (retrato, A4) a partir do XML do CT-e, modelo 57 (17/12/2026,
// FUN-1420), com os quadros do manual do CT-e, o código de barras e o QR Code.
// Serve a todos os modais; os dados próprios do modal só saem no rodoviário (o
// RNTRC). Documento de homologação ou sem protocolo leva "SEM VALOR FISCAL".

import { em, filhos, txt } from "../arvoreXml";
import { documentoFormatado } from "../dinheiro";
import { grupoDoIcms, type NotaParaDesenhar } from "./danfe";
import { FIM_DA_FOLHA, Folha, MARGEM, UTIL, cep, chaveEmBlocos, data, dataEHora, dinheiro, numero, telefone, type OpcoesDoTexto } from "./folha";

type Conhecimento = NotaParaDesenhar & { qrCode: string };

const MODAL: Record<string, string> = { "01": "Rodoviário", "02": "Aéreo", "03": "Aquaviário", "04": "Ferroviário", "05": "Dutoviário", "06": "Multimodal" };
const TIPO_DO_CTE: Record<string, string> = { "0": "Normal", "1": "Complementar", "2": "Anulação", "3": "Substituto" };
const TIPO_DO_SERVICO: Record<string, string> = { "0": "Normal", "1": "Subcontratação", "2": "Redespacho", "3": "Redespacho intermediário", "4": "Serviço vinculado a multimodal" };
const UNIDADE: Record<string, string> = { "00": "M3", "01": "KG", "02": "TON", "03": "UN", "04": "L", "05": "MMBTU" };
/** O tomador pelo código do `toma3`: a parte do CT-e que paga o frete. */
const TOMADOR: Record<string, [string, string]> = { "0": ["rem", "enderReme"], "1": ["exped", "enderExped"], "2": ["receb", "enderReceb"], "3": ["dest", "enderDest"] };

const DO_EMITENTE = 76;
const DO_QR = 31;
const DO_MEIO = UTIL - DO_EMITENTE - DO_QR;
const ALTO_DO_CANHOTO = 20;

const documento = (no: unknown) => documentoFormatado(txt(no, "CNPJ") || txt(no, "CPF"));
const ondeFica = (end: unknown) => [txt(end, "xMun"), txt(end, "UF")].filter(Boolean).join(" - ");
const endereco = (no: unknown) => [txt(no, "xLgr"), txt(no, "nro"), txt(no, "xCpl"), txt(no, "xBairro")].filter(Boolean).join(", ");

/** Remetente, destinatário, expedidor ou recebedor, em meia folha. */
function parte(f: Folha, titulo: string, no: unknown, end: unknown, x: number, y: number) {
  const largura = UTIL / 2;
  f.caixa(x, y, largura, 17);
  const linha = (rotulo: string, valor: string, recuo: number, i: number, cabe: number, negrito = false) => {
    f.texto(rotulo, x + recuo, y + 3 + i * 3.2, { tamanho: 5 });
    f.texto(f.quebrar(valor, cabe, 6.5, negrito)[0] ?? "", x + recuo + 16, y + 3 + i * 3.2, { tamanho: 6.5, negrito });
  };
  linha(titulo, txt(no, "xNome"), 1, 0, largura - 19, true);
  linha("ENDEREÇO", endereco(end), 1, 1, largura - 19);
  linha("MUNICÍPIO", ondeFica(end), 1, 2, 42);
  linha("CEP", cep(txt(end, "CEP")), 60, 2, 22);
  linha("CNPJ/CPF", documento(no), 1, 3, 42);
  linha("IE", txt(no, "IE"), 60, 3, 22);
  linha("PAÍS", txt(end, "xPais"), 1, 4, 42);
  linha("FONE", telefone(txt(no, "fone")), 60, 4, 22);
}

/** O ICMS muda o nome dos campos conforme a situação (na substituição, em outra UF). */
function icmsDo(inf: unknown) {
  const i = grupoDoIcms(em(inf, "imp", "ICMS"));
  const um = (...tags: string[]) => tags.map((t) => txt(i, t)).find(Boolean) ?? "";
  return {
    situacao: txt(i, "indSN") === "1" ? "Simples Nacional" : txt(i, "CST"),
    base: um("vBC", "vBCOutraUF", "vBCSTRet"),
    aliquota: um("pICMS", "pICMSOutraUF", "pICMSSTRet"),
    valor: um("vICMS", "vICMSOutraUF", "vICMSSTRet"),
    reducao: um("pRedBC", "pRedBCOutraUF"),
  };
}

/** Os documentos que a carga acompanha: as NF-es pela chave e os outros pelo número. */
function documentosDaCarga(inf: unknown): string[] {
  const doc = em(inf, "infCTeNorm", "infDoc");
  return [
    ...filhos(doc, "infNFe").map((d) => `NF-e  ${chaveEmBlocos(txt(d, "chave"))}`),
    ...filhos(doc, "infNF").map((d) => `NF  ${txt(d, "nDoc")}  série ${txt(d, "serie")}`),
    ...filhos(doc, "infOutros").map((d) => [txt(d, "descOutros") || "Outros", txt(d, "nDoc")].filter(Boolean).join("  ")),
  ];
}

function cabecalho(f: Folha, c: Conhecimento, y: number): number {
  const ide = em(c.inf, "ide");
  const emit = em(c.inf, "emit");
  const end = em(emit, "enderEmit");
  const alto = 37;
  const centro = (largura: number): OpcoesDoTexto => ({ alinhar: "centro", largura });

  f.caixa(MARGEM, y, DO_EMITENTE, alto);
  let t = y + 7;
  for (const l of f.quebrar(txt(emit, "xNome"), DO_EMITENTE - 4, 9.5, true).slice(0, 3)) {
    f.texto(l, MARGEM + 2, t, { tamanho: 9.5, negrito: true, ...centro(DO_EMITENTE - 4) });
    t += 4;
  }
  const linhas = [
    endereco(end),
    [ondeFica(end), cep(txt(end, "CEP"))].filter(Boolean).join(" - "),
    `CNPJ/CPF ${documento(emit)}`,
    `IE ${txt(emit, "IE")}`,
    txt(end, "fone") ? `Fone ${telefone(txt(end, "fone"))}` : "",
  ];
  for (const l of linhas.filter(Boolean).flatMap((x) => f.quebrar(x, DO_EMITENTE - 4, 6.8)).slice(0, 6)) {
    f.texto(l, MARGEM + 2, t, { tamanho: 6.8, ...centro(DO_EMITENTE - 4) });
    t += 3.2;
  }

  const x = MARGEM + DO_EMITENTE;
  f.caixa(x, y, DO_MEIO, 10);
  f.texto("DACTE", x, y + 4.6, { tamanho: 11, negrito: true, ...centro(DO_MEIO) });
  f.texto("Documento Auxiliar do Conhecimento de Transporte Eletrônico", x, y + 8, { tamanho: 6, ...centro(DO_MEIO) });
  f.fileira(
    y + 10,
    [
      ["Modelo", txt(ide, "mod"), 11],
      ["Série", txt(ide, "serie"), 10],
      ["Número", txt(ide, "nCT"), 18, { negrito: true }],
      ["Folha", "", 10],
      ["Emissão", dataEHora(txt(ide, "dhEmi")), 26, { tamanho: 6.5 }],
      ["Modal", MODAL[txt(ide, "modal")] ?? "", DO_MEIO - 75, { tamanho: 7 }],
    ],
    7,
    x
  );
  f.caixa(x, y + 17, DO_MEIO, 13);
  f.barras(c.chave, x + 4, y + 18.5, DO_MEIO - 8, 10);
  f.campo("Chave de acesso, para consulta no site do CT-e ou da Sefaz", chaveEmBlocos(c.chave), x, y + 30, DO_MEIO, 7, { tamanho: 7.5, negrito: true, alinhar: "centro" });

  f.caixa(x + DO_MEIO, y, DO_QR, alto);
  if (c.qrCode) f.qrCode(c.qrCode, x + DO_MEIO + 2.5, y + 5.5, DO_QR - 5);
  else f.texto("XML sem QR Code", x + DO_MEIO, y + 18, { tamanho: 6, ...centro(DO_QR) });

  const protocolo = c.protocolo ? `${txt(c.protocolo, "nProt")} - ${dataEHora(txt(c.protocolo, "dhRecbto"))}` : "Sem protocolo de autorização";
  const fim = f.fileira(y + alto, [
    ["Tipo do CT-e", TIPO_DO_CTE[txt(ide, "tpCTe")] ?? "", 33],
    ["Tipo do serviço", TIPO_DO_SERVICO[txt(ide, "tpServ")] ?? "", 43],
    ["Protocolo de autorização de uso", protocolo, UTIL - 76, { negrito: true }],
  ]);
  return f.fileira(fim, [["CFOP - natureza da prestação", `${txt(ide, "CFOP")} - ${txt(ide, "natOp")}`, UTIL]]);
}

/** O início e o fim do transporte, as partes e quem paga o frete. */
function partes(f: Folha, c: Conhecimento, inicio: number): number {
  const ide = em(c.inf, "ide");
  let y = f.fileira(inicio, [
    ["Início da prestação", [txt(ide, "xMunIni"), txt(ide, "UFIni")].filter(Boolean).join(" - "), UTIL / 2],
    ["Término da prestação", [txt(ide, "xMunFim"), txt(ide, "UFFim")].filter(Boolean).join(" - "), UTIL / 2],
  ]);
  const meio = MARGEM + UTIL / 2;
  const desenhar = (titulo: string, nome: string, end: string, x: number) => parte(f, titulo, em(c.inf, nome), em(c.inf, nome, end), x, y);
  desenhar("REMETENTE", "rem", "enderReme", MARGEM);
  desenhar("DESTINATÁRIO", "dest", "enderDest", meio);
  y += 17;
  if (em(c.inf, "exped") !== undefined || em(c.inf, "receb") !== undefined) {
    desenhar("EXPEDIDOR", "exped", "enderExped", MARGEM);
    desenhar("RECEBEDOR", "receb", "enderReceb", meio);
    y += 17;
  }
  const outro = em(ide, "toma4");
  const [nome, end] = TOMADOR[txt(ide, "toma3", "toma") || txt(ide, "toma03", "toma")] ?? ["", ""];
  const tomador = outro ?? (nome ? em(c.inf, nome) : undefined);
  return f.fileira(y, [
    ["Tomador do serviço", txt(tomador, "xNome"), 95, { negrito: true }],
    ["CNPJ / CPF", documento(tomador), 38],
    ["Inscrição estadual", txt(tomador, "IE"), 27],
    ["Município", ondeFica(outro ? em(outro, "enderToma") : nome ? em(c.inf, nome, end) : undefined), 40],
  ]);
}

/** A carga, os componentes do valor, o imposto e o modal. */
function valores(f: Folha, c: Conhecimento, inicio: number): number {
  const direita = { alinhar: "direita" as const };
  const carga = em(c.inf, "infCTeNorm", "infCarga");
  let y = f.titulo("Carga", inicio);
  y = f.fileira(y, [
    ["Produto predominante", txt(carga, "proPred"), 80],
    ["Outras características", txt(carga, "xOutCat"), 75],
    ["Valor total da carga", dinheiro(txt(carga, "vCarga")), 45, direita],
  ]);
  const medidas = filhos(carga, "infQ")
    .filter((q) => Number(txt(q, "qCarga")) > 0)
    .slice(0, 5);
  if (medidas.length > 0) {
    y = f.fileira(
      y,
      medidas.map((q) => [txt(q, "tpMed"), `${numero(txt(q, "qCarga"))} ${UNIDADE[txt(q, "cUnid")] ?? ""}`, UTIL / medidas.length, direita] as const)
    );
  }

  y = f.titulo("Componentes do valor da prestação do serviço", y);
  const componentes = filhos(em(c.inf, "vPrest"), "Comp");
  const doTotal = 50;
  const largura = (UTIL - doTotal) / 3;
  const alto = Math.max(14, Math.ceil(componentes.length / 3) * 3.2 + 2);
  f.caixa(MARGEM, y, UTIL - doTotal, alto);
  componentes.forEach((comp, i) => {
    const x = MARGEM + (i % 3) * largura + 1;
    const linha = y + 3.4 + Math.floor(i / 3) * 3.2;
    f.texto(f.quebrar(txt(comp, "xNome"), largura - 18, 6.5)[0] ?? "", x, linha, { tamanho: 6.5 });
    f.texto(dinheiro(txt(comp, "vComp")), x, linha, { tamanho: 6.5, largura: largura - 3, ...direita });
  });
  const total = { ...direita, negrito: true, tamanho: 9 };
  f.campo("Valor total do serviço", dinheiro(txt(c.inf, "vPrest", "vTPrest")), MARGEM + UTIL - doTotal, y, doTotal, alto / 2, total);
  f.campo("Valor a receber", dinheiro(txt(c.inf, "vPrest", "vRec")), MARGEM + UTIL - doTotal, y + alto / 2, doTotal, alto / 2, total);

  const i = icmsDo(c.inf);
  y = f.titulo("Informações relativas ao imposto", y + alto);
  y = f.fileira(y, [
    ["Situação tributária", i.situacao, 50],
    ["Base de cálculo", dinheiro(i.base), 35, direita],
    ["Alíquota do ICMS", numero(i.aliquota), 30, direita],
    ["Valor do ICMS", dinheiro(i.valor), 35, direita],
    ["% red. da base", numero(i.reducao), 20, direita],
    ["Tributos aprox.", dinheiro(txt(c.inf, "imp", "vTotTrib")), 30, direita],
  ]);
  const rntrc = txt(c.inf, "infCTeNorm", "infModal", "rodo", "RNTRC");
  return rntrc ? f.fileira(y, [["Modal rodoviário: RNTRC da empresa", rntrc, UTIL]]) : y;
}

function canhoto(f: Folha, c: Conhecimento) {
  const ide = em(c.inf, "ide");
  const y = FIM_DA_FOLHA - ALTO_DO_CANHOTO + 2;
  f.linha(MARGEM, y, MARGEM + UTIL, y, true);
  f.texto("Declaro que recebi os volumes deste conhecimento em perfeito estado, e dou por cumprido o contrato de transporte.", MARGEM, y + 3.4, { tamanho: 6 });
  f.fileira(
    y + 5,
    [
      ["Nome", "", 60],
      ["RG", "", 30],
      ["Assinatura e carimbo", "", 50],
      ["Chegada: data e hora", "", 30],
      [`CT-e nº ${txt(ide, "nCT")}`, `Série ${txt(ide, "serie")} - ${data(txt(ide, "dhEmi"))}`, 30, { tamanho: 7 }],
    ],
    12
  );
}

export async function desenharDacte(c: Conhecimento): Promise<Uint8Array> {
  const f = await Folha.nova(`DACTE ${c.chave}`, c.semValor ? "SEM VALOR FISCAL" : null);
  let folhas = 1;
  let fim = FIM_DA_FOLHA - ALTO_DO_CANHOTO;
  let y = valores(f, c, partes(f, c, cabecalho(f, c, MARGEM)));
  const novaFolha = () => {
    f.novaPagina();
    folhas++;
    fim = FIM_DA_FOLHA;
    return cabecalho(f, c, MARGEM);
  };

  y = f.titulo("Documentos originários", y) + 2.6;
  const docs = documentosDaCarga(c.inf);
  for (let i = 0; i < docs.length; i += 2, y += 2.9) {
    if (y > fim - 1) y = f.titulo("Documentos originários (continuação)", novaFolha()) + 2.6;
    f.texto(docs[i], MARGEM + 1, y, { tamanho: 6.2 });
    f.texto(docs[i + 1] ?? "", MARGEM + UTIL / 2 + 1, y, { tamanho: 6.2 });
  }
  const compl = em(c.inf, "compl");
  const observacoes = [txt(compl, "xObs"), ...filhos(compl, "ObsCont").map((o) => `${txt(o, "@xCampo")}: ${txt(o, "xTexto")}`), txt(c.inf, "imp", "infAdFisco")];
  const linhas = f.quebrar(observacoes.filter(Boolean).join("\n"), UTIL - 2, 6.2);
  if (linhas.length > 0) {
    y = f.titulo("Observações", y > fim - 7 ? novaFolha() : y) + 2.6;
    for (const l of linhas) {
      if (y > fim - 1) y = f.titulo("Observações (continuação)", novaFolha()) + 2.6;
      f.texto(l, MARGEM + 1, y, { tamanho: 6.2 });
      y += 2.8;
    }
  }

  f.irPara(0);
  canhoto(f, c);
  for (let i = 0; i < folhas; i++) {
    f.irPara(i);
    f.texto(`${i + 1}/${folhas}`, MARGEM + DO_EMITENTE + 39, MARGEM + 15.6, { tamanho: 8, alinhar: "centro", largura: 10 });
  }
  return f.bytes();
}
