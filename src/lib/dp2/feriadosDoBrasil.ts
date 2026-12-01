// A base pronta de feriados do DP 2 (30/11/2026, funcionalidade-863): os
// estaduais das 27 UFs e os municipais das capitais, com a lei de cada um. Os
// dos demais municípios o escritório cadastra (um a um ou por planilha) em
// DP 2 › Configuração da empresa.
//
// Formato de cada linha: "UF;IBGE;quando;nome;base legal", onde IBGE vazio é
// estadual e "quando" é MM-DD (todo ano) ou a regra móvel (CORPUS_CHRISTI,
// CARNAVAL_SEGUNDA, CARNAVAL_TERCA, QUARTA_CINZAS, PASCOA_MAIS_8).
//
// Os feriados nacionais ficam em calendario.ts.

import { ehRegraMovel, type FeriadoLocal } from "./feriados";

// Levantamento de 30/11/2026 (Wikipedia "Feriados no Brasil" e as leis e
// calendários de tribunais citados). Os sem lei confirmada vêm marcados; o DP
// confere e, se for o caso, cadastra o certo para a cidade. Sem feriado
// estadual: GO, MT, MG e PR (o 19/12 do PR foi revogado pela Lei 18.384/2014);
// SC transfere os dela para o domingo (Lei 17.335/2017); o AC transfere os que
// caem na terça e na quarta para quinta e sexta (Lei 2.126/2009), o que a base
// não move. Manaus tem o 08/12 pela lei estadual do AM.
const ESTADUAIS = `
AC;;01-20;Dia do Católico;Lei estadual 3.137/2016
AC;;01-23;Dia do Evangélico;Lei estadual 1.538/2004
AC;;03-08;Dia Internacional da Mulher;Lei estadual 1.411/2001
AC;;06-15;Aniversário do Estado;Lei estadual 14/1964
AC;;09-05;Dia da Amazônia;Lei estadual 1.526/2004
AC;;11-17;Tratado de Petrópolis;Lei estadual 57/1965
AL;;06-24;São João;Lei estadual 5.508/1993
AL;;06-29;São Pedro;Lei estadual 5.509/1993
AL;;09-16;Emancipação Política;Decreto 68.782/2019 (lei não confirmada)
AL;;11-30;Dia do Evangélico;Lei estadual 7.530/2013
AP;;03-19;São José;Lei estadual 667/2002
AP;;05-15;Dia de Cabralzinho;Lei estadual 1.669/2012 (número não confirmado)
AP;;09-13;Criação do Território Federal;Constituição Estadual, art. 355
AM;;09-05;Elevação do Amazonas a Província;Lei estadual 25/1977
AM;;12-08;Nossa Senhora da Conceição;Lei estadual 4.787/2019 (número não confirmado)
BA;;07-02;Independência da Bahia;Constituição Estadual, art. 6º, § 3º
CE;;03-25;Data Magna do Ceará;Constituição Estadual, art. 18 (EC 73)
DF;;11-30;Dia do Evangélico;Lei distrital 963/1995
ES;;PASCOA_MAIS_8;Nossa Senhora da Penha;Lei estadual 11.010/2019
MA;;07-28;Adesão do Maranhão à Independência;Lei estadual 2.457/1964
MA;;CORPUS_CHRISTI;Corpus Christi;Lei estadual 11.539/2021
MS;;10-11;Criação do Estado;Lei estadual 10/1979
PA;;08-15;Adesão do Pará à Independência;Lei estadual 5.999/1996
PB;;08-05;Fundação do Estado;Lei estadual 3.489/1967
PE;;03-06;Data Magna (Revolução Pernambucana);Lei estadual 16.059/2017
PI;;10-19;Dia do Piauí;Lei estadual 176/1937
RJ;;CARNAVAL_TERCA;Terça-feira de Carnaval;Lei estadual 5.243/2008
RJ;;04-23;Dia de São Jorge;Lei estadual 5.198/2008
RJ;;CORPUS_CHRISTI;Corpus Christi;Lei estadual 11.002/2025
RN;;10-03;Mártires de Cunhaú e Uruaçu;Lei estadual 8.913/2006
RS;;09-20;Revolução Farroupilha;Constituição Estadual, art. 6º
RO;;01-04;Criação do Estado;Lei estadual 2.291/2010
RR;;10-05;Criação do Estado;Constituição Estadual, art. 9º
SP;;07-09;Revolução Constitucionalista;Lei estadual 9.497/1997
SE;;07-08;Emancipação Política;Constituição Estadual, art. 269
TO;;08-15;Senhor do Bonfim;Lei estadual 4.509/2024
TO;;09-08;Nossa Senhora da Natividade;Lei estadual 627/1993
TO;;10-05;Criação do Estado;Lei estadual 98/1989
`;

