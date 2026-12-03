"use client";

import { useId } from "react";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { Select } from "@/components/ui/Select";
import { CampoForm } from "@/components/ui/CampoForm";
import type { Categoria, DadosDoChamado } from "@/lib/chamados/regras";
import { caminhoDaCategoria, categoriasDaEdicao } from "@/lib/chamados/catalogo";
import { formatarNumero } from "@/lib/format";
import { SeletorDePrioridade } from "./SeletorDePrioridade";
import { CampoDeCategoria } from "./CampoDeCategoria";
import { CampoDeTags } from "./CampoDeTags";

export type CategoriaDaTela = Categoria & { id: string };
export function nomeDaCategoria(categorias: CategoriaDaTela[], id: string): string {
  return caminhoDaCategoria(categorias, id);
}
/** O limite da descrição no `dadosSchema` (lib/chamados/regras.ts). */
export const LIMITE_DA_DESCRICAO = 15000;

// Os campos do chamado usam o `CampoForm` (02/12/2026, melhoria-977). Havia
// aqui um `Campo` local, cópia do desenho dele sem a ajuda, o erro e o
// `aria-describedby`; e o `<label>` em volta do `Select` ligava o rótulo ao
// `<select>` escondido, e não ao gatilho. Cada controle tem o seu `id`.

/**
 * A categoria com a regra do modelo da descrição: com a descrição vazia, o
 * modelo da nova categoria entra no lugar; com `append`, vai no fim.
 */
export function comCategoria(dados: DadosDoChamado, categorias: CategoriaDaTela[], id: string): DadosDoChamado {
  const nova = categorias.find(c => c.id === id), template = nova?.descriptionTemplate ?? "";
  return { ...dados, categoryId: id, description: !dados.description.trim() ? template : nova?.templateApplyMode === "append" && template ? `${dados.description}\n\n${template}` : dados.description };
}

/**
 * O campo de categoria do "Editar dados" e do "Trocar categoria" (26/11/2026,
 * melhoria-809): o `CampoDeCategoria` com as ativas sem filha, e a atual mesmo
 * inativa — as mesmas opções da grade de botões que ele substitui.
 */
export function CategoriaDoChamado({ dados, onChange, categorias, id }: { dados: DadosDoChamado; onChange: (d: DadosDoChamado) => void; categorias: CategoriaDaTela[]; id?: string }) {
  const proprio = useId(), campo = id ?? `${proprio}categoria`;
  return <CampoForm label="Categoria" htmlFor={campo}>
    <CampoDeCategoria id={campo} required categorias={categorias} escolhiveis={categoriasDaEdicao(categorias, dados.categoryId)}
      value={dados.categoryId} onChange={categoryId => onChange(comCategoria(dados, categorias, categoryId))} />
  </CampoForm>;
}

/**
 * Os campos que a categoria pede (`formSchema`), em duas colunas; o
 * obrigatório leva "*" e o `required` do navegador. Saiu do `CamposDoChamado`
 * em 02/12/2026 (funcionalidade-981) para a revisão do Novo chamado pedir os
 * mesmos campos quando a categoria é escolhida.
 */
export function CamposDaCategoria({ campos, valores, onChange }: { campos: CategoriaDaTela["formSchema"]; valores: Record<string, string>; onChange: (valores: Record<string, string>) => void }) {
  const mudar = (chave: string, valor: string) => onChange({ ...valores, [chave]: valor });
  const ids = useId();
  // O texto de ajuda do campo vai no `helper` do CampoForm, ligado ao controle pelo `aria-describedby`.
  return <div className="grid gap-4 sm:grid-cols-2">{campos.map(f => { const id = `${ids}campo-${f.key}`; return <CampoForm key={f.key} label={f.label} htmlFor={id} required={f.required} helper={f.helpText || undefined}>
    {f.type === "textarea" ? <Textarea id={id} required={f.required} value={valores[f.key] ?? ""} onChange={e => mudar(f.key, e.target.value)} maxLength={f.rules.maxLen ?? 10000} minLength={f.rules.minLen} placeholder={f.placeholder} />
      : f.type === "select" ? <Select id={id} required={f.required} value={valores[f.key] ?? ""} onChange={e => mudar(f.key, e.target.value)}><option value="">Selecione</option>{f.options.map(o => <option key={o}>{o}</option>)}</Select>
      : <Input id={id} required={f.required} type={f.type === "number" ? "number" : f.type === "email" ? "email" : "text"} min={f.rules.min} max={f.rules.max} maxLength={f.rules.maxLen ?? 10000} minLength={f.rules.minLen} value={valores[f.key] ?? ""} onChange={e => mudar(f.key, e.target.value)} placeholder={f.placeholder} />}
  </CampoForm>; })}</div>;
}

