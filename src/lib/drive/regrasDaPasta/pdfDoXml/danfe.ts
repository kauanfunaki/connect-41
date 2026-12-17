// O DANFE (retrato, A4) a partir do XML da NF-e, modelo 55 (17/12/2026,
// FUN-1420). Os quadros e a ordem são os do manual da NF-e. Com mais produtos do
// que cabem, continua em outras folhas, com o cabeçalho repetido. Nota de
// homologação ou sem protocolo leva "SEM VALOR FISCAL".
//
// Fica de fora, dito aqui para ninguém procurar: o paisagem, o logotipo do
// emitente e o segundo código de barras da contingência em formulário de
// segurança. A nota em contingência sai com o aviso escrito.

import { em, filhos, txt, type No } from "../arvoreXml";
import { documentoFormatado } from "../dinheiro";
import { FIM_DA_FOLHA, Folha, MARGEM, UTIL, cep, chaveEmBlocos, data, dataEHora, dinheiro, hora, numero, telefone } from "./folha";

export type NotaParaDesenhar = { inf: unknown; chave: string; protocolo: No | null; semValor: boolean };

const FRETE: Record<string, string> = {
  "0": "0 - Remetente (CIF)",
  "1": "1 - Destinatário (FOB)",
  "2": "2 - Terceiros",
  "3": "3 - Próprio, remetente",
  "4": "4 - Próprio, destinatário",
  "9": "9 - Sem frete",
};

/** As colunas da tabela de produtos: título, largura e alinhamento. Somam a largura útil. */
const COLUNAS: readonly [string, number, "esquerda" | "centro" | "direita"][] = [
  ["CÓDIGO", 17, "esquerda"],
  ["DESCRIÇÃO DO PRODUTO / SERVIÇO", 57, "esquerda"],
  ["NCM/SH", 13, "centro"],
  ["O/CST", 8, "centro"],
  ["CFOP", 8, "centro"],
  ["UN", 7, "centro"],
  ["QUANT.", 14, "direita"],
  ["V. UNIT.", 15, "direita"],
  ["V. TOTAL", 14, "direita"],
  ["BC ICMS", 13, "direita"],
  ["V. ICMS", 11, "direita"],
  ["V. IPI", 10, "direita"],
  ["% ICMS", 6.5, "direita"],
  ["% IPI", 6.5, "direita"],
];
const LETRA_DO_ITEM = 5.6;
const ALTURA_DA_LINHA = 2.6;
const ALTURA_DOS_ADICIONAIS = 30;
const LINHAS_DOS_ADICIONAIS = 10;

const endereco = (no: unknown) => [txt(no, "xLgr"), txt(no, "nro"), txt(no, "xCpl")].filter(Boolean).join(", ");
const numeroDaNota = (n: NotaParaDesenhar) => txt(n.inf, "ide", "nNF").padStart(9, "0").replace(/(\d{3})(\d{3})(\d{3})$/, "$1.$2.$3");

/** O grupo do ICMS tem um nome por situação (ICMS00, ICMSSN102…): o primeiro que houver. */
export function grupoDoIcms(no: unknown): unknown {
  return typeof no === "object" && no !== null ? Object.entries(no).find(([k]) => k.startsWith("ICMS"))?.[1] : undefined;
}

