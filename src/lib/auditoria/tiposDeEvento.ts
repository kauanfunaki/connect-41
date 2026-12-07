// O tipo de evento da Auditoria em formato de log (06/12/2026, MEL-1112, escolha
// A da página "Auditoria como log"): o filtro que trocou o "Criou / Editou /
// Excluiu". Cada código de ação cai em um tipo só, pela ordem abaixo — o
// primeiro que bate vence: um "baixou o holerite" é Arquivos antes de ser DP.
//
// Puro, sem banco.

import { areaDaAcao, descricaoDaAcao } from "./acoes";

export type TipoDeEvento = "acesso" | "permissoes" | "arquivos" | "exportacoes" | "exclusoes" | "ia" | "api" | "configuracoes" | "cadastros";

export const TIPOS_DE_EVENTO: ReadonlyArray<{ chave: TipoDeEvento; rotulo: string }> = [
  { chave: "acesso", rotulo: "Acesso" },
  { chave: "permissoes", rotulo: "Permissões" },
  { chave: "arquivos", rotulo: "Arquivos" },
  { chave: "exportacoes", rotulo: "Exportações" },
  { chave: "exclusoes", rotulo: "Exclusões" },
  { chave: "ia", rotulo: "IA" },
  // As chamadas da API com a chave do escritório (07/12/2026, FUN-1161): vêm do log de chamadas, e não de um código de ação.
  { chave: "api", rotulo: "API" },
  { chave: "configuracoes", rotulo: "Configurações" },
  { chave: "cadastros", rotulo: "Cadastros" },
];

export const ROTULO_DO_TIPO_DE_EVENTO: Readonly<Record<TipoDeEvento, string>> = Object.fromEntries(
  TIPOS_DE_EVENTO.map((t) => [t.chave, t.rotulo])
) as Record<TipoDeEvento, string>;

export function ehTipoDeEvento(v: string | null | undefined): v is TipoDeEvento {
  return Boolean(v) && TIPOS_DE_EVENTO.some((t) => t.chave === v);
}

/** Quem pode o quê: papel, setores, acesso a escritório, acesso ao portal, tokens. */
const DE_PERMISSAO = [
  /^user\.(create|update|activate|deactivate|password_set)$/,
  /^sector\.(create|update)$/,
  /^sector\.quadros\./,
  /^portal\.user\./,
  /^auth\.escritorio\.(criado|acesso_)/,
  /^token_pessoal\./,
  /^chave_api\./,
  /^fieldPermission\./,
  /^vaga\.acesso_recrutadores$/,
  /^helpdesk\.(access|regra|sectors)$/,
  /^person\.link_user$/,
];

const DE_EXPORTACAO = [/\.exportacao\./, /\.exported$/, /\.exportacao\.gerada$/];

export function tipoDoEvento(codigo: string): TipoDeEvento {
  if (codigo.startsWith("auth.") && !/^auth\.escritorio\.(criado|acesso_)/.test(codigo)) return "acesso";
  if (codigo.includes(".download.")) return "arquivos";
  if (DE_EXPORTACAO.some((r) => r.test(codigo))) return "exportacoes";
  if (DE_PERMISSAO.some((r) => r.test(codigo))) return "permissoes";
  if (descricaoDaAcao(codigo).tipo === "excluiu") return "exclusoes";
  const area = areaDaAcao(codigo);
  if (area === "ia") return "ia";
  if (area === "configuracoes") return "configuracoes";
  return "cadastros";
}

/** Os códigos (de uma lista) de um tipo de evento — o filtro no banco. */
export function codigosDoTipoDeEvento(codigos: Iterable<string>, tipo: TipoDeEvento): string[] {
  return [...codigos].filter((c) => tipoDoEvento(c) === tipo);
}

/** As cores dos tipos, como dado (o ponto da coluna Tipo). Os setores já têm as deles nas áreas. */
export const COR_DO_TIPO_DE_EVENTO: Readonly<Record<TipoDeEvento, string>> = {
  acesso: "#0F766E",
  permissoes: "#7C5CBF",
  arquivos: "#2E6FB8",
  exportacoes: "#3E8F1F",
  exclusoes: "#C5374B",
  ia: "#9333EA",
  api: "#0369A1",
  configuracoes: "#586577",
  cadastros: "#94A3B8",
};
