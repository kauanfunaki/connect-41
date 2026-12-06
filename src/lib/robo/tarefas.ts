// A fila do robô do Societário (30/10/2026) — a regra, sem banco.
//
// O robô roda na máquina do TI, atrás do firewall do escritório, como uma
// automação do Ops Center: a mesma chave, o mesmo sinal de vida e os mesmos
// avisos de erro da pasta de rede. Por isso é **ele que busca** a tarefa aqui —
// o Connect não alcança a máquina. Executa no portal do órgão, com o
// certificado lido do cofre na hora, e devolve só o resultado: o certificado e a
// senha nunca chegam ao Connect.
//
// ─── Os estados ─────────────────────────────────────────────────────────────
//
//   PENDENTE → EM_EXECUCAO → CONCLUIDA
//                          ↘ PRECISA_DE_GENTE   (o portal mostrou o que o robô
//                          ↘ PENDENTE de novo    não decide, ou falhou demais)
//   PENDENTE → CANCELADA                         (alguém tirou da fila)
//
// Tarefa que a máquina pegou e não devolveu em 15 minutos (a máquina caiu, o
// navegador travou) volta para a fila — mas só quando o tipo é **repetível**.
// Tipo que submete alguma coisa ao órgão nunca volta sozinho: repetir é como se
// abrem dois processos no órgão (ver `societario/executor.ts`). Hoje só existe
// tipo repetível.
//
// ─── A geração do SPED (06/11/2026) ─────────────────────────────────────────
//
// O motor do SPED roda por fora, sem o app do EasyPanel: o agente dele é mais
// uma automação do Ops Center e busca `gerar_sped` nesta mesma fila. A área do
// tipo separa as telas (o robô do Societário não mostra o SPED), e o prazo é
// por tipo porque uma geração passa dos 15 minutos de uma impressão.

import { z } from "zod";

export const STATUS_DA_TAREFA = ["PENDENTE", "EM_EXECUCAO", "CONCLUIDA", "PRECISA_DE_GENTE", "CANCELADA"] as const;
export type StatusDaTarefa = (typeof STATUS_DA_TAREFA)[number];

export const ROTULO_DO_STATUS: Record<StatusDaTarefa, string> = {
  PENDENTE: "Na fila",
  EM_EXECUCAO: "Executando",
  CONCLUIDA: "Feita",
  PRECISA_DE_GENTE: "Precisa de alguém",
  CANCELADA: "Cancelada",
};

export type AreaDaTarefa = "societario" | "fiscal";

type DefinicaoDoTipo = {
  rotulo: string;
  /** A tela que mostra a tarefa: a do robô do Societário ou a do SPED. */
  area: AreaDaTarefa;
  /** Pode rodar de novo sem efeito no órgão (só lê ou só imprime). */
  repetivel: boolean;
  /** Quantas vezes a máquina tenta antes de chamar alguém. */
  tentativas: number;
  /** Pega e não devolvida depois disto, a tarefa é dada como perdida. */
  prazoMs: number;
};

/** Tarefa pega e não devolvida depois disto é dada como perdida — o prazo padrão, e o menor. */
export const PRAZO_DA_EXECUCAO_MS = 15 * 60 * 1000;

/**
 * O que o robô sabe fazer. Tipo novo entra aqui e no programa da máquina
 * (`scripts/robo-societario.mjs`), com o mesmo nome.
 *
 * O acompanhamento dos protocolos do SIMA (03/11/2026) também nasce sozinho,
 * uma rodada a cada poucas horas (ver `robo/sima.ts`).
 *
 * A vigilância da IE (30/10/2026) não é pedida por ninguém: nasce quando a
 * máquina pede trabalho com `vigiar_ie` nas capacidades (ver
 * `robo/inscricaoEstadual.ts`).
 *
 * `gerar_sped` (06/11/2026) é do agente do motor do SPED, não do robô do
 * Societário: gerar de novo não tem efeito fora do Connect, e a geração de um
 * mês grande leva bem mais que uma impressão (ver
 * `fiscal/sped/local/geracaoPeloAgente.ts`).
 */
