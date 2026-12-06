"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Inbox, Users } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { FilterButtonSection } from "@/components/ui/FilterButton";
import { RadioGroup } from "@/components/ui/RadioGroup";
import { Selo } from "@/components/ui/Selo";
import { useToast } from "@/components/ui/Toast";
import { estadoDeQuemVe, fraseDosAbertos } from "@/lib/drive/tela";
import type { ResultadoDaAcao } from "@/app/(app)/arquivos/actions";

// Quem vê a pasta da empresa. De 04/12/2026 (MEL-1065) a 06/12/2026 era um
// botão na barra da pasta que dizia o estado e abria a troca num balão. Desde
// 06/12/2026 (MEL-1139, alternativa A dos Ajustes Connect, ponto 9) dentro da
// pasta fica só o selo (`SeloDeQuemVe`), e a troca é no "⋯ › Compartilhar" da
// linha da pasta, na tela de cima (`DialogoDeCompartilhar`). A gravação é a
// mesma (`compartilharPasta`), com o "Avisar o cliente agora".

export type PastaDoQuemVe = {
  id: string;
  nome: string;
  compartilhada: boolean;
  /** Nome da pasta de cima que já leva esta ao portal. */
  compartilhadaPor: string | null;
  /** "Enviados pelo cliente": sempre no portal, só dá para avisar. */
  enviados: boolean;
};

type Escolha = "equipe" | "portal";

type FormularioProps = {
  pasta: PastaDoQuemVe;
  /** O endereço da pasta de cima, quando o cliente vê esta por ela. */
  hrefDaPastaDeCima?: string | null;
  /** A linha "O cliente abriu N dos M arquivos.", quando há o dado. */
  abertos?: { abertos: number | null; total: number } | null;
  /** Quem só lê vê o estado, sem salvar. */
  podeMexer: boolean;
  /** No balão, o título vai no rótulo em caixa alta; na janela, ele é o título dela. */
  comTitulo?: boolean;
  salvar: (compartilhar: boolean, avisar: boolean) => Promise<ResultadoDaAcao>;
  /** Depois de salvar, e ao seguir o link da pasta de cima. */
  onFechar: () => void;
  /** Na janela, o "Cancelar" ao lado do "Salvar". */
  onCancelar?: () => void;
};

/** A escolha de quem vê, para o balão do botão e para a janela do "⋯" das subpastas. */
export function FormularioDeQuemVe({ pasta, hrefDaPastaDeCima, abertos, podeMexer, comTitulo = false, salvar, onFechar, onCancelar }: FormularioProps) {
  const router = useRouter();
  const toast = useToast();
  const idDoAviso = useId();
  const [escolha, setEscolha] = useState<Escolha>(pasta.compartilhada || pasta.enviados ? "portal" : "equipe");
  const [avisar, setAvisar] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();

  const fixa = pasta.enviados;
  const clienteVe = escolha === "portal" || pasta.compartilhadaPor !== null;
  const linhaDosAbertos = abertos ? fraseDosAbertos(abertos.abertos, abertos.total) : null;

  const nota = fixa ? (
    "Esta pasta fica sempre no portal: é onde cai o que o cliente envia."
  ) : pasta.compartilhadaPor ? (
    <>
      O cliente já vê esta pasta porque “{pasta.compartilhadaPor}”, acima dela, está no portal.
      {hrefDaPastaDeCima && (
        <>
          {" "}
          <Button href={hrefDaPastaDeCima} variant="link" onClick={onFechar}>
            Abrir “{pasta.compartilhadaPor}”
          </Button>
        </>
      )}
    </>
  ) : null;

  const radios = (
    <RadioGroup<Escolha>
      aria-label={`Quem vê “${pasta.nome}”`}
      valor={escolha}
      onChange={setEscolha}
      disabled={fixa || !podeMexer || pendente}
      opcoes={[
        {
          valor: "equipe",
          rotulo: "Só a equipe",
          descricao: pasta.compartilhadaPor
            ? `O cliente continua vendo a pasta por “${pasta.compartilhadaPor}”.`
            : "O cliente não encontra a pasta no portal.",
        },
        {
          valor: "portal",
          rotulo: "A equipe e o cliente, no portal",
          descricao: "Ele vê a pasta e o que tem dentro, e pode baixar. Não muda nem apaga nada.",
        },
      ]}
    />
  );

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        setErro(null);
        const compartilhar = escolha === "portal";
        startTransition(async () => {
          const r = await salvar(compartilhar, avisar);
          if ("error" in r) {
            setErro(r.error);
            return;
          }
          const sucesso = compartilhar ? "Pasta no portal do cliente." : "A pasta saiu do portal.";
          toast.success(r.aviso ? `${sucesso} ${r.aviso}` : sucesso);
          onFechar();
          router.refresh();
        });
      }}
    >
      {comTitulo ? <FilterButtonSection label={`Quem vê “${pasta.nome}”`}>{radios}</FilterButtonSection> : radios}
      {nota && <p className="text-helper text-fg-secondary">{nota}</p>}
      {linhaDosAbertos && <p className="text-helper text-fg-muted tabular-nums">{linhaDosAbertos}</p>}
      {erro && (
        <p className="text-helper text-danger" role="alert">
          {erro}
        </p>
      )}
      {podeMexer && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {clienteVe ? (
            <Checkbox id={idDoAviso} checked={avisar} onChange={(e) => setAvisar(e.target.checked)} label="Avisar o cliente agora" />
          ) : (
            <span aria-hidden />
          )}
          <div className="ml-auto flex gap-2">
            {onCancelar && (
              <Button type="button" variant="secondary" size="sm" onClick={onCancelar} disabled={pendente}>
                Cancelar
              </Button>
            )}
            <Button type="submit" size="sm" loading={pendente}>
              {avisar && clienteVe ? "Salvar e avisar" : "Salvar"}
            </Button>
          </div>
        </div>
      )}
    </form>
  );
}

