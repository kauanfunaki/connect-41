"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Folder, FolderLock, Pencil, Plus, Users } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Input } from "@/components/ui/Input";
import { CampoForm } from "@/components/ui/CampoForm";
import { Checkbox } from "@/components/ui/Checkbox";
import { FormFooter } from "@/components/ui/FormFooter";
import { Switch } from "@/components/ui/Switch";
import { Selo } from "@/components/ui/Selo";
import { useToast } from "@/components/ui/Toast";
import { EscolhaMultipla } from "@/components/shared/EscolhaMultipla";
import { seloDosSetores, type SetorNaTela } from "@/lib/drive/tela";
import {
  alternarPastaDoModelo,
  criarPastaDoModelo,
  editarPastaDoModelo,
  moverPastaDoModelo,
  type ResultadoDoModelo,
} from "@/app/(app)/arquivos/modelo/actions";

type PastaDoModeloNaTela = {
  id: string;
  nome: string;
  /** Os setores que veem a pasta em cada empresa (11/12/2026, MIG-1120). Vazia = aberta. */
  setores: SetorNaTela[];
  compartilhada: boolean;
  ativa: boolean;
};

/**
 * "+ Nova pasta no modelo", à direita do título da tela, abrindo a janela (P19,
 * 15/10/2026): ficava numa fileira própria acima da lista.
 */
export function NovaPastaNoModelo({ setores }: { setores: SetorNaTela[] }) {
  const router = useRouter();
  const toast = useToast();
  const [aberta, setAberta] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();

  return (
    <>
      <Button
        type="button"
        onClick={() => {
          setErro(null);
          setAberta(true);
        }}
      >
        <Plus size={14} /> Nova pasta no modelo
      </Button>
      {aberta && (
        <FormularioDoModelo
          inicial={null}
          setores={setores}
          erro={erro}
          pendente={pendente}
          onClose={() => setAberta(false)}
          onSalvar={(dados) => {
            setErro(null);
            startTransition(async () => {
              const r = await criarPastaDoModelo(dados);
              if ("error" in r) {
                setErro(r.error);
                return;
              }
              setAberta(false);
              toast.success("Pasta incluída no modelo.");
              router.refresh();
            });
          }}
        />
      )}
    </>
  );
}

