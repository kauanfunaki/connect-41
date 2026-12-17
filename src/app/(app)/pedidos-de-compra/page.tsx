import { ClipboardList } from "lucide-react";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { escolherEmpresaDaTela } from "@/lib/empresas/ultimaEmpresa";
import { empresasComContaOmie } from "@/lib/integracoes/omie/contas";
import { pedidosDeCompraDaEmpresa } from "@/lib/bpo/vendasEComprasServidor";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageContainer } from "@/components/shared/PageContainer";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { ListaDePedidos } from "@/components/bpo/ListaDePedidos";
import { Card } from "@/components/ui/Card";

export const dynamic = "force-dynamic";

const MODULO = "bpo_pedidos_compra";

/**
 * Pedidos de compra (06/12/2026, MEL-1150, seção 6 A do paralelo BPO × Omie):
 * os pedidos de compra em aberto no Omie da empresa (pendentes e faturados
 * pelo fornecedor), só para consulta, com o espelho que já existia para o
 * Previsto (FUN-1001). As Notas a receber (a conferência da FUN-1019) entram
 * neste grupo quando o fluxo do coordenador for decidido.
 */
export default async function PedidosDeCompraPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo(MODULO);
  const tenantId = ctx.tenantId!;
  const sp = await searchParams;
  const listaDaTela = empresasComContaOmie(tenantId).then((ids) => (ids.length > 0 ? empresasDoSeletor(tenantId, ids) : []));
  const { escolha, empresa, foco } = await escolherEmpresaDaTela(ctx, sp.empresa, listaDaTela, { comFoco: true });

  if (!empresa) {
    const nenhuma = (await listaDaTela).length === 0;
    return (
      <PageContainer>
        <PageHeader title="Pedidos de compra" />
        <FiltroDaEmpresa foco={foco} />
        {nenhuma ? (
          <Card>
            <EmptyState icon={<ClipboardList />} title="Nenhuma empresa com conta do Omie ligada" description="Os pedidos são lidos no Omie de cada empresa." />
          </Card>
        ) : (
          <EscolhaAEmpresa escolha={escolha} porQue="Os pedidos são de uma empresa por vez." />
        )}
      </PageContainer>
    );
  }

  const dados = await pedidosDeCompraDaEmpresa(tenantId, empresa.id);
  return (
    <PageContainer>
      <PageHeader title="Pedidos de compra" />
      <FiltroDaEmpresa foco={foco} />
      <ListaDePedidos
        {...dados}
        rotuloDaContraparte="Fornecedor"
        semLeitura="O Connect não tem pedido de compra em aberto desta empresa. Eles chegam com a leitura das contas do Omie; se ela já passou, é porque não há nenhum em aberto."
      />
    </PageContainer>
  );
}
