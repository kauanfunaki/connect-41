// A entrada do dia (04/12/2026, FUN-1066, escolha A + B do Kauan): o cartão do
// dia no Início e a abertura com a ilustração do dia no primeiro acesso.
//
// As regras puras moram aqui — a ocasião do dia (estação ou data do
// escritório), os dias úteis que faltam para fechar o mês, a frase da agenda,
// a saudação e as marcas por pessoa e dia que vão nos cookies. A leitura do
// banco e dos cookies está em `entradaDoDiaServidor.ts`.
//
// Datas em texto "AAAA-MM-DD", no dia de Brasília (`hojeIso`), como no resto do
// Connect (src/lib/datas/calendario.ts).

import { diasNoMes, MESES, paraIso, somarDias } from "@/lib/datas/calendario";
import { ehDiaUtil, type Feriados } from "@/lib/obrigacoes/calendario";
import type { TipoDePrazo } from "@/lib/fontesDaAgenda";

// ─── As marcas por pessoa e dia ─────────────────────────────────────────────

/** A abertura já passou hoje para esta pessoa neste navegador. */
export const COOKIE_DA_ABERTURA = "c41_abertura_do_dia";
/** O cartão do dia foi escondido hoje (o "x"), até amanhã. */
export const COOKIE_DO_CARTAO_OCULTO = "c41_cartao_do_dia_oculto";
/** Dois dias: a marca só vale no dia dela, e o cookie some sozinho depois. */
export const IDADE_DA_MARCA = 60 * 60 * 24 * 2;

/** A marca de hoje para esta pessoa: o valor dos dois cookies. */
export function marcaDoDia(userId: string, hoje: string): string {
  return `${userId}.${hoje}`;
}

/**
 * É o primeiro acesso do dia? Sim quando o cookie não tem a marca de hoje
 * desta pessoa — sem cookie, de ontem ou de outra pessoa no mesmo navegador.
 */
export function primeiroAcessoDoDia(valorDoCookie: string | null | undefined, marca: string): boolean {
  return valorDoCookie !== marca;
}

/**
 * Qual abertura o Início mostra enquanto carrega (Notion 07/12, ponto 1 · A,
 * MEL-1188): no primeiro acesso do dia, a com a ilustração da data, que fica
 * o tempo dela; logo depois do login nos outros acessos, a mesma tela azul
 * sem a ilustração, que sai assim que o Início chega; no resto (ir ao Início
 * pelo menu, recarregar), nenhuma — o esqueleto de sempre.
 */
export type ModoDaAbertura = "ilustrada" | "simples" | null;

export function modoDaAbertura(primeiroAcesso: boolean, entrando: boolean): ModoDaAbertura {
  if (primeiroAcesso) return "ilustrada";
  return entrando ? "simples" : null;
}

/** Quanto a abertura fica na tela, contado de quando ela aparece (BUG-1080). */
export const ABERTURA_NA_TELA_MS = 2800;

/**
 * Quanto falta para a abertura sair, em ms. Conta de quando ela apareceu
 * (`desde`, no relógio de `performance.now()`); sem esse instante — o esqueleto
 * não chegou a hidratar —, ela aparece agora e fica o tempo inteiro. Já vista
 * hoje (outra aba) ou no robô, sai já. Antes de 04/12/2026 (BUG-1080) a conta
 * sem `desde` partia do zero da navegação, e a abertura sumia assim que o
 * Início chegava.
 */
export function tempoQueRestaDaAbertura(desde: number | null, agora: number, jaVista: boolean): number {
  if (jaVista) return 0;
  const inicio = desde ?? agora;
  return Math.max(0, ABERTURA_NA_TELA_MS - (agora - inicio));
}

/** O valor de um cookie numa linha `document.cookie`, ou `null`. */
export function valorDoCookie(cookies: string, nome: string): string | null {
  for (const parte of cookies.split(";")) {
    const i = parte.indexOf("=");
    if (i < 0 || parte.slice(0, i).trim() !== nome) continue;
    const valor = parte.slice(i + 1).trim();
    try {
      return decodeURIComponent(valor) || null;
    } catch {
      return valor || null;
    }
  }
  return null;
}

