"use client";

import { useId, useState, useTransition } from "react";
import { Plus, Trash2 } from "lucide-react";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { FormFooter } from "@/components/ui/FormFooter";
import { FormSection } from "@/components/ui/FormSection";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { LinhaDeAjuste } from "@/components/ui/LinhaDeAjuste";
import { Modal } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import { SeletorDeSetores } from "@/components/ui/SeletorDeSetores";
import { Textarea } from "@/components/ui/Textarea";
import { useToast } from "@/components/ui/Toast";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { salvarModelo } from "@/app/(app)/controladoria/modelos-actions";
import type { CampoDoModelo } from "@/lib/handoffTemplates";
import { NOME_MAXIMO, PERGUNTAS_POR_MODELO, PERGUNTA_MAXIMA, TIPOS_DE_PERGUNTA, type DadosDoModelo } from "@/lib/transferencias/modelos";
import type { ModeloNaTela, SetorNaTela } from "./ModelosDeTransferencia";

/** As tarefas e as opções são escritas uma por linha. */
type Pergunta = { chave: string; rotulo: string; tipo: CampoDoModelo["tipo"]; opcoes: string };
type Estado = {
  label: string;
  exigeContrato: boolean;
  setores: string[];
  tarefas: Record<string, string>;
  perguntas: Pergunta[];
  comPrazo: boolean;
  prazo: string;
  dica: string;
  nota: string;
};

const linhas = (texto: string) => texto.split("\n").map((l) => l.trim()).filter(Boolean);

const estadoInicial = (m: ModeloNaTela | null): Estado => ({
  label: m?.label ?? "",
  exigeContrato: Boolean(m?.exigeContrato),
  setores: m?.setores.map((s) => s.setor) ?? [],
  tarefas: Object.fromEntries(m?.setores.map((s) => [s.setor, s.tarefas.join("\n")]) ?? []),
  perguntas: m?.campos.map((c) => ({ chave: c.chave, rotulo: c.rotulo, tipo: c.tipo, opcoes: (c.opcoes ?? []).join("\n") })) ?? [],
  comPrazo: Boolean(m?.prazo),
  prazo: m?.prazo?.rotulo ?? "Prazo",
  dica: m?.dicaDaDescricao ?? "",
  nota: m?.notaDoCadastro ?? "",
});

const paraGravar = (e: Estado): DadosDoModelo => ({
  label: e.label,
  exigeContrato: e.exigeContrato,
  setores: e.setores.map((setor) => ({ setor, tarefas: linhas(e.tarefas[setor] ?? "") })),
  campos: e.perguntas.map((p) => ({ chave: p.chave, rotulo: p.rotulo, tipo: p.tipo, ...(p.tipo === "opcoes" ? { opcoes: linhas(p.opcoes) } : {}) })),
  prazo: e.comPrazo ? e.prazo : null,
  dicaDaDescricao: e.dica,
  notaDoCadastro: e.nota,
});

