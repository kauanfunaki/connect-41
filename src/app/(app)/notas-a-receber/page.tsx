import { after } from "next/server";
import { headers } from "next/headers";
import { AlertTriangle, Inbox } from "lucide-react";
import { saoPauloParts } from "@/lib/agenda";
import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import { isFullWrite } from "@/lib/auth/papeis";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { escolherEmpresaDaTela } from "@/lib/empresas/ultimaEmpresa";
import { ehPrefetch } from "@/lib/manutencao/regras";
import { empresasComContaOmie } from "@/lib/integracoes/omie/contas";
import { fraseDeQuemEspera } from "@/lib/integracoes/omie/atualizacaoDoEstoque";
import { ANOS_DA_JANELA, MODULO_NOTAS_A_RECEBER, lerRecorteDasNotas, notasNaTela, resumoDasNotas } from "@/lib/integracoes/omie/recebimentos";
import { espelhoDasNotas, pedirLeituraDasNotas } from "@/lib/integracoes/omie/recebimentosServidor";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { EmptyState } from "@/components/ui/EmptyState";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { BarraAndando } from "@/components/ui/BarraDeProgresso";
import { NotaDeFonte } from "@/components/shared/NotaDeFonte";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { EmpresaDaTela } from "@/components/empresas/EmpresaDaTela";
import { AtualizarNotasDoOmie } from "@/components/omie/AtualizarNotasDoOmie";
import { EsqueletoDoEstoque } from "@/components/omie/EsqueletoDoEstoque";
import { AcompanharLeituraDoEstoque } from "@/components/omie/AcompanharLeituraDoEstoque";
import { GavetaDoProduto } from "@/components/omie/estoque/GavetaDoProduto";
import { ResumoDasNotas } from "@/components/omie/compras/ResumoDasNotas";
import { ListaDasNotas } from "@/components/omie/compras/ListaDasNotas";
import { NotaRecebida } from "@/components/omie/compras/NotaRecebida";
import { hora, hrefDasNotas, leituraDasNotasNaTela, type ParametrosDasNotas } from "@/components/omie/compras/formato";
import { Card } from "@/components/ui/Card";

export const dynamic = "force-dynamic";

const TITULO = "Notas a receber";

const PRIMEIRA_LEITURA = `Primeira leitura das notas de entrada desta empresa no Omie: os recebimentos de NF-e desde janeiro de ${ANOS_DA_JANELA} anos atrás, com os itens. Pode levar alguns minutos; a tela se atualiza sozinha.`;

/**
 * Notas a receber (08/12/2026; módulo 5 do plano do BPO no jeito do Omie,
 * MEL-1150, fase 2: Compras, a parte de leitura; FUN-1019): o "Recebimento de
 * NF-e" do Omie para a empresa que opera lá — as notas de entrada por etapa,
 * com os itens, o pedido de compra ligado e o aviso de conta em dobro com a
 * nota que chega pelo SPED (a trava do #838). Só consulta: conferir e concluir
 * o recebimento continuam no Omie até o fluxo da Amanda (FUN-1019).
 *
 * No jeito da Produção: lê o espelho no banco (`recebimentosServidor.ts`),
 * lido de madrugada, na primeira abertura e pelo "Atualizar do Omie", em
 * segundo plano; o resumo acima da lista (escolha E1 = A) e o "Atualizado há
 * X" ao lado do botão. A linha abre a nota numa gaveta.
 */
