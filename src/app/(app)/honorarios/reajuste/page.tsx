import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { noEscritorioDe, permissoesNosHonorarios } from "@/lib/honorarios/acesso";
import { hojeEmBrasilia, nomeDoMes } from "@/lib/honorarios/contrato/regras";
import { INDICES_COM_REAJUSTE, lerPercentual, type IndiceComReajuste, type Percentuais } from "@/lib/honorarios/contrato/reajuste";
import { previaDoReajusteDoEscritorio } from "@/lib/honorarios/contrato/servidor";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { ReajusteDoAno } from "@/components/honorarios/ReajusteDoAno";

// O reajuste do ano dos honorários (06/12/2026, MEL-1149): a prévia de todas
// as empresas da data-base e a gravação do valor novo. Os percentuais vêm na
// URL, para a prévia sobreviver a recarregar a tela.

type Busca = { mes?: string; ano?: string } & Partial<Record<IndiceComReajuste, string>>;

export default async function ReajusteDoAnoPage({ searchParams }: { searchParams: Promise<Busca> }) {
  const { ctx } = await abrirTelaDoModulo("controladoria_honorarios");
  const q = await searchParams;
  const hoje = hojeEmBrasilia();
  const mesLido = Number.parseInt(q.mes ?? "", 10);
  const anoLido = Number.parseInt(q.ano ?? "", 10);
  const mes = mesLido >= 1 && mesLido <= 12 ? mesLido : Number(hoje.slice(5, 7));
  const ano = anoLido >= 2020 && anoLido <= 2100 ? anoLido : Number(hoje.slice(0, 4));

  const percentuais: Percentuais = {};
  const textos = {} as Record<IndiceComReajuste, string>;
  for (const i of INDICES_COM_REAJUSTE) {
    textos[i] = q[i] ?? "";
    const p = lerPercentual(q[i]);
    if (p !== null) percentuais[i] = p;
  }

  const [{ podeAgir }, linhas] = await Promise.all([
    permissoesNosHonorarios(ctx),
    noEscritorioDe(ctx, () => previaDoReajusteDoEscritorio(ano, mes, percentuais)),
  ]);

  return (
    <PageContainer>
      <PageHeader
        voltar={{ rotulo: "Honorários", href: "/honorarios" }}
        title="Reajuste do ano"
        subtitle={`Contratos do honorário com data-base em ${nomeDoMes(mes)} de ${ano}`}
      />
      <ReajusteDoAno key={`${ano}-${mes}`} ano={ano} mes={mes} textos={textos} percentuais={percentuais} linhas={linhas} podeAgir={podeAgir} />
    </PageContainer>
  );
}