// Brasília não tem município: os feriados do DF estão nos estaduais. A
// Sexta-feira Santa é nacional. Onde o Corpus Christi é só ponto facultativo
// (Rio Branco, Macapá, João Pessoa, Recife, Porto Velho, Palmas), ele não entra;
// o do Rio de Janeiro vem da lei estadual.
const CAPITAIS = `
AC;1200401;12-28;Aniversário de Rio Branco;Lei municipal 330/1981
AL;2704302;08-27;Nossa Senhora dos Prazeres;Lei municipal 1.391/1967
AL;2704302;12-08;Nossa Senhora da Conceição;Lei municipal 1.391/1967 (não confirmado)
AL;2704302;CORPUS_CHRISTI;Corpus Christi;Lei municipal 1.391/1967
AP;1600303;02-04;Aniversário de Macapá;(lei não confirmada)
AM;1302603;10-24;Elevação de Manaus a cidade;Lei Orgânica do Município, art. 437, II
AM;1302603;CORPUS_CHRISTI;Corpus Christi;Lei municipal 970/2006
BA;2927408;06-24;São João;Lei municipal 1.997/1967
BA;2927408;12-08;Nossa Senhora da Conceição da Praia;Lei municipal 1.997/1967
BA;2927408;CORPUS_CHRISTI;Corpus Christi;Lei municipal 1.997/1967
CE;2304400;03-19;São José;Lei municipal 8.796/2003
CE;2304400;08-15;Nossa Senhora da Assunção;Lei municipal 8.796/2003
CE;2304400;CORPUS_CHRISTI;Corpus Christi;Lei municipal 8.796/2003
ES;3205309;09-08;Nossa Senhora da Vitória;Lei municipal 1.732/1967
ES;3205309;CORPUS_CHRISTI;Corpus Christi;Lei municipal 1.732/1967
GO;5208707;05-24;Nossa Senhora Auxiliadora;(lei não confirmada)
GO;5208707;10-24;Aniversário de Goiânia;(lei não confirmada)
GO;5208707;CORPUS_CHRISTI;Corpus Christi;(não confirmado)
MA;2111300;06-29;São Pedro;Lei municipal 3.432/1996
MA;2111300;09-08;Aniversário de São Luís;(lei não confirmada)
MA;2111300;12-08;Nossa Senhora da Conceição;(lei não confirmada)
MT;5103403;04-08;Fundação de Cuiabá;(lei não confirmada)
MT;5103403;12-08;Nossa Senhora da Conceição;(lei não confirmada)
MT;5103403;CORPUS_CHRISTI;Corpus Christi;(não confirmado)
MS;5002704;06-13;Santo Antônio;(lei não confirmada)
MS;5002704;08-26;Aniversário de Campo Grande;(lei não confirmada)
MS;5002704;CORPUS_CHRISTI;Corpus Christi;(não confirmado)
MG;3106200;08-15;Assunção de Nossa Senhora;Lei municipal 11.397/2022
MG;3106200;12-08;Imaculada Conceição;Lei municipal 11.397/2022
MG;3106200;CORPUS_CHRISTI;Corpus Christi;Lei municipal 11.397/2022
PA;1501402;12-08;Nossa Senhora da Conceição;(não confirmado)
PA;1501402;CORPUS_CHRISTI;Corpus Christi;(não confirmado)
PB;2507507;06-24;São João;Lei municipal 8.805/1999
PB;2507507;12-08;Nossa Senhora da Conceição;(não confirmado)
PR;4106902;09-08;Nossa Senhora da Luz dos Pinhais;Lei municipal 3.015/1967
PR;4106902;CORPUS_CHRISTI;Corpus Christi;Lei municipal 3.015/1967
PE;2611606;06-24;São João;Lei municipal 9.777/1967
PE;2611606;07-16;Nossa Senhora do Carmo;Lei municipal 9.777/1967
PE;2611606;12-08;Nossa Senhora da Conceição;Lei municipal 9.777/1967
PI;2211001;08-16;Aniversário de Teresina;Lei municipal 2.275/1994
PI;2211001;12-08;Nossa Senhora da Conceição;Lei municipal 2.275/1994
PI;2211001;CORPUS_CHRISTI;Corpus Christi;(não confirmado)
RJ;3304557;01-20;São Sebastião;Lei Orgânica do Município
RN;2408102;01-06;Santos Reis;(lei não confirmada)
RN;2408102;11-21;Nossa Senhora da Apresentação;(lei não confirmada)
RN;2408102;CORPUS_CHRISTI;Corpus Christi;(não confirmado)
RS;4314902;02-02;Nossa Senhora dos Navegantes;Lei municipal 3.033/1967
RS;4314902;CORPUS_CHRISTI;Corpus Christi;Lei municipal 3.033/1967
RO;1100205;01-24;Instalação do município;Lei municipal 190/1980
RO;1100205;05-24;Nossa Senhora Auxiliadora;(não confirmado)
RO;1100205;10-02;Criação do município;Lei municipal 190/1980
RR;1400100;07-09;Aniversário de Boa Vista;Lei municipal 227/1990
RR;1400100;CORPUS_CHRISTI;Corpus Christi;(lei não confirmada)
SC;4205407;03-23;Aniversário de Florianópolis;Lei municipal 832/1967
SC;4205407;CORPUS_CHRISTI;Corpus Christi;Lei municipal 832/1967
SP;3550308;01-25;Aniversário de São Paulo;Lei municipal 14.485/2007, art. 10
SP;3550308;CORPUS_CHRISTI;Corpus Christi;Lei municipal 14.485/2007, art. 10
SE;2800308;03-17;Aniversário de Aracaju;Lei municipal 3.805/2009
SE;2800308;CORPUS_CHRISTI;Corpus Christi;Lei municipal 3.805/2009
SE;2800308;12-08;Nossa Senhora da Conceição;Lei municipal 6.741/1979 (não confirmado)
TO;1721000;05-20;Aniversário de Palmas;Lei municipal 108/1991
TO;1721000;03-19;São José;Lei municipal 577/1996 (não confirmado)
`;