export const TIPOS_DE_TAREFA = {
  // 25 min (06/11/2026): cabe a espera de 10 min por alguém no captcha
  // (`robo/assistencia.ts`) e o resto da impressão, sem a tarefa voltar à fila no meio.
  imprimir_alvara: { rotulo: "Imprimir o alvará de Curitiba", area: "societario", repetivel: true, tentativas: 3, prazoMs: 25 * 60 * 1000 },
  vigiar_ie: { rotulo: "Ler a situação da inscrição estadual", area: "societario", repetivel: true, tentativas: 3, prazoMs: PRAZO_DA_EXECUCAO_MS },
  observar_sima: { rotulo: "Acompanhar os protocolos do SIMA", area: "societario", repetivel: true, tentativas: 3, prazoMs: PRAZO_DA_EXECUCAO_MS },
  gerar_sped: { rotulo: "Gerar o arquivo SPED", area: "fiscal", repetivel: true, tentativas: 2, prazoMs: 60 * 60 * 1000 },
} as const satisfies Record<string, DefinicaoDoTipo>;

export type TipoDeTarefa = keyof typeof TIPOS_DE_TAREFA;

export function ehTipoDeTarefa(valor: string): valor is TipoDeTarefa {
  return Object.prototype.hasOwnProperty.call(TIPOS_DE_TAREFA, valor);
}

/** Os tipos de uma área: cada tela lista só os seus. */
export function tiposDaArea(area: AreaDaTarefa): TipoDeTarefa[] {
  return (Object.keys(TIPOS_DE_TAREFA) as TipoDeTarefa[]).filter((t) => TIPOS_DE_TAREFA[t].area === area);
}

/** O rótulo no meio de uma frase: só a primeira letra em minúscula ("gerar o arquivo SPED"). */
export function rotuloNaFrase(tipo: TipoDeTarefa): string {
  const r = TIPOS_DE_TAREFA[tipo].rotulo;
  return r.charAt(0).toLowerCase() + r.slice(1);
}

export function execucaoPerdida(pegaEm: Date | null, agora: Date, tipo?: TipoDeTarefa): boolean {
  const prazo = tipo ? TIPOS_DE_TAREFA[tipo].prazoMs : PRAZO_DA_EXECUCAO_MS;
  return pegaEm !== null && agora.getTime() - pegaEm.getTime() > prazo;
}

/**
 * A máquina está respondendo? (04/11/2026) Ela pede trabalho a cada 30 s, e
 * cada pedido é o sinal de vida; no meio de uma tarefa ela fica até 10 minutos
 * sem pedir. Passou do prazo de uma execução sem sinal, está desligada, sem
 * internet ou com a janela do robô fechada — e nada é lido até voltar.
 */
export function maquinaSemSinal(ultimoSinal: Date | null, agora: Date): boolean {
  return ultimoSinal === null || agora.getTime() - ultimoSinal.getTime() > PRAZO_DA_EXECUCAO_MS;
}

/**
 * A chave da tarefa aberta: uma por coisa (a licença), por tipo e escritório.
 * Fica nula quando a tarefa termina, e o índice único do banco recusa a
 * segunda aberta.
 */
export function chaveAberta(tenantId: string, tipo: TipoDeTarefa, referencia: string): string {
  return `${tenantId}:${tipo}:${referencia}`;
}

/**
 * Para onde vai a tarefa que falhou: de volta à fila ou para uma pessoa.
 *
 * - o órgão recusou (não é queda de rede nem tela que demorou): pessoa;
 * - tipo que não é repetível: pessoa, sempre;
 * - acabaram as tentativas: pessoa;
 * - senão, fila de novo.
 */
export function destinoDaFalha(p: { tipo: TipoDeTarefa; tentativas: number; recuperavel: boolean }): "PENDENTE" | "PRECISA_DE_GENTE" {
  const def: DefinicaoDoTipo = TIPOS_DE_TAREFA[p.tipo];
  if (!p.recuperavel || !def.repetivel) return "PRECISA_DE_GENTE";
  return p.tentativas >= def.tentativas ? "PRECISA_DE_GENTE" : "PENDENTE";
}

