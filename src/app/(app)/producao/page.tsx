import Link from "next/link";
import { after } from "next/server";
import { headers } from "next/headers";
import { AlertTriangle, ClipboardList, Factory, Layers, ShoppingCart } from "lucide-react";
import { saoPauloParts } from "@/lib/agenda";
import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import { isFullWrite } from "@/lib/auth/papeis";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { escolherEmpresaDaTela } from "@/lib/empresas/ultimaEmpresa";
import { ehPrefetch } from "@/lib/manutencao/regras";
import { empresasComContaOmie } from "@/lib/integracoes/omie/contas";
import { MODULO_ESTOQUE_OMIE } from "@/lib/integracoes/omie/estoque";
import { fraseDeQuemEspera, type LeituraNaTela } from "@/lib/integracoes/omie/atualizacaoDoEstoque";
import { faltaComprar, lerFiltroDaMateria, lerRecorteDasOrdens, MODULO_PRODUCAO_OMIE, ordemEmAberto, ordensNaTela, resumoDaProducao } from "@/lib/integracoes/omie/producao";
import { espelhoDaProducao, pedirLeituraDaProducao, type EspelhoDaProducao, type SituacaoDaLeituraDaProducao } from "@/lib/integracoes/omie/producaoServidor";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { EmptyState } from "@/components/ui/EmptyState";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { BarraAndando } from "@/components/ui/BarraDeProgresso";
import { NotaDeFonte } from "@/components/shared/NotaDeFonte";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { EmpresaDaTela } from "@/components/empresas/EmpresaDaTela";
import { AtualizarProducaoDoOmie } from "@/components/omie/AtualizarProducaoDoOmie";
import { EsqueletoDoEstoque } from "@/components/omie/EsqueletoDoEstoque";
import { AcompanharLeituraDoEstoque } from "@/components/omie/AcompanharLeituraDoEstoque";
import { GavetaDoProduto } from "@/components/omie/estoque/GavetaDoProduto";
import { ResumoDaProducao } from "@/components/omie/producao/ResumoDaProducao";
import { AbaDasOrdens } from "@/components/omie/producao/AbaDasOrdens";
import { AbaDasEstruturas } from "@/components/omie/producao/AbaDasEstruturas";
import { AbaFaltaComprar } from "@/components/omie/producao/AbaFaltaComprar";
import { ReceitaDoProduto } from "@/components/omie/producao/ReceitaDoProduto";
import { dataBr, hora, hrefDaProducao, lerAba, type AbaDaProducao, type ParametrosDaProducao } from "@/components/omie/producao/formato";
import { Card } from "@/components/ui/Card";

export const dynamic = "force-dynamic";

const TITULO = "Produção";

const PRIMEIRA_LEITURA = "Primeira leitura da produção desta empresa no Omie: as ordens e as estruturas dos produtos. Pode levar alguns minutos; a tela se atualiza sozinha.";

/** A leitura como o "Atualizado há X" recebe: instantes em milissegundos, que passam ao cliente. */
function leituraNaTela(l: SituacaoDaLeituraDaProducao): LeituraNaTela {
  const ms = (d: Date | null) => (d ? d.getTime() : null);
  return { lendo: l.lendo, comecouEm: ms(l.comecouEm), lidaEm: ms(l.lidaEm), terminouEm: ms(l.terminouEm), falhou: !l.lendo && l.erro !== null, gatilho: l.gatilho };
}

/**
 * Produção do cliente (08/12/2026, FUN-1227; módulo 7 do plano do BPO no
 * jeito do Omie, MEL-1150, fase 4, a parte de leitura): para a empresa que
 * fabrica e opera no Omie, as ordens de produção, a estrutura de cada produto
 * e a matéria-prima que falta para as ordens em aberto. Só consulta: o
 * Connect não grava a produção no Omie nesta fase.
 *
 * No jeito do Estoque do cliente: lê o espelho no banco
 * (`producaoServidor.ts`), lido de madrugada, na primeira abertura e pelo
 * "Atualizar do Omie", em segundo plano; o resumo acima das abas (escolha
 * E1 = A) e o "Atualizado há X" ao lado do botão. Três abas:
 *
 * - **Ordens**, como o quadro de ordens de produção do Omie: aberta, em
 *   produção e concluída, com produto, quantidade e datas.
 * - **Estruturas**, a receita de cada produto: matérias-primas, quantidade e
 *   perda, na gaveta.
 * - **Falta comprar**: o que as ordens em aberto vão consumir contra o saldo
 *   do estoque já lido.
 */
