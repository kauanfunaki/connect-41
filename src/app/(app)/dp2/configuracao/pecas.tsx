"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { unstable_rethrow, useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { chamarComSessao } from "@/lib/auth/sessaoNaAcao";
import { FormFooter } from "@/components/ui/FormFooter";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Modal } from "@/components/ui/Modal";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ItemDoMenu } from "@/components/ui/Popover";
import { useToastSeHouver } from "@/components/ui/Toast";
import type { AcaoDoDp2, EstadoDoDp2 } from "@/components/dp2/Formulario";

const comSessao = (acao: AcaoDoDp2, anterior: EstadoDoDp2, dados: FormData) =>
  chamarComSessao(() => acao(anterior, dados), {
    renovar: () => fetch("/api/auth/refresh", { method: "POST" }).then((r) => r.ok),
    falha: (texto) => ({ ok: false, texto }),
    repassar: unstable_rethrow,
  });

/**
 * Um bloco da Configuração da empresa com o rodapé padrão (09/12/2026,
 * MEL-1280, escolha CFG2): cada bloco salva só o seu assunto. Os campos ficam
 * como a pessoa deixou (o envio é por `onSubmit`, sem a limpeza do React), o
 * erro vai no rodapé, perto dos campos, e o sucesso num aviso rápido.
 *
 * `somenteLeitura` é o motivo de a pessoa ver sem poder salvar: os campos
 * ficam desabilitados e o rodapé dá lugar ao motivo.
 */
export function FormularioDoBloco({
  acao,
  escondidos,
  rotulo = "Salvar",
  somenteLeitura,
  children,
}: {
  acao: AcaoDoDp2;
  /** Os campos escondidos do bloco (a empresa, o bloco, o id do cadastro). */
  escondidos: Record<string, string>;
  rotulo?: string;
  somenteLeitura?: string | null;
  children: React.ReactNode;
}) {
  const [estado, enviar, enviando] = useActionState<EstadoDoDp2, FormData>((anterior, dados) => comSessao(acao, anterior, dados), null);
  const avisos = useToastSeHouver();
  const avisado = useRef<EstadoDoDp2>(null);
  useEffect(() => {
    if (!estado?.ok || !avisos || avisado.current === estado) return;
    avisado.current = estado;
    avisos.success(estado.texto);
  }, [estado, avisos]);
  return (
    <form
      className="flex flex-1 flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const dados = new FormData(e.currentTarget);
        startTransition(() => enviar(dados));
      }}
    >
      {Object.entries(escondidos).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <fieldset disabled={!!somenteLeitura || enviando} className="flex min-w-0 flex-col gap-4">
        {children}
      </fieldset>
      {somenteLeitura ? (
        <p className="mt-auto text-helper text-fg-muted">{somenteLeitura}</p>
      ) : (
        <div className="mt-auto">
          <FormFooter
            pending={enviando}
            size="sm"
            submitLabel={rotulo}
            erro={estado && !estado.ok ? estado.texto : undefined}
            nota={estado?.ok && !avisos ? <span role="status" className="text-success-fg">{estado.texto}</span> : undefined}
          />
        </div>
      )}
    </form>
  );
}

/**
 * A janela de cadastro da Configuração (escolha X10): "+ Novo…" e a linha
 * abrem a mesma janela, pelo endereço (`?novo=horario`, `?horario=<id>`), como
 * o `ModalDoDp2`; fechar volta para `fecharHref`. Salvo, fecha e avisa no canto.
 * `largura` para a janela pequena (perfil) e a larga (níveis, com a grade).
 */
export function JanelaDaConfiguracao({
  titulo,
  acao,
  rotulo = "Salvar",
  fecharHref,
  largura = "max-w-2xl",
  children,
}: {
  titulo: string;
  acao?: AcaoDoDp2;
  rotulo?: string;
  fecharHref: string;
  largura?: "max-w-md" | "max-w-lg" | "max-w-2xl" | "max-w-3xl";
  children: React.ReactNode;
}) {
  const router = useRouter();
  const fechar = () => router.push(fecharHref, { scroll: false });
  const [estado, enviar, enviando] = useActionState<EstadoDoDp2, FormData>((anterior, dados) => (acao ? comSessao(acao, anterior, dados) : Promise.resolve(null)), null);
  const avisos = useToastSeHouver();
  const avisado = useRef<EstadoDoDp2>(null);
  useEffect(() => {
    if (!estado?.ok || avisado.current === estado) return;
    avisado.current = estado;
    avisos?.success(estado.texto);
    router.push(fecharHref, { scroll: false });
  }, [estado, avisos, fecharHref, router]);
  return (
    <Modal open onClose={fechar} title={titulo} maxWidth={largura}>
      {acao ? (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const dados = new FormData(e.currentTarget);
            startTransition(() => enviar(dados));
          }}
        >
          {children}
          <FormFooter fixo="modal" pending={enviando} submitLabel={rotulo} onCancel={fechar} erro={estado && !estado.ok ? estado.texto : undefined} />
        </form>
      ) : (
        children
      )}
    </Modal>
  );
}

