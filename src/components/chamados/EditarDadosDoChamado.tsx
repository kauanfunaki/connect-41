"use client";

import { useState } from "react";
import { Lock } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { FormFooter } from "@/components/ui/FormFooter";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { CampoForm } from "@/components/ui/CampoForm";
import { Textarea } from "@/components/ui/Textarea";
import { LIMITES_DO_ENCERRAMENTO } from "@/lib/chamados/encerramento";
import { CamposDoChamado, type CategoriaDaTela } from "./CamposDoChamado";
import { aoFecharEdicao, dadosMudaram } from "@/lib/chamados/edicaoDosDados";
import type { DadosDoChamado } from "@/lib/chamados/regras";

type Props = {
  inicial: DadosDoChamado;
  categorias: CategoriaDaTela[];
  setores: { code: string; label: string }[];
  salvando: boolean;
  erro: string;
  /**
   * O chamado concluído (03/12/2026, MEL-1007): a equipe corrige os dados e o
   * texto do encerramento — a solução do resolvido ou o motivo do cancelado —,
   * sem mudar a situação nem a prioridade.
   */
  concluido?: { situacao: string; rotulo: string; texto: string };
  onSalvar: (dados: DadosDoChamado, encerramento?: string) => void;
  onFechar: () => void;
};

/**
 * "Editar dados" numa janela de uma coluna (26/11/2026, melhoria-809,
 * alternativa A). De 05/11 a 26/11 eram duas colunas em 1024 px, com a grade
 * de 28 botões de categoria à esquerda; agora são 672 px, a categoria é um
 * campo com os grupos da árvore (`CampoDeCategoria`) e a descrição ganha a
 * altura. O setor solicitante não muda aqui: vai como texto, com o cadeado. A
 * gravação é a mesma (`mudar(id, version, "dados", dados)`, no pai).
 *
 * Monta só quando abre, então cada abertura parte dos dados atuais do chamado.
 * Fechar com mudança não salva pergunta antes (`aoFecharEdicao`).
 */
export function EditarDadosDoChamado({ inicial, categorias, setores, concluido, salvando, erro, onSalvar, onFechar }: Props) {
  const [dados, setDados] = useState(inicial), [descartar, setDescartar] = useState(false);
  const [encerramento, setEncerramento] = useState(concluido?.texto ?? "");
  const mudou = dadosMudaram(inicial, dados) || (!!concluido && encerramento.trim() !== concluido.texto.trim());
  const setor = setores.find(s => s.code === dados.requesterSectorCode)?.label ?? dados.requesterSectorCode;
  function pedirParaFechar() {
    const decisao = aoFecharEdicao(mudou, salvando);
    if (decisao === "fechar") onFechar(); else if (decisao === "confirmar") setDescartar(true);
  }
  return <>
    <Modal open onClose={pedirParaFechar} title={concluido ? "Corrigir dados do chamado" : "Editar dados do chamado"} maxWidth="max-w-2xl">
      <form onSubmit={e => { e.preventDefault(); if (mudou) onSalvar(dados, concluido ? encerramento.trim() || undefined : undefined); }} className="space-y-5">
        <div className="space-y-1">
          <p className="text-ui text-fg-secondary">{concluido ? `O chamado continua ${concluido.situacao}. A correção fica no histórico.` : "As mudanças valem para quem acompanha o chamado e ficam no histórico."}</p>
          <p className="flex min-w-0 items-center gap-2 text-ui text-fg-secondary">
            <Lock size={12} aria-hidden className="shrink-0" />
            <span className="shrink-0">Setor solicitante</span>
            <span className="truncate font-medium text-fg" title={setor}>{setor || "—"}</span>
            <span className="sr-only">(não muda aqui)</span>
          </p>
        </div>
        <fieldset disabled={salvando} className="min-w-0">
          <CamposDoChamado dados={dados} onChange={setDados} categorias={categorias} setores={setores} ocultarSetor ocultarPrioridade={!!concluido} />
          {concluido && <div className="mt-5"><CampoForm label={concluido.rotulo} htmlFor="corrigir-encerramento">
            <Textarea id="corrigir-encerramento" required={!!concluido.texto} minLength={LIMITES_DO_ENCERRAMENTO.motivoMinimo} maxLength={LIMITES_DO_ENCERRAMENTO.solucaoMaxima} rows={3} value={encerramento} onChange={e => setEncerramento(e.target.value)} />
          </CampoForm></div>}
        </fieldset>
        {/* O rodapé padrão (02/12/2026, melhoria-977): o erro e o "Nada alterado ainda." ao lado dos botões. */}
        <FormFooter pending={salvando} submitLabel="Salvar dados" onCancel={pedirParaFechar} submitDisabled={!mudou}
          erro={erro || undefined} nota={mudou ? undefined : "Nada alterado ainda."} />
      </form>
    </Modal>
    <ConfirmDialog open={descartar} title="Descartar as alterações?" description="O que você mudou nos dados do chamado ainda não foi salvo."
      confirmLabel="Descartar alterações" cancelLabel="Continuar editando" destructive
      onConfirm={() => { setDescartar(false); onFechar(); }} onCancel={() => setDescartar(false)} />
  </>;
}