/**
 * O motivo como a tela do robô mostra (03/11/2026). A máquina de antes mandava
 * o erro do navegador cru — "O robô falhou no site: locator.innerText: Target
 * page, context or browser has been closed" —, que fica guardado assim na
 * tarefa; aqui ele vira a frase que a máquina nova já manda pronta
 * (`motivoDaFalha` em scripts/robo-societario.mjs).
 */
export function motivoParaPessoa(motivo: string | null): string | null {
  if (!motivo) return null;
  const cru = /^O robô falhou no site: ([\s\S]*)$/.exec(motivo);
  if (!cru) return motivo;
  const m = cru[1]!;
  if (/has been closed|browser.*closed|Target closed/i.test(m)) return "A janela do navegador fechou antes de o robô terminar. Ele tenta de novo na próxima volta.";
  if (/passou de \d+ minutos|Timeout|timed out/i.test(m)) return "O site da prefeitura demorou demais para responder. O robô tenta de novo na próxima volta.";
  if (/net::|ENOTFOUND|ECONNRE|ERR_/i.test(m)) return "O site da prefeitura não abriu: fora do ar ou sem internet na máquina. O robô tenta de novo na próxima volta.";
  return "O robô não conseguiu terminar no site da prefeitura. Ele tenta de novo na próxima volta; o detalhe está no registro da máquina.";
}

/**
 * Onde se resolve a tarefa que parou para alguém (05/12/2026, MEL-1127): a
 * linha "Precisa de alguém" não dizia aonde ir. O alvará se resolve na licença
 * (Licenças, já buscando a empresa); a inscrição estadual, na ficha da empresa;
 * os protocolos do SIMA, nos Órgãos. Motivo que fala do certificado leva aos
 * Certificados digitais, em qualquer tipo.
 */
export function ondeResolver(t: { tipo: string; companyId: string | null; empresa: string | null; motivo: string | null }): { rotulo: string; href: string } | null {
  if (t.motivo && /certificado/i.test(t.motivo)) return { rotulo: "Ver os certificados", href: "/certificados" };
  switch (t.tipo) {
    case "imprimir_alvara":
      return { rotulo: "Ver a licença", href: t.empresa ? `/licencas?${new URLSearchParams({ busca: t.empresa })}` : "/licencas" };
    case "vigiar_ie":
      return t.companyId ? { rotulo: "Ver a ficha da empresa", href: `/empresas/${t.companyId}` } : null;
    case "observar_sima":
      return { rotulo: "Ver os protocolos", href: "/processos/orgaos" };
    default:
      return null;
  }
}

/** O que a máquina manda ao pedir trabalho: os tipos que ela sabe executar. */
export const pedidoDeTrabalhoSchema = z.object({
  capacidades: z.array(z.string().max(40)).max(20),
  /** A versão do programa da máquina, para o painel. */
  versao: z.string().max(40).optional(),
});

export function capacidadesConhecidas(capacidades: readonly string[]): TipoDeTarefa[] {
  return [...new Set(capacidades.filter(ehTipoDeTarefa))];
}

/**
 * O que a máquina devolve. `recuperavel` separa "o site caiu, tente de novo"
 * de "o órgão mostrou algo que precisa de gente" — o mesmo corte do executor.
 */
/**
 * O certificado que a máquina usou na tarefa (05/11/2026): só o CNPJ/CPF dele,
 * para a tela Certificados saber onde cada um é usado — nunca o arquivo nem a
 * senha. Opcional: a máquina antiga não manda e segue igual. Mal formado, é
 * descartado em vez de recusar a devolução inteira.
 */
const certificadoUsadoSchema = z
  .object({ documento: z.string().trim().min(11).max(20) })
  .optional()
  .catch(undefined);

export const devolucaoSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), resultado: z.record(z.string(), z.unknown()), certificado: certificadoUsadoSchema }),
  z.object({ ok: z.literal(false), motivo: z.string().trim().min(1).max(500), recuperavel: z.boolean(), certificado: certificadoUsadoSchema }),
]);

export type Devolucao = z.infer<typeof devolucaoSchema>;