/** Criar ou editar um modelo de transferência (17/12/2026, FUN-1439). */
export function JanelaDoModelo({ modelo, setores, aoFechar }: { modelo: ModeloNaTela | null; setores: SetorNaTela[]; aoFechar: () => void }) {
  const id = useId();
  const toast = useToast();
  const [inicial] = useState(() => estadoInicial(modelo));
  const [e, setE] = useState(inicial);
  const [erro, setErro] = useState<string | null>(null);
  const [descartar, setDescartar] = useState(false);
  const [salvando, iniciar] = useTransition();
  const mudar = (parte: Partial<Estado>) => setE((atual) => ({ ...atual, ...parte }));
  const mudarPergunta = (chave: string, parte: Partial<Pergunta>) =>
    setE((atual) => ({ ...atual, perguntas: atual.perguntas.map((p) => (p.chave === chave ? { ...p, ...parte } : p)) }));

  function pedirParaFechar() {
    if (salvando) return;
    if (JSON.stringify(e) !== JSON.stringify(inicial)) setDescartar(true);
    else aoFechar();
  }

  function salvar(ev: React.FormEvent) {
    ev.preventDefault();
    setErro(null);
    iniciar(async () => {
      const r = await salvarModelo(modelo?.key ?? null, paraGravar(e));
      if (!r.ok) return setErro(r.erro);
      toast.success(modelo ? "Modelo salvo." : "Modelo criado.");
      aoFechar();
    });
  }

  return (
    <>
      <Modal open onClose={pedirParaFechar} title={modelo ? "Editar modelo de transferência" : "Novo modelo de transferência"} maxWidth="max-w-3xl">
        <form onSubmit={salvar} className="space-y-5">
          <p className="text-ui text-fg-secondary">Vale para as próximas transferências. As já enviadas não mudam.</p>
          <CampoForm label="Nome do modelo" htmlFor={`${id}-nome`} required helper="É o assunto que aparece na transferência.">
            <Input id={`${id}-nome`} value={e.label} maxLength={NOME_MAXIMO} required onChange={(ev) => mudar({ label: ev.target.value })} />
          </CampoForm>

          <div className="divide-y divide-border rounded-lg border border-border">
            <LinhaDeAjuste
              titulo="Exigir o contrato de prestação de serviço"
              dica="Quem abre a transferência só consegue enviar com o contrato anexado. Use quando entra um cliente ou um CNPJ novo."
              ligado={e.exigeContrato}
              aoMudar={(exigeContrato) => mudar({ exigeContrato })}
              desligado="A transferência é enviada sem o contrato."
            />
            <LinhaDeAjuste
              titulo="Pedir um prazo"
              dica="Mostra um campo de data. A transferência avisa quando o prazo está perto de vencer."
              ligado={e.comPrazo}
              aoMudar={(comPrazo) => mudar({ comPrazo })}
              desligado="Este modelo não pergunta o prazo."
            >
              <CampoForm label="Nome do prazo" htmlFor={`${id}-prazo`} required className="sm:max-w-sm">
                <Input id={`${id}-prazo`} value={e.prazo} maxLength={80} onChange={(ev) => mudar({ prazo: ev.target.value })} />
              </CampoForm>
            </LinhaDeAjuste>
          </div>

          <FormSection title="Setores e tarefas" descricao="Quem pede ainda pode mudar os setores e as tarefas antes de enviar.">
            <SeletorDeSetores
              rotulo="Setores que recebem"
              opcoes={setores.map((s) => ({ value: s.value, label: s.label, cor: s.color }))}
              valor={e.setores}
              onChange={(marcados) => mudar({ setores: marcados })}
              className="sm:max-w-md"
            />
            {e.setores.length === 0 && <VazioDeSecao>Sem setor marcado, quem pede escolhe os setores.</VazioDeSecao>}
            {e.setores.map((codigo) => {
              const s = setores.find((o) => o.value === codigo);
              const quantas = linhas(e.tarefas[codigo] ?? "").length;
              const nome = s?.label ?? codigo;
              return (
                <BlocoRecolhivel key={codigo} titulo={nome} cor={s?.color} resumo={quantas === 0 ? "Sem tarefas" : quantas === 1 ? "1 tarefa" : `${quantas} tarefas`}>
                  <CampoForm label={`Tarefas do setor ${nome}`} htmlFor={`${id}-tarefas-${codigo}`} helper="Uma tarefa por linha.">
                    <Textarea
                      id={`${id}-tarefas-${codigo}`}
                      rows={5}
                      value={e.tarefas[codigo] ?? ""}
                      onChange={(ev) => mudar({ tarefas: { ...e.tarefas, [codigo]: ev.target.value } })}
                    />
                  </CampoForm>
                </BlocoRecolhivel>
              );
            })}
          </FormSection>

          <FormSection title="Perguntas" descricao="Aparecem no passo “Detalhes do pedido”. A resposta é opcional.">
            {e.perguntas.length === 0 && <VazioDeSecao>Sem perguntas, quem pede só escreve a descrição.</VazioDeSecao>}
            {e.perguntas.map((p, i) => (
              <div key={p.chave} role="group" aria-label={`Pergunta ${i + 1}`} className="flex flex-col gap-3 rounded-lg border border-border bg-surface-2 p-3">
                <div className="flex flex-wrap items-end gap-3">
                  <CampoForm label={`Pergunta ${i + 1}`} htmlFor={`${id}-p-${p.chave}`} required className="min-w-0 flex-1 basis-56">
                    <Input id={`${id}-p-${p.chave}`} value={p.rotulo} maxLength={PERGUNTA_MAXIMA} onChange={(ev) => mudarPergunta(p.chave, { rotulo: ev.target.value })} />
                  </CampoForm>
                  <CampoForm label="Resposta" htmlFor={`${id}-t-${p.chave}`} className="w-44">
                    <Select id={`${id}-t-${p.chave}`} value={p.tipo} onChange={(ev) => mudarPergunta(p.chave, { tipo: ev.target.value as Pergunta["tipo"] })}>
                      {TIPOS_DE_PERGUNTA.map((t) => (
                        <option key={t.valor} value={t.valor}>
                          {t.rotulo}
                        </option>
                      ))}
                    </Select>
                  </CampoForm>
                  <IconButton title={`Tirar a pergunta ${i + 1}`} onClick={() => mudar({ perguntas: e.perguntas.filter((x) => x.chave !== p.chave) })}>
                    <Trash2 size={14} />
                  </IconButton>
                </div>
                {p.tipo === "opcoes" && (
                  <CampoForm label="Opções" htmlFor={`${id}-o-${p.chave}`} required helper="Uma opção por linha.">
                    <Textarea id={`${id}-o-${p.chave}`} rows={3} value={p.opcoes} onChange={(ev) => mudarPergunta(p.chave, { opcoes: ev.target.value })} />
                  </CampoForm>
                )}
              </div>
            ))}
            {e.perguntas.length < PERGUNTAS_POR_MODELO && (
              <Button
                type="button"
                variant="adicionar"
                size="sm"
                className="self-start"
                onClick={() => mudar({ perguntas: [...e.perguntas, { chave: `p${crypto.randomUUID().slice(0, 12)}`, rotulo: "", tipo: "texto", opcoes: "" }] })}
              >
                <Plus size={14} aria-hidden /> Adicionar pergunta
              </Button>
            )}
          </FormSection>

          <BlocoRecolhivel titulo="Textos de ajuda" resumo={[e.dica, e.nota].filter((t) => t.trim()).length === 0 ? "Nenhum" : "Preenchidos"} classeDoConteudo="flex flex-col gap-4 px-4 pb-4">
            <CampoForm label="Exemplo na descrição" htmlFor={`${id}-dica`} helper="O texto cinza dentro do campo Descrição.">
              <Input id={`${id}-dica`} value={e.dica} maxLength={300} onChange={(ev) => mudar({ dica: ev.target.value })} />
            </CampoForm>
            <CampoForm label="Aviso sobre o cadastro da empresa" htmlFor={`${id}-nota`} helper="Aparece no alto dos detalhes, com o link do cadastro.">
              <Textarea id={`${id}-nota`} rows={2} value={e.nota} maxLength={500} onChange={(ev) => mudar({ nota: ev.target.value })} />
            </CampoForm>
          </BlocoRecolhivel>

          <FormFooter pending={salvando} submitLabel={modelo ? "Salvar modelo" : "Criar modelo"} onCancel={pedirParaFechar} erro={erro} fixo="modal" />
        </form>
      </Modal>
      <ConfirmDialog
        open={descartar}
        title="Descartar as alterações?"
        description="O que você mudou no modelo ainda não foi salvo."
        confirmLabel="Descartar alterações"
        cancelLabel="Continuar editando"
        destructive
        onConfirm={aoFechar}
        onCancel={() => setDescartar(false)}
      />
    </>
  );
}
