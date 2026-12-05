import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { modoDoFiscal } from "@/lib/fiscal/motor/servidor";
import { doMotor, prepararTelaDoMotor } from "@/lib/fiscal/motor/tela";
import { escritaNaTela } from "@/lib/fiscal/motor/permissoes";
import { carregarImportacoes } from "@/lib/fiscal/motor/telas/documentos";
import { hrefDoMotor, param } from "@/lib/fiscal/motor/url";
import { abaDoEnvio, CAMINHO_DO_ENVIO } from "@/lib/fiscal/motor/enviarEEntrega";
import { CascoDoMotor } from "@/components/fiscal/motor/CascoDoMotor";
import { ErroDaLeitura } from "@/components/fiscal/motor/LeituraDoMotor";
import { ImportacoesDoEnvio, RecusadosDoEnvio } from "@/components/fiscal/motor/EnviarMotor";
import { EnviarDocumentos } from "@/components/fiscal/motor/EscritasDocumentos";

export const dynamic = "force-dynamic";

const TITULO = "Enviar documentos";

/**
 * Enviar documentos do Fiscal (04/12/2026, MIG-1056, desenho B): uma tela com
 * as abas Enviar documentos, Importações e Recusados (a quarentena do motor,
 * com o número dos que pedem decisão na aba). Tudo é da raiz: não há escolha
 * de estabelecimento. Enviar e resolver pedem `agir` no acervo e o token de
 * escrita; sem o token, os botões ficam desabilitados com o motivo.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo("fiscal_acervo");
  const params = await searchParams;
  const tela = await modoDoFiscal(ctx) === "motor" ? await prepararTelaDoMotor(params) : null;
  if (!tela) return <PageContainer>
    <PageHeader title={TITULO} />
    <EmptyState title="Enviar documentos usa o motor SPED" description="A integração com o motor SPED ainda não está ligada neste escritório." />
  </PageContainer>;

  const aba = abaDoEnvio(param(params, "aba"));
  const { contexto } = tela;
  const [escrita, dados, resumoSo] = await Promise.all([
    escritaNaTela(ctx, tela.motor, "fiscal_acervo"),
    contexto && aba !== "enviar" ? carregarImportacoes(tela, params) : Promise.resolve(null),
    contexto && aba === "enviar" ? doMotor(() => tela.motor.cliente.resumoDaQuarentena(contexto.raiz)) : Promise.resolve(null),
  ]);
  const resumo = dados?.resumo ?? resumoSo;
  const aDecidir = resumo?.dados?.pendente_desconhecido ?? 0;
  const abas = [
    { chave: "enviar", rotulo: "Enviar documentos" },
    { chave: "importacoes", rotulo: "Importações" },
    { chave: "recusados", rotulo: "Recusados", contagem: aDecidir },
  ];

  return <PageContainer>
    <CascoDoMotor tela={tela} caminho={CAMINHO_DO_ENVIO} abas={abas} aba={aba} titulo={TITULO} semEstabelecimento>
      {contexto && (aba === "enviar"
        ? <EnviarDocumentos raiz={contexto.raiz} permissao={escrita} hrefRecusados={hrefDoMotor(CAMINHO_DO_ENVIO, contexto, { aba: "recusados", classe: "todas", pendentes: "0" })} />
        : !dados ? null
          : aba === "importacoes" ? <ImportacoesDoEnvio tela={tela} params={params} d={dados} />
            : <div className="space-y-3">
              {/* O resumo e a lista falham juntos quando o motor cai: a frase aparece uma vez só, a da lista. */}
              {dados.resumo.erro !== null && dados.resumo.erro !== dados.quarentena.erro && <ErroDaLeitura falha={dados.resumo} />}
              <RecusadosDoEnvio tela={tela} params={params} d={dados} escrita={escrita} />
            </div>)}
    </CascoDoMotor>
  </PageContainer>;
}