/**
 * Quem vê a pasta, em selo (06/12/2026, MEL-1139): "Só a equipe" (neutro),
 * "No portal" (marca, com as pessoas), "Do cliente" ("Enviados pelo cliente",
 * que fica sempre no portal) ou "No portal" por uma pasta de cima, que a dica
 * nomeia. É rótulo, não botão: a troca é no "⋯ › Compartilhar" da linha da
 * pasta, e `ondeTrocar` diz isso na dica, para quem procura dentro da pasta.
 *
 * `longo`: no título da pasta aberta, o nome inteiro ("No portal do cliente",
 * "No portal, por “Fiscal”"); na linha da lista, o curto.
 */
export function SeloDeQuemVe({
  pasta,
  abertos,
  ondeTrocar,
  longo = false,
}: {
  pasta: Pick<PastaDoQuemVe, "compartilhada" | "compartilhadaPor" | "enviados">;
  /** "O cliente abriu N dos M arquivos.", que era a linha do balão. */
  abertos?: { abertos: number | null; total: number } | null;
  ondeTrocar?: string;
  longo?: boolean;
}) {
  const estado = estadoDeQuemVe(pasta);
  const frase = (...partes: (string | null | undefined)[]) => partes.filter(Boolean).join(" ");
  const linhaDosAbertos = abertos ? fraseDosAbertos(abertos.abertos, abertos.total) : null;

  if (pasta.enviados) {
    return (
      <Selo tom="marca" icone={<Inbox />} dica={frase("O que o cliente envia pelo portal cai aqui. A pasta fica sempre no portal.", linhaDosAbertos)}>
        Do cliente
      </Selo>
    );
  }
  if (estado === "equipe") {
    return (
      <Selo tom="neutro" dica={frase("O cliente não vê esta pasta no portal.", ondeTrocar)}>
        Só a equipe
      </Selo>
    );
  }
  const porCima = estado === "herdada" ? `O cliente vê esta pasta porque “${pasta.compartilhadaPor}”, acima dela, está no portal.` : null;
  return (
    <Selo tom="marca" icone={<Users />} dica={frase(porCima ?? "O cliente vê esta pasta e o que tem dentro, no portal.", linhaDosAbertos, ondeTrocar)}>
      <span className="max-w-56 truncate">
        {!longo ? "No portal" : estado === "herdada" ? `No portal, por “${pasta.compartilhadaPor}”` : "No portal do cliente"}
      </span>
    </Selo>
  );
}
