// Campos que as janelas das abas de Colaboradores repetem (09/12/2026,
// MEL-1280): o colaborador escolhido digitando (X14), a data e o S-2206.

import { EscolhaComBusca } from "@/components/shared/EscolhaComBusca";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoData } from "@/components/ui/CampoData";
import { Checkbox } from "@/components/ui/Checkbox";

export function CampoDeColaborador({
  id,
  opcoes,
  inicial,
  rotulo = "Colaborador",
  name = "personId",
}: {
  id: string;
  opcoes: readonly { id: string; nome: string; descricao?: string }[];
  inicial?: string;
  rotulo?: string;
  name?: string;
}) {
  const valor = inicial && opcoes.some((o) => o.id === inicial) ? inicial : opcoes.length === 1 ? opcoes[0].id : "";
  return (
    <CampoForm label={rotulo} htmlFor={id} required>
      <EscolhaComBusca id={id} name={name} required defaultValue={valor} placeholder="Digite o nome…" opcoes={opcoes.map((o) => ({ value: o.id, label: o.nome, descricao: o.descricao }))} />
    </CampoForm>
  );
}

export function CampoDeDataObrigatoria({ id, rotulo, name = "data", dica, inicial }: { id: string; rotulo: string; name?: string; dica?: string; inicial?: string }) {
  return (
    <CampoForm label={rotulo} htmlFor={id} required dica={dica}>
      <CampoData id={id} name={name} required defaultValue={inicial} />
    </CampoForm>
  );
}

/** A caixa do S-2206 das mudanças de salário em lote, marcada. */
export function CaixaDoS2206({ id }: { id: string }) {
  return <Checkbox id={id} name="gerarS2206" label="Gerar o S-2206 de cada um (alteração no eSocial)" defaultChecked />;
}

/** Uma grade de campos da janela. */
export function Grade({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-4 sm:grid-cols-2">{children}</div>;
}
