"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoMes } from "@/components/ui/CampoMes";
import { RadioGroup } from "@/components/ui/RadioGroup";
import { Aviso } from "@/components/ui/Aviso";
import { SecaoDaTela } from "@/components/ui/SecaoDaTela";

const LIVROS = [
  { valor: "diario", rotulo: "Livro Diário" },
  { valor: "razao", rotulo: "Livro Razão" },
  { valor: "balancete", rotulo: "Balancete" },
];

/** A emissão dos livros do razão próprio (FUN-895): o livro, o período, o número e o formato. */
export function EmissaoDeLivros({ empresaId, mes }: { empresaId: string; mes: string }) {
  const [livro, setLivro] = useState("diario");
  const [de, setDe] = useState(`${mes.slice(0, 4)}-01`);
  const [ate, setAte] = useState(mes);
  const [numero, setNumero] = useState("1");
  const meses = (Number(ate.slice(0, 4)) - Number(de.slice(0, 4))) * 12 + Number(ate.slice(5)) - Number(de.slice(5)) + 1;
  const erro = !de || !ate ? "Escolha o período." : meses < 1 ? "O início vem depois do fim." : meses > 12 ? "O livro cobre até 12 meses." : !/^\d{1,4}$/.test(numero) || Number(numero) < 1 ? "Informe o número do livro." : null;
  const href = (formato: "pdf" | "xlsx") => "/api/contabil/razao/livro?" + new URLSearchParams({ empresa: empresaId, livro, de, ate, numero, formato });
  return (
    <SecaoDaTela id="livros" titulo="Emitir livro" descricao="O Diário e o Razão saem com os termos de abertura e encerramento e as folhas numeradas; o balancete soma as analíticas nas sintéticas.">
      <RadioGroup variante="linha" legenda="Livro" valor={livro} onChange={setLivro} opcoes={LIVROS} />
      <div className="flex flex-wrap items-end gap-3">
        <CampoForm label="De" htmlFor="livro-de" className="w-44"><CampoMes id="livro-de" value={de} onChange={setDe} /></CampoForm>
        <CampoForm label="Até" htmlFor="livro-ate" className="w-44"><CampoMes id="livro-ate" value={ate} onChange={setAte} /></CampoForm>
        {livro !== "balancete" && (
          <CampoForm label="Número do livro" htmlFor="livro-numero" className="w-32" dica="O número de ordem do livro na empresa (1, 2, 3…).">
            <Input id="livro-numero" inputMode="numeric" value={numero} onChange={(e) => setNumero(e.target.value.replace(/\D/g, ""))} />
          </CampoForm>
        )}
      </div>
      {erro ? <Aviso tom="atencao">{erro}</Aviso> : (
        <div className="flex flex-wrap gap-2">
          <Button href={href("pdf")} download size="sm"><Download size={14} aria-hidden /> Baixar PDF</Button>
          <Button href={href("xlsx")} download size="sm" variant="secondary"><Download size={14} aria-hidden /> Baixar planilha (.xlsx)</Button>
        </div>
      )}
    </SecaoDaTela>
  );
}
