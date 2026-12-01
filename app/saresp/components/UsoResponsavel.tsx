import { RESPONSIBLE_USE_ITEMS, RESPONSIBLE_USE_TITLE } from "@/lib/saresp/labels";

// Orientação de leitura do próprio Tempo Docente (não é citação da SEDUC-SP). Renderizada uma única
// vez, fora dos estados de carregamento, para aparecer também no HTML inicial (sem JavaScript).
export default function UsoResponsavel() {
  return (
    <section className="panel responsible-panel" aria-labelledby="saresp-uso-titulo">
      <p className="eyebrow">Uso responsável · orientação do Tempo Docente</p>
      <h2 id="saresp-uso-titulo">{RESPONSIBLE_USE_TITLE}</h2>
      <ul>
        {RESPONSIBLE_USE_ITEMS.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </section>
  );
}