// ─── A ocasião do dia: estação ou data do escritório ────────────────────────

// As regras moram em `ocasioes.ts` (puro, sem banco), que a galeria da
// abertura empacota para o simulador por data.
import { mesDiaDoNascimento, type DatasDaPessoa, type OcasiaoDoDia } from "@/lib/home/ocasioes";
export {
  estacaoDoDia,
  IDS_DAS_OCASIOES,
  OCASIOES_PESSOAIS,
  ocasiaoDoDia,
  type DatasDaPessoa,
  type IdDaOcasiao,
  type OcasiaoDoDia,
} from "@/lib/home/ocasioes";

/** O que `datasDaPessoa` lê da conta e da ficha ligada a ela. */
export type CadastroDaPessoa = {
  birthdayMonthDay: string | null;
  linkedPerson: {
    isInternal: boolean;
    birthDate: Date | null;
    admissionDate: Date | null;
    dismissalDate: Date | null;
    employmentStatus: string;
  } | null;
};

/** Na casa: a admissão só conta para quem está no escritório agora. */
const VINCULO_ATIVO = new Set(["ATIVO", "AFASTADO", "EM_FERIAS"]);

/**
 * As datas das ocasiões pessoais, só do que já está no cadastro:
 * - aniversário: o informado em Sua conta e, sem ele, o nascimento da ficha
 *   de colaborador ligada à conta;
 * - aniversário de casa: a admissão da ficha ligada, só para funcionário do
 *   escritório (`isInternal`), com vínculo ativo e sem desligamento.
 */
export function datasDaPessoa(c: CadastroDaPessoa): DatasDaPessoa {
  const p = c.linkedPerson;
  const aniversario = (c.birthdayMonthDay && /^\d{2}-\d{2}$/.test(c.birthdayMonthDay) ? c.birthdayMonthDay : null) ?? mesDiaDoNascimento(p?.birthDate);
  const naCasa = p && p.isInternal && !p.dismissalDate && VINCULO_ATIVO.has(p.employmentStatus) && p.admissionDate;
  return { aniversario, admissao: naCasa ? p.admissionDate!.toISOString().slice(0, 10) : null };
}

/** O que a abertura mostra — vai para o cliente, então só dado simples. */
export type DadosDaAbertura = {
  /** A marca de hoje desta pessoa (o valor do cookie da abertura). */
  marca: string;
  /** Pelo cookie lido no servidor; o cliente confere de novo. */
  primeiroAcesso: boolean;
  /**
   * Acabou de entrar pelo login, a caminho do Início (`COOKIE_DA_ENTRADA_NO_INICIO`,
   * MEL-1188): fora do primeiro acesso, a mesma tela azul, sem a ilustração.
   */
  entrando: boolean;
  saudacao: string;
  primeiroNome: string;
  ocasiao: OcasiaoDoDia;
};

// ─── Dias úteis até o fechamento ────────────────────────────────────────────

export type Fechamento = {
  /** Dias úteis depois de hoje, até o último dia do mês (inclusive). */
  dias: number;
  /** Dezembro fecha o ano; os outros meses, o mês. */
  de: "mês" | "ano";
  /** Hoje é dia útil (para dizer "hoje é o último"). */
  hojeEhUtil: boolean;
};

/**
 * Quantos dias úteis faltam, depois de hoje, para o fim do mês — sem sábado,
 * domingo e os feriados do escritório. Em dezembro, o fechamento é o do ano.
 */
export function diasUteisAteOFechamento(hoje: string, feriados: Feriados): Fechamento {
  const [ano, mes] = hoje.split("-").map(Number);
  const ultimo = paraIso({ ano, mes, dia: diasNoMes(ano, mes) });
  let dias = 0;
  for (let d = somarDias(hoje, 1); d <= ultimo; d = somarDias(d, 1)) if (ehDiaUtil(d, feriados)) dias++;
  return { dias, de: mes === 12 ? "ano" : "mês", hojeEhUtil: ehDiaUtil(hoje, feriados) };
}

