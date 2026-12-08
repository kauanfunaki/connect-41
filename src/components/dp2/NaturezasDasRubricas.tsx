import { Aviso } from "@/components/ui/Aviso";
import { FormularioDoDp2 } from "@/components/dp2/Formulario";
import { naturezasConhecidas } from "@/lib/dp2/esocial/leitorDeRubricas";
import { preencherNaturezasAction } from "@/app/(app)/dp2/acoes/naturezasDasRubricas";

/**
 * O aviso das rubricas sem natureza do eSocial (07/12/2026): sem ela o S-1010
 * não sai. Quando o papel da rubrica deixa a natureza certa, um botão preenche
 * todas de uma vez; as demais o escritório escolhe na própria rubrica.
 */
export function NaturezasDasRubricas({
  rubricas,
  podeGerir,
}: {
  rubricas: readonly { id: string; papel: string | null; naturezaEsocial: string | null; ativa: boolean }[];
  podeGerir: boolean;
}) {
  const ativas = rubricas.filter((r) => r.ativa);
  const semNatureza = ativas.filter((r) => !r.naturezaEsocial?.trim()).length;
  if (semNatureza === 0) return null;
  const conhecidas = naturezasConhecidas(ativas).length;
  const escolha = semNatureza - conhecidas;
  return (
    <Aviso tom="atencao" className="mb-4">
      <p>
        {semNatureza} rubrica(s) ativa(s) sem a natureza do eSocial (Tabela 3): o S-1010 delas fica com pendência.
        {conhecidas > 0 && ` Em ${conhecidas}, o papel da rubrica já diz a natureza.`}
        {escolha > 0 && ` As outras ${escolha} dependem da escolha do escritório: abra a rubrica e informe.`}
      </p>
      {podeGerir && conhecidas > 0 && (
        <div className="mt-3">
          <FormularioDoDp2 acao={preencherNaturezasAction} rotulo={`Preencher ${conhecidas} pelo papel`} rotuloEnviando="Preenchendo…" variante="secondary" tamanho="sm" />
        </div>
      )}
    </Aviso>
  );
}
