"use client";

import { useId, type ComponentProps } from "react";
import { EscolhaComBusca } from "@/components/shared/EscolhaComBusca";

type Props = Omit<ComponentProps<typeof EscolhaComBusca>, "id" | "lembrarRecentes"> & {
  id?: string;
  /**
   * A chave dos "Recentes" deste navegador — "empresas", a mesma de todos os
   * campos de empresa. `false` desliga (a matriz no cadastro da empresa, onde
   * a última empresa escolhida não ajuda).
   */
  lembrarRecentes?: string | false;
};

/**
 * O campo de empresa de todo formulário (08/12/2026, escolha 19.4 do Kauan):
 * a `EscolhaComBusca` — digita-se o nome ou o CNPJ direto no campo, com as
 * filiais recuadas embaixo da matriz — com o logo e os "Recentes" ligados.
 * As opções vêm de `opcoesDeEmpresa` (`lib/empresas/opcoesDoSeletor`), que já
 * traz logo, CNPJ e matriz. O valor vai pelo `name`, num campo escondido, como
 * no `SearchableSelect` que ele substitui; a action lê igual.
 *
 * Barras de filtro não usam este campo: lá fica o filtro do painel
 * (`FiltrosDaTela`) ou o `SeletorDeEmpresaQueNavega`.
 */
export function CampoDeEmpresa({ id, lembrarRecentes = "empresas", placeholder = "Digite o nome ou o CNPJ…", avatar = true, ...resto }: Props) {
  const reserva = useId();
  return (
    <EscolhaComBusca
      id={id ?? reserva}
      placeholder={placeholder}
      avatar={avatar}
      lembrarRecentes={lembrarRecentes === false ? undefined : lembrarRecentes}
      mensagemObrigatoria="Escolha a empresa na lista."
      {...resto}
    />
  );
}
