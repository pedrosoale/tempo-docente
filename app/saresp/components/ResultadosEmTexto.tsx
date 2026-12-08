import { describeSchoolResults } from "@/lib/saresp/analysis";
import { ALL_PERIODS, DERIVED_NOTE_ID, periodLabel } from "@/lib/saresp/labels";
import type { SchoolStateRow } from "@/lib/saresp/types";

// Leitura em texto dos mesmos números dos cartões e da tabela — descreve, não classifica.
// A escola e o período vêm escritos no próprio bloco: quem lê em sequência (leitor de tela ou folha
// impressa) não precisa procurar essas informações em outra parte da página.
export default function ResultadosEmTexto({ rows, schoolLabel, period }: { rows: SchoolStateRow[]; schoolLabel: string; period: string }) {
  const results = describeSchoolResults(rows, period);

  return (
    <section className="panel narrative-panel" aria-labelledby="saresp-texto-titulo">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">Descrição</p>
          <h2 id="saresp-texto-titulo">Resultados em texto</h2>
        </div>
      </div>

      <p className="result-text-context">
        Escola: {schoolLabel}.{" "}
        {period ? `Período considerado: ${periodLabel(period)}.` : `${ALL_PERIODS.selected} ${ALL_PERIODS.summary} ${ALL_PERIODS.detail}`} As
        diferenças deste bloco são cálculos do Tempo Docente.
      </p>

      {results.length ? (
        <ul className="result-text-list" aria-describedby={DERIVED_NOTE_ID}>
          {results.map((result) => (
            <li key={result.key}>
              <strong>{result.title}</strong>
              <span>{result.text}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="table-note">Sem dados suficientes para os filtros atuais.</p>
      )}
    </section>
  );
}
