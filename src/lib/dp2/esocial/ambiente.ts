// O ambiente do eSocial por empresa (15/12/2026, FUN-1353, decisão do Victor):
// "1" = produção (declaração oficial), "2" = produção restrita (testes, não
// vale como entrega). Até 14/12 todo envio ia para a restrita (FUN-668).
//
// Regras:
// - Nulo = ainda não escolhido. O primeiro envio pede a escolha, e a produção
//   pede confirmação. Os eventos gerados antes da escolha saem com tpAmb 2.
// - Trocar o ambiente acerta o tpAmb dos eventos ainda não enviados (Pendência
//   e Pronto) e guarda como "Teste" os já enviados no outro ambiente: o que foi
//   aceito na restrita não existe na produção, e a fila recomeça limpa.
// - Não troca com lote esperando retorno (o protocolo é de um ambiente só).
// - Da produção não volta para a restrita depois de enviar algo em produção:
//   esconderia declarações oficiais da fila.
//
// As funções puras ficam aqui; a gravação, em ambienteServidor.ts.

export type AmbienteDoEsocial = "1" | "2";

export const NOME_DO_AMBIENTE: Record<AmbienteDoEsocial, string> = { "1": "produção", "2": "produção restrita" };

/** A situação dos eventos guardados de outro ambiente (cabe no VarChar(10) da fila). */
export const SITUACAO_DE_TESTE = "TESTE";

/** O que a empresa tem gravado; nulo ou lixo = não escolhido. */
export const lerAmbiente = (v: string | null | undefined): AmbienteDoEsocial | null => (v === "1" || v === "2" ? v : null);

/** O ambiente com que os eventos saem: o escolhido, ou a restrita enquanto não há escolha. */
export const ambienteDeGeracao = (v: string | null | undefined): AmbienteDoEsocial => lerAmbiente(v) ?? "2";

/** Troca o tpAmb de todo ideEvento do XML (o Id do evento não depende dele). */
export const comAmbiente = (xml: string, ambiente: AmbienteDoEsocial) => xml.replace(/<tpAmb>\s*[^<]*\s*<\/tpAmb>/g, `<tpAmb>${ambiente}</tpAmb>`);

/** O tpAmb do evento, ou nulo se não houver (ou houver mais de um diferente). */
export function ambienteDoXml(xml: string): AmbienteDoEsocial | null {
  const achados = new Set([...xml.matchAll(/<tpAmb>\s*([^<]*?)\s*<\/tpAmb>/g)].map((m) => m[1]));
  if (achados.size !== 1) return null;
  return lerAmbiente([...achados][0]);
}

type EventoParaTroca = { situacao: string; xml: string };

/** Pode trocar? O motivo da recusa, ou nulo. */
export function motivoParaNaoTrocar(atual: AmbienteDoEsocial | null, novo: AmbienteDoEsocial, eventos: readonly EventoParaTroca[]): string | null {
  if (eventos.some((e) => e.situacao === "ENVIADO")) {
    return "Há lote esperando o retorno do eSocial. Consulte o retorno antes de trocar o ambiente.";
  }
  if (atual === "1" && novo === "2" && eventos.some((e) => !ABERTAS.has(e.situacao) && e.situacao !== SITUACAO_DE_TESTE && ambienteDoXml(e.xml) === "1")) {
    return "A empresa já enviou eventos em produção. Voltar para a produção restrita esconderia declarações oficiais da fila.";
  }
  return null;
}

const ABERTAS = new Set(["PENDENCIA", "PRONTO"]);

/** O que muda em cada evento na troca: o XML novo dos abertos e os enviados no outro ambiente que viram "Teste". */
export function planoDaTroca(novo: AmbienteDoEsocial, eventos: readonly (EventoParaTroca & { id: string })[]) {
  const acertar: { id: string; xml: string }[] = [];
  const guardar: { id: string; situacao: string }[] = [];
  for (const e of eventos) {
    if (ABERTAS.has(e.situacao)) {
      if (ambienteDoXml(e.xml) !== novo) acertar.push({ id: e.id, xml: comAmbiente(e.xml, novo) });
    } else if (e.situacao !== SITUACAO_DE_TESTE && ambienteDoXml(e.xml) !== novo) {
      guardar.push({ id: e.id, situacao: e.situacao });
    }
  }
  return { acertar, guardar };
}