/** O nome das capitais pelo código IBGE (para a empresa sem o código no cadastro casar pelo nome). */
export const CAPITAIS_POR_IBGE: Readonly<Record<string, string>> = {
  "1200401": "Rio Branco",
  "2704302": "Maceió",
  "1600303": "Macapá",
  "1302603": "Manaus",
  "2927408": "Salvador",
  "2304400": "Fortaleza",
  "3205309": "Vitória",
  "5208707": "Goiânia",
  "2111300": "São Luís",
  "5103403": "Cuiabá",
  "5002704": "Campo Grande",
  "3106200": "Belo Horizonte",
  "1501402": "Belém",
  "2507507": "João Pessoa",
  "4106902": "Curitiba",
  "2611606": "Recife",
  "2211001": "Teresina",
  "3304557": "Rio de Janeiro",
  "2408102": "Natal",
  "4314902": "Porto Alegre",
  "1100205": "Porto Velho",
  "1400100": "Boa Vista",
  "4205407": "Florianópolis",
  "3550308": "São Paulo",
  "2800308": "Aracaju",
  "1721000": "Palmas",
};

function ler(bloco: string): (FeriadoLocal & { lei: string })[] {
  return bloco
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [uf, ibge, quando, nome, lei] = l.split(";").map((p) => p.trim());
      const regra = ehRegraMovel(quando) ? quando : null;
      return { uf, codMunicipioIbge: ibge || null, municipio: ibge ? (CAPITAIS_POR_IBGE[ibge] ?? null) : null, data: regra ? null : `2000-${quando}`, fixo: !regra, regra, nome, lei: lei ?? "", origem: "Base do Connect" };
    });
}

export const FERIADOS_ESTADUAIS = ler(ESTADUAIS);
export const FERIADOS_DAS_CAPITAIS = ler(CAPITAIS);
export const FERIADOS_DO_BRASIL: readonly (FeriadoLocal & { lei: string })[] = [...FERIADOS_ESTADUAIS, ...FERIADOS_DAS_CAPITAIS];
