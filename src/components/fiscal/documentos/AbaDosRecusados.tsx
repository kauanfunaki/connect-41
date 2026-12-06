import { FileX2, MapPin, ReceiptText } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { RecusasPorMunicipio, UltimasRecusas } from "@/components/fiscal/RecusasDeXml";
import { resumoDasRecusas, DIAS_DO_RESUMO } from "@/lib/fiscal/recusasServidor";

const INTEIRO = new Intl.NumberFormat("pt-BR");

/**
 * A aba Recusados de Documentos (06/12/2026, MEL-1132): o que era a tela XML
 * recusados (06/11/2026), o passo 1 da NFS-e fora do ABRASF e do padrão
 * nacional. Quantos arquivos o leitor recusou e de quais municípios, do
 * escritório inteiro (não é da empresa da tela).
 */
export async function AbaDosRecusados({ tenantId }: { tenantId: string }) {
  const resumo = await resumoDasRecusas(tenantId);

  if (resumo.arquivos === 0) {
    return (
      <Card>
        <EmptyState
          icon={<FileX2 />}
          title={`Nenhum XML recusado nos últimos ${DIAS_DO_RESUMO} dias`}
          description="Quando o envio de documentos ou a importação do SPED recusar um arquivo, ele aparece aqui, com o motivo e o município."
        />
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <FaixaDeTotais
        itens={[
          { rotulo: "Arquivos recusados", valor: INTEIRO.format(resumo.arquivos), icone: <FileX2 />, detalhe: `últimos ${DIAS_DO_RESUMO} dias` },
          { rotulo: "Prováveis NFS-e", valor: INTEIRO.format(resumo.nfse), icone: <ReceiptText />, detalhe: "fora do ABRASF e do nacional" },
          { rotulo: "Municípios", valor: INTEIRO.format(resumo.municipios), icone: <MapPin />, detalhe: "com NFS-e recusada" },
        ]}
      />

      <section aria-labelledby="por-municipio">
        <h2 id="por-municipio" className="text-section font-semibold text-fg mb-2">NFS-e por município</h2>
        <CascoDaTabela contagem={contarItens(resumo.porMunicipio.length, "município", "municípios")}>
          {resumo.porMunicipio.length === 0 ? (
            <EmptyState
              icon={<MapPin />}
              title="Nenhuma NFS-e entre os recusados"
              description="Os arquivos recusados no período são de outros tipos."
            />
          ) : (
            <RecusasPorMunicipio linhas={resumo.porMunicipio} />
          )}
        </CascoDaTabela>
      </section>

      <section aria-labelledby="ultimas">
        <h2 id="ultimas" className="text-section font-semibold text-fg mb-2">Últimas recusas</h2>
        <CascoDaTabela contagem={contarItens(resumo.ultimas.length, "arquivo", "arquivos")}>
          <UltimasRecusas linhas={resumo.ultimas} />
        </CascoDaTabela>
      </section>
    </div>
  );
}
