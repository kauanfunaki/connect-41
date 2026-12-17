"use client";

// A janela de um item do preço até 2033 (17/12/2026, FUN-1434): o essencial em
// cima e, no bloco recolhido, o que só alguns itens têm.

import { useId, useState } from "react";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { RodapeDaJanela } from "@/components/ui/RodapeDaJanela";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Select } from "@/components/ui/Select";
import { lerItem, type ItemDigitadoDoPreco, type ProblemaDoPreco, type ReducaoDoItem } from "@/lib/tributario/calculadora/precoPorItem";
import { CampoDoPreco } from "./CampoDoPreco";

const PROPRIOS = ["seletivo", "icmsIss", "pisCofins", "comprasIcms", "ipiHoje", "ipiDepois"] as const;
type CampoDeNumero = "precoHoje" | "custo" | "folha" | "margem" | (typeof PROPRIOS)[number];

export function JanelaDoItemDoPreco({
  item,
  novo,
  simples,
  noDas,
  onSalvar,
  onFechar,
}: {
  item: ItemDigitadoDoPreco;
  novo: boolean;
  simples: boolean;
  /** Simples com CBS e IBS dentro do DAS: redução, folha e ICMS do custo não mudam o preço. */
  noDas: boolean;
  onSalvar: (item: ItemDigitadoDoPreco) => void;
  onFechar: () => void;
}) {
  const id = useId();
  const [d, setD] = useState(item);
  const [problemas, setProblemas] = useState<ProblemaDoPreco[]>([]);
  const [aberto, setAberto] = useState(false);
  const preenchidos = PROPRIOS.filter((c) => d[c].trim() !== "").length + (d.reducao > 0 ? 1 : 0);
  const servico = d.tipo === "servico";

  const mudar = (parte: Partial<ItemDigitadoDoPreco>) => {
    setD((a) => ({ ...a, ...parte }));
    setProblemas((ps) => ps.filter((p) => !(p.campo in parte)));
  };
  const erroDe = (campo: string) => problemas.find((p) => p.campo === campo)?.mensagem;
  const campo = (chave: CampoDeNumero, rotulo: string, unidade: "R$" | "%", extra: { ajuda?: string; dica?: string; exemplo?: string; obrigatorio?: boolean } = {}) => (
    <CampoDoPreco id={`${id}-${chave}`} rotulo={rotulo} unidade={unidade} valor={d[chave]} onChange={(v) => mudar({ [chave]: v })} erro={erroDe(chave)} {...extra} />
  );

  function salvar() {
    const r = lerItem(d);
    if (r.ok) return onSalvar(d);
    setProblemas(r.problemas);
    const primeiro = r.problemas[0].campo;
    if ((PROPRIOS as readonly string[]).includes(primeiro)) setAberto(true);
    requestAnimationFrame(() => document.getElementById(`${id}-${primeiro}`)?.focus());
  }

  return (
    <Modal open onClose={onFechar} title={novo ? "Adicionar item" : "Editar item"} maxWidth="max-w-2xl">
      <form
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          salvar();
        }}
      >
        <SegmentedControl
          label="O que é o item"
          larguraCheia
          tone="brand"
          active={d.tipo}
          onChange={(tipo) => mudar({ tipo, icmsIss: "" })}
          items={[
            { key: "produto", label: "Produto" },
            { key: "servico", label: "Serviço" },
          ]}
        />
        <CampoForm label="Nome" htmlFor={`${id}-nome`} error={erroDe("nome")} required>
          <Input
            id={`${id}-nome`}
            value={d.nome}
            maxLength={160}
            autoComplete="off"
            placeholder={servico ? "Instalação elétrica" : "Camiseta básica"}
            onChange={(e) => mudar({ nome: e.target.value })}
            error={Boolean(erroDe("nome"))}
            aria-invalid={Boolean(erroDe("nome")) || undefined}
          />
        </CampoForm>
        <div className="grid gap-4 sm:grid-cols-2">
          {campo("precoHoje", "Preço de hoje", "R$", { obrigatorio: true, ajuda: "O que o cliente paga, com os impostos." })}
          {campo("custo", "Custo", "R$", {
            obrigatorio: true,
            ajuda: "Materiais, folha e outros custos do item.",
            dica: "Sem os impostos que a empresa já recupera nas compras: ICMS, no Presumido e no Real, e PIS e Cofins, no Real.",
          })}
          {!noDas && campo("folha", "Parte do custo que é folha", "%", { ajuda: "A folha não gera crédito de CBS e IBS." })}
          {campo("margem", "Margem desejada", "%", { ajuda: "Em branco, mantém a margem de hoje.", exemplo: "a de hoje" })}
        </div>
        <BlocoRecolhivel
          titulo="Redução, Seletivo e impostos do item"
          resumo={preenchidos > 0 ? `${preenchidos} ${preenchidos === 1 ? "preenchido" : "preenchidos"}` : "opcional"}
          aberto={aberto}
          onAbertoChange={setAberto}
          classeDoConteudo="px-4 pb-4"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            {!noDas && (
              <CampoForm label="Redução da CBS e do IBS" htmlFor={`${id}-reducao`} helper="Depende da classificação do item.">
                <Select id={`${id}-reducao`} value={String(d.reducao)} onChange={(e) => mudar({ reducao: Number(e.target.value) as ReducaoDoItem })}>
                  <option value="0">Sem redução</option>
                  <option value="30">30%</option>
                  <option value="60">60%</option>
                  <option value="100">Alíquota zero</option>
                </Select>
              </CampoForm>
            )}
            {campo("seletivo", "Imposto Seletivo", "%", { ajuda: "A partir de 2027, para bebidas, cigarros e outros." })}
            {!simples && campo("icmsIss", servico ? "ISS deste item" : "ICMS deste item", "%", { exemplo: "o da empresa", ajuda: servico ? undefined : "0 se já foi pago na compra (ST)." })}
            {!simples && campo("pisCofins", "PIS e Cofins deste item", "%", { exemplo: "o da empresa", ajuda: servico ? undefined : "0 se for monofásico." })}
            {!noDas && campo("comprasIcms", "ICMS dentro do custo", "%", { ajuda: "O que a empresa não recupera. Sai aos poucos até 2033." })}
            {!servico && !simples && campo("ipiHoje", "IPI de hoje", "%")}
            {!servico && !simples && campo("ipiDepois", "IPI depois de 2027", "%", { ajuda: "Só se há similar feito na Zona Franca de Manaus." })}
          </div>
        </BlocoRecolhivel>
        <RodapeDaJanela>
          <Button type="button" variant="secondary" onClick={onFechar}>
            Cancelar
          </Button>
          <Button type="submit">{novo ? "Adicionar" : "Aplicar"}</Button>
        </RodapeDaJanela>
      </form>
    </Modal>
  );
}