export default async function ProducaoPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo(MODULO_PRODUCAO_OMIE);
  const tenantId = ctx.tenantId!;
  const sp = await searchParams;
  const params: ParametrosDaProducao = {
    empresa: sp.empresa,
    aba: sp.aba,
    etapa: sp.etapa,
    prazo: sp.prazo,
    situacao: sp.situacao,
    q: sp.q,
    pagina: sp.pagina,
    produto: sp.produto,
  };
  const aba = lerAba(sp.aba);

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
              icon={<Factory />}
              title="Nenhuma empresa com conta do Omie ligada"
              description="A produção é lida no Omie de cada empresa. A conta (App Key e App Secret) é cadastrada em Integrações, por quem administra o escritório."
              action={isFullWrite(ctx.role) ? <Button href="/admin/integracoes?integracao=omie" variant="secondary">Abrir Integrações</Button> : undefined}
            />
          </Card>
        ) : (
          <EscolhaAEmpresa escolha={escolha} porQue="A produção é lida no Omie de uma empresa por vez." />
        )}
      </PageContainer>
    );
  }

  const companyId = empresa.id;
  let espelho = await espelhoDaProducao(tenantId, companyId);
  let semConta: string | null = null;

  // Nunca lida: a primeira abertura pede a leitura, em segundo plano. Não no
  // prefetch do link, para passar o mouse no menu não chamar o Omie.
  if (!espelho.leitura && !ehPrefetch(await headers())) {
    const pedido = await pedirLeituraDaProducao(tenantId, companyId, "tela");
    if (pedido.ok) {
      after(() => pedido.leitura);
      espelho = await espelhoDaProducao(tenantId, companyId);
    } else if (pedido.semConta) {
      semConta = pedido.erro;
    }
  }

  const leitura = espelho.leitura;
  const lendo = leitura?.lendo ?? false;
  const naTela = leitura ? leituraNaTela(leitura) : null;
  const agora = new Date().getTime();
  const espera = naTela ? fraseDeQuemEspera(naTela, agora) : null;
  const veOEstoque = await podeNoModulo(ctx, MODULO_ESTOQUE_OMIE, "ver");

  return (
    <EmpresaDaTela empresa={{ nome: empresa.nome, cnpj: empresa.cnpj }}>
      <PageContainer>
        <PageHeader title={TITULO} action={semConta ? undefined : <AtualizarProducaoDoOmie companyId={companyId} leitura={naTela} agoraDoServidor={agora} />} />
        {lendo && (
          // A barrinha sob o título enquanto atualiza: as ordens de antes continuam na tela.
          <div role="status" className="-mt-2 mb-4">
            <BarraAndando rotulo="Atualizando a produção do Omie" />
            {espera && <p className="mt-1.5 text-helper text-fg-muted">{espera}</p>}
          </div>
        )}
        <FiltroDaEmpresa foco={foco} />
        <AcompanharLeituraDoEstoque lendo={lendo} />
        {semConta ? (
          <Card>
            <EmptyState
              icon={<Factory />}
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
            <Aviso tom="atencao">{leitura.erro ?? "A produção desta empresa ainda não foi lida no Omie."} Use “Tentar de novo” para pedir outra vez.</Aviso>
          )
        ) : (
          <ProducaoNasAbas espelho={espelho} leitura={leitura} params={params} aba={aba} veOEstoque={veOEstoque} />
        )}
      </PageContainer>
    </EmpresaDaTela>
  );
}

