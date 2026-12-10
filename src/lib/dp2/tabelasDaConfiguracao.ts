// As tabelas públicas que a Configuração da empresa do DP escolhe por nome
// (09/12/2026, MEL-1280, escolhas CFGF1, CAR2, SST2 e HOR1 da página de opções
// do DP): FPAS com o código e o percentual de terceiros, os bancos, as
// ocupações mais comuns da CBO 2002, os agentes nocivos da Tabela 24 do
// eSocial e o tipo de jornada que sai dos dias do horário.
//
// Eram códigos digitados (FPAS, código de terceiros, banco, CBO, Tabela 24).
// As listas aqui são as dos casos comuns de um escritório contábil; o que não
// está nelas continua possível pelo "trocar" (o código digitado). Dados
// públicos, sem cliente.
//
// Puro, sem banco: roda no servidor e nos campos do navegador.

// ─── FPAS e terceiros ───────────────────────────────────────────────────────

/**
 * O FPAS com o código de terceiros e o percentual que ele define. O código de
 * terceiros soma os códigos das entidades (0001 salário-educação, 0002 INCRA,
 * 0004 SENAI, 0008 SESI, 0016 SENAC, 0032 SESC, 0064 SEBRAE): 0115 é
 * salário-educação + INCRA + SENAC + SESC + SEBRAE = 2,5 + 0,2 + 1,0 + 1,5 + 0,6.
 */
export type Fpas = { codigo: string; atividade: string; codTercs: string; terceiros: number };

export const FPAS_COMUNS: readonly Fpas[] = [
  { codigo: "507", atividade: "Indústria (Sesi e Senai)", codTercs: "0079", terceiros: 5.8 },
  { codigo: "515", atividade: "Comércio e serviços (Sesc e Senac)", codTercs: "0115", terceiros: 5.8 },
  { codigo: "582", atividade: "Órgão do poder público", codTercs: "0000", terceiros: 0 },
  { codigo: "639", atividade: "Entidade beneficente de assistência social com isenção", codTercs: "0000", terceiros: 0 },
  { codigo: "868", atividade: "Empregador doméstico", codTercs: "0000", terceiros: 0 },
];

export const fpasDoCodigo = (codigo: string | null | undefined): Fpas | null => FPAS_COMUNS.find((f) => f.codigo === codigo) ?? null;

/** As classificações tributárias (Tabela 8) que o regime dá; as demais o DP digita. */
export const NOMES_DA_CLASSIFICACAO: Readonly<Record<string, string>> = {
  "01": "Simples Nacional com a patronal no DAS",
  "02": "Simples Nacional com a patronal fora do DAS",
  "03": "Simples Nacional com o anexo IV e outros anexos",
  "04": "MEI",
  "99": "Demais pessoas jurídicas",
};

// ─── Bancos ─────────────────────────────────────────────────────────────────

/** O código COMPE e o nome, dos bancos mais comuns na conta pagadora. */
export const BANCOS_COMUNS: readonly { codigo: string; nome: string }[] = [
  { codigo: "001", nome: "Banco do Brasil" },
  { codigo: "033", nome: "Santander" },
  { codigo: "041", nome: "Banrisul" },
  { codigo: "070", nome: "BRB" },
  { codigo: "077", nome: "Banco Inter" },
  { codigo: "104", nome: "Caixa Econômica Federal" },
  { codigo: "208", nome: "BTG Pactual" },
  { codigo: "237", nome: "Bradesco" },
  { codigo: "260", nome: "Nu Pagamentos (Nubank)" },
  { codigo: "290", nome: "PagSeguro" },
  { codigo: "336", nome: "C6 Bank" },
  { codigo: "341", nome: "Itaú Unibanco" },
  { codigo: "422", nome: "Safra" },
  { codigo: "748", nome: "Sicredi" },
  { codigo: "756", nome: "Sicoob" },
];

export const nomeDoBanco = (codigo: string | null | undefined): string | null => BANCOS_COMUNS.find((b) => b.codigo === codigo)?.nome ?? null;

// ─── CBO 2002 ───────────────────────────────────────────────────────────────

