// A leitura da folha de pagamento (17/12/2026, FUN-1420): o "Espelho da folha"
// do Domínio, em PDF. Porte do fluxo "Validação Folha" do n8n, que não usa IA:
// são as mesmas expressões, sobre o mesmo texto (`textoComoN8n`).
//
// Cada funcionário começa na linha "código NOME … Admitido em" e vai até o
// próximo. Dele saem os proventos, o líquido e os descontos que o fluxo cataloga;
// o que vem depois de "Total de proventos" é rodapé e não vira desconto.
//
// O fluxo tinha um defeito: gravava "602 - D.S.R. Faltas Dias" a partir de uma
// chave com outro nome, e essa coluna saía sempre vazia. Aqui ela sai preenchida.
//
// Puro: recebe o texto, devolve as linhas.

export const DESCONTOS_DA_FOLHA: Record<string, string> = {
  "201": "201 - Vale Transporte",
  "202": "202 - Vale Refeição PAT",
  "204": "204 - Vale Farmácia",
  "211": "211 - Dental",
  "216": "216 - Faltas n/ Just. Dias",
  "231": "231 - Desconto Hrs Atraso",
  "502": "502 - Pensão Alimentícia",
  "503": "503 - Pensão Alimentícia",
  "510": "510 - Dif.de Pensão Alim.",
  "533": "533 - Cred. Trabalhador",
  "602": "602 - D.S.R. Faltas Dias",
  "901": "901 - Desc. Adiant. Sal.",
  "902": "902 - Adiant. com Ded I.R.",
  "917": "917 - Vale",
  "918": "918 - VT não utilizado",
  "919": "919 - VA/VR não utilizado",
  "920": "920 - Outros Descontos",
  "922": "922 - Multa Transito",
  "3.140": "3.140 - Cred.Trab.Férias",
  "3.949": "3.949 - Desconto férias",
  "6.034": "6.034 - Ind.Término Contrato",
  "6.051": "6.051 - Rescisão Av. Prévio",
  "7.505": "7.505 - Resc. Desc. Adto 13°",
  "8.801": "8.801 - Desconto Situação",
  "9.052": "9.052 - Estouro Desconto",
  "9.101": "9.101 - I.N.S.S.",
  "9.103": "9.103 - I.N.S.S. Fer. Fol.",
  "9.104": "9.104 - I.N.S.S. 13°",
  "9.151": "9.151 - I.R.",
  "9.153": "9.153 - I.R. Férias Rec.",
  "9.154": "9.154 - I.R. 13° Salário",
};
/** O código 211 tem dois nomes na folha. */
export const DESPESA_ODONTOLOGICA = "211 - Despesa Odontológica";

export type FuncionarioDaFolha = {
  codigo: string;
  nome: string;
  cpf: string;
  pis: string;
  cargo: string;
  proventos: string;
  liquido: string;
  /** Nome da coluna ("9.101 - I.N.S.S.") → valor como está na folha. */
  descontos: Record<string, string>;
};

export type FolhaLida = { empresa: string; cnpj: string; ie: string; funcionarios: FuncionarioDaFolha[] };

const juntar = (t: string | undefined) => (t ?? "").replace(/\s+/g, " ").trim();
const primeiro = (texto: string, regra: RegExp) => juntar(texto.match(regra)?.[1]);

