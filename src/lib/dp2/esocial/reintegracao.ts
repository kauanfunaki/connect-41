// A volta de quem foi desligado, pelo S-2298 aceito (17/12/2026, BUG-1402).
//
// Até aqui o evento só ia para a fila, e a tela mandava tirar o desligamento da
// ficha — que não deixa. Regras, as mesmas da saída pelo S-2399
// (saidaSemVinculo.ts):
// - Só o evento ACEITO na produção mexe na ficha.
// - O desligamento sai da ficha, e a rescisão fica guardada como reintegrada: a
//   pessoa não recebe na folha entre o desligamento e o início dos efeitos
//   financeiros (dtEfeito), e pode ter outra rescisão depois.
// - O S-3000 aceito sobre o S-2298 devolve o desligamento.
//
// Puro, sem banco; a gravação está em saidaSemVinculoServidor.ts.

import { ambienteDoXml } from "./ambiente";
import type { PessoaDaSaida } from "./saidaSemVinculo";

const br = (iso: string) => iso.split("-").reverse().join("/");
const tag = (xml: string, nome: string) => new RegExp(`<${nome}>(\\d{4}-\\d{2}-\\d{2})</${nome}>`).exec(xml)?.[1] ?? null;

/** O dia em que voltou a trabalhar e o início dos efeitos financeiros, do S-2298. */
export function retornoDoXml(xml: string): { em: string; desde: string } | null {
  if (!xml.includes("<infoReintegr>")) return null;
  const em = tag(xml, "dtEfetRetorno");
  return em ? { em, desde: tag(xml, "dtEfeito") ?? em } : null;
}

/** A data do desligamento do S-2299. */
export const desligamentoDoXml = (xml: string) => tag(xml, "dtDeslig");

export type DecisaoDaReintegracao = { gravar: true; em: string; desde: string; desligamento: string } | { gravar: false; motivo: string };

/** O S-2298 aceito devolve a pessoa à folha? O motivo, se não. */
export function decidirReintegracao(evento: { xml: string; companyId: string }, p: PessoaDaSaida): DecisaoDaReintegracao {
  const nao = (motivo: string): DecisaoDaReintegracao => ({ gravar: false, motivo });
  const r = retornoDoXml(evento.xml);
  if (!r) return nao("o evento não traz a data do retorno");
  if (ambienteDoXml(evento.xml) !== "1") return nao("o evento foi aceito na produção restrita, que é de teste");
  if (p.companyId !== evento.companyId) return nao(`${p.nome} já está em outra empresa`);
  if (!p.desligamento) return nao("a ficha já está sem desligamento");
  if (r.desde <= p.desligamento) return nao(`os efeitos (${br(r.desde)}) começam antes do desligamento da ficha (${br(p.desligamento)})`);
  return { gravar: true, ...r, desligamento: p.desligamento };
}

export type TrechoFora = { personId: string; /** "AAAA-MM-DD". */ desligamento: string; desde: string };

/**
 * A pessoa reintegrada na folha mensal de um mês: fora dele (o mês inteiro caiu
 * entre o desligamento e o início dos efeitos), até o desligamento, a partir
 * dos efeitos, ou nulo quando a reintegração não muda nada no mês.
 */
export function reintegradoNoMes(t: TrechoFora, ano: number, mes: number): { fora: true } | { fora: false; admissao: string | null; desligamento: string | null } | null {
  const inicio = `${ano}-${String(mes).padStart(2, "0")}-01`;
  const fim = new Date(Date.UTC(ano, mes, 0)).toISOString().slice(0, 10);
  if (t.desligamento > fim || t.desde <= inicio) return null;
  if (t.desde <= fim) return { fora: false, admissao: t.desde, desligamento: null };
  return t.desligamento < inicio ? { fora: true } : { fora: false, admissao: null, desligamento: t.desligamento };
}
