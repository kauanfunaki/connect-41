import { PageHeader } from "@/components/ui/PageHeader";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { ModuleIcon } from "@/components/shared/ModuleIcon";
import { enderecoDaAba, type AbaDoApoio, type ChaveDaAba } from "@/lib/apoio/abas";
import type { SetorDoApoio } from "@/lib/apoio/servidor";
import { SeletorDoSetorDoApoio } from "./SeletorDoSetorDoApoio";

/**
 * A fileira de abas do Apoio (02/12/2026, melhoria-949, escolha P2-C: A):
 * Senhas, Fluxos e Manuais, na ordem do organizador do setor, com o seletor de
 * setor no fim — só em "Todos os setores" e para quem alcança mais de um. Em
 * "Todos os setores" a troca de aba mantém o setor escolhido.
 *
 * Sem estado: a página de cada aba monta e entrega pronta — no Senhas, embaixo
 * do cabeçalho dela; nos Fluxos e nos Manuais, para o componente da área de
 * trabalho, que tem o "Novo …" do cabeçalho (ver `CabecalhoDoApoio`).
 */
export function FileiraDoApoio({ abas, ativa, apoio }: { abas: AbaDoApoio[]; ativa: ChaveDaAba; apoio: SetorDoApoio }) {
  const comSeletor = !apoio.noSetor && apoio.setores.length > 1;
  const setorNoEndereco = comSeletor ? apoio.setor : null;
  const aberta = abas.find((a) => a.chave === ativa);
  return (
    <AbasDeLink
      aria-label="Apoio"
      ativa={ativa}
      abas={abas.map((a) => ({ chave: a.chave, rotulo: a.rotulo, href: enderecoDaAba(a, setorNoEndereco), icone: <ModuleIcon code={a.modulo} /> }))}
      aoLado={
        comSeletor && aberta ? (
          <SeletorDoSetorDoApoio
            setor={apoio.setor}
            rotulo={apoio.rotulo}
            opcoes={apoio.setores.map((s) => ({ code: s.code, label: s.label, href: enderecoDaAba(aberta, s.code) }))}
          />
        ) : undefined
      }
    />
  );
}

/**
 * O cabeçalho das abas do Apoio: o título "Apoio", o "Novo …" da aba aberta à
 * direita e a fileira de abas embaixo. O subtítulo diz o setor só quando não
 * há seletor (dentro de um setor, ou com um setor só ao alcance) — com o
 * seletor, é ele que mostra.
 */
export function CabecalhoDoApoio({ acao, fileira, setorRotulo, comSeletor }: { acao?: React.ReactNode; fileira: React.ReactNode; setorRotulo: string; comSeletor: boolean }) {
  return (
    <>
      <PageHeader title="Apoio" subtitle={comSeletor ? undefined : setorRotulo} action={acao} />
      {fileira}
    </>
  );
}

/** O seletor aparece? A mesma conta da `FileiraDoApoio`, para o subtítulo do cabeçalho. */
export const temSeletorDeSetor = (apoio: SetorDoApoio) => !apoio.noSetor && apoio.setores.length > 1;
