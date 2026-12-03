"use client";

import { useId, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { FormFooter } from "@/components/ui/FormFooter";
import { Textarea } from "@/components/ui/Textarea";
import { categoriasClassificaveis } from "@/lib/chamados/catalogo";
import { LIMITES_DO_ENCERRAMENTO } from "@/lib/chamados/encerramento";
import { CampoForm } from "@/components/ui/CampoForm";
import { nomeDaCategoria, type CategoriaDaTela } from "./CamposDoChamado";
import { CampoDeCategoria } from "./CampoDeCategoria";

type Props = {
  categoriaAtual: string;
  categorias: CategoriaDaTela[];
  /** Os nomes de quem está como responsável (MEL-1006); vazio, `euFicoResponsavel` diz se quem resolve passa a ser. */
  responsaveis: string[];
  euFicoResponsavel: boolean;
  salvando: boolean;
  erro: string;
  onResolver: (v: { solucao: string; categoryId: string }) => void;
  onFechar: () => void;
};

/**
 * "Resolver o chamado" (02/12/2026, funcionalidade-980): a solução é
 * obrigatória, e a categoria vem pré-escolhida com a atual para confirmar —
 * troca ali mesmo. "A classificar" não fica escolhida: resolver pede a
 * categoria certa. Era uma confirmação simples, que encerrava com a categoria
 * da triagem, certa ou não.
 *
 * Os responsáveis à vista antes de confirmar (03/12/2026, MEL-1006): com
 * alguém atribuído, a janela mostra quem, e nada muda; sem ninguém, quem
 * resolve fica como responsável, e a janela avisa.
 */
export function ResolverOChamado({ categoriaAtual, categorias, responsaveis, euFicoResponsavel, salvando, erro, onResolver, onFechar }: Props) {
  const escolhiveis = categoriasClassificaveis(categorias);
  const [categoryId, setCategoryId] = useState(escolhiveis.some((c) => c.id === categoriaAtual) ? categoriaAtual : "");
  const [solucao, setSolucao] = useState("");
  const id = useId();
  const trocou = !!categoryId && categoryId !== categoriaAtual;
  const pronto = !!categoryId && solucao.trim().length >= LIMITES_DO_ENCERRAMENTO.solucaoMinima;
  return (
    <Modal open onClose={() => { if (!salvando) onFechar(); }} title="Resolver o chamado" maxWidth="max-w-lg">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (pronto) onResolver({ solucao: solucao.trim(), categoryId });
        }}
        className="space-y-4"
      >
        <p className="text-ui text-fg-secondary">O chamado é encerrado e quem pediu é avisado, com a solução. Ele pode pedir reabertura depois.</p>
        {responsaveis.length > 0 ? (
          <p className="text-ui text-fg-secondary">
            <span className="font-medium text-fg">{responsaveis.length > 1 ? "Responsáveis" : "Responsável"}:</span> {responsaveis.join(", ")}
          </p>
        ) : euFicoResponsavel ? (
          <p className="text-ui text-fg-secondary">
            <span className="font-medium text-fg">Responsável:</span> ninguém ainda. Você fica como responsável.
          </p>
        ) : null}
        <fieldset disabled={salvando} className="space-y-4">
          <CampoForm label="A categoria está certa?" htmlFor={`${id}-categoria`}>
            <CampoDeCategoria id={`${id}-categoria`} required categorias={categorias} escolhiveis={escolhiveis} value={categoryId} onChange={setCategoryId} />
          </CampoForm>
          {!escolhiveis.some((c) => c.id === categoriaAtual) && (
            <p className="rounded-md bg-warning/10 p-3 text-ui text-warning-fg">
              O chamado está em &quot;{nomeDaCategoria(categorias, categoriaAtual)}&quot;: escolha a categoria certa para resolver.
            </p>
          )}
          {trocou && <p className="text-helper text-fg-muted">A categoria muda para {nomeDaCategoria(categorias, categoryId)}; a troca fica no histórico.</p>}
          <CampoForm label="Solução" htmlFor={`${id}-solucao`}>
            <Textarea
              id={`${id}-solucao`}
              required
              minLength={LIMITES_DO_ENCERRAMENTO.solucaoMinima}
              maxLength={LIMITES_DO_ENCERRAMENTO.solucaoMaxima}
              rows={4}
              value={solucao}
              onChange={(e) => setSolucao(e.target.value)}
              placeholder="O que foi feito para resolver o pedido."
            />
          </CampoForm>
        </fieldset>
        {/* O rodapé padrão, com o envio verde (03/12/2026, melhoria-977): era escrito à mão só pela cor. */}
        <FormFooter
          pending={salvando}
          submitLabel="Resolver o chamado"
          pendingLabel="Resolvendo…"
          submitVariant="success"
          submitDisabled={!pronto}
          cancelLabel="Voltar"
          onCancel={onFechar}
          erro={erro || undefined}
        />
      </form>
    </Modal>
  );
}