/** O cabeçalho, repetido em toda folha. Devolve onde ele acaba. */
function cabecalho(f: Folha, n: NotaParaDesenhar, y: number): number {
  const emit = em(n.inf, "emit");
  const end = em(emit, "enderEmit");
  const alto = 33;
  const [doEmitente, doDanfe] = [80, 34];
  const daChave = UTIL - doEmitente - doDanfe;

  f.caixa(MARGEM, y, doEmitente, alto);
  let t = y + 6;
  for (const l of f.quebrar(txt(emit, "xNome"), doEmitente - 4, 10, true).slice(0, 3)) {
    f.texto(l, MARGEM + 2, t, { tamanho: 10, negrito: true, alinhar: "centro", largura: doEmitente - 4 });
    t += 4;
  }
  const linhas = [endereco(end), txt(end, "xBairro"), [txt(end, "xMun"), txt(end, "UF"), cep(txt(end, "CEP"))].filter(Boolean).join(" - "), txt(end, "fone") ? `Fone ${telefone(txt(end, "fone"))}` : ""];
  for (const l of linhas.filter(Boolean).flatMap((x) => f.quebrar(x, doEmitente - 4, 7)).slice(0, 5)) {
    f.texto(l, MARGEM + 2, t, { tamanho: 7, alinhar: "centro", largura: doEmitente - 4 });
    t += 3.2;
  }

  const x = MARGEM + doEmitente;
  f.caixa(x, y, doDanfe, alto);
  const centro = { alinhar: "centro" as const, largura: doDanfe };
  f.texto("DANFE", x, y + 5, { tamanho: 12, negrito: true, ...centro });
  f.texto("Documento Auxiliar da", x, y + 8.4, { tamanho: 6, ...centro });
  f.texto("Nota Fiscal Eletrônica", x, y + 11, { tamanho: 6, ...centro });
  f.texto("0 - Entrada", x + 3, y + 15.4, { tamanho: 6.5 });
  f.texto("1 - Saída", x + 3, y + 18.4, { tamanho: 6.5 });
  f.caixa(x + 24, y + 13, 6, 6);
  f.texto(txt(n.inf, "ide", "tpNF"), x + 24, y + 17.3, { tamanho: 10, negrito: true, alinhar: "centro", largura: 6 });
  f.texto(`Nº ${numeroDaNota(n)}`, x, y + 24, { tamanho: 8.5, negrito: true, ...centro });
  f.texto(`Série ${txt(n.inf, "ide", "serie")}`, x, y + 27.5, { tamanho: 8, negrito: true, ...centro });

  const z = x + doDanfe;
  f.caixa(z, y, daChave, alto);
  f.barras(n.chave, z + 4, y + 2, daChave - 8, 12);
  f.campo("Chave de acesso", chaveEmBlocos(n.chave), z, y + 16, daChave, 7, { tamanho: 7.5, negrito: true, alinhar: "centro" });
  f.texto("Consulta de autenticidade no portal nacional da NF-e,", z, y + 27, { tamanho: 6.5, alinhar: "centro", largura: daChave });
  f.texto("www.nfe.fazenda.gov.br/portal, ou no site da Sefaz autorizadora", z, y + 30, { tamanho: 6.5, alinhar: "centro", largura: daChave });

  const protocolo = n.protocolo ? `${txt(n.protocolo, "nProt")} - ${dataEHora(txt(n.protocolo, "dhRecbto"))}` : "Sem protocolo de autorização";
  let fim = f.fileira(y + alto, [
    ["Natureza da operação", txt(n.inf, "ide", "natOp"), doEmitente + doDanfe],
    ["Protocolo de autorização de uso", protocolo, daChave, { negrito: true }],
  ]);
  fim = f.fileira(fim, [
    ["Inscrição estadual", txt(emit, "IE"), 66],
    ["Inscrição estadual do subst. trib.", txt(emit, "IEST"), 67],
    ["CNPJ / CPF", documentoFormatado(txt(emit, "CNPJ") || txt(emit, "CPF")), UTIL - 133],
  ]);
  return fim + 1;
}

function canhoto(f: Folha, n: NotaParaDesenhar, y: number): number {
  const doNumero = 34;
  f.caixa(MARGEM, y, UTIL - doNumero, 7);
  const frase = `Recebemos de ${txt(n.inf, "emit", "xNome")} os produtos e serviços da nota fiscal indicada ao lado.`;
  f.texto(f.quebrar(frase, UTIL - doNumero - 3, 6.2)[0] ?? "", MARGEM + 1, y + 4.2, { tamanho: 6.2 });
  f.fileira(y + 7, [
    ["Data de recebimento", "", 40],
    ["Identificação e assinatura do recebedor", "", UTIL - doNumero - 40],
  ]);
  const x = MARGEM + UTIL - doNumero;
  f.caixa(x, y, doNumero, 14);
  const centro = { alinhar: "centro" as const, largura: doNumero, negrito: true };
  f.texto("NF-e", x, y + 4.5, { tamanho: 10, ...centro });
  f.texto(`Nº ${numeroDaNota(n)}`, x, y + 8.6, { tamanho: 8, ...centro });
  f.texto(`Série ${txt(n.inf, "ide", "serie")}`, x, y + 12, { tamanho: 7.5, ...centro });
  f.linha(MARGEM, y + 16, MARGEM + UTIL, y + 16, true);
  return y + 18;
}