function ProducaoNasAbas({
  espelho,
  leitura,
  params,
  aba,
  veOEstoque,
}: {
  espelho: EspelhoDaProducao;
  leitura: SituacaoDaLeituraDaProducao;
  params: ParametrosDaProducao;
  aba: AbaDaProducao;
  veOEstoque: boolean;
}) {
  const busca = (params.q ?? "").trim();
  const pedida = Math.max(1, Math.min(1000, Number.parseInt(params.pagina ?? "1", 10) || 1));
  const hoje = saoPauloParts(new Date()).dateKey;
  const comEstrutura = new Set(espelho.estruturas.map((e) => e.produtoId));
  const ordens = ordensNaTela(espelho.ordens, espelho.nomes, comEstrutura, hoje);
  const materias = faltaComprar(espelho.ordens, espelho.estruturas, espelho.saldos);
  const resumo = resumoDaProducao(ordens, espelho.estruturas.length, materias);
  const recorte = lerRecorteDasOrdens(params);
  const filtroDaMateria = lerFiltroDaMateria(params.situacao);

  const ordensEmAberto = new Map<string, number>();
  for (const o of espelho.ordens) if (ordemEmAberto(o)) ordensEmAberto.set(o.produtoId, (ordensEmAberto.get(o.produtoId) ?? 0) + 1);

  // A troca de aba leva só a empresa: cada aba tem os seus filtros.
  const hrefDaAba = (a: AbaDaProducao) => hrefDaProducao({ empresa: params.empresa }, { aba: a });
  const abas = [
    { chave: "ordens", rotulo: "Ordens", href: hrefDaAba("ordens"), icone: <ClipboardList aria-hidden />, contagem: ordens.length },
    { chave: "estruturas", rotulo: "Estruturas", href: hrefDaAba("estruturas"), icone: <Layers aria-hidden />, contagem: espelho.estruturas.length },
    { chave: "falta", rotulo: "Falta comprar", href: hrefDaAba("falta"), icone: <ShoppingCart aria-hidden />, contagem: resumo.faltando },
  ];

  const estruturaDaGaveta = aba === "estruturas" && params.produto ? (espelho.estruturas.find((e) => e.produtoId === params.produto) ?? null) : null;
  const hrefDoEstoque = `/estoque-do-omie${params.empresa ? `?empresa=${encodeURIComponent(params.empresa)}` : ""}`;

  return (
    <>
      {!leitura.lendo && leitura.erro && (
        <Aviso tom="atencao" icone={<AlertTriangle aria-hidden />} className="mb-4">
          {leitura.erro}
        </Aviso>
      )}
      {leitura.cortada && (
        <Aviso tom="atencao" className="mb-4">
          A empresa tem mais ordens ou estruturas do que uma leitura guarda: a tela mostra só as primeiras que o Omie mandou.
        </Aviso>
      )}
      <ResumoDaProducao resumo={resumo} params={params} naTela={{ aba, etapa: recorte.etapa, prazo: recorte.prazo, situacao: filtroDaMateria }} />
      <AbasDeLink abas={abas} ativa={aba} aria-label="Partes da produção" />

      {aba === "ordens" && <AbaDasOrdens ordens={ordens} params={params} busca={busca} pedida={pedida} recorte={recorte} />}
      {aba === "estruturas" && <AbaDasEstruturas estruturas={espelho.estruturas} ordensEmAberto={ordensEmAberto} params={params} busca={busca} pedida={pedida} />}
      {aba === "falta" && (
        <>
          {!espelho.estoqueLidoEm && (
            <Aviso tom="info" className="mb-4">
              O saldo vem do Estoque do cliente, que ainda não foi lido nesta empresa: até lá, toda matéria-prima aparece como fora do estoque lido.
              {veOEstoque && (
                <>
                  {" "}
                  <Link href={hrefDoEstoque} className="font-medium underline">
                    Abrir o Estoque do cliente
                  </Link>
                </>
              )}
            </Aviso>
          )}
          <AbaFaltaComprar materias={materias} params={params} busca={busca} pedida={pedida} filtro={filtroDaMateria} />
        </>
      )}

      <NotaDeFonte>
        {aba === "falta"
          ? `O que as ordens abertas e em produção vão consumir: a quantidade da ordem vezes a da estrutura, com a perda, uma camada só. O saldo é a soma dos locais na última atualização do Estoque do cliente${espelho.estoqueLidoEm ? ` (${dataBr(saoPauloParts(espelho.estoqueLidoEm).dateKey)}, ${hora(espelho.estoqueLidoEm)})` : ""}. Ordem sem estrutura lida não entra.`
          : `Ordens em aberto e concluídas nos últimos 90 dias, e as estruturas dos produtos, lidas no Omie às ${hora(leitura.lidaEm)}. O Connect guarda a última atualização e atualiza sozinho toda madrugada; não grava nada no Omie.`}
      </NotaDeFonte>

      {estruturaDaGaveta && (
        <GavetaDoProduto titulo={estruturaDaGaveta.descricao} fecharHref={hrefDaProducao(params, { produto: null })}>
          <ReceitaDoProduto estrutura={estruturaDaGaveta} saldos={espelho.saldos} ordensEmAberto={ordensEmAberto.get(estruturaDaGaveta.produtoId) ?? 0} />
        </GavetaDoProduto>
      )}
    </>
  );
}
