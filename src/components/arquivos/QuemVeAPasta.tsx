"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Inbox, Users } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { Checkbox } from "@/components/ui/Checkbox";
import { RadioGroup } from "@/components/ui/RadioGroup";
import { Selo } from "@/components/ui/Selo";
import { useToast } from "@/components/ui/Toast";
import { EscolhaMultipla } from "@/components/shared/EscolhaMultipla";
import { avisoDosDeCima, estadoDeQuemVe, fraseDosAbertos, juntarRotulos, type SetorNaTela } from "@/lib/drive/tela";
import type { Compartilhamento, ResultadoDaAcao } from "@/app/(app)/arquivos/actions";

// Quem vê a pasta. De 04/12/2026 (MEL-1065) a 06/12/2026 era um botão na barra
// da pasta que dizia o estado e abria a troca num balão. Desde 06/12/2026
// (MEL-1139, alternativa A dos Ajustes Connect, ponto 9) dentro da pasta o
// estado é um selo (`SeloDeQuemVe`), e a troca é no "⋯ › Compartilhar"
// (`DialogoDeCompartilhar`). Desde 16/12/2026 (MEL-1394) a mesma janela
// escolhe os setores da equipe, que ficavam num item à parte, o "Quem vê".

export type PastaDoQuemVe = {
  id: string;
  nome: string;
  compartilhada: boolean;
  /** Nome da pasta de cima que já leva esta ao portal. */
  compartilhadaPor: string | null;
  /** "Enviados pelo cliente": sempre no portal, só dá para avisar. */
  enviados: boolean;
  /** Pasta de empresa, que tem cliente. As do escritório não vão ao portal. */
  daEmpresa: boolean;
  /** Os setores que veem a pasta hoje. Vazia = toda a equipe. */
  setores: SetorNaTela[];
  /** Os setores que dá para pôr na lista. */
  opcoesDeSetor: SetorNaTela[];
  /** Os códigos que quem está na tela pode tirar da lista. */
  podeTirar: string[];
  /** Quem está na tela muda os setores desta pasta (na do modelo, só o administrador). */
  podeTrocarSetores: boolean;
  /** As pastas de cima que só alguns setores veem. */
  deCima: { nome: string; setores: SetorNaTela[] }[];
};

type Equipe = "toda" | "setores";

type FormularioProps = {
  pasta: PastaDoQuemVe;
  /** O endereço da pasta de cima, quando o cliente vê esta por ela. */
  hrefDaPastaDeCima?: string | null;
  salvar: (escolha: Compartilhamento) => Promise<ResultadoDaAcao>;
  /** Depois de salvar, e ao seguir o link da pasta de cima. */
  onFechar: () => void;
  onCancelar: () => void;
};