export function ModeloDePastas({ pastas, setores }: { pastas: PastaDoModeloNaTela[]; setores: SetorNaTela[] }) {
  const router = useRouter();
  const toast = useToast();
  const [editando, setEditando] = useState<PastaDoModeloNaTela | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();

  function rodar(acao: () => Promise<ResultadoDoModelo>, sucesso: string | null, fechar = false) {
    setErro(null);
    startTransition(async () => {
      const r = await acao();
      if ("error" in r) {
        if (fechar) setErro(r.error);
        else toast.error(r.error);
        return;
      }
      if (fechar) setEditando(null);
      if (sucesso) toast.success(sucesso);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <ul className="bg-surface border border-border rounded-lg shadow-xs divide-y divide-border">
        {pastas.map((p, i) => {
          const Icone = p.setores.length > 0 ? FolderLock : Folder;
          return (
            <li key={p.id} className={`flex flex-wrap items-center gap-3 px-3 py-2.5 ${p.ativa ? "" : "opacity-60"}`}>
              <Icone size={18} className="text-fg-muted shrink-0" aria-hidden />
              <div className="min-w-0 flex-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-fs-3 font-medium text-fg">{p.nome}</span>
                {p.setores.length > 0 && <Selo tom="atencao">{seloDosSetores(p.setores)}</Selo>}
                {p.compartilhada && (
                  <Selo tom="marca">
                    <Users size={10} aria-hidden /> Nasce no portal
                  </Selo>
                )}
                {!p.ativa && <Selo tom="neutro">Desligada</Selo>}
              </div>
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Subir ${p.nome}`}
                  disabled={i === 0 || pendente}
                  onClick={() => rodar(() => moverPastaDoModelo(p.id, "subir"), null)}
                >
                  <ArrowUp size={14} />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Descer ${p.nome}`}
                  disabled={i === pastas.length - 1 || pendente}
                  onClick={() => rodar(() => moverPastaDoModelo(p.id, "descer"), null)}
                >
                  <ArrowDown size={14} />
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="xs"
                  onClick={() => {
                    setErro(null);
                    setEditando(p);
                  }}
                >
                  <Pencil size={12} /> Editar
                </Button>
                {/* Liga/desliga é interruptor (15/10/2026): era o par de botões
                    "Desligar/Ligar", que mostrava a ação e não o estado. */}
                <Switch
                  size="sm"
                  checked={p.ativa}
                  disabled={pendente}
                  rotulo="No modelo"
                  aria-label={`${p.nome} no modelo`}
                  className="ml-1.5"
                  onCheckedChange={() => rodar(() => alternarPastaDoModelo(p.id), p.ativa ? "Pasta desligada no modelo." : "Pasta ligada no modelo.")}
                />
              </div>
            </li>
          );
        })}
      </ul>

      {editando && (
        <FormularioDoModelo
          key={editando.id}
          inicial={editando}
          setores={setores}
          erro={erro}
          pendente={pendente}
          onClose={() => setEditando(null)}
          onSalvar={(dados) => rodar(() => editarPastaDoModelo(editando.id, dados), "Pasta do modelo atualizada.", true)}
        />
      )}
    </div>
  );
}

function FormularioDoModelo({
  inicial,
  setores,
  erro,
  pendente,
  onClose,
  onSalvar,
}: {
  inicial: PastaDoModeloNaTela | null;
  setores: SetorNaTela[];
  erro: string | null;
  pendente: boolean;
  onClose: () => void;
  onSalvar: (dados: { nome: string; setores: string[]; compartilhada: boolean }) => void;
}) {
  const [nome, setNome] = useState(inicial?.nome ?? "");
  const [escolhidos, setEscolhidos] = useState<string[]>(inicial?.setores.map((s) => s.code) ?? []);
  // Setor já na pasta que foi desligado continua na escolha, para não sumir sem aviso.
  const ativos = new Set(setores.map((s) => s.code));
  const opcoes = [...setores, ...(inicial?.setores.filter((s) => !ativos.has(s.code)) ?? [])].map((s) => ({ value: s.code, label: s.label }));
  const [compartilhada, setCompartilhada] = useState(inicial?.compartilhada ?? false);
  return (
    <Modal open onClose={onClose} title={inicial ? "Editar pasta do modelo" : "Nova pasta no modelo"}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSalvar({ nome, setores: escolhidos, compartilhada });
        }}
      >
        <CampoForm label="Nome" htmlFor="modelo-nome" required>
          <Input id="modelo-nome" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} autoFocus />
        </CampoForm>
        <CampoForm
          label="Quem vê"
          htmlFor="modelo-setor"
          dica="Só quem é de um dos setores escolhidos vê a pasta. Em branco, todos que veem a empresa. Não muda a empresa em que os setores foram trocados no “Compartilhar” da pasta."
        >
          <EscolhaMultipla id="modelo-setor" opcoes={opcoes} valores={escolhidos} onChange={setEscolhidos} placeholder="Todos que veem a empresa" />
        </CampoForm>
        <Checkbox
          id="modelo-compartilhada"
          checked={compartilhada}
          onChange={(e) => setCompartilhada(e.target.checked)}
          label="Nasce compartilhada com o cliente"
        />
        {/* O rodapé padrão das janelas, com o erro ao lado dos botões (P19, 15/10/2026). */}
        <FormFooter
          pending={pendente}
          submitLabel={inicial ? "Salvar" : "Incluir no modelo"}
          onCancel={onClose}
          erro={erro}
          submitDisabled={!nome.trim()}
        />
      </form>
    </Modal>
  );
}
