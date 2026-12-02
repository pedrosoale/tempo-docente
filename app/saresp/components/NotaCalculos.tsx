import { Calculator } from "lucide-react";
import { DERIVED_NOTE, DERIVED_NOTE_ID } from "@/lib/saresp/labels";

// Nota única por contexto, junto da primeira tela que mostra diferenças: quem calcula é o Tempo
// Docente, a partir dos valores oficiais. Texto visível (não depende de dica nem de cor) e também no
// papel. As tabelas e o texto com diferenças apontam para ela por aria-describedby.
export default function NotaCalculos() {
  return (
    <p className="scope-note derived-note" id={DERIVED_NOTE_ID}>
      <Calculator size={17} aria-hidden="true" />
      <span>{DERIVED_NOTE}</span>
    </p>
  );
}
