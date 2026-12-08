import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { enderecoNoDp, type PessoaForaDaTela } from "@/lib/dp/ciclo";

/**
 * A pessoa pedida pelo atalho (`?pessoa=`) que não está na lista da tela
 * (08/12/2026, BUG-1273): o motivo, e o caminho para a empresa da pessoa
 * quando ela é de outra. Antes a tela abria vazia, sem dizer por quê.
 */
export function AvisoDaPessoaForaDaTela({ fora, tela, personId }: { fora: PessoaForaDaTela | null; tela: "contrato" | "ferias" | "rescisao"; personId: string }) {
  if (!fora) return null;
  return (
    <Aviso tom="atencao" className="mb-4">
      {fora.texto}
      {fora.outraEmpresa && (
        <>
          {" "}
          <Button href={enderecoNoDp(tela, { personId, companyId: fora.outraEmpresa })} variant="link" size="sm">
            Abrir na empresa da pessoa
          </Button>
        </>
      )}
    </Aviso>
  );
}
