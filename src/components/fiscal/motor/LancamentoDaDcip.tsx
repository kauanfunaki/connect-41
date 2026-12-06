"use client";

// Escritas da tela DCIP e DIME (04/12/2026, MIG-1056 fase 3, desenho C): o
// "Novo lançamento" numa janela, como o "Novo ajuste" da Apuração, e o
// "Remover" de cada linha. Os dois são decisões `ajuste_apuracao` no motor
// (API-CONNECT §5): pedem o token de escrita e `agir` no ICMS e IPI; remover
// pede também o perfil que exclui. Quem lança é o usuário logado (o ator da
// escrita): sem o campo "Lançado por".

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { CampoForm } from "@/components/ui/CampoForm";
import { FormFooter } from "@/components/ui/FormFooter";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { CampoData } from "@/components/ui/CampoData";
import { CampoComSugestoes } from "@/components/ui/CampoComSugestoes";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { useConfirm } from "@/components/ui/useConfirm";
import { apagarDecisaoNoMotor, criarDecisaoNoMotor } from "@/app/(app)/sped-fiscal/decisoes-actions";
import { normalizarDecimal } from "@/lib/fiscal/motor/decisoes";
import type { PermissaoDeEscrita } from "@/lib/fiscal/motor/escrita";
import { AvisoDoResultado, MotivoSemEscrita, type Resultado } from "./EscritasComuns";
import { useChaveDeIdempotencia } from "./useChaveDeIdempotencia";

type Opcao = { valor: string; rotulo: string };
export type TabelasDoLancamento = {
  codigos: { codigo: string; descricao: string }[];
  itensDeCredito: Opcao[];
  itensDeDebito: Opcao[];
  origensDoQuadro46: Opcao[];
};

const CAMPOS_PRINCIPAIS = ["codigo", "descricao", "valor", "dcip_numero", "numero_acordo", "observacao"] as const;
const CAMPOS_DA_DIME = ["dime_item_credito", "dime_item_debito", "dcip_origem", "cod_receita", "classe_vencimento", "dt_vencimento", "dt_pagamento", "base_calculo"] as const;
type Campo = (typeof CAMPOS_PRINCIPAIS)[number] | (typeof CAMPOS_DA_DIME)[number];

/** "Novo lançamento" no alto da tela: sem o token, desabilitado com o motivo embaixo. */
export function NovoLancamentoDcip({ raiz, cnpj, competencia, permissao, tabelas }: { raiz: string; cnpj: string; competencia: string; permissao: PermissaoDeEscrita; tabelas: TabelasDoLancamento }) {
  const [aberto, setAberto] = useState(false);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  if (!permissao.visivel) return null;
  return <div className="flex flex-col items-end gap-1">
    <Button disabled={!permissao.pode} onClick={() => { setResultado(null); setAberto(true); }}><Plus size={14} /> Novo lançamento</Button>
    <MotivoSemEscrita permissao={permissao} />
    <AvisoDoResultado resultado={resultado} />
    <Modal open={aberto} title="Novo lançamento" onClose={() => setAberto(false)} maxWidth="max-w-2xl">
      {aberto && <FormularioDoLancamento raiz={raiz} cnpj={cnpj} competencia={competencia} tabelas={tabelas} fechar={(r) => { setAberto(false); if (r) setResultado(r); }} />}
    </Modal>
  </div>;
}