/** A escolha de quem vê: os setores da equipe e o cliente, no portal. */
export function FormularioDeQuemVe({ pasta, hrefDaPastaDeCima, salvar, onFechar, onCancelar }: FormularioProps) {
  const router = useRouter();
  const toast = useToast();
  const id = useId();
  // O setor que quem troca não pode tirar fica na lista, dito embaixo do campo.
  const ficam = pasta.setores.filter((s) => !pasta.podeTirar.includes(s.code));
  const naoSai = new Set(ficam.map((s) => s.code));
  const opcoes = juntarOpcoes(pasta.opcoesDeSetor, pasta.setores).filter((s) => !naoSai.has(s.code));
  const [equipe, setEquipe] = useState<Equipe>(pasta.setores.length > 0 ? "setores" : "toda");
  const [escolhidos, setEscolhidos] = useState<string[]>(pasta.setores.filter((s) => !naoSai.has(s.code)).map((s) => s.code));
  const [noPortal, setNoPortal] = useState(pasta.compartilhada || pasta.enviados);
  const [avisar, setAvisar] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();

  const lista = [...ficam, ...opcoes.filter((s) => escolhidos.includes(s.code))];
  const faltaEscolher = equipe === "setores" && lista.length === 0;
  const avisoDeCima = equipe === "setores" ? avisoDosDeCima(lista, pasta.deCima) : null;
  const clienteVe = pasta.daEmpresa && (noPortal || pasta.compartilhadaPor !== null);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        setErro(null);
        if (pasta.podeTrocarSetores && faltaEscolher) {
          setErro("Escolha ao menos um setor, ou volte para “Toda a equipe”.");
          return;
        }
        startTransition(async () => {
          const r = await salvar({
            noPortal: pasta.daEmpresa && noPortal,
            avisar: avisar && clienteVe,
            ...(pasta.podeTrocarSetores ? { setores: equipe === "setores" ? lista.map((s) => s.code) : [] } : {}),
          });
          if ("error" in r) {
            setErro(r.error);
            return;
          }
          toast.success(r.aviso ? `Compartilhamento salvo. ${r.aviso}` : "Compartilhamento salvo.");
          onFechar();
          router.refresh();
        });
      }}
    >
      {!pasta.enviados && (
        <div className="flex flex-col gap-3">
          <RadioGroup<Equipe>
            legenda="Na equipe"
            valor={equipe}
            onChange={(v) => {
              setEquipe(v);
              setErro(null);
            }}
            disabled={!pasta.podeTrocarSetores || pendente}
            opcoes={[
              {
                valor: "toda",
                rotulo: "Toda a equipe",
                descricao: pasta.daEmpresa ? "Todos que veem a empresa." : "Todos que abrem os Arquivos.",
                // Abrir a todos tira os setores da lista, e alguns não são de quem troca.
                disabled: ficam.length > 0,
              },
              {
                valor: "setores",
                rotulo: "Só alguns setores",
                descricao: "Quem é de um deles vê a pasta e tudo que está dentro. Os outros não a encontram.",
              },
            ]}
          />
          {equipe === "setores" && pasta.podeTrocarSetores && (
            <CampoForm label="Setores" htmlFor={`${id}-setores`} required>
              <EscolhaMultipla
                id={`${id}-setores`}
                opcoes={opcoes.map((s) => ({ value: s.code, label: s.label }))}
                valores={escolhidos}
                onChange={(v) => {
                  setEscolhidos(v);
                  setErro(null);
                }}
                placeholder={ficam.length > 0 ? "Incluir outro setor" : "Escolha os setores"}
              />
            </CampoForm>
          )}
          {ficam.length > 0 && pasta.podeTrocarSetores && (
            <p className="text-helper text-fg-secondary">
              {juntarRotulos(ficam.map((s) => s.label))} {ficam.length === 1 ? "continua" : "continuam"} na lista: só quem é do setor, ou o administrador, tira.
            </p>
          )}
          {!pasta.podeTrocarSetores && (
            <p className="text-helper text-fg-secondary">
              {pasta.setores.length > 0 && `Hoje: ${juntarRotulos(pasta.setores.map((s) => s.label))}. `}
              Esta pasta é do modelo do escritório: só o administrador muda os setores.
            </p>
          )}
          {avisoDeCima && <Aviso tom="atencao">{avisoDeCima}</Aviso>}
        </div>
      )}

      {pasta.daEmpresa && (
        <div className="flex flex-col gap-2">
          <Checkbox
            id={`${id}-portal`}
            checked={noPortal}
            disabled={pasta.enviados || pendente}
            onChange={(e) => setNoPortal(e.target.checked)}
            label="O cliente também vê, no portal"
            helper={pasta.enviados ? "Esta pasta fica sempre no portal: é onde cai o que o cliente envia." : "Ele vê a pasta e o que tem dentro, e pode baixar. Não muda nem apaga nada."}
          />
          {pasta.compartilhadaPor && !pasta.enviados && (
            <p className="text-helper text-fg-secondary">
              O cliente já vê esta pasta porque “{pasta.compartilhadaPor}”, acima dela, está no portal.
              {hrefDaPastaDeCima && (
                <>
                  {" "}
                  <Button href={hrefDaPastaDeCima} variant="link" onClick={onFechar}>
                    Abrir “{pasta.compartilhadaPor}”
                  </Button>
                </>
              )}
            </p>
          )}
          {clienteVe && <Checkbox id={`${id}-aviso`} checked={avisar} onChange={(e) => setAvisar(e.target.checked)} label="Avisar o cliente agora" />}
        </div>
      )}

      {erro && (
        <p className="text-helper text-danger" role="alert">
          {erro}
        </p>
      )}
      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="secondary" size="sm" onClick={onCancelar} disabled={pendente}>
          Cancelar
        </Button>
        <Button type="submit" size="sm" loading={pendente}>
          {avisar && clienteVe ? "Salvar e avisar" : "Salvar"}
        </Button>
      </div>
    </form>
  );
}

/** Os setores ativos mais os que já estão na pasta: um que foi desligado não some sem aviso. */
function juntarOpcoes(ativos: readonly SetorNaTela[], daPasta: readonly SetorNaTela[]): SetorNaTela[] {
  const tem = new Set(ativos.map((s) => s.code));
  return [...ativos, ...daPasta.filter((s) => !tem.has(s.code))];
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
