// A saída do sócio, do autônomo e do estagiário (15/12/2026, BUG-1364).
//
// Eles não têm rescisão: o fim é o S-2399. Até aqui o evento só ia para a fila,
// e ninguém gravava a data de saída na ficha, que é o que tira a pessoa da
// folha. Regras:
// - A saída entra quando o S-2399 é ACEITO, com a data do término que está no
//   evento. Pronto, enviado ou rejeitado não mexem na ficha.
// - Aceito na produção restrita não vale como entrega (ambiente.ts): não grava.
// - O que já está na ficha não é trocado: outra data de desligamento, pessoa que
//   mudou de empresa, contrato que virou de empregado ou admissão depois do
//   término ficam como estão, e a tela diz por quê.
// - O S-3000 aceito sobre o S-2399 desfaz a saída, só se a data da ficha ainda é
//   a do evento (a mesma regra de excluir a rescisão).
//
// Puro, sem banco; a gravação está em saidaSemVinculoServidor.ts.

import { semVinculo } from "../categorias";
import { ambienteDoXml } from "./ambiente";

/** A data do término do S-2399 ("AAAA-MM-DD"), ou nula se o XML não é de um. */
export function terminoDoXml(xml: string): string | null {
  return /<infoTSVTermino>\s*<dtTerm>(\d{4}-\d{2}-\d{2})<\/dtTerm>/.exec(xml)?.[1] ?? null;
}

export type PessoaDaSaida = {
  nome: string;
  companyId: string | null;
  admissao: string | null;
  desligamento: string | null;
  categoria: string | null;
};

export type DecisaoDaSaida = { gravar: true; data: string } | { gravar: false; motivo: string };

const br = (iso: string) => iso.split("-").reverse().join("/");

/** O S-2399 aceito grava a saída na ficha? O motivo, se não. */
export function decidirSaida(evento: { xml: string; companyId: string }, p: PessoaDaSaida): DecisaoDaSaida {
  const nao = (motivo: string): DecisaoDaSaida => ({ gravar: false, motivo });
  const data = terminoDoXml(evento.xml);
  if (!data) return nao("o evento não traz a data do término");
  if (ambienteDoXml(evento.xml) !== "1") return nao("o evento foi aceito na produção restrita, que é de teste");
  if (p.companyId !== evento.companyId) return nao(`${p.nome} já está em outra empresa`);
  if (!p.categoria || !semVinculo(p.categoria)) return nao(`o contrato de ${p.nome} hoje é de empregado, e a saída dele é pela rescisão`);
  if (p.desligamento === data) return nao(`a ficha já tem a saída em ${br(data)}`);
  if (p.desligamento) return nao(`a ficha já tem outra saída, em ${br(p.desligamento)}`);
  if (p.admissao && data < p.admissao) return nao(`o término (${br(data)}) vem antes da admissão da ficha`);
  return { gravar: true, data };
}

export type SaidaPeloEsocial = {
  personId: string;
  nome: string;
  efeito: "GRAVADA" | "DESFEITA" | "NAO_GRAVADA" | "REINTEGRADA" | "REINTEGRACAO_DESFEITA" | "REINTEGRACAO_NAO_GRAVADA";
  /** A data gravada ou desfeita; na reintegração, o início dos efeitos (ou o desligamento que voltou). */
  data: string | null;
  motivo: string | null;
  /** As folhas fechadas a partir do mês do término ("11/2026"), que não mudam sozinhas. */
  fechadas: string[];
};

/** A frase do aviso na tela sobre o que aconteceu com a ficha. */
export function textoDaSaida(s: SaidaPeloEsocial): string {
  if (s.efeito === "NAO_GRAVADA") return `A saída de ${s.nome} não foi gravada na ficha: ${s.motivo}.`;
  if (s.efeito === "REINTEGRACAO_NAO_GRAVADA") return `A ficha de ${s.nome} não mudou com a reintegração: ${s.motivo}.`;
  const fechadas = s.fechadas.length ? ` A folha fechada de ${s.fechadas.join(", ")} não mudou: reabra se precisar refazer.` : "";
  if (s.efeito === "REINTEGRADA") return `${s.nome} voltou à folha a partir de ${br(s.data!)}, e o desligamento saiu da ficha. Acerte por fora o que a rescisão já pagou (férias, 13º, aviso e multa).${fechadas}`;
  if (s.efeito === "REINTEGRACAO_DESFEITA") return `A reintegração de ${s.nome} foi desfeita: o desligamento em ${br(s.data!)} voltou à ficha.${fechadas}`;
  return s.efeito === "GRAVADA"
    ? `Saída de ${s.nome} em ${br(s.data!)} gravada na ficha: deixa a folha depois dessa data.${fechadas}`
    : `A saída de ${s.nome} em ${br(s.data!)} foi desfeita na ficha: volta à folha.${fechadas}`;
}