function destinatario(f: Folha, n: NotaParaDesenhar, y: number): number {
  const dest = em(n.inf, "dest");
  const end = em(dest, "enderDest");
  const saida = txt(n.inf, "ide", "dhSaiEnt") || txt(n.inf, "ide", "dSaiEnt");
  const emissao = txt(n.inf, "ide", "dhEmi") || txt(n.inf, "ide", "dEmi");
  let t = f.titulo("Destinatário / remetente", y);
  t = f.fileira(t, [
    ["Nome / razão social", txt(dest, "xNome"), 125],
    ["CNPJ / CPF", documentoFormatado(txt(dest, "CNPJ") || txt(dest, "CPF") || txt(dest, "idEstrangeiro")), 45],
    ["Data da emissão", data(emissao), 30, { alinhar: "centro" }],
  ]);
  t = f.fileira(t, [
    ["Endereço", endereco(end), 100],
    ["Bairro / distrito", txt(end, "xBairro"), 45],
    ["CEP", cep(txt(end, "CEP")), 25],
    ["Data da saída / entrada", data(saida), 30, { alinhar: "centro" }],
  ]);
  t = f.fileira(t, [
    ["Município", txt(end, "xMun"), 80],
    ["UF", txt(end, "UF"), 10],
    ["Fone", telefone(txt(end, "fone")), 35],
    ["Inscrição estadual", txt(dest, "IE"), 45],
    ["Hora da saída / entrada", hora(saida), 30, { alinhar: "centro" }],
  ]);
  return t + 0.6;
}

function duplicatas(f: Folha, n: NotaParaDesenhar, y: number): number {
  const lista = filhos(em(n.inf, "cobr"), "dup");
  if (lista.length === 0) return y;
  let t = f.titulo("Fatura / duplicatas", y);
  const porLinha = 8;
  const largura = UTIL / porLinha;
  for (let i = 0; i < Math.min(lista.length, porLinha * 3); i += porLinha) {
    lista.slice(i, i + porLinha).forEach((d, j) => {
      const x = MARGEM + j * largura;
      f.caixa(x, t, largura, 8.4);
      f.texto(`Nº ${txt(d, "nDup")}`, x + 1, t + 2.6, { tamanho: 5.8 });
      f.texto(`Venc. ${data(txt(d, "dVenc"))}`, x + 1, t + 5.1, { tamanho: 5.8 });
      f.texto(`R$ ${dinheiro(txt(d, "vDup"))}`, x + 1, t + 7.6, { tamanho: 5.8, negrito: true });
    });
    t += 8.4;
  }
  return t + 0.6;
}

function totais(f: Folha, n: NotaParaDesenhar, y: number): number {
  const v = (tag: string) => dinheiro(txt(n.inf, "total", "ICMSTot", tag));
  const d = { alinhar: "direita" as const };
  let t = f.titulo("Cálculo do imposto", y);
  t = f.fileira(t, [
    ["Base de cálc. do ICMS", v("vBC"), 33, d],
    ["Valor do ICMS", v("vICMS"), 33, d],
    ["Base de cálc. ICMS S.T.", v("vBCST"), 33, d],
    ["Valor do ICMS subst.", v("vST"), 33, d],
    ["Valor do PIS", v("vPIS"), 33, d],
    ["V. total dos produtos", v("vProd"), 35, d],
  ]);
  t = f.fileira(t, [
    ["Valor do frete", v("vFrete"), 27, d],
    ["Valor do seguro", v("vSeg"), 27, d],
    ["Desconto", v("vDesc"), 27, d],
    ["Outras despesas", v("vOutro"), 28, d],
    ["Valor total do IPI", v("vIPI"), 28, d],
    ["Valor da COFINS", v("vCOFINS"), 28, d],
    ["V. total da nota", v("vNF"), 35, { ...d, negrito: true }],
  ]);
  return t + 0.6;
}

