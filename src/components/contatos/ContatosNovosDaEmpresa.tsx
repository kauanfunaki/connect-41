"use client";

import { useState } from "react";
import { Contact, Plus, Trash2 } from "lucide-react";
import { CampoForm } from "@/components/ui/CampoForm";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { Input } from "@/components/ui/Input";
import { CampoTelefone } from "@/components/ui/CampoTelefone";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { ListaComTitulo } from "@/components/shared/ListaComTitulo";
import { CampoDoCargo, CampoDosPapeis } from "@/components/contatos/CamposDoContato";
import { CONTATOS_POR_CADASTRO, LIMITES_DO_CONTATO } from "@/lib/contatos/formulario";
import { acrescentarContato, contatoComAlgo, type ContatoNovo } from "@/lib/contatos/novosDaEmpresa";
import { DICA_DO_EMAIL, PADRAO_DO_EMAIL } from "@/lib/validation/contato";

export type { ContatoNovo } from "@/lib/contatos/novosDaEmpresa";
export { contatosNovosParaEnvio, contatosPreenchidos } from "@/lib/contatos/novosDaEmpresa";

/**
 * Os contatos que o cadastro da empresa cria junto com ela (Notion 07/12/2026,
 * ponto 7), no passo "Contato". Cada um entra em Contatos ligado a esta
 * empresa.
 *
 * Uma lista só desde 09/12/2026 (MEL-1284, pedido do Kauan): era um primeiro
 * bloco já aberto e um "Adicionar contato" solto embaixo, que pareciam duas
 * seções. Agora é o `ListaComTitulo` da aba Contatos da ficha — título,
 * contagem e "+ Adicionar contato" na linha de cima, à vista com 0, 1 ou 20
 * contatos —, e cada contato é o mesmo bloco ("Contato N", o remover à
 * direita, os mesmos campos). Começa vazia: a empresa pode ser salva sem
 * contato, como antes (o bloco em branco já não ia no envio).
 *
 * Os campos não têm `name`: o que vai no envio é o campo escondido
 * `contatosNovos` (o `onChange` do formulário da empresa só guarda os campos
 * com nome).
 */
export function ContatosNovosDaEmpresa({
  contatos,
  onChange,
  edicao = false,
}: {
  contatos: ContatoNovo[];
  onChange: (contatos: ContatoNovo[]) => void;
  /** Na edição da empresa, os contatos daqui são só os novos: os que existem ficam em Contatos. */
  edicao?: boolean;
}) {
  // O bloco recém-acrescentado recebe o foco no nome.
  const [focar, setFocar] = useState<number | null>(null);
  const mudar = (chave: number, parte: Partial<ContatoNovo>) => onChange(contatos.map((c) => (c.chave === chave ? { ...c, ...parte } : c)));
  const acrescentar = () => {
    const nova = acrescentarContato(contatos);
    onChange(nova);
    setFocar(nova[nova.length - 1]?.chave ?? null);
  };
  const n = contatos.length;

  return (
    <ListaComTitulo
      titulo={edicao ? "Novos contatos" : "Contatos da empresa"}
      contagem={n}
      rotuloDaContagem={n === 1 ? "1 contato" : `${n} contatos`}
      acao={
        // O botão da aba Contatos da ficha ("+ Novo contato", secundário e
        // pequeno). Some no teto, que a action também confere.
        n < CONTATOS_POR_CADASTRO ? (
          <Button type="button" variant="secondary" size="xs" onClick={acrescentar}>
            <Plus size={14} aria-hidden /> Adicionar contato
          </Button>
        ) : undefined
      }
    >
      {n === 0 ? (
        <div className="px-4">
          <VazioDeSecao icone={<Contact />}>
            {edicao
              ? "Quem você incluir aqui entra em Contatos, ligado a esta empresa. Os que já existem se editam na aba Contatos da ficha."
              : "Nenhum contato. Quem fala pela empresa (o administrativo, o financeiro, quem recebe as guias) entra em Contatos, ligado a ela. Dá para salvar sem."}
          </VazioDeSecao>
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {contatos.map((c, i) => {
            const titulo = `novo-contato-titulo-${c.chave}`;
            return (
              <li key={c.chave} role="group" aria-labelledby={titulo} className="space-y-3 p-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 id={titulo} className="text-ui font-semibold text-fg">
                    Contato {i + 1}
                  </h3>
                  <IconButton title={`Tirar o contato ${i + 1}`} onClick={() => onChange(contatos.filter((x) => x.chave !== c.chave))}>
                    <Trash2 size={14} />
                  </IconButton>
                </div>
                <FieldGrid columns="sm:grid-cols-2 lg:grid-cols-4">
                  <CampoForm label="Nome" htmlFor={`novo-contato-nome-${c.chave}`} className="sm:col-span-2">
                    <Input
                      id={`novo-contato-nome-${c.chave}`}
                      value={c.name}
                      onChange={(e) => mudar(c.chave, { name: e.target.value })}
                      maxLength={LIMITES_DO_CONTATO.nome}
                      autoFocus={c.chave === focar}
                      // Com algo preenchido no bloco, o nome passa a ser pedido.
                      required={contatoComAlgo(c)}
                    />
                  </CampoForm>
                  <CampoForm label="E-mail" htmlFor={`novo-contato-email-${c.chave}`}>
                    <Input
                      id={`novo-contato-email-${c.chave}`}
                      type="email"
                      value={c.email}
                      onChange={(e) => mudar(c.chave, { email: e.target.value })}
                      maxLength={LIMITES_DO_CONTATO.email}
                      pattern={PADRAO_DO_EMAIL}
                      title={DICA_DO_EMAIL}
                      placeholder="nome@empresa.com.br"
                    />
                  </CampoForm>
                  <CampoForm label="Telefone" htmlFor={`novo-contato-telefone-${c.chave}`}>
                    <CampoTelefone id={`novo-contato-telefone-${c.chave}`} value={c.phone} onChange={(phone) => mudar(c.chave, { phone })} />
                  </CampoForm>
                  <div className="sm:col-span-2">
                    <CampoDosPapeis id={`novo-contato-papeis-${c.chave}`} papeis={c.roles} onChange={(roles) => mudar(c.chave, { roles })} />
                  </div>
                  <div className="sm:col-span-2">
                    <CampoDoCargo id={`novo-contato-cargo-${c.chave}`} cargo={c.cargo} onChange={(cargo) => mudar(c.chave, { cargo })} />
                  </div>
                </FieldGrid>
              </li>
            );
          })}
        </ul>
      )}
    </ListaComTitulo>
  );
}