export function fraseDoFechamento({ dias, de, hojeEhUtil }: Fechamento): string {
  if (dias === 0) return hojeEhUtil ? `Hoje é o último dia útil para fechar o ${de}.` : `Não há mais dias úteis neste ${de}.`;
  return dias === 1 ? `Falta 1 dia útil para fechar o ${de}.` : `Faltam ${dias} dias úteis para fechar o ${de}.`;
}

// ─── A frase da agenda ──────────────────────────────────────────────────────

/** Como cada tipo de prazo se lê na frase ("14 vencimentos de guia"). */
const NA_FRASE: Record<TipoDePrazo, { um: string; varios: string }> = {
  tech: { um: "item do controle interno", varios: "itens do controle interno" },
  tarefa: { um: "atividade com prazo", varios: "atividades com prazo" },
  "conta-pagar": { um: "conta a pagar", varios: "contas a pagar" },
  "conta-receber": { um: "conta a receber", varios: "contas a receber" },
  pendencia: { um: "pendência com o cliente", varios: "pendências com o cliente" },
  processo: { um: "prazo de processo", varios: "prazos de processo" },
  exigencia: { um: "prazo de exigência", varios: "prazos de exigência" },
  taxa: { um: "taxa vencendo", varios: "taxas vencendo" },
  licenca: { um: "licença vencendo", varios: "licenças vencendo" },
  ferias: { um: "férias começando", varios: "férias começando" },
  exame: { um: "exame admissional", varios: "exames admissionais" },
  vaga: { um: "inscrição encerrando", varios: "inscrições encerrando" },
  certificado: { um: "certificado vencendo", varios: "certificados vencendo" },
  obrigacao: { um: "obrigação com data legal", varios: "obrigações com data legal" },
  guia: { um: "vencimento de guia", varios: "vencimentos de guia" },
  registro: { um: "registro na agenda", varios: "registros na agenda" },
};

export type ParteDaAgenda = { n: number; texto: string };

/** Até três tipos na frase; o resto vira "e mais N". */
const TIPOS_NA_FRASE = 3;

/**
 * O que a agenda tem hoje, do tipo com mais prazos para o com menos:
 * `partes` vão em negrito na frase; `outros` soma o que não coube.
 */
export function partesDaAgenda(prazos: readonly { tipo: TipoDePrazo; quantos: number }[]): { partes: ParteDaAgenda[]; outros: number } {
  const porTipo = new Map<TipoDePrazo, number>();
  for (const p of prazos) porTipo.set(p.tipo, (porTipo.get(p.tipo) ?? 0) + p.quantos);
  const ordem = [...porTipo.entries()].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const partes = ordem.slice(0, TIPOS_NA_FRASE).map(([tipo, n]) => ({ n, texto: `${n} ${n === 1 ? NA_FRASE[tipo].um : NA_FRASE[tipo].varios}` }));
  const outros = ordem.slice(TIPOS_NA_FRASE).reduce((s, [, n]) => s + n, 0);
  return { partes, outros };
}

// ─── A saudação e a data ────────────────────────────────────────────────────

/** A hora de Brasília, 0–23. */
export function horaDeBrasilia(agora: Date): number {
  const h = new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", hour: "numeric", hourCycle: "h23" }).format(agora);
  return Number(h) % 24;
}

export function saudacaoDaHora(hora: number): string {
  if (hora >= 5 && hora < 12) return "Bom dia";
  if (hora >= 12 && hora < 18) return "Boa tarde";
  return "Boa noite";
}

/** "dez" e "4" — a folhinha. */
export function partesDaFolhinha(hoje: string): { mes: string; dia: number; porExtenso: string } {
  const mes = Number(hoje.slice(5, 7));
  const dia = Number(hoje.slice(8, 10));
  return { mes: MESES[mes - 1]!.slice(0, 3), dia, porExtenso: `${dia} de ${MESES[mes - 1]}` };
}
