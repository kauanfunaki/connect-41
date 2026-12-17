import { CalendarCheck, GitMerge, Target, Wallet } from "lucide-react";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { getAuthContext } from "@/lib/auth/context";
import { ABAS_DA_DRE, abasVisiveis, hrefDaAbaDaDre, type AbaDaDre } from "@/lib/dre/abasDaDre";
import { abasDaDreLiberadas } from "@/lib/dre/abasDaDreServidor";

const ICONES: Record<AbaDaDre, React.ReactNode> = {
  caixa: <Wallet />,
  competencia: <CalendarCheck />,
  analises: <GitMerge />,
  orcamento: <Target />,
};

/**
 * A fileira das quatro DREs (05/11/2026, escolha 6A do Kauan), logo abaixo do
 * cabeçalho "DRE" de cada uma. Leva a empresa e o mês da tela aberta; a aba
 * que a pessoa não abre (módulo desligado, setor de fora) não aparece, e com
 * uma aba só a fileira some.
 *
 * É a única fileira de abas da DRE (16/11/2026, melhoria-718). Na "Visão:
 * Cliente" (`visaoDoCliente`), Caixa e Competência seguem na visão do cliente:
 * é esta fileira que troca o regime, no lugar das abas que a prévia do portal
 * tinha dentro dela.
 */
export async function AbasDaDre({
  ativa,
  companyId,
  mes,
  visaoDoCliente,
  visao,
}: {
  ativa: AbaDaDre;
  companyId: string;
  mes?: string | null;
  /** A tela está na visão do cliente; `ano` quando ela mostra o ano inteiro. */
  visaoDoCliente?: { ano?: string | null } | null;
  /**
   * A troca "Equipe | Cliente" no fim da fileira (17/12/2026, MEL-1416): era um
   * controle na fileira dos filtros. Vai na mesma linha, e não numa segunda
   * fileira de abas, que o BPO achou poluída (16/11/2026, melhoria-718). No
   * celular, onde as abas tomam a largura, ela desce para baixo.
   */
  visao?: React.ReactNode;
}) {
  const liberadas = await abasDaDreLiberadas(await getAuthContext(), { visaoDoCliente: Boolean(visaoDoCliente) });
  const visiveis = abasVisiveis(liberadas, ativa);
  if (visiveis.length === 0) return visao ? <div className="mb-4">{visao}</div> : null;
  return (
    <>
    <AbasDeLink
      aoLado={visao && <div className="hidden sm:block">{visao}</div>}
      aria-label="DREs"
      ativa={ativa}
      abas={ABAS_DA_DRE.filter((a) => visiveis.includes(a.chave)).map((a) => ({
        chave: a.chave,
        rotulo: a.rotulo,
        href: hrefDaAbaDaDre(a.chave, companyId, mes, visaoDoCliente),
        icone: ICONES[a.chave],
      }))}
    />
    {visao && <div className="mb-4 sm:hidden">{visao}</div>}
    </>
  );
}
