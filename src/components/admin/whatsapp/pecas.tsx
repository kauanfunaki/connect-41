// As peças da tela de WhatsApp (02/12/2026, FUN-966) que a lista e a página do
// número dividem: o provedor e a situação de um número.

import { Badge } from "@/components/ui/Badge";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";
import type { ProvedorDoNumero } from "@/lib/whatsapp/custos";
import type { SaudeDaConexao } from "@/lib/whatsapp/saude";

/** O provedor é categoria (Badge): a Meta é a oficial; a Evolution, a de testes e transição. */
export function ProvedorDoNumeroBadge({ provedor, comNota = false }: { provedor: ProvedorDoNumero; comNota?: boolean }) {
  if (provedor === "meta") return <Badge variant="info">Meta oficial</Badge>;
  return (
    <span className="inline-flex flex-col items-center gap-0.5">
      <Badge variant="warning">Evolution</Badge>
      {comNota && <span className="text-fs-1 text-fg-muted">não oficial — testes/transição</span>}
    </span>
  );
}

const TOM_DO_NIVEL: Record<SaudeDaConexao["nivel"], TomDoSelo> = { ok: "sucesso", atencao: "atencao", problema: "perigo" };

/** A situação do número, num selo: sem conexão, desligado, falta configurar, ou a saúde. */
export function situacaoDoNumero(n: {
  conectada: boolean;
  ligada: boolean;
  faltando: string[];
  saude: SaudeDaConexao | null;
}): { tom: TomDoSelo; rotulo: string } {
  if (!n.conectada) return { tom: "neutro", rotulo: "Não conectado" };
  if (!n.ligada) return { tom: "neutro", rotulo: "Desligado" };
  if (n.faltando.length > 0) return { tom: "atencao", rotulo: "Falta configurar" };
  if (!n.saude) return { tom: "sucesso", rotulo: "Ligado" };
  return { tom: TOM_DO_NIVEL[n.saude.nivel], rotulo: n.saude.titulo };
}

export function SituacaoDoNumero(props: Parameters<typeof situacaoDoNumero>[0]) {
  const s = situacaoDoNumero(props);
  return <Selo tom={s.tom}>{s.rotulo}</Selo>;
}