function transporte(f: Folha, n: NotaParaDesenhar, y: number): number {
  const transp = em(n.inf, "transp");
  const quem = em(transp, "transporta");
  const veiculo = em(transp, "veicTransp");
  const volumes = filhos(transp, "vol");
  const soma = (tag: string) => {
    const s = volumes.reduce<number>((a, v) => a + (Number(txt(v, tag)) || 0), 0);
    return s ? String(s) : "";
  };
  const d = { alinhar: "direita" as const };
  let t = f.titulo("Transportador / volumes transportados", y);
  t = f.fileira(t, [
    ["Razão social", txt(quem, "xNome"), 72],
    ["Frete por conta", FRETE[txt(transp, "modFrete")] ?? "", 38, { tamanho: 7 }],
    ["Código ANTT", txt(veiculo, "RNTC"), 22],
    ["Placa do veículo", txt(veiculo, "placa"), 22],
    ["UF", txt(veiculo, "UF"), 8],
    ["CNPJ / CPF", documentoFormatado(txt(quem, "CNPJ") || txt(quem, "CPF")), 38],
  ]);
  t = f.fileira(t, [
    ["Endereço", txt(quem, "xEnder"), 92],
    ["Município", txt(quem, "xMun"), 62],
    ["UF", txt(quem, "UF"), 8],
    ["Inscrição estadual", txt(quem, "IE"), 38],
  ]);
  t = f.fileira(t, [
    ["Quantidade", soma("qVol"), 25],
    ["Espécie", txt(volumes[0], "esp"), 35],
    ["Marca", txt(volumes[0], "marca"), 35],
    ["Numeração", txt(volumes[0], "nVol"), 35],
    ["Peso bruto", numero(soma("pesoB"), 3), 35, d],
    ["Peso líquido", numero(soma("pesoL"), 3), 35, d],
  ]);
  return t + 0.6;
}

/** A tabela vazia de uma folha: os títulos das colunas e as divisórias até o fim. */
function molduraDosItens(f: Folha, y: number, fim: number): number {
  const t = f.titulo("Dados dos produtos / serviços", y);
  f.caixa(MARGEM, t, UTIL, fim - t);
  f.linha(MARGEM, t + 4, MARGEM + UTIL, t + 4);
  let x = MARGEM;
  for (const [titulo, largura] of COLUNAS) {
    if (x > MARGEM) f.linha(x, t, x, fim);
    f.texto(titulo, x, t + 2.7, { tamanho: 4.6, alinhar: "centro", largura });
    x += largura;
  }
  return t + 4;
}

/** As linhas de um item: a descrição quebra, e os números ficam na primeira. */
function linhasDoItem(f: Folha, det: unknown): string[][] {
  const prod = em(det, "prod");
  const icms = grupoDoIcms(em(det, "imposto", "ICMS"));
  const ipi = em(det, "imposto", "IPI", "IPITrib");
  const descricao = f.quebrar([txt(prod, "xProd"), txt(det, "infAdProd")].filter(Boolean).join("\n"), COLUNAS[1][1] - 1.4, LETRA_DO_ITEM);
  const codigo = f.quebrar(txt(prod, "cProd"), COLUNAS[0][1] - 1.4, LETRA_DO_ITEM);
  const numeros = [
    txt(prod, "NCM"),
    `${txt(icms, "orig")}${txt(icms, "CST") || txt(icms, "CSOSN")}`,
    txt(prod, "CFOP"),
    txt(prod, "uCom"),
    numero(txt(prod, "qCom")),
    numero(txt(prod, "vUnCom")),
    dinheiro(txt(prod, "vProd")),
    dinheiro(txt(icms, "vBC")),
    dinheiro(txt(icms, "vICMS")),
    dinheiro(txt(ipi, "vIPI")),
    numero(txt(icms, "pICMS"), 0),
    numero(txt(ipi, "pIPI"), 0),
  ];
  return Array.from({ length: Math.max(descricao.length, codigo.length, 1) }, (_, l) => [codigo[l] ?? "", descricao[l] ?? "", ...(l === 0 ? numeros : [])]);
}

