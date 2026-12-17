import { notFound } from "next/navigation";
import { CalendarClock, ClipboardCheck, Download, Users, Wallet } from "lucide-react";
import { PageContainer } from "@/components/shared/PageContainer";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { SecaoDaTela } from "@/components/ui/SecaoDaTela";
import { CabecalhoDaControladoria } from "@/components/controladoria/CabecalhoDaControladoria";
import { ComentarioDoRelatorio } from "@/components/controladoria/ComentarioDoRelatorio";
import { EnviarRelatorio } from "@/components/controladoria/EnviarRelatorio";
import { campoDeMes } from "@/components/controladoria/filtroDeMes";
import { abrirControladoria } from "@/lib/controladoria/acesso";
import { diaBR, ehMes, mesLongo, somarMeses } from "@/lib/controladoria/datas";
import { destaquesDoRelatorio } from "@/lib/controladoria/relatorio";
import { relatorioDoMes } from "@/lib/controladoria/relatorioServidor";
import { temSmtpConfigurado } from "@/lib/email/sendMail";
import { formatInstantDateTime } from "@/lib/format";
import { hojeEmBrasilia } from "@/lib/honorarios/contrato/regras";
import { diretoriaDoResumo } from "@/lib/societario/paraDiretoriaServidor";

export const dynamic = "force-dynamic";

const ICONES = [<Users key="c" />, <Wallet key="h" />, <ClipboardCheck key="e" />, <CalendarClock key="r" />];

/**
 * O relatório mensal da diretoria (17/12/2026, FUN-1432). Abre no mês passado,
 * que já fechou. Depois do envio, a tela e o PDF mostram os números que saíram.
 */
export default async function RelatorioPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const { tenantId, poderes } = await abrirControladoria();
  if (!poderes.verHonorarios) notFound();
  const q = await searchParams;
  const mesDeHoje = hojeEmBrasilia().slice(0, 7);
  const padrao = somarMeses(mesDeHoje, -1);
  const mes = ehMes(q.mes) && q.mes <= mesDeHoje ? q.mes : padrao;
  const [r, diretoria, comEmail] = await Promise.all([relatorioDoMes(tenantId, mes), diretoriaDoResumo(tenantId), temSmtpConfigurado(tenantId)]);

  return (
    <PageContainer>
      <CabecalhoDaControladoria
        ativa="relatorio"
        verHonorarios
        acao={
          <div className="flex flex-wrap items-center gap-2">
            <Button href={`/controladoria/relatorio/pdf?mes=${mes}`} download variant="secondary" size="sm">
              <Download size={14} /> Baixar PDF
            </Button>
            {poderes.agir && <EnviarRelatorio mes={mes} nomeDoMes={mesLongo(mes)} diretoria={diretoria.map((p) => p.name)} comEmail={comEmail} jaEnviado={!!r.enviadoEm} />}
          </div>
        }
      />
      <FiltrosDaTela campos={[campoDeMes(mesDeHoje, padrao)]} />
      {r.enviadoEm ? (
        <Aviso tom="sucesso" className="mt-5">
          Enviado em {formatInstantDateTime(r.enviadoEm)} para {r.enviadoPara.join(", ")}. Os números abaixo são os do envio.
        </Aviso>
      ) : mes === mesDeHoje ? (
        <Aviso tom="info" className="mt-5">
          O mês ainda está em curso: os números são de hoje, {diaBR(r.dados.lidoEm)}.
        </Aviso>
      ) : null}
      <FaixaDeTotais className="my-5" itens={destaquesDoRelatorio(r.dados).map((d, i) => ({ ...d, icone: ICONES[i] }))} />
      <SecaoDaTela titulo="Comentário da Controladoria" descricao="Entra no começo do PDF e no corpo do e-mail. O que os números não dizem sozinhos.">
        <ComentarioDoRelatorio key={mes} mes={mes} comentario={r.comentario ?? ""} podeEditar={poderes.agir} />
      </SecaoDaTela>
    </PageContainer>
  );
}
