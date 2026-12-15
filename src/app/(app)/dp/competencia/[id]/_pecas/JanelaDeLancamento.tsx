"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { FormFooter } from "@/components/ui/FormFooter";
import { CampoForm } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";
import { CampoComMascara } from "@/components/dp2/CampoComMascara";
import { useToastSeHouver } from "@/components/ui/Toast";
import { EscolhaComBusca } from "@/components/shared/EscolhaComBusca";
import type { AcaoDoDp2, EstadoDoDp2 } from "@/components/dp2/Formulario";
import { exemploDaQuantidade, horasEmDecimal, rotuloDaQuantidade, type UnidadeDoLancamento } from "./quantidade";

export type RubricaDaJanela = { id: string; nome: string; codigo: string; unidade: UnidadeDoLancamento };
export type PessoaDaJanela = { id: string; nome: string };

/**
 * "+ Lançar" da folha (09/12/2026, MEL-1280, escolhas EV1, EV4, X10 e X14):
 * colaborador e rubrica escolhidos digitando, e o campo de quantidade que
 * segue a rubrica — "Horas" (10:30), "Dias" ou "%"; "Valor" só na rubrica
 * lançada por valor. Era o formulário sempre aberto em cima da lista, com um
 * campo "Horas, dias ou %" e outro "Valor" para toda rubrica.
 *
 * Depois de lançar, a janela fica aberta com o mesmo colaborador (bug-795:
 * lançar outra rubrica para a mesma pessoa) e o resto limpo; "Fechar" sai.
 */
export function JanelaDeLancamento({
  acao,
  competenciaId,
  pessoas,
  rubricas,
  pessoaInicial = "",
  fecharHref,
}: {
  acao: AcaoDoDp2;
  competenciaId: string;
  pessoas: PessoaDaJanela[];
  rubricas: RubricaDaJanela[];
  pessoaInicial?: string;
  fecharHref: string;
}) {
  const router = useRouter();
  const fechar = () => router.push(fecharHref, { scroll: false });
  const [estado, enviar, enviando] = useActionState<EstadoDoDp2, FormData>(acao, null);
  const avisos = useToastSeHouver();
  const visto = useRef<EstadoDoDp2>(null);
  const [pessoa, setPessoa] = useState(pessoaInicial);
  const [rubricaId, setRubricaId] = useState("");
  const [quantidade, setQuantidade] = useState("");
  const [observacao, setObservacao] = useState("");
  const [lancados, setLancados] = useState(0);

  useEffect(() => {
    if (!estado?.ok || visto.current === estado) return;
    visto.current = estado;
    avisos?.success(estado.texto);
    // O colaborador fica; a rubrica, a quantidade e a observação limpam.
    setRubricaId("");
    setQuantidade("");
    setObservacao("");
    setLancados((n) => n + 1);
  }, [estado, avisos]);

  const rubrica = rubricas.find((r) => r.id === rubricaId);
  const unidade = rubrica ? rubrica.unidade : null;
  const rotulo = rubrica ? rotuloDaQuantidade(unidade) : "Quantidade ou valor";
  const enviado = unidade === "horas" ? horasEmDecimal(quantidade) : quantidade;

  return (
    <Modal open onClose={fechar} title="Lançar" maxWidth="max-w-xl">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const dados = new FormData(e.currentTarget);
          startTransition(() => enviar(dados));
        }}
      >
        <input type="hidden" name="competenciaId" value={competenciaId} />
        {rubrica && <input type="hidden" name={unidade ? "quantidade" : "valor"} value={enviado} />}
        <div className="flex flex-col gap-4">
          <CampoForm label="Colaborador" htmlFor="lancar-pessoa">
            <EscolhaComBusca
              id="lancar-pessoa"
              name="personId"
              required
              value={pessoa}
              onChange={(v) => setPessoa(v)}
              placeholder="Digite o nome…"
              mensagemObrigatoria="Escolha o colaborador."
              opcoes={pessoas.map((p) => ({ value: p.id, label: p.nome }))}
            />
          </CampoForm>
          <CampoForm label="Rubrica" htmlFor="lancar-rubrica">
            <EscolhaComBusca
              // Remonta a cada lançamento: a busca digitada da rubrica anterior não fica no campo.
              key={lancados}
              id="lancar-rubrica"
              name="rubricaId"
              required
              value={rubricaId}
              onChange={(v) => {
                setRubricaId(v);
                setQuantidade("");
              }}
              placeholder="Digite o nome ou o código…"
              mensagemObrigatoria="Escolha a rubrica."
              opcoes={rubricas.map((r) => ({ value: r.id, label: r.nome, descricao: r.codigo, busca: r.codigo }))}
            />
          </CampoForm>
          <div className="grid gap-4 sm:grid-cols-[1fr_2fr]">
            <CampoForm
              label={rotulo}
              htmlFor="lancar-quantidade"
              dica={
                !rubrica
                  ? "O campo segue a rubrica: horas, dias, percentual ou valor."
                  : unidade === "horas"
                    ? "Esta rubrica é lançada em horas: 10:30 é dez horas e meia."
                    : unidade === "dias"
                      ? "Esta rubrica é lançada em dias."
                      : unidade === "%"
                        ? "Esta rubrica é lançada em percentual sobre a base dela."
                        : "Esta rubrica é lançada por valor."
              }
            >
              {/* Horas aceitam "10:30" e "10h30": ficam no campo livre. O resto ganha a máscara (MEL-1349). */}
              {unidade === "horas" || !rubrica ? (
                <Input
                  id="lancar-quantidade"
                  inputMode="text"
                  placeholder={rubrica ? exemploDaQuantidade(unidade) : "Escolha a rubrica"}
                  disabled={!rubrica}
                  required={!!rubrica}
                  value={quantidade}
                  onChange={(e) => setQuantidade(e.target.value)}
                />
              ) : (
                <CampoComMascara
                  id="lancar-quantidade"
                  mascara={unidade === "dias" ? "decimal" : unidade === "%" ? "percentual" : "dinheiro"}
                  casas={unidade === "dias" ? 2 : undefined}
                  placeholder={exemploDaQuantidade(unidade)}
                  required
                  value={quantidade}
                  onChange={setQuantidade}
                />
              )}
            </CampoForm>
            <CampoForm label="Observação" htmlFor="lancar-observacao">
              <Input id="lancar-observacao" name="observacao" maxLength={300} value={observacao} onChange={(e) => setObservacao(e.target.value)} />
            </CampoForm>
          </div>
        </div>
        <FormFooter
          fixo="modal"
          pending={enviando}
          submitLabel="Lançar"
          pendingLabel="Lançando…"
          cancelLabel={lancados > 0 ? "Fechar" : "Cancelar"}
          onCancel={fechar}
          erro={estado && !estado.ok ? estado.texto : undefined}
          nota={lancados > 0 ? `${lancados} ${lancados === 1 ? "lançamento feito" : "lançamentos feitos"} nesta janela` : undefined}
        />
      </form>
    </Modal>
  );
}