const FORA_DO_FUNCIONARIO = /^(Página:|Empresa:|Sistema de folha|Endereço:|Bairro:|PROVENTOS|C[ÓO]D\.|RESUMO GERAL|Analítico INSS|ESPELHO DA FOLHA)/i;
const COMECO_DO_FUNCIONARIO = /^\d{1,4}\s+[A-ZÁÉÍÓÚÃÕÂÊÔÇ][A-ZÁÉÍÓÚÃÕÂÊÔÇ\s.'-]+?\s*\d+\s+\d+\s+Admitido em/i;
const FIM_DOS_FUNCIONARIOS = /^(RESUMO GERAL|Analítico INSS|Total geral|Totais?)/i;

/** O texto de cada funcionário, só dos que têm líquido. */
function blocosDosFuncionarios(texto: string): string[][] {
  const blocos: string[][] = [];
  let atual: string[] | null = null;
  for (const bruta of texto.split("\n")) {
    const linha = juntar(bruta);
    // "Total de proventos" é do funcionário; o "Total geral" e os "Totais" encerram a lista.
    if (FIM_DOS_FUNCIONARIOS.test(linha)) break;
    if (!FORA_DO_FUNCIONARIO.test(linha) && COMECO_DO_FUNCIONARIO.test(linha)) {
      atual = [linha];
      blocos.push(atual);
    } else atual?.push(linha);
  }
  return blocos.filter((b) => b.some((l) => /Líquido\s*->/i.test(l)));
}

const CODIGOS = Object.keys(DESCONTOS_DA_FOLHA)
  .map((c) => c.replace(".", "\\."))
  .join("|");
const DESCONTO = new RegExp(`(?:^|\\s)(${CODIGOS})\\s+(.+?)\\s+(?:[\\d.]+,\\d{2,4}\\s+)?([\\d.]+,\\d{2})(?=\\s+(?:${CODIGOS})\\s+|$)`, "g");
const PARA_OS_DESCONTOS = /^(RESUMO GERAL|Analítico INSS|ESPELHO DA FOLHA|Página:|PROVENTOS|C[ÓO]D\. DESCRIÇÃO)/i;
const LINHA_SEM_DESCONTO = /^(CPF\s|DP\s|Demitido em|Em férias de|Empresa:|Sistema de folha|Endereço:|Bairro:)/i;

function descontosDo(bloco: readonly string[]): Record<string, string> {
  const descontos: Record<string, string> = {};
  for (const linha of bloco.join("\n").split(/Total de proventos\s*->/i)[0].split("\n")) {
    if (PARA_OS_DESCONTOS.test(linha)) break;
    if (LINHA_SEM_DESCONTO.test(linha)) continue;
    for (const [, codigo, descricao, valor] of linha.matchAll(DESCONTO)) {
      descontos[codigo === "211" && /despesa odontol/i.test(descricao) ? DESPESA_ODONTOLOGICA : DESCONTOS_DA_FOLHA[codigo]] = valor;
    }
  }
  return descontos;
}

/** "12 - : Empresa Exemplo" → "Empresa Exemplo": o código do Domínio sai do nome. */
const nomeDaEmpresa = (t: string) => t.replace(/^:\s*/, "").replace(/^\d+\s*-\s*/, "").trim();

export function lerFolha(textoDoPdf: string): FolhaLida {
  const texto = textoDoPdf.replace(/\r/g, "").replace(/[^\S\n]+/g, " ");
  return {
    empresa: nomeDaEmpresa(primeiro(texto, /Empresa\s*(.+?)\s+CNPJ/i)),
    cnpj: primeiro(texto, /CNPJ\/CEI:\s*([0-9./-]+)/i),
    ie: primeiro(texto, /IE:\s*([0-9.-]+)/i),
    funcionarios: blocosDosFuncionarios(texto).map((bloco) => {
      const tudo = bloco.join("\n");
      const cabeca = bloco[0].match(/^(\d{1,4})\s+(.+?)\s*(\d+)\s+(\d+)\s+Admitido em/i);
      const pis = primeiro(tudo, /PIS\s+(.+?)\s+CTPS/i);
      return {
        codigo: cabeca?.[1] ?? "",
        nome: juntar(cabeca?.[2]).replace(/\d+$/, "").trim(),
        cpf: primeiro(tudo, /CPF\s+([0-9.-]+)/i) || primeiro(tudo, /\b(\d{3}\.\d{3}\.\d{3}-\d{2})\b/),
        pis: pis === ". . ." ? "" : pis,
        cargo: primeiro(tudo, /Cargo\s+(.+?)(?=\nDP\s|\n|$)/i),
        proventos: primeiro(tudo, /Total de proventos\s*->\s*([\d.]+,\d{2})/i),
        liquido: primeiro(tudo, /Líquido\s*->\s*([\d.]+,\d{2})/i),
        descontos: descontosDo(bloco),
      };
    }),
  };
}
