import { Settings2 } from "lucide-react";
import type { UserRole } from "@/generated/prisma/enums";
import { Button } from "@/components/ui/Button";
import { SetoresDaPessoa } from "@/components/ui/SetoresDaPessoa";
import { SectorChip } from "@/components/ui/SectorChip";
import { AvatarImage } from "@/components/shared/AvatarImage";
import { ICONE_DA_CONQUISTA } from "@/components/academia/ConquistasDaPessoa";
import { SeloDaRaridade } from "@/components/academia/SeloDaRaridade";
import type { CartaoDePerfil } from "@/lib/perfil/cartao";

/** O destino do "Mudar o que os colegas veem", no próprio cartão. */
export const ENDERECO_DAS_OPCOES = "/configuracoes#o-que-os-colegas-veem";

/**
 * O miolo do cartão de perfil (08/12/2026, FUN-1193): foto, nome e setores no
 * alto; embaixo, um campo por linha no desenho do painel do `FilterButton`
 * (rótulo em caixa alta e o valor), só com o que existe — o que a pessoa não
 * ligou em Sua conta não aparece, nem como "Não informado". As conquistas por
 * último, as 3 mais raras, com o selo da raridade.
 *
 * Só apresentação: quem abre e busca é o `CartaoDaPessoa`.
 */
export function ConteudoDoCartaoDePerfil({ cartao }: { cartao: CartaoDePerfil }) {
  const campos: { rotulo: string; valor: string }[] = [];
  if (cartao.cargo) campos.push({ rotulo: "Cargo", valor: cartao.cargo });
  if (cartao.desde) campos.push({ rotulo: "No escritório desde", valor: cartao.desde });
  if (cartao.aniversario) campos.push({ rotulo: "Aniversário", valor: cartao.aniversario });
  if (cartao.perguntas) campos.push({ rotulo: "Pode me perguntar sobre", valor: cartao.perguntas });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <AvatarImage src={cartao.fotoUrl} name={cartao.nome} size={48} fontSize={17} />
        <div className="flex min-w-0 flex-col gap-1.5">
          <p className="truncate text-card-title font-semibold text-fg" data-dica={cartao.nome}>
            {cartao.nome}
          </p>
          <SetoresDaPessoa
            role={cartao.papel as UserRole}
            setores={cartao.setores}
            max={3}
            vazio={<SectorChip label="Nenhum setor" color="var(--c41-fg-muted)" />}
          />
        </div>
      </div>

      {campos.length > 0 && (
        <dl className="flex flex-col gap-2.5 border-t border-border pt-3">
          {campos.map((c) => (
            <div key={c.rotulo} className="flex flex-col gap-0.5">
              <dt className="c41-rotulo">{c.rotulo}</dt>
              <dd className="break-words text-ui text-fg">{c.valor}</dd>
            </div>
          ))}
        </dl>
      )}

      {cartao.conquistas.length > 0 && (
        <div className="flex flex-col gap-1.5 border-t border-border pt-3">
          <p className="c41-rotulo">Conquistas mais raras</p>
          <ul className="flex flex-col gap-1.5">
            {cartao.conquistas.map((c) => {
              const Icone = ICONE_DA_CONQUISTA[c.codigo];
              return (
                <li key={c.codigo} className="flex items-center gap-2">
                  <span aria-hidden className="inline-flex size-7 flex-shrink-0 items-center justify-center rounded-md bg-warning-bg text-warning-fg">
                    <Icone size={14} />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-ui font-medium text-fg">{c.titulo}</span>
                  <SeloDaRaridade raridade={c.raridade} />
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {cartao.ehVoce && (
        <div className="border-t border-border pt-3">
          <Button href={ENDERECO_DAS_OPCOES} variant="link" className="inline-flex items-center gap-1.5 text-ui">
            <Settings2 size={14} aria-hidden /> Mudar o que os colegas veem
          </Button>
        </div>
      )}
    </div>
  );
}
