import { Plus } from "lucide-react";
import { PageContainer } from "@/components/shared/PageContainer";
import { Button } from "@/components/ui/Button";
import { CabecalhoDaControladoria } from "@/components/controladoria/CabecalhoDaControladoria";
import { ModelosDeTransferencia, type ModeloNaTela } from "@/components/controladoria/ModelosDeTransferencia";
import { abrirControladoria } from "@/lib/controladoria/acesso";
import { setoresDoModelo, type HandoffTemplate } from "@/lib/handoffTemplates";
import { getSectorMaps } from "@/lib/sectors";
import { modelosDoEscritorio, podeAdministrarModelos, usosDosModelos } from "@/lib/transferencias/modelosServidor";

export const dynamic = "force-dynamic";

/**
 * Os modelos de transferência (17/12/2026, FUN-1439): a Controladoria e o
 * administrador criam, editam e excluem. Quem só enxerga o painel confere.
 */
export default async function ModelosPage({ searchParams }: { searchParams: Promise<{ modelo?: string }> }) {
  const { ctx, tenantId, poderes } = await abrirControladoria();
  const [{ ativos, excluidos }, usos, { options }, podeAdministrar, { modelo }] = await Promise.all([
    modelosDoEscritorio(tenantId),
    usosDosModelos(tenantId),
    getSectorMaps(tenantId),
    podeAdministrarModelos(ctx),
    searchParams,
  ]);
  const naTela = (m: HandoffTemplate): ModeloNaTela => ({ ...m, setores: setoresDoModelo(m, options), usos: usos[m.key] ?? 0 });
  const porNome = (a: ModeloNaTela, b: ModeloNaTela) => a.label.localeCompare(b.label, "pt-BR");
  return (
    <PageContainer>
      <CabecalhoDaControladoria
        ativa="modelos"
        verHonorarios={poderes.verHonorarios}
        acao={
          podeAdministrar ? (
            <Button href="/controladoria/modelos?modelo=novo" scroll={false}>
              <Plus size={14} aria-hidden /> Novo modelo
            </Button>
          ) : undefined
        }
      />
      <ModelosDeTransferencia
        modelos={ativos.map(naTela).sort(porNome)}
        excluidos={excluidos.map(naTela).sort(porNome)}
        setores={options}
        podeAdministrar={podeAdministrar}
        aberto={podeAdministrar ? (modelo ?? null) : null}
      />
    </PageContainer>
  );
}
