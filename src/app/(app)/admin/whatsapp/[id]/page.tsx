import { notFound } from "next/navigation";
import { getAuthContext, isFullWrite } from "@/lib/auth/context";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { BackButton } from "@/components/shared/BackButton";
import { COLUNA_PELO_CONTEUDO, TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Aviso } from "@/components/ui/Aviso";
import { ConfiguracaoDaIntegracao } from "@/components/admin/ConfiguracaoDaIntegracao";
import { ProvedorDoNumeroBadge, SituacaoDoNumero, situacaoDoNumero } from "@/components/admin/whatsapp/pecas";
import { formatarNumero, formatarReaisDeCentavos } from "@/lib/format";
import { integracaoDaConexao, integracaoDoCodigo } from "@/lib/integracoes/data";
import { listarPrecos, painelDoWhatsapp } from "@/lib/whatsapp/custos-dados";
import { CATEGORIAS, USOS, codigoDoWhatsapp, formatarPreco, tabelaVigente } from "@/lib/whatsapp/custos";

/**
 * A página de um número de WhatsApp (02/12/2026, FUN-966): a configuração da
 * conexão, larga, no lugar do painel de 512 px de Integrações — o formulário,
 * o endereço do webhook e o "Apontar avisos" da Evolution, com o mesmo salvar
 * de antes (`salvarConexao`) — e, ao lado, o uso no mês e o preço por mensagem.
 *
 * O `id` é o da conexão; um código de WhatsApp no lugar dele é o "Conectar" de
 * um provedor ainda sem conexão.
 */
export default async function NumeroDoWhatsappPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !isFullWrite(ctx.role)) notFound();
  const { id } = await params;
  const agora = new Date();

  const integracao = codigoDoWhatsapp(id) ? await integracaoDoCodigo(ctx.tenantId, id, agora) : await integracaoDaConexao(ctx.tenantId, id, agora);
  const cod = integracao ? codigoDoWhatsapp(integracao.code) : null;
  if (!integracao || !cod) notFound();

  const painel = integracao.id ? await painelDoWhatsapp(ctx.tenantId, agora, integracao.id) : null;
  const numero = painel?.numeros[0] ?? null;
  // A tabela é do escritório: vale também para o número que ainda vai ser conectado.
  const precos = painel ? painel.precos : await listarPrecos(ctx.tenantId);
  const vigente = precos ? tabelaVigente(precos, agora) : null;
  const uso = USOS.find((u) => u.chave === cod.uso)!;
  const situacao = {
    conectada: integracao.conectada,
    ligada: integracao.enabled,
    faltando: integracao.faltando,
    saude: numero?.saude ?? null,
  };
  const nivel = situacaoDoNumero(situacao).tom;
  const motivos = integracao.enabled && numero?.saude && numero.saude.nivel !== "ok" ? numero.saude.motivos : [];

  return (
    <PageContainer>
      <BackButton href={cod.uso === "recrutamento" ? "/admin/whatsapp?aba=recrutamento" : "/admin/whatsapp"} rotulo="WhatsApp" className="mb-4" />
      <PageHeader
        title={integracao.nomeDoCliente ?? integracao.label}
        meta={
          <>
            <Badge variant="neutral">{uso.rotulo}</Badge>
            <ProvedorDoNumeroBadge provedor={cod.provedor} />
            {cod.provedor === "evolution" && <span>não oficial — testes/transição</span>}
            <SituacaoDoNumero {...situacao} />
          </>
        }
      />

      {motivos.length > 0 && (
        <Aviso tom={nivel === "perigo" ? "perigo" : "atencao"} className="mb-5">
          <ul className="flex flex-col gap-1">
            {motivos.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </Aviso>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <Card className="p-5">
          <h2 className="mb-3 text-section font-semibold text-fg">Conexão</h2>
          <ConfiguracaoDaIntegracao integracao={integracao} urlPublica={process.env.APP_PUBLIC_URL ?? null} semCabecalho />
        </Card>

        <div className="flex flex-col gap-5">
          {numero && (
            <Card className="p-5">
              <h2 className="mb-3 text-section font-semibold text-fg">Uso no mês</h2>
              <dl className="flex flex-col divide-y divide-border-soft text-fs-3">
                <Linha rotulo="Enviadas" valor={formatarNumero(numero.enviadas, 0)} />
                {cod.provedor === "meta" ? (
                  <>
                    <Linha rotulo="Cobradas" valor={numero.custo ? formatarNumero(numero.custo.cobradas, 0) : "—"} />
                    {numero.custo && numero.custo.semPreco > 0 && <Linha rotulo="Sem preço na tabela" valor={formatarNumero(numero.custo.semPreco, 0)} />}
                    <Linha rotulo="Gasto" valor={numero.custo ? formatarReaisDeCentavos(numero.custo.centavos) : "—"} forte />
                  </>
                ) : (
                  <Linha rotulo="Gasto" valor="Sem custo" />
                )}
              </dl>
            </Card>
          )}

          {cod.provedor === "meta" && (
            <Card className="p-5">
              <h2 className="mb-3 text-section font-semibold text-fg">Preço por mensagem</h2>
              {vigente ? (
                // No casco das tabelas (pente fino de 05/12/2026): era a última
                // `<table>` montada à mão de Configurações.
                <TabelaPadrao>
                  <table className="w-full text-fs-3">
                    <thead>
                      <tr>
                        <th>Categoria</th>
                        <th className={COLUNA_PELO_CONTEUDO}>Na janela</th>
                        <th className={COLUNA_PELO_CONTEUDO}>Fora</th>
                      </tr>
                    </thead>
                    <tbody>
                      {CATEGORIAS.map((c) => (
                        <tr key={c.chave}>
                          <td className="text-fg">{c.rotulo}</td>
                          <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{vigente[c.chave] ? formatarPreco(vigente[c.chave]!.dentroDaJanela) : "—"}</td>
                          <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{vigente[c.chave] ? formatarPreco(vigente[c.chave]!.foraDaJanela) : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TabelaPadrao>
              ) : (
                <p className="text-fs-3 text-fg-muted">Aparece depois da atualização do banco do Connect.</p>
              )}
              <Button href="/admin/whatsapp?aba=custos" variant="secondary" size="sm" className="mt-4">
                Editar preços
              </Button>
            </Card>
          )}
        </div>
      </div>
    </PageContainer>
  );
}

function Linha({ rotulo, valor, forte = false }: { rotulo: string; valor: string; forte?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
      <dt className="text-fg-secondary">{rotulo}</dt>
      <dd className={`tabular-nums ${forte ? "font-semibold text-fg" : "text-fg"}`}>{valor}</dd>
    </div>
  );
}