export default async function NotasAReceberPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo(MODULO_NOTAS_A_RECEBER);
  const tenantId = ctx.tenantId!;
  const sp = await searchParams;
  const params: ParametrosDasNotas = { empresa: sp.empresa, situacao: sp.situacao, etapa: sp.etapa, alerta: sp.alerta, q: sp.q, pagina: sp.pagina, nota: sp.nota };

  const listaDaTela = empresasComContaOmie(tenantId).then((ids) => (ids.length > 0 ? empresasDoSeletor(tenantId, ids) : []));
  const { escolha, empresa, foco } = await escolherEmpresaDaTela(ctx, sp.empresa, listaDaTela, { comFoco: true });

  if (!empresa) {
    const nenhuma = (await listaDaTela).length === 0;
    return (
      <PageContainer>
        <PageHeader title={TITULO} />
        <FiltroDaEmpresa foco={foco} />
        {nenhuma ? (
          <Card>
            <EmptyState
              icon={<Inbox />}
              title="Nenhuma empresa com conta do Omie ligada"
              description="As notas de entrada são lidas no Omie de cada empresa. A conta (App Key e App Secret) é cadastrada em Integrações, por quem administra o escritório."
              action={isFullWrite(ctx.role) ? <Button href="/admin/integracoes?integracao=omie" variant="secondary">Abrir Integrações</Button> : undefined}
            />
          </Card>
        ) : (
          <EscolhaAEmpresa escolha={escolha} porQue="As notas de entrada são lidas no Omie de uma empresa por vez." />
        )}
      </PageContainer>
    );
  }

  const companyId = empresa.id;
  let espelho = await espelhoDasNotas(tenantId, companyId);
  let semConta: string | null = null;

  // Nunca lida: a primeira abertura pede a leitura, em segundo plano. Não no
  // prefetch do link, para passar o mouse no menu não chamar o Omie.
  if (!espelho.leitura && !ehPrefetch(await headers())) {
    const pedido = await pedirLeituraDasNotas(tenantId, companyId, "tela");
    if (pedido.ok) {
      after(() => pedido.leitura);
      espelho = await espelhoDasNotas(tenantId, companyId);
    } else if (pedido.semConta) {
      semConta = pedido.erro;
    }
  }

  const leitura = espelho.leitura;
  const lendo = leitura?.lendo ?? false;
  const naTela = leitura ? leituraDasNotasNaTela(leitura) : null;
  const agora = new Date().getTime();
  const espera = naTela ? fraseDeQuemEspera(naTela, agora) : null;
  const [vePedidos, veDocumentos] = await Promise.all([podeNoModulo(ctx, "bpo_pedidos_compra", "ver"), podeNoModulo(ctx, "fiscal_documentos", "ver")]);

  const hoje = saoPauloParts(new Date()).dateKey;
  const notas = notasNaTela(espelho.recebimentos, { hojeKey: hoje, acervo: espelho.acervo, empresaLidaDoOmie: espelho.empresaLidaDoOmie, pedidosEmAberto: espelho.pedidosEmAberto });
  const resumo = resumoDasNotas(notas, hoje);
  const recorte = lerRecorteDasNotas(params);
  const busca = (params.q ?? "").trim();
  const pedida = Math.max(1, Math.min(1000, Number.parseInt(params.pagina ?? "1", 10) || 1));
  const daGaveta = params.nota ? (notas.find((n) => n.id === params.nota) ?? null) : null;
  const semItens = new Set(espelho.recebimentos.filter((r) => r.semItens).map((r) => r.id));
  const comEmpresa = params.empresa ? `?empresa=${encodeURIComponent(params.empresa)}` : "";

  return (
    <EmpresaDaTela empresa={{ nome: empresa.nome, cnpj: empresa.cnpj }}>
      <PageContainer>
        <PageHeader title={TITULO} action={semConta ? undefined : <AtualizarNotasDoOmie companyId={companyId} leitura={naTela} agoraDoServidor={agora} />} />
        {lendo && (
          // A barrinha sob o título enquanto atualiza: as notas de antes continuam na tela.
          <div role="status" className="-mt-2 mb-4">
            <BarraAndando rotulo="Atualizando as notas de entrada do Omie" />
            {espera && <p className="mt-1.5 text-helper text-fg-muted">{espera}</p>}
          </div>
        )}
        <FiltroDaEmpresa foco={foco} />
        <AcompanharLeituraDoEstoque lendo={lendo} />
        {semConta ? (
          <Card>
            <EmptyState
              icon={<Inbox />}
              title="Esta empresa não tem conta do Omie ligada"
              description={`${semConta} A conta de cada empresa (App Key e App Secret) é cadastrada em Integrações, por quem administra o escritório.`}
              action={isFullWrite(ctx.role) ? <Button href="/admin/integracoes?integracao=omie" variant="secondary">Abrir Integrações</Button> : undefined}
            />
          </Card>
        ) : !leitura ? (
          <EsqueletoDoEstoque semFrase />
        ) : !leitura.lidaEm ? (
          // Ainda não houve leitura que deu certo: a primeira está andando, ou falhou.
          leitura.lendo ? (
            <EsqueletoDoEstoque frase={PRIMEIRA_LEITURA} />
          ) : (
            <Aviso tom="atencao">{leitura.erro ?? "As notas de entrada desta empresa ainda não foram lidas no Omie."} Use “Tentar de novo” para pedir outra vez.</Aviso>
          )
        ) : (
          <>
            {!leitura.lendo && leitura.erro && (
              <Aviso tom="atencao" icone={<AlertTriangle aria-hidden />} className="mb-4">
                {leitura.erro}
              </Aviso>
            )}
            {leitura.cortada && (
              <Aviso tom="atencao" className="mb-4">
                A empresa tem mais notas de entrada do que uma leitura guarda: a tela mostra só as primeiras que o Omie mandou.
              </Aviso>
            )}
            <ResumoDasNotas resumo={resumo} params={params} recorte={recorte} />
            <ListaDasNotas notas={notas} params={params} busca={busca} pedida={pedida} recorte={recorte} />
            <NotaDeFonte>
              Os recebimentos de NF-e do Omie emitidos desde janeiro de {Number(hoje.slice(0, 4)) - ANOS_DA_JANELA}, lidos às {hora(leitura.lidaEm)}. O Connect guarda a
              última atualização e atualiza sozinho toda madrugada; não grava nada no Omie. A etapa é a coluna do Omie, pelo número: o nome de cada coluna é
              configurado na conta.
            </NotaDeFonte>
            {daGaveta && (
              <GavetaDoProduto titulo={daGaveta.fornecedor} fecharHref={hrefDasNotas(params, { nota: null })}>
                <NotaRecebida
                  nota={{ ...daGaveta, semItens: semItens.has(daGaveta.id) }}
                  categorias={espelho.categorias}
                  hrefDoPedido={vePedidos ? `/pedidos-de-compra${comEmpresa}` : undefined}
                  hrefDoDocumento={veDocumentos ? (id) => `/documentos-fiscais/${id}` : undefined}
                />
              </GavetaDoProduto>
            )}
          </>
        )}
      </PageContainer>
    </EmpresaDaTela>
  );
}