function FormularioDoLancamento({ raiz, cnpj, competencia, tabelas, fechar }: { raiz: string; cnpj: string; competencia: string; tabelas: TabelasDoLancamento; fechar: (r?: Resultado) => void }) {
  const router = useRouter();
  const [valores, setValores] = useState<Partial<Record<Campo, string>>>({});
  const [erro, setErro] = useState<{ texto: string; campos?: Record<string, string> } | null>(null);
  const [chave, , depoisDe] = useChaveDeIdempotencia();
  const [pendente, startTransition] = useTransition();
  const v = (c: Campo) => valores[c] ?? "";
  const mudar = (c: Campo) => (novo: string) => setValores((a) => ({ ...a, [c]: novo }));
  const erroDe = (c: Campo) => erro?.campos?.[c];
  const descricaoDoCodigo = tabelas.codigos.find((c) => c.codigo === v("codigo").trim().toUpperCase())?.descricao;

  const gravar = () => startTransition(async () => {
    const campos: Record<string, string> = {};
    const valor: Record<string, unknown> = { cnpj_empresa: cnpj, competencia };
    for (const c of [...CAMPOS_PRINCIPAIS, ...CAMPOS_DA_DIME]) {
      const bruto = v(c).trim();
      if (c === "valor" || c === "base_calculo") {
        if (!bruto) { if (c === "valor") campos.valor = "informe o valor"; continue; }
        const n = normalizarDecimal(bruto);
        if (n === null) campos[c] = "número inválido"; else valor[c] = n;
        continue;
      }
      if (bruto) valor[c] = c === "codigo" ? bruto.toUpperCase() : bruto;
    }
    if (!valor.codigo) campos.codigo = "informe o código do ajuste";
    if (((valor.descricao as string | undefined) ?? "").length < 5) campos.descricao = "ao menos 5 caracteres";
    if (Object.keys(campos).length) { setErro({ texto: "Confira os campos destacados.", campos }); return; }
    const r = await criarDecisaoNoMotor({ raiz, tipo: "ajuste_apuracao", valor, idempotencia: chave });
    depoisDe(r);
    if (!r.ok) { setErro({ texto: r.mensagem, campos: r.campos }); return; }
    router.refresh();
    fechar({ ok: true, mensagem: "Lançamento gravado no motor." });
  });

  const opcoes = (lista: Opcao[]) => <><option value="">—</option>{lista.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}</>;
  return <form onSubmit={(e) => { e.preventDefault(); gravar(); }} className="space-y-4">
    <div className="grid gap-4 sm:grid-cols-2">
      <CampoForm label="Ajuste no SPED (tabela 5.1.1)" htmlFor="dcip-codigo" required error={erroDe("codigo")} helper={descricaoDoCodigo}>
        <CampoComSugestoes id="dcip-codigo" sugestoes={tabelas.codigos.map((c) => c.codigo)} value={v("codigo")} maxLength={10} placeholder="SC020102" onChange={(e) => mudar("codigo")(e.target.value)} />
      </CampoForm>
      <CampoForm label="Valor" htmlFor="dcip-valor" required error={erroDe("valor")}>
        <Input id="dcip-valor" inputMode="decimal" placeholder="0,00" value={v("valor")} onChange={(e) => mudar("valor")(e.target.value)} />
      </CampoForm>
      <CampoForm label="Descrição" htmlFor="dcip-descricao" required error={erroDe("descricao")} className="sm:col-span-2">
        <Input id="dcip-descricao" maxLength={255} value={v("descricao")} onChange={(e) => mudar("descricao")(e.target.value)} />
      </CampoForm>
      <CampoForm label="Processo DCIP (S@T)" htmlFor="dcip-numero" error={erroDe("dcip_numero")} dica="O número que o S@T devolve depois de transmitida a DCIP. Sem ele, o crédito não entra no Quadro 46.">
        <Input id="dcip-numero" maxLength={15} value={v("dcip_numero")} onChange={(e) => mudar("dcip_numero")(e.target.value)} />
      </CampoForm>
      <CampoForm label="Número do acordo (TTD)" htmlFor="dcip-acordo" error={erroDe("numero_acordo")}>
        <Input id="dcip-acordo" maxLength={15} value={v("numero_acordo")} onChange={(e) => mudar("numero_acordo")(e.target.value)} />
      </CampoForm>
      <CampoForm label="Observação" htmlFor="dcip-observacao" error={erroDe("observacao")} className="sm:col-span-2">
        <Input id="dcip-observacao" maxLength={500} value={v("observacao")} onChange={(e) => mudar("observacao")(e.target.value)} />
      </CampoForm>
    </div>
    <BlocoRecolhivel className="bg-surface-2" titulo="Itens da DIME e recolhimento" resumo="Em branco, o lançamento fica só no SPED" abertoInicial={false}>
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoForm label="Descrição do crédito (Quadro 05)" htmlFor="dcip-credito" error={erroDe("dime_item_credito")}>
          <Select id="dcip-credito" value={v("dime_item_credito")} onChange={(e) => mudar("dime_item_credito")(e.target.value)}>{opcoes(tabelas.itensDeCredito)}</Select>
        </CampoForm>
        <CampoForm label="Descrição do débito (Quadro 04)" htmlFor="dcip-debito" error={erroDe("dime_item_debito")}>
          <Select id="dcip-debito" value={v("dime_item_debito")} onChange={(e) => mudar("dime_item_debito")(e.target.value)}>{opcoes(tabelas.itensDeDebito)}</Select>
        </CampoForm>
        <CampoForm label="Origem no Quadro 46" htmlFor="dcip-origem" error={erroDe("dcip_origem")}>
          <Select id="dcip-origem" value={v("dcip_origem")} onChange={(e) => mudar("dcip_origem")(e.target.value)}>{opcoes(tabelas.origensDoQuadro46)}</Select>
        </CampoForm>
        <CampoForm label="Base de cálculo" htmlFor="dcip-base" error={erroDe("base_calculo")}>
          <Input id="dcip-base" inputMode="decimal" placeholder="0,00" value={v("base_calculo")} onChange={(e) => mudar("base_calculo")(e.target.value)} />
        </CampoForm>
        <CampoForm label="Código de recolhimento" htmlFor="dcip-receita" error={erroDe("cod_receita")}>
          <Input id="dcip-receita" maxLength={4} value={v("cod_receita")} onChange={(e) => mudar("cod_receita")(e.target.value)} />
        </CampoForm>
        <CampoForm label="Classe de vencimento" htmlFor="dcip-classe" error={erroDe("classe_vencimento")}>
          <Input id="dcip-classe" maxLength={5} value={v("classe_vencimento")} onChange={(e) => mudar("classe_vencimento")(e.target.value)} />
        </CampoForm>
        <CampoForm label="Data de vencimento" htmlFor="dcip-vencimento" error={erroDe("dt_vencimento")}>
          <CampoData id="dcip-vencimento" value={v("dt_vencimento")} onChange={mudar("dt_vencimento")} />
        </CampoForm>
        <CampoForm label="Data de pagamento" htmlFor="dcip-pagamento" error={erroDe("dt_pagamento")}>
          <CampoData id="dcip-pagamento" value={v("dt_pagamento")} onChange={mudar("dt_pagamento")} />
        </CampoForm>
      </div>
    </BlocoRecolhivel>
    <FormFooter pending={pendente} pendingLabel="Gravando…" submitLabel="Gravar lançamento" onCancel={() => fechar()} erro={erro?.texto} />
  </form>;
}

