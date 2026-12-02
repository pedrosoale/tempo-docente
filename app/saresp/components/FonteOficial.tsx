import { ArrowUpRight } from "lucide-react";
import { SARESP_SOURCE } from "@/lib/saresp/labels";

export default function FonteOficial() {
  return (
    <section className="panel source-panel" id="fonte-saresp" aria-labelledby="saresp-fonte-titulo">
      <p className="eyebrow">Dados oficiais</p>
      <h2 id="saresp-fonte-titulo">Fonte</h2>
      <dl>
        <div>
          <dt>Base</dt>
          <dd>{SARESP_SOURCE.name}</dd>
        </div>
        <div>
          <dt>Órgão responsável</dt>
          <dd>
            {SARESP_SOURCE.agency} — {SARESP_SOURCE.unit}
          </dd>
        </div>
        <div>
          <dt>Edições usadas</dt>
          <dd>{SARESP_SOURCE.editions}</dd>
        </div>
        <div>
          <dt>Indicador</dt>
          <dd>{SARESP_SOURCE.indicator}</dd>
        </div>
        <div>
          <dt>Consulta à página oficial</dt>
          <dd>
            {SARESP_SOURCE.consultedOn}. Na data, o portal indicava atualização em {SARESP_SOURCE.portalUpdatedOn}.
          </dd>
        </div>
      </dl>
      <p className="source-links">
        <a href={SARESP_SOURCE.url} target="_blank" rel="noopener noreferrer">
          Abrir a base no portal {SARESP_SOURCE.portal} <ArrowUpRight size={14} aria-hidden="true" />
        </a>
        <a href={SARESP_SOURCE.dictionaryUrl} target="_blank" rel="noopener noreferrer">
          Dicionário de dados <ArrowUpRight size={14} aria-hidden="true" />
        </a>
      </p>
      <p className="table-note">{SARESP_SOURCE.limitation}</p>
    </section>
  );
}
