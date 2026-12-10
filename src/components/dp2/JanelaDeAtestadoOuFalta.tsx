"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { JanelaDeAcaoDoDp2 } from "@/components/dp2/JanelaDeAcaoDoDp2";
import type { AcaoDoDp2 } from "@/components/dp2/Formulario";
import { EscolhaComBusca } from "@/components/shared/EscolhaComBusca";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoData } from "@/components/ui/CampoData";
import { CampoPeriodo } from "@/components/ui/CampoPeriodo";
import { FileDropzoneField } from "@/components/ui/FileDropzoneField";
import { Input } from "@/components/ui/Input";
import { RadioGroup } from "@/components/ui/RadioGroup";

export type ColaboradorDaEscolha = { id: string; nome: string };

/**
 * Lançar atestado ou falta numa janela (09/12/2026, MEL-1280, escolhas A1 e A2
 * da página de opções do DP). O tipo primeiro, em cartões, e só os campos do
 * tipo — acabaram o "Só no atestado" e o "Só na falta" das dicas:
 * - atestado: colaborador, período (um dia ou mais), CID, arquivo e motivo;
 * - falta: colaborador, dia, "Injustificada — desconta 1 dia" ou "Abonada —
 *   não desconta", e o motivo, obrigatório.
 * A mesma janela abre pelo "+ Lançar" da aba e pelo "⋯ › Lançar atestado" da
 * linha do colaborador, aí com ele já escolhido (X14).
 */
export function JanelaDeAtestadoOuFalta({
  acao,
  companyId,
  pessoas,
  tetoDoArquivoMb,
  bloqueado,
  personIdInicial,
  comBotao = false,
  aberta,
  aoFechar,
}: {
  acao: AcaoDoDp2;
  companyId: string;
  /** Os colaboradores ativos com contrato, para o seletor com busca. */
  pessoas: readonly ColaboradorDaEscolha[];
  tetoDoArquivoMb: number;
  bloqueado?: string | null;
  personIdInicial?: string;
  comBotao?: boolean;
  aberta?: boolean;
  aoFechar?: () => void;
}) {
  const [tipo, setTipo] = useState<"ATESTADO" | "FALTA">("ATESTADO");
  return (
    <JanelaDeAcaoDoDp2
      acao={acao}
      titulo="Lançar atestado ou falta"
      rotulo={tipo === "ATESTADO" ? "Lançar o atestado" : "Lançar a falta"}
      botao={comBotao ? { rotulo: "Lançar", variante: "primary", tamanho: "sm", icone: <Plus size={14} aria-hidden="true" /> } : undefined}
      aberta={comBotao ? undefined : aberta}
      aoFechar={aoFechar}
      bloqueado={bloqueado}
      ocultos={{ companyId }}
    >
      <div className="flex flex-col gap-4">
        <RadioGroup
          name="tipo"
          legenda="Tipo"
          valor={tipo}
          onChange={setTipo}
          colunas="grid-cols-2"
          opcoes={[
            { valor: "ATESTADO", rotulo: "Atestado", descricao: "Não desconta; conta como ausência" },
            { valor: "FALTA", rotulo: "Falta", descricao: "Abonada ou com desconto de 1 dia" },
          ]}
        />
        <CampoForm label="Colaborador" htmlFor="au-personId" required>
          <EscolhaComBusca
            id="au-personId"
            name="personId"
            required
            defaultValue={personIdInicial ?? ""}
            placeholder="Digite o nome…"
            opcoes={pessoas.map((p) => ({ value: p.id, label: p.nome }))}
          />
        </CampoForm>
        {tipo === "ATESTADO" ? (
          <>
            <CampoForm label="Período" htmlFor="au-periodo" required dica="De um dia ou mais. Mais de 15 dias seguidos é afastamento: lance o S-2230 em DP › eSocial.">
              <CampoPeriodo id="au-periodo" nomeDe="inicio" nomeAte="fim" />
            </CampoForm>
            <CampoForm label="CID" htmlFor="au-cid" dica="Se veio: uma letra e dois números (J11 ou M54.5). É dado de saúde: aparece só para quem tem a permissão de dados médicos.">
              <Input id="au-cid" name="cid" maxLength={8} autoComplete="off" />
            </CampoForm>
            <CampoForm label="Arquivo do atestado" htmlFor="au-arquivo" dica="Opcional. Fica nos documentos da pessoa, com acesso só para quem tem a permissão de dados médicos.">
              <FileDropzoneField id="au-arquivo" name="arquivo" accept=".pdf,.jpg,.jpeg,.png,.webp" maxSizeMb={tetoDoArquivoMb} compacto convite="Anexar o atestado (PDF ou imagem)" />
            </CampoForm>
            <CampoForm label="Motivo" htmlFor="au-motivo">
              <Input id="au-motivo" name="motivo" maxLength={300} />
            </CampoForm>
          </>
        ) : (
          <>
            <CampoForm label="Dia" htmlFor="au-inicio" required>
              <CampoData id="au-inicio" name="inicio" required />
            </CampoForm>
            <RadioGroup
              name="abonada"
              legenda="A falta"
              variante="linha"
              valorInicial="nao"
              opcoes={[
                { valor: "nao", rotulo: "Injustificada — desconta 1 dia" },
                { valor: "on", rotulo: "Abonada — não desconta" },
              ]}
            />
            <CampoForm label="Motivo" htmlFor="au-motivo-falta" required dica="Explica o abono ou o desconto.">
              <Input id="au-motivo-falta" name="motivo" maxLength={300} required />
            </CampoForm>
          </>
        )}
      </div>
    </JanelaDeAcaoDoDp2>
  );
}