/** Uma ocupação da CBO 2002: o código de 6 dígitos, o título e os nomes que a busca também acha. */
export type Ocupacao = { codigo: string; titulo: string; tambem?: readonly string[] };

/**
 * As ocupações mais comuns nas empresas de um escritório contábil. A CBO
 * inteira tem perto de 2.700; a que não está aqui entra pelo código digitado.
 */
export const OCUPACOES_COMUNS: readonly Ocupacao[] = [
  { codigo: "411005", titulo: "Auxiliar de escritório", tambem: ["auxiliar de escritório em geral"] },
  { codigo: "411010", titulo: "Assistente administrativo", tambem: ["auxiliar administrativo"] },
  { codigo: "411030", titulo: "Auxiliar de pessoal", tambem: ["auxiliar de departamento pessoal"] },
  { codigo: "410105", titulo: "Supervisor administrativo" },
  { codigo: "412205", titulo: "Contínuo", tambem: ["office boy"] },
  { codigo: "413110", titulo: "Auxiliar de contabilidade" },
  { codigo: "351105", titulo: "Técnico de contabilidade" },
  { codigo: "252210", titulo: "Contador" },
  { codigo: "252105", titulo: "Administrador" },
  { codigo: "252405", titulo: "Analista de recursos humanos" },
  { codigo: "142105", titulo: "Gerente administrativo" },
  { codigo: "142305", titulo: "Gerente comercial" },
  { codigo: "414105", titulo: "Almoxarife" },
  { codigo: "421125", titulo: "Operador de caixa", tambem: ["caixa"] },
  { codigo: "422105", titulo: "Recepcionista, em geral", tambem: ["recepcionista"] },
  { codigo: "422110", titulo: "Recepcionista de consultório médico ou dentário" },
  { codigo: "521110", titulo: "Vendedor de comércio varejista", tambem: ["vendedor"] },
  { codigo: "521140", titulo: "Atendente de lojas e mercados", tambem: ["atendente de loja"] },
  { codigo: "513205", titulo: "Cozinheiro geral", tambem: ["cozinheiro"] },
  { codigo: "513405", titulo: "Garçom" },
  { codigo: "513505", titulo: "Auxiliar nos serviços de alimentação", tambem: ["auxiliar de cozinha"] },
  { codigo: "848305", titulo: "Padeiro" },
  { codigo: "514320", titulo: "Faxineiro", tambem: ["auxiliar de limpeza"] },
  { codigo: "514120", titulo: "Zelador de edifício", tambem: ["zelador"] },
  { codigo: "517330", titulo: "Vigilante" },
  { codigo: "517410", titulo: "Porteiro de edifícios", tambem: ["porteiro"] },
  { codigo: "512105", titulo: "Empregado doméstico nos serviços gerais", tambem: ["empregada doméstica"] },
  { codigo: "516205", titulo: "Babá" },
  { codigo: "516110", titulo: "Cabeleireiro" },
  { codigo: "516120", titulo: "Manicure" },
  { codigo: "782305", titulo: "Motorista de carro de passeio", tambem: ["motorista"] },
  { codigo: "782510", titulo: "Motorista de caminhão" },
  { codigo: "783225", titulo: "Ajudante de motorista" },
  { codigo: "519110", titulo: "Motociclista no transporte de documentos e pequenos volumes", tambem: ["motoboy", "entregador"] },
  { codigo: "784205", titulo: "Alimentador de linha de produção" },
  { codigo: "715210", titulo: "Pedreiro" },
  { codigo: "717020", titulo: "Servente de obras" },
  { codigo: "715615", titulo: "Eletricista de instalações" },
  { codigo: "724110", titulo: "Encanador" },
  { codigo: "771105", titulo: "Marceneiro" },
  { codigo: "914405", titulo: "Mecânico de manutenção de automóveis", tambem: ["mecânico"] },
  { codigo: "212405", titulo: "Analista de desenvolvimento de sistemas", tambem: ["programador"] },
  { codigo: "317210", titulo: "Técnico de suporte ao usuário de tecnologia da informação", tambem: ["suporte de TI"] },
  { codigo: "322205", titulo: "Técnico de enfermagem" },
  { codigo: "223505", titulo: "Enfermeiro" },
  { codigo: "225125", titulo: "Médico clínico" },
  { codigo: "223208", titulo: "Cirurgião-dentista - clínico geral", tambem: ["dentista"] },
  { codigo: "322415", titulo: "Auxiliar em saúde bucal" },
];