/** "Remover" de uma linha, com a confirmação: o lançamento sai do SPED e da DIME da competência. */
export function RemoverLancamentoDcip({ raiz, id, codigo, permissao }: { raiz: string; id: number; codigo: string; permissao: PermissaoDeEscrita }) {
  const router = useRouter();
  const [chave, , depoisDe] = useChaveDeIdempotencia();
  const { dialog, requestConfirm } = useConfirm();
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const remover = () => requestConfirm({
    title: `Remover o lançamento ${codigo}?`,
    description: "Ele sai do SPED e da DIME desta competência. A remoção fica no registro de decisões do motor.",
    confirmLabel: "Remover", destructive: true,
  }, async () => {
    const r = await apagarDecisaoNoMotor({ raiz, tipo: "ajuste_apuracao", chave: { id }, idempotencia: chave });
    depoisDe(r);
    if (!r.ok) { setResultado({ ok: false, mensagem: r.mensagem }); throw new Error(r.mensagem); }
    router.refresh();
  });
  return <span className="inline-flex flex-col items-center gap-1">
    <Button size="xs" variant="danger" disabled={!permissao.pode} onClick={remover}>Remover</Button>
    {resultado && !resultado.ok && <span role="alert" className="text-helper text-danger">{resultado.mensagem}</span>}
    {dialog}
  </span>;
}