function textoDosAdicionais(n: NotaParaDesenhar): string {
  const ide = em(n.inf, "ide");
  const adicionais = em(n.inf, "infAdic");
  return [
    txt(ide, "xJust") ? `EMITIDA EM CONTINGÊNCIA: ${txt(ide, "xJust")} (${dataEHora(txt(ide, "dhCont"))})` : "",
    txt(adicionais, "infCpl"),
    txt(adicionais, "infAdFisco") ? `Do fisco: ${txt(adicionais, "infAdFisco")}` : "",
    ...filhos(adicionais, "obsCont").map((o) => `${txt(o, "@xCampo")}: ${txt(o, "xTexto")}`),
  ]
    .filter(Boolean)
    .join("\n");
}

export async function desenharDanfe(n: NotaParaDesenhar): Promise<Uint8Array> {
  const f = await Folha.nova(`DANFE ${n.chave}`, n.semValor ? "SEM VALOR FISCAL" : null);
  // Onde o cabeçalho começa em cada folha: o "Folha 1/N" é escrito no fim, quando se sabe quantas são.
  const topos: number[] = [];
  let y = canhoto(f, n, MARGEM);
  topos.push(y);
  y = cabecalho(f, n, y);
  y = destinatario(f, n, y);
  y = duplicatas(f, n, y);
  y = totais(f, n, y);
  y = transporte(f, n, y);

  const novaFolha = () => {
    f.novaPagina();
    topos.push(MARGEM);
    return cabecalho(f, n, MARGEM);
  };

  let fim = FIM_DA_FOLHA - ALTURA_DOS_ADICIONAIS - 4;
  y = molduraDosItens(f, y, fim) + 2.4;
  for (const det of filhos(n.inf, "det")) {
    const linhas = linhasDoItem(f, det);
    for (const [l, linha] of linhas.entries()) {
      // O item não começa numa folha para acabar na outra, a não ser que seja muito longo.
      const precisa = l === 0 ? Math.min(linhas.length, 12) * ALTURA_DA_LINHA : 0;
      if (y + precisa > fim - 0.6) {
        fim = FIM_DA_FOLHA;
        y = molduraDosItens(f, novaFolha(), fim) + 2.4;
      }
      let x = MARGEM;
      linha.forEach((t, c) => {
        const [, largura, alinhar] = COLUNAS[c];
        let letra = LETRA_DO_ITEM;
        while (letra > 4 && f.larguraDe(t, letra) > largura - 1.2) letra -= 0.2;
        f.texto(t, x + 0.6, y, { tamanho: letra, alinhar, largura: largura - 1.2 });
        x += largura;
      });
      y += ALTURA_DA_LINHA;
    }
    y += 0.6;
  }

  // Os dados adicionais no pé da primeira folha; o que não cabe vai para uma folha no fim.
  f.irPara(0);
  const doTexto = 130;
  const adicionais = f.quebrar(textoDosAdicionais(n), doTexto - 2, 6);
  const pe = f.titulo("Dados adicionais", FIM_DA_FOLHA - ALTURA_DOS_ADICIONAIS - 3.4);
  f.caixa(MARGEM, pe, doTexto, ALTURA_DOS_ADICIONAIS);
  f.caixa(MARGEM + doTexto, pe, UTIL - doTexto, ALTURA_DOS_ADICIONAIS);
  f.texto("INFORMAÇÕES COMPLEMENTARES", MARGEM + 0.8, pe + 2.1, { tamanho: 4.8 });
  f.texto("RESERVADO AO FISCO", MARGEM + doTexto + 0.8, pe + 2.1, { tamanho: 4.8 });
  const sobra = adicionais.length > LINHAS_DOS_ADICIONAIS ? adicionais.splice(LINHAS_DOS_ADICIONAIS - 1) : [];
  if (sobra.length > 0) adicionais.push("(continua na última folha)");
  adicionais.forEach((l, i) => f.texto(l, MARGEM + 1, pe + 4.8 + i * 2.55, { tamanho: 6 }));
  while (sobra.length > 0) {
    let t = f.titulo("Dados adicionais (continuação)", novaFolha()) + 3;
    for (; sobra.length > 0 && t < FIM_DA_FOLHA; t += 2.7) f.texto(sobra.shift()!, MARGEM + 1, t, { tamanho: 6 });
  }

  topos.forEach((topo, i) => {
    f.irPara(i);
    f.texto(`Folha ${i + 1}/${topos.length}`, MARGEM + 80, topo + 31, { tamanho: 7, alinhar: "centro", largura: 34 });
  });
  return f.bytes();
}
