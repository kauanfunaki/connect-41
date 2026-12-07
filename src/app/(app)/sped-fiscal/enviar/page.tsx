import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { getPrisma } from "@/lib/prisma";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { Aviso } from "@/components/ui/Aviso";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { CAMPOS_DA_EMPRESA_NO_SELETOR } from "@/lib/empresas/opcoesDoSeletor";
import { modoDoFiscal } from "@/lib/fiscal/motor/servidor";
import { doMotor, FALHAS_DA_TELA_INTEIRA, prepararTelaDoMotor } from "@/lib/fiscal/motor/tela";
import { escritaNaTela } from "@/lib/fiscal/motor/permissoes";
import type { PermissaoDeEscrita } from "@/lib/fiscal/motor/escrita";
import { carregarImportacoes, type ImportacoesDoMotor } from "@/lib/fiscal/motor/telas/documentos";
import { hrefDoMotor, param } from "@/lib/fiscal/motor/url";
import { abaDoEnvio, CAMINHO_DO_ENVIO } from "@/lib/fiscal/motor/enviarEEntrega";
import { CascoDoMotor } from "@/components/fiscal/motor/CascoDoMotor";
import { CarregandoLeitura, ErroDaLeitura } from "@/components/fiscal/motor/LeituraDoMotor";
import { ImportacoesDoEnvio, RecusadosDoEnvio } from "@/components/fiscal/motor/EnviarMotor";
import { EnviarDocumentos } from "@/components/fiscal/motor/EscritasDocumentos";
import { EntradaXmlForm } from "@/components/fiscal/EntradaXmlForm";
import { importarXmls } from "@/app/(app)/documentos-fiscais/entrada/actions";

export const dynamic = "force-dynamic";

const TITULO = "Enviar documentos";

/**
 * Enviar documentos do Fiscal (04/12/2026, MIG-1056, desenho B): uma tela com
 * as abas Enviar documentos, Importações e Recusados (a quarentena do motor,
 * com o número dos que pedem decisão na aba). Tudo é da raiz: não há escolha
 * de estabelecimento. Enviar e resolver pedem `agir` no acervo e o token de
 * escrita; sem o token, os botões ficam desabilitados com o motivo.
 *
 * O envio único (06/12/2026, MEL-1132, decisão 3 A): a Entrada de XML veio para
 * cá. O mesmo envio grava os XML no acervo do Connect (para quem age em
 * Documentos) e manda ao motor (com o motor ligado e a escrita nele). A tela
 * abre para quem vê o acervo do motor ou grava no acervo do Connect; sem o
 * motor, fica só a gravação no acervo.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) notFound();
  const [veMotor, gravaNoAcervo] = await Promise.all([podeNoModulo(ctx, "fiscal_acervo", "ver"), podeNoModulo(ctx, "fiscal_documentos", "agir")]);
  if (!veMotor && !gravaNoAcervo) notFound();
  const params = await searchParams;
  const [tela, empresas] = await Promise.all([
    veMotor && await modoDoFiscal(ctx) === "motor" ? prepararTelaDoMotor(params) : Promise.resolve(null),
    gravaNoAcervo
      ? getPrisma().company.findMany({ where: { tenantId: ctx.tenantId, status: { in: ["ACTIVE", "PROSPECT"] } }, orderBy: { name: "asc" }, select: CAMPOS_DA_EMPRESA_NO_SELETOR })
      : Promise.resolve(null),
  ]);
  const acervo = empresas ? { empresas } : null;

  if (!tela) return <PageContainer>
    <PageHeader title={TITULO} />
    {acervo ? <div className="space-y-3">
      <Aviso tom="info">O motor do SPED não está ligado neste escritório: o envio grava só no acervo do Connect.</Aviso>
      <EntradaXmlForm empresas={acervo.empresas} action={importarXmls} />
    </div>
      : <Card><EmptyState title="Enviar documentos usa o motor SPED" description="A integração com o motor SPED ainda não está ligada neste escritório." /></Card>}
  </PageContainer>;

  const aba = abaDoEnvio(param(params, "aba"));
  const { contexto } = tela;
  // O casco (título, recorte e abas, com o número de Recusados) sai antes das
  // listas (MEL-1133, 07/12/2026): ele espera só o resumo da quarentena, que é
  // leve; as importações e os recusados chegam depois, no Suspense de baixo.
  const [escrita, resumo] = await Promise.all([
    escritaNaTela(ctx, tela.motor, "fiscal_acervo"),
    contexto ? doMotor(() => tela.motor.cliente.resumoDaQuarentena(contexto.raiz)) : Promise.resolve(null),
  ]);
  const motorFora = !contexto || !!tela.erro && !!tela.codigoDoErro && FALHAS_DA_TELA_INTEIRA.has(tela.codigoDoErro);
  const aDecidir = resumo?.dados?.pendente_desconhecido ?? 0;
  const abas = [
    { chave: "enviar", rotulo: "Enviar documentos" },
    { chave: "importacoes", rotulo: "Importações" },
    { chave: "recusados", rotulo: "Recusados", contagem: aDecidir },
  ];

  return <PageContainer>
    <CascoDoMotor tela={tela} caminho={CAMINHO_DO_ENVIO} abas={abas} aba={aba} titulo={TITULO} semEstabelecimento>
      {contexto && (aba === "enviar"
        ? <EnviarDocumentos raiz={contexto.raiz} permissao={escrita} acervo={acervo} hrefRecusados={hrefDoMotor(CAMINHO_DO_ENVIO, contexto, { aba: "recusados", classe: "todas", pendentes: "0" })} />
        : <Suspense key={JSON.stringify(params)} fallback={<CarregandoLeitura oQue={aba === "importacoes" ? "as importações" : "os recusados"} />}>
          <ListaDoEnvio tela={tela} params={params} aba={aba} escrita={escrita} resumo={resumo ?? undefined} />
        </Suspense>)}
    </CascoDoMotor>
    {/* O motor fora (ou sem raiz liberada) não tira a gravação no acervo do Connect. */}
    {aba === "enviar" && acervo && motorFora && <div className="space-y-3">
      <Aviso tom="info">Sem o motor agora, o envio grava só no acervo do Connect.</Aviso>
      <EntradaXmlForm empresas={acervo.empresas} action={importarXmls} />
    </div>}
  </PageContainer>;
}

/** As importações ou os recusados, lidos no motor dentro do Suspense da página. */
async function ListaDoEnvio({ tela, params, aba, escrita, resumo }: {
  tela: NonNullable<Awaited<ReturnType<typeof prepararTelaDoMotor>>>;
  params: Record<string, string | string[] | undefined>;
  aba: string;
  escrita: PermissaoDeEscrita;
  resumo?: ImportacoesDoMotor["resumo"];
}) {
  const dados = await carregarImportacoes(tela, params, resumo);
  if (!dados) return null;
  return aba === "importacoes" ? <ImportacoesDoEnvio tela={tela} params={params} d={dados} />
    : <div className="space-y-3">
      {/* O resumo e a lista falham juntos quando o motor cai: a frase aparece uma vez só, a da lista. */}
      {dados.resumo.erro !== null && dados.resumo.erro !== dados.quarentena.erro && <ErroDaLeitura falha={dados.resumo} />}
      <RecusadosDoEnvio tela={tela} params={params} d={dados} escrita={escrita} />
    </div>;
}
