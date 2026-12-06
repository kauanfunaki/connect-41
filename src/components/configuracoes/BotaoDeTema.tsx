"use client";

import { useState, useSyncExternalStore } from "react";
import { ChevronDown, Monitor, Moon, Palette, Sun } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Dropdown } from "@/components/ui/Dropdown";
import { FilterButtonSection } from "@/components/ui/FilterButton";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { applyPreferencia, assinarTema, readPreferencia, type PreferenciaDeTema } from "@/lib/theme";
import { paletaDaCor } from "@/lib/aparencia/paletas";
import { SeletorDePaleta } from "./SeletorDePaleta";

const MODOS: { key: PreferenciaDeTema; label: string; icon: React.ReactNode }[] = [
  { key: "light", label: "Claro", icon: <Sun size={13} aria-hidden /> },
  { key: "dark", label: "Escuro", icon: <Moon size={13} aria-hidden /> },
  { key: "system", label: "Sistema", icon: <Monitor size={13} aria-hidden /> },
];

/**
 * O botão "Tema" da capa do Meu perfil (Ajustes Gerais 6A, P4 · A1 do Kauan,
 * 02/12/2026). Mostra o modo e a cor de destaque atuais e abre o painel no
 * modelo do `FilterButton`: rótulo em caixa alta e um seletor por escolha.
 * Antes, o tema eram três cartões grandes na seção Aparência e a cor uma
 * linha recolhida que não parecia botão — passava despercebida.
 *
 * O modo é o mesmo cookie do botão da topbar; a cor grava na hora do clique.
 */
export function BotaoDeTema({ cor, corDoEscritorio }: { cor: string | null; corDoEscritorio: string }) {
  // Como no seletor antigo: o servidor desenha o claro, e o React troca para a
  // preferência do navegador depois de hidratar.
  const modo = useSyncExternalStore<PreferenciaDeTema>(assinarTema, readPreferencia, () => "light");
  const [escolhida, setEscolhida] = useState<string | null>(cor);

  const pronta = paletaDaCor(escolhida);
  const resumo = escolhida === null ? { nome: "Do escritório", cor: corDoEscritorio } : pronta ? { nome: pronta.nome, cor: pronta.cor } : { nome: "Personalizada", cor: escolhida };
  const nomeDoModo = MODOS.find((m) => m.key === modo)?.label ?? "Claro";

  return (
    <Dropdown
      align="right"
      width={360}
      alturaMaxima="max-h-[80vh]"
      trigger={({ open, toggle }) => (
        <Button
          variant="secondary"
          onClick={toggle}
          aria-expanded={open}
          // Sem aria-label (05/12/2026, MEL-1083): o nome é o texto à vista,
          // "Tema Claro · Do escritório" (axe, label-content-name-mismatch).
          className="aria-expanded:border-brand/40 aria-expanded:bg-brand-subtle"
        >
          <Palette size={15} aria-hidden className="text-fg-muted" />
          Tema
          <span className="inline-flex items-center gap-1.5 border-l border-border pl-2 font-medium text-fg-secondary">
            <span aria-hidden className="size-3 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.12)]" style={{ background: resumo.cor }} />
            {nomeDoModo} · {resumo.nome}
          </span>
          <ChevronDown size={14} aria-hidden className="text-fg-muted" />
        </Button>
      )}
    >
      <div className="flex flex-col gap-4">
        <FilterButtonSection label="Tema">
          <SegmentedControl label="Tema" active={modo} items={MODOS} onChange={(m) => applyPreferencia(m)} />
        </FilterButtonSection>
        <FilterButtonSection label="Cor de destaque">
          <SeletorDePaleta atual={escolhida} corDoEscritorio={corDoEscritorio} onEscolha={setEscolhida} />
          <p className="px-1 text-helper text-fg-muted">Só para você. Clicar já aplica.</p>
        </FilterButtonSection>
      </div>
    </Dropdown>
  );
}
