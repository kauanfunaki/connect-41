import { CampoForm } from "@/components/ui/CampoForm";
import { EscolhaComBusca } from "@/components/shared/EscolhaComBusca";

export type PessoaDoEvento = { id: string; name: string };

/**
 * O colaborador das janelas do eSocial (09/12/2026, MEL-1280, escolha X14):
 * escolhido digitando o nome, e já escolhido quando se chega pela ficha da
 * pessoa ou pelo aviso do Painel (`?pessoa=`). Era um seletor simples
 * ("Escolha…") repetido em cada formulário.
 */
export function CampoDoColaborador({
  id,
  pessoas,
  escolhida,
  rotulo = "Colaborador",
  className,
}: {
  id: string;
  pessoas: PessoaDoEvento[];
  /** O `?pessoa=` da URL; vale só se a pessoa está na lista. */
  escolhida?: string | null;
  rotulo?: string;
  className?: string;
}) {
  const padrao = escolhida && pessoas.some((p) => p.id === escolhida) ? escolhida : "";
  return (
    <CampoForm label={rotulo} htmlFor={id} required className={className}>
      <EscolhaComBusca
        id={id}
        name="personId"
        opcoes={pessoas.map((p) => ({ value: p.id, label: p.name }))}
        defaultValue={padrao}
        placeholder="Digite o nome…"
        mensagemObrigatoria="Escolha o colaborador."
        required
      />
    </CampoForm>
  );
}