/**
 * Os campos do chamado. Uma coluna (26/11/2026, melhoria-809): categoria,
 * título, descrição com o contador, os campos que a categoria pede, e
 * prioridade e tags lado a lado. O setor solicitante vem antes, a não ser que
 * a tela o mostre só para leitura (`ocultarSetor`, o "Editar dados").
 */
export function CamposDoChamado({ dados, onChange, categorias, setores, ocultarSetor = false, ocultarCategoria = false, ocultarTitulo = false, ocultarTags = false, ocultarPrioridade = false, abertura = false }: {
  dados: DadosDoChamado; onChange: (d: DadosDoChamado) => void; categorias: CategoriaDaTela[]; setores: { code: string; label: string }[]; ocultarSetor?: boolean; ocultarCategoria?: boolean; ocultarTitulo?: boolean; ocultarTags?: boolean;
  /** A correção do concluído (MEL-1007): a prioridade não muda depois de encerrado. */
  ocultarPrioridade?: boolean;
  /** Tela de abertura: prioridade ao lado do setor e descrição mais alta. */
  abertura?: boolean;
}) {
  const ids = useId();
  const categoria = categorias.find(c => c.id === dados.categoryId);
  const mudar = (p: Partial<DadosDoChamado>) => onChange({ ...dados, ...p });
  const tamanho = dados.description.length, perto = tamanho > LIMITE_DA_DESCRICAO * 0.9;
  return <div className="space-y-5">
    {!ocultarSetor && <div className="grid gap-4 sm:grid-cols-2">
      <CampoForm label="Setor solicitante" htmlFor={`${ids}setor`}><Select id={`${ids}setor`} required value={dados.requesterSectorCode} onChange={e => mudar({ requesterSectorCode: e.target.value })}><option value="">Selecione o setor</option>{setores.map(s => <option key={s.code} value={s.code}>{s.label}</option>)}</Select></CampoForm>
      {/* Na abertura (28/10/2026) a prioridade sobe para o lado do setor, e a descrição ganha a altura. */}
      {abertura && <SeletorDePrioridade value={dados.priority} onChange={priority => mudar({ priority })} />}
    </div>}
    {!ocultarCategoria && <CategoriaDoChamado dados={dados} onChange={onChange} categorias={categorias} id={`${ids}categoria`} />}
    {!ocultarTitulo && <CampoForm label="Título" htmlFor={`${ids}titulo`}><Input id={`${ids}titulo`} required minLength={3} maxLength={255} value={dados.title} onChange={e => mudar({ title: e.target.value })} placeholder="O que você precisa?" /></CampoForm>}
    {/* O contador fica embaixo da caixa, à direita: vai junto, no mesmo bloco do CampoForm. */}
    <CampoForm label="Descrição" htmlFor={`${ids}descricao`}><>
      <Textarea id={`${ids}descricao`} required rows={8} className={abertura ? "xl:min-h-80" : "min-h-48"} maxLength={LIMITE_DA_DESCRICAO} aria-describedby={`${ids}contador`}
        value={dados.description} onChange={e => mudar({ description: e.target.value })} placeholder="Descreva o pedido, o sistema ou recurso envolvido e o que aconteceu." />
      {/* O contador (26/11/2026, melhoria-809): quanto do limite já foi; perto do fim, em cor de atenção. */}
      <span id={`${ids}contador`} className={`self-end text-helper tabular-nums ${perto ? "font-medium text-warning-fg" : "text-fg-muted"}`}>
        {formatarNumero(tamanho, 0)} / {formatarNumero(LIMITE_DA_DESCRICAO, 0)}<span className="sr-only"> caracteres</span>
      </span>
    </></CampoForm>
    {categoria?.formSchema.length ? <CamposDaCategoria campos={categoria.formSchema} valores={dados.requestData} onChange={requestData => mudar({ requestData })} /> : null}
    {!abertura && <div className="grid items-start gap-4 sm:grid-cols-2">
      {!ocultarPrioridade && <SeletorDePrioridade value={dados.priority} onChange={priority => mudar({ priority })} />}
      {!ocultarTags && <CampoForm label="Tags" htmlFor={`${ids}tags`}>
        <CampoDeTags id={`${ids}tags`} valor={dados.tags} onChange={tags => mudar({ tags })} />
      </CampoForm>}
    </div>}
  </div>;
}