/**
 * O "⋯" de um cabeçalho (o da aba Folha, o do bloco sindical): cada item leva
 * a um endereço (a janela) ou baixa um arquivo.
 */
export function MenuDeLinks({ rotulo, itens }: { rotulo: string; itens: { rotulo: string; href: string; descricao?: string; download?: boolean }[] }) {
  const router = useRouter();
  return (
    <MenuDeMaisAcoes rotulo={rotulo} size="md" width={260} sempreMenu>
      {({ close }) => (
        <>
          {itens.map((i) =>
            i.download ? (
              <ItemDoMenu key={i.href} href={i.href} download descricao={i.descricao}>
                {i.rotulo}
              </ItemDoMenu>
            ) : (
              <ItemDoMenu
                key={i.href}
                descricao={i.descricao}
                onClick={() => {
                  close();
                  router.push(i.href, { scroll: false });
                }}
              >
                {i.rotulo}
              </ItemDoMenu>
            )
          )}
        </>
      )}
    </MenuDeMaisAcoes>
  );
}

/**
 * O "⋯" da linha de um cadastro (escolha X12): o Excluir, em vermelho, com a
 * confirmação. Travado, mostra o motivo no lugar ("Em 3 contratos: troque o
 * horário deles antes").
 */
export function MenuDaLinha({
  acao,
  campos,
  titulo,
  texto,
  travado,
}: {
  acao: AcaoDoDp2;
  campos: Record<string, string>;
  titulo: string;
  texto: string;
  travado?: string | null;
}) {
  const [perguntando, setPerguntando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [falha, setFalha] = useState<string | null>(null);
  const avisos = useToastSeHouver();
  const router = useRouter();
  async function excluir() {
    setEnviando(true);
    setFalha(null);
    const dados = new FormData();
    for (const [k, v] of Object.entries(campos)) dados.set(k, v);
    const r = await comSessao(acao, null, dados);
    setEnviando(false);
    if (r && !r.ok) {
      setFalha(r.texto);
      return;
    }
    setPerguntando(false);
    if (r?.ok) avisos?.success(r.texto);
    router.refresh();
  }
  return (
    <>
      <MenuDeMaisAcoes sempreMenu width={240}>
        {({ close }) => (
          <ItemDoMenu
            icone={<Trash2 />}
            danger
            disabled={!!travado}
            descricao={travado ?? undefined}
            onClick={() => {
              close();
              setPerguntando(true);
            }}
          >
            Excluir
          </ItemDoMenu>
        )}
      </MenuDeMaisAcoes>
      <ConfirmDialog
        open={perguntando}
        title={titulo}
        description={texto}
        confirmLabel="Excluir"
        pendingLabel="Excluindo…"
        destructive
        pending={enviando}
        error={falha}
        onConfirm={excluir}
        onCancel={() => {
          setPerguntando(false);
          setFalha(null);
        }}
      />
    </>
  );
}

/**
 * A linha da lista que abre o cadastro (escolha X9: sem coluna "Abrir →", a
 * linha inteira abre). O nome continua um link, para o teclado; o clique em
 * botão, link ou no "⋯" (e no que ele abre por cima) não abre a linha.
 */
export function LinhaQueAbre({ href, children }: { href: string; children: React.ReactNode }) {
  const router = useRouter();
  return (
    <tr
      className="cursor-pointer border-b border-border-soft hover:bg-surface-hover"
      onClick={(e) => {
        const alvo = e.target as HTMLElement;
        if (!e.currentTarget.contains(alvo) || alvo.closest("a, button, input, label, [role='menu'], [role='dialog']")) return;
        router.push(href, { scroll: false });
      }}
    >
      {children}
    </tr>
  );
}