/** "411010" → "4110-10". */
export const cboComTraco = (cbo: string | null | undefined) => (cbo && cbo.length === 6 ? `${cbo.slice(0, 4)}-${cbo.slice(4)}` : (cbo ?? ""));

export const ocupacaoDoCbo = (cbo: string | null | undefined): Ocupacao | null => OCUPACOES_COMUNS.find((o) => o.codigo === cbo) ?? null;

/** Sem acento e em minúsculas, sem regex (o termo vem do usuário). */
const semAcento = (t: string) =>
  t
    .normalize("NFD")
    .split("")
    .filter((c) => c.charCodeAt(0) < 0x300 || c.charCodeAt(0) > 0x36f)
    .join("")
    .toLowerCase();

/** As ocupações que casam com o que se digitou: parte do título, de um outro nome ou do código. */
export function buscarOcupacoes(termo: string): Ocupacao[] {
  const q = semAcento(termo.trim());
  if (!q) return [...OCUPACOES_COMUNS];
  const digitos = q.split("").filter((c) => c >= "0" && c <= "9").join("");
  return OCUPACOES_COMUNS.filter(
    (o) => semAcento(o.titulo).includes(q) || (o.tambem ?? []).some((t) => semAcento(t).includes(q)) || (digitos.length >= 3 && digitos.length === q.replace("-", "").length && o.codigo.includes(digitos))
  );
}

// ─── Tabela 24 do eSocial (agentes nocivos) ─────────────────────────────────

export type AgenteNocivo = { codigo: string; nome: string };

/**
 * Os agentes nocivos da Tabela 24 (leiaute S-1.3) que um ambiente do LTCAT
 * mais escolhe: os de cada grupo químico (o 001, "e seus compostos", que pede
 * a descrição), os físicos, os biológicos, a associação de agentes, o "não
 * constante" (pede a descrição) e a ausência. Os demais códigos entram em
 * "Outros códigos" no ambiente.
 */
export const TABELA_24: readonly AgenteNocivo[] = [
  { codigo: "01.01.001", nome: "Arsênio e seus compostos" },
  { codigo: "01.02.001", nome: "Asbestos (amianto)" },
  { codigo: "01.03.001", nome: "Benzeno e seus compostos tóxicos" },
  { codigo: "01.04.001", nome: "Berílio e seus compostos tóxicos" },
  { codigo: "01.05.001", nome: "Bromo e seus compostos tóxicos" },
  { codigo: "01.06.001", nome: "Cádmio e seus compostos tóxicos" },
  { codigo: "01.07.001", nome: "Carvão mineral e seus derivados" },
  { codigo: "01.08.001", nome: "Chumbo e seus compostos tóxicos" },
  { codigo: "01.09.001", nome: "Cloro e seus compostos tóxicos" },
  { codigo: "01.10.001", nome: "Cromo e seus compostos tóxicos" },
  { codigo: "01.11.001", nome: "Dissulfeto de carbono" },
  { codigo: "01.12.001", nome: "Fósforo e seus compostos tóxicos" },
  { codigo: "01.13.001", nome: "Iodo" },
  { codigo: "01.14.001", nome: "Manganês e seus compostos" },
  { codigo: "01.15.001", nome: "Mercúrio e seus compostos" },
  { codigo: "01.16.001", nome: "Níquel e seus compostos tóxicos" },
  { codigo: "01.17.001", nome: "Petróleo, xisto betuminoso, gás natural e seus derivados" },
  { codigo: "01.18.001", nome: "Sílica livre" },
  { codigo: "02.01.001", nome: "Ruído" },
  { codigo: "02.01.002", nome: "Vibrações localizadas (mão-braço)" },
  { codigo: "02.01.003", nome: "Vibração de corpo inteiro (aren)" },
  { codigo: "02.01.004", nome: "Vibração de corpo inteiro (VDVR)" },
  { codigo: "02.01.005", nome: "Trabalhos com perfuratrizes e marteletes pneumáticos" },
  { codigo: "02.01.006", nome: "Radiações ionizantes" },
  { codigo: "02.01.014", nome: "Calor acima dos limites de tolerância da NR-15" },
  { codigo: "02.01.015", nome: "Pressão atmosférica anormal" },
  { codigo: "03.01.001", nome: "Estabelecimentos de saúde: contato com pacientes com doenças infectocontagiosas ou materiais contaminados" },
  { codigo: "03.01.002", nome: "Trabalhos com animais infectados (tratamento, soros e vacinas)" },
  { codigo: "03.01.003", nome: "Laboratórios de autópsia, anatomia e anátomo-histologia" },
  { codigo: "03.01.004", nome: "Exumação de corpos e manipulação de resíduos de animais deteriorados" },
  { codigo: "03.01.005", nome: "Galerias, fossas e tanques de esgoto" },
  { codigo: "03.01.006", nome: "Esvaziamento de biodigestores" },
  { codigo: "03.01.007", nome: "Coleta e industrialização do lixo" },
  { codigo: "04.01.001", nome: "Mineração subterrânea afastada das frentes de produção" },
  { codigo: "04.01.002", nome: "Atividades permanentes no subsolo de minerações, em frente de produção" },
  { codigo: "05.01.001", nome: "Agente nocivo não constante do Anexo IV do Decreto 3.048/1999 (por decisão judicial ou administrativa)" },
  { codigo: "09.01.001", nome: "Ausência de agente nocivo" },
];

