"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Lock, Users } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { FilterButtonSection } from "@/components/ui/FilterButton";
import { Popover } from "@/components/ui/Popover";
import { RadioGroup } from "@/components/ui/RadioGroup";
import { useToast } from "@/components/ui/Toast";
import { estadoDeQuemVe, fraseDosAbertos } from "@/lib/drive/tela";
import type { ResultadoDaAcao } from "@/app/(app)/arquivos/actions";

// Quem vê a pasta da empresa (04/12/2026, MEL-1065, alternativa A — "o botão
// diz o estado"). Antes eram duas peças em lados opostos da barra: à esquerda
// um selo ("Compartilhada com o cliente", "O cliente vê, por “Fiscal”") ou o
// texto miúdo "Só a equipe vê esta pasta.", e à direita o "Compartilhar",
// igual nos três casos, que abria uma janela com o interruptor. Agora o botão
// é o estado — "Só a equipe", "No portal do cliente" (bolinha verde) ou "No
// portal, por “Fiscal”" —, e o clique abre a escolha num balão, partindo do
// painel do FilterButton (rótulo em caixa alta e um seletor). A gravação é a
// mesma de antes (`compartilharPasta`), com o "Avisar o cliente agora".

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

type BotaoProps = Omit<FormularioProps, "comTitulo" | "onFechar" | "onCancelar">;

/**
 * O botão da barra da pasta, que diz quem vê, com a seta do balão. Os três
 * desenhos: "Só a equipe" (secundário, cadeado), "No portal do cliente" (tinta
 * da marca e a bolinha verde do sucesso) e "No portal, por “…”" (a mesma
 * tinta, borda tracejada e o ícone de pessoas — vem de outra pasta).
 */
export function BotaoDeQuemVe(props: BotaoProps) {
  const { pasta } = props;
  const estado = estadoDeQuemVe(pasta);
  const titulo = `Quem vê “${pasta.nome}”`;
  return (
    <Popover
      align="right"
      width={340}
      aria-label={titulo}
      trigger={({ open, toggle }) => (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={toggle}
          aria-expanded={open}
          aria-haspopup="dialog"
          data-dica={estado === "herdada" ? `O cliente vê esta pasta por “${pasta.compartilhadaPor}”` : undefined}
          className={
            estado === "equipe"
              ? ""
              : `border-brand/40! bg-brand-subtle text-brand! hover:bg-brand-subtle/70! ${estado === "herdada" ? "border-dashed" : ""}`
          }
        >
          {estado === "equipe" ? (
            <Lock size={14} aria-hidden />
          ) : estado === "portal" ? (
            <span aria-hidden className="size-2 shrink-0 rounded-full bg-success" />
          ) : (
            <Users size={14} aria-hidden />
          )}
          <span className="max-w-56 truncate">
            {estado === "equipe" ? "Só a equipe" : estado === "portal" ? "No portal do cliente" : `No portal, por “${pasta.compartilhadaPor}”`}
          </span>
          <ChevronDown size={14} aria-hidden className={`shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
        </Button>
      )}
    >
      {({ close }) => <FormularioDeQuemVe {...props} comTitulo onFechar={close} />}
    </Popover>
  );
}
