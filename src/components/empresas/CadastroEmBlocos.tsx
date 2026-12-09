import { Card } from "@/components/ui/Card";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";

export type ParteDoCadastro = {
  chave: string;
  titulo: string;
  /** O que mais se procura nesta parte, na linha do bloco fechado. */
  resumo: string;
  conteudo: React.ReactNode;
};

/**
 * O cadastro da empresa na Visão geral num cartão só, com as quatro partes
 * (Cadastro, Contato, Fiscal e CRM) em blocos recolhíveis (09/12/2026,
 * MEL-1283, opção B; eram abas desde 07/12, MEL-1203).
 *
 * As abas mudavam a altura do cartão a cada troca, e o Serviços contratados
 * pulava junto; e tinham o desenho das abas da ficha, parecendo outra
 * navegação. Agora as abas da página voltam a significar uma coisa só. Os
 * blocos começam fechados, com o resumo na linha (a regra de 08/10/2026), e
 * abrem mais de um ao mesmo tempo.
 *
 * O cartão é a área delimitada da seção, com o título "Cadastro" (a "outra
 * ideia" do Kauan na decisão): cresce quando a pessoa abre um bloco, sem
 * rolagem por dentro.
 */
export function CadastroEmBlocos({ partes }: { partes: readonly ParteDoCadastro[] }) {
  return (
    <Card as="section" aria-labelledby="cadastro-da-empresa" className="@container min-w-0 p-5">
      <h2 id="cadastro-da-empresa" className="mb-3 text-section font-semibold text-fg">
        Cadastro
      </h2>
      <div className="space-y-2">
        {partes.map((p) => (
          <BlocoRecolhivel key={p.chave} titulo={p.titulo} resumo={p.resumo} resumoLongo className="bg-surface-2" classeDoConteudo="px-4 pb-4 pt-1">
            {p.conteudo}
          </BlocoRecolhivel>
        ))}
      </div>
    </Card>
  );
}
