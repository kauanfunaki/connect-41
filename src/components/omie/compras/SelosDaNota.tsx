import { ROTULO_DA_SITUACAO_DO_RECEBIMENTO, rotuloDaEtapa, type AvisoDeDobro, type SituacaoDoRecebimento } from "@/lib/integracoes/omie/recebimentos";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";

const TOM_DA_SITUACAO: Record<Exclude<SituacaoDoRecebimento, "a-conferir">, TomDoSelo> = {
  concluido: "sucesso",
  devolvido: "atencao",
  cancelado: "neutro",
};

/**
 * Onde a nota está (08/12/2026, módulo 5 do plano do BPO), como as colunas do
 * Recebimento de NF-e do Omie: a nota a conferir mostra a etapa (a coluna em
 * que está, na cor da marca); a que saiu da fila mostra a situação — concluída
 * em verde, devolvida em âmbar, cancelada em cinza. A conta em dobro ganha um
 * segundo selo, vermelho (ou âmbar, na concluída), com o motivo na dica.
 */
export function SelosDaNota({ situacao, etapa, aviso }: { situacao: SituacaoDoRecebimento; etapa: string | null; aviso: AvisoDeDobro | null }) {
  return (
    <span className="inline-flex flex-wrap items-center justify-center gap-1.5">
      {situacao === "a-conferir" ? (
        <Selo tom="marca" dica="A conferir no Omie">
          {rotuloDaEtapa(etapa)}
        </Selo>
      ) : (
        <Selo tom={TOM_DA_SITUACAO[situacao]} dica={etapa ? `${rotuloDaEtapa(etapa)} no Omie` : undefined}>
          {ROTULO_DA_SITUACAO_DO_RECEBIMENTO[situacao]}
        </Selo>
      )}
      {aviso && (
        <Selo tom={aviso.tom} dica={aviso.texto}>
          Conta em dobro
        </Selo>
      )}
    </span>
  );
}