export const agenteDoCodigo = (codigo: string): AgenteNocivo | null => TABELA_24.find((a) => a.codigo === codigo) ?? null;

/**
 * Separa os agentes gravados no ambiente ("01.18.001: sílica, 02.01.001,
 * 01.19.014") nos da lista (escolhidos na escolha múltipla, com a descrição) e
 * nos outros códigos (o campo de texto de "Outros códigos").
 */
export function separarAgentes(agentes: readonly { codigo: string; descricao: string | null }[]): {
  escolhidos: string[];
  descricoes: Record<string, string>;
  outros: string;
} {
  const escolhidos: string[] = [];
  const descricoes: Record<string, string> = {};
  const outros: string[] = [];
  for (const a of agentes) {
    if (agenteDoCodigo(a.codigo)) {
      escolhidos.push(a.codigo);
      if (a.descricao) descricoes[a.codigo] = a.descricao;
    } else outros.push(a.descricao ? `${a.codigo}: ${a.descricao}` : a.codigo);
  }
  return { escolhidos, descricoes, outros: outros.join(", ") };
}

/** O texto que o ambiente grava: os escolhidos (com a descrição, quando há) e os outros códigos digitados. */
export function juntarAgentes(escolhidos: readonly string[], descricoes: Readonly<Record<string, string>>, outros: string): string {
  const daLista = escolhidos.map((c) => (descricoes[c]?.trim() ? `${c}: ${descricoes[c].trim()}` : c));
  return [...daLista, ...(outros.trim() ? [outros.trim()] : [])].join(", ");
}

// ─── Jornada do horário ─────────────────────────────────────────────────────

/** Os tipos de jornada do eSocial que o horário grava, pelo nome (o código fica para o eSocial). */
export const NOMES_DA_JORNADA: Readonly<Record<string, string>> = {
  "2": "12 x 36",
  "3": "Horário fixo, com folga fixa no domingo",
  "9": "Demais tipos de jornada",
};

/**
 * O tipo de jornada que sai do horário (escolha A da HOR1): a escala 12 x 36
 * é marcada à parte; sem ela, quem não trabalha no domingo tem a folga fixa no
 * domingo (3) e o resto é "demais tipos" (9). `dias` é "1111100" (segunda a
 * domingo). O caso que a dedução não cobre vai pelo "trocar".
 */
export function jornadaDoHorario(dias: string, escala12x36: boolean): string {
  if (escala12x36) return "2";
  return dias.length === 7 && dias[6] !== "1" && dias.includes("1") ? "3" : "9";
}
