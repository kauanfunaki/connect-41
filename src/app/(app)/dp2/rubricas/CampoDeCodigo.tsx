"use client";

import { useState } from "react";
import { CampoForm } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { EscolhaComBusca, type BuscaDaEscolha } from "@/components/shared/EscolhaComBusca";
import type { Opcao } from "@/components/shared/SearchableSelect";

/**
 * Um código escolhido numa lista com busca (09/12/2026, MEL-1280, escolhas
 * RUB3, RUB4 e X6 da página de opções do DP): a natureza e as incidências do
 * eSocial (Tabelas 3, 21, 22 e 23) e as contas contábeis da rubrica, que eram
 * digitadas. Digita-se o nome ou o código; "Digitar outro código" troca pelo
 * campo de texto, para o código que a lista não tem (e o campo já começa
 * assim quando o valor gravado não está nela).
 *
 * O formulário recebe o código no `name`, como antes; vazio é "o Connect
 * sugere" (`sugestao`, no lugar do texto do campo).
 */
export function CampoDeCodigo({
  id,
  name,
  rotulo,
  dica,
  valor,
  opcoes = [],
  buscar,
  sugestao,
  maxLength,
  inputMode,
}: {
  id: string;
  name: string;
  rotulo: string;
  dica?: string;
  valor: string;
  opcoes?: Opcao[];
  /** A lista vem do servidor a cada termo (o plano de contas). */
  buscar?: BuscaDaEscolha;
  /** "O Connect sugere: 11 · Base de cálculo: mensal" — o que vale com o campo vazio. */
  sugestao?: string;
  maxLength: number;
  inputMode?: "numeric" | "text";
}) {
  const [digitando, setDigitando] = useState(() => !buscar && valor !== "" && !opcoes.some((o) => o.value === valor));
  return (
    <CampoForm label={rotulo} htmlFor={id} dica={dica}>
      {digitando ? (
        <Input id={id} name={name} maxLength={maxLength} inputMode={inputMode} defaultValue={valor} placeholder={sugestao} />
      ) : (
        <EscolhaComBusca
          id={id}
          name={name}
          opcoes={opcoes}
          buscar={buscar}
          defaultValue={valor}
          placeholder={sugestao ?? "Digite o nome ou o código…"}
          vazioLabel={sugestao ? "Deixar o Connect sugerir" : "Nenhuma"}
        />
      )}
      <Button type="button" variant="linkMuted" className="mt-1 text-helper" onClick={() => setDigitando((d) => !d)}>
        {digitando ? "Escolher da lista" : "Digitar outro código"}
      </Button>
    </CampoForm>
  );
}
