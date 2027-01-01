"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarRange, Database, FileWarning, Info, ShieldCheck } from "lucide-react";
import {
  buildSchoolStateComparison,
  buildStateBenchmark,
  CSV_BOM,
  formatSchoolLabel,
  makeComparison,
  matchSchoolIndex,
  normalizeSearch,
  restrictToYear,
  SCHOOL_MATCH_LIMIT,
  selectPeriodBenchmarks,
  toCsv,
  withSearchKey,
  withVariation,
} from "@/lib/saresp/analysis";
import { benchmarkLabels, BENCHMARK_METHODOLOGY, methodologyHeading, SARESP_SOURCE } from "@/lib/saresp/labels";
import { buildReportHtml, buildReportText } from "@/lib/saresp/report";
import { INITIAL_FILTERS, restoreFromSearch, SARESP_PATH, writeUrl, YEAR_OPTIONS, type AllowedValues } from "@/lib/saresp/url-state";
import type {
  DetailReferences,
  ExecutiveRow,
  ExecutiveRowSeed,
  FilterOptions,
  FilterState,
  PeriodBenchmarkRow,
  RawRow,
  SchoolAliasesMap,
  SchoolDetailRow,
  SchoolIdentity,
  SearchableIdentity,
} from "@/lib/saresp/types";
import ComparisonTable from "./ComparisonTable";
import ContextoImpressao from "./ContextoImpressao";
import EvolutionChart from "./EvolutionChart";
import Filters from "./Filters";
import FonteOficial from "./FonteOficial";
import ResultadosEmTexto from "./ResultadosEmTexto";
import ResultSummaryCards from "./ResultSummaryCards";
import SchoolVsState from "./SchoolVsState";
import StateOverview from "./StateOverview";
import UsoResponsavel from "./UsoResponsavel";

// The source CSVs only ever contain these four (confirmed against the real data) — période can't be
// derived from executive.json like série/componente/rede can, because it's exactly the dimension
// makeExecutiveComparison dedupes away (see dedupeByPeriodo in lib/saresp/analysis.ts).
const PERIODO_OPTIONS = ["GERAL", "MANHÃ", "NOITE", "TARDE"];

// GERAL needs no separate file: every codesc×serieAno×componente×year group has a GERAL row (see
// scripts/saresp/build-data.mjs), so it's numerically identical to the no-filter default
// (executive.json) — only MANHÃ/TARDE/NOITE materially change the state-wide numbers.
const PERIODO_VARIANT_FILES: Partial<Record<string, string>> = {
  "MANHÃ": "executive-manha.json",
  TARDE: "executive-tarde.json",
  NOITE: "executive-noite.json",
};

function uniqueOptions<T>(rows: T[], key: keyof T): string[] {
  return [...new Set(rows.map((row) => String(row[key])).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

// As opções dos seletores, que são também os únicos valores aceitos do endereço.
function allowedValues(executive: ExecutiveRow[]): AllowedValues {
  return {
    series: uniqueOptions(executive, "serieAno"),
    components: uniqueOptions(executive, "componente"),
    periods: PERIODO_OPTIONS,
    years: YEAR_OPTIONS,
    networks: uniqueOptions(executive, "rede"),
  };
}

function downloadFile(filename: string, content: string, type = "text/plain;charset=utf-8") {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

const LOAD_ERROR = "Não foi possível carregar os dados do SARESP.";

async function loadJson<T>(path: string): Promise<T> {
  const response = await fetch(path);
  if (!response.ok) {
    // Mensagem para quem usa o site: o caminho do arquivo é detalhe interno e não aparece na tela.
    throw new Error(LOAD_ERROR);
  }
  return response.json() as Promise<T>;
}

// Every row of a matched school's detail partition, plus the executive-level and detailed-table
// filters (série/componente/período/rede/ano) — used both for the détail/CSV layer below.
function matchesRowFilters(row: { serieAno: string; componente: string; periodo: string; rede: string; year: number }, filters: FilterState): boolean {
  if (filters.series && row.serieAno !== filters.series) return false;
  if (filters.component && row.componente !== filters.component) return false;
  if (filters.period && row.periodo !== filters.period) return false;
  if (filters.network && row.rede !== filters.network) return false;
  if (filters.year && filters.year !== "Comparativo" && row.year !== Number(filters.year)) return false;
  return true;
}

export default function SarespReport() {
  // --- Always-loaded baseline: schools-index.json (~155KB gzip) + executive.json (~477KB gzip) —
  // see README "Pipeline de dados do SARESP" for the full artifact breakdown and size measurements.
  const [schoolIndex, setSchoolIndex] = useState<SearchableIdentity[]>([]);
  const [defaultExecutive, setDefaultExecutive] = useState<ExecutiveRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // --- On-demand: período variant (MANHÃ/TARDE/NOITE) executive layer, fetched only when that
  // filter is actually selected — see PERIODO_VARIANT_FILES above.
  const [periodoVariants, setPeriodoVariants] = useState<Partial<Record<string, ExecutiveRow[]>>>({});
  const requestedPeriodoVariants = useRef(new Set<string>());
  const [failedPeriodoVariants, setFailedPeriodoVariants] = useState<ReadonlySet<string>>(new Set());

  // --- On-demand: one average per período (a few KB), used by the detailed table when no período is
  // selected, so each row is compared with its own período without downloading the variant files.
  const [periodBenchmarks, setPeriodBenchmarks] = useState<PeriodBenchmarkRow[] | null>(null);
  const [periodBenchmarksFailed, setPeriodBenchmarksFailed] = useState(false);
  const requestedPeriodBenchmarks = useRef(false);

  const [filters, setFilters] = useState<FilterState>(INITIAL_FILTERS);
  // The combobox's onSelect(entry) sets this; any further edit to the query text clears it (see
  // updateSchoolQuery below) — carrying codesc as real selection state instead of parsing it back
  // out of a formatted label string.
  const [exactSchool, setExactSchool] = useState<SearchableIdentity | null>(null);
  // O endereço só é reescrito depois que os filtros dele foram lidos (ver lib/saresp/url-state.ts).
  const [urlRestored, setUrlRestored] = useState(false);

  useEffect(() => {
    async function loadBaseline() {
      try {
        setLoading(true);
        const [indexData, aliasesData, executiveSeed] = await Promise.all([
          loadJson<SchoolIdentity[]>("/data/saresp/schools-index.json"),
          loadJson<SchoolAliasesMap>("/data/saresp/schools-aliases.json"),
          loadJson<ExecutiveRowSeed[]>("/data/saresp/executive.json"),
        ]);
        // withSearchKey folds each school's historical (pre-rename) names from schools-aliases.json
        // into its searchKey — a tiny separate fetch (~52 of 9.760 schools) instead of giving every
        // index entry a searchKey-sized field just to cover the rare renamed case (see
        // buildSchoolAliases in lib/saresp/analysis.ts).
        const index = indexData.map((entry) => withSearchKey(entry, aliasesData));
        const executive = executiveSeed.map((seed) => withVariation(seed));
        setSchoolIndex(index);
        setDefaultExecutive(executive);
        // Os valores do endereço são conferidos com os dados que acabaram de chegar.
        const restored = restoreFromSearch(window.location.search, index, allowedValues(executive));
        setFilters(restored.filters);
        setExactSchool(restored.exactSchool);
        setUrlRestored(true);
      } catch (loadError) {
        setError(loadError instanceof Error && loadError.message === LOAD_ERROR ? loadError.message : LOAD_ERROR);
      } finally {
        setLoading(false);
      }
    }

    loadBaseline();
  }, []);

  useEffect(() => {
    if (urlRestored) writeUrl(window, filters, exactSchool?.codesc ?? null);
  }, [urlRestored, filters, exactSchool]);

  // Voltar ou avançar entre dois endereços do próprio SARESP não recarrega a página.
  useEffect(() => {
    if (!urlRestored) return;
    function applyUrl() {
      if (window.location.pathname.replace(/\/$/, "") !== SARESP_PATH) return;
      const restored = restoreFromSearch(window.location.search, schoolIndex, allowedValues(defaultExecutive));
      setFilters(restored.filters);
      setExactSchool(restored.exactSchool);
    }
    window.addEventListener("popstate", applyUrl);
    return () => window.removeEventListener("popstate", applyUrl);
  }, [urlRestored, schoolIndex, defaultExecutive]);

  useEffect(() => {
    const period = filters.period;
    const filename = PERIODO_VARIANT_FILES[period];
    if (!filename || requestedPeriodoVariants.current.has(period)) return;
    requestedPeriodoVariants.current.add(period);

    loadJson<ExecutiveRowSeed[]>(`/data/saresp/${filename}`)
      .then((seed) => {
        setPeriodoVariants((current) => ({ ...current, [period]: seed.map((row) => withVariation(row)) }));
        setFailedPeriodoVariants((current) => new Set([...current].filter((item) => item !== period)));
      })
      .catch(() => {
        // A missing/failed variant degrades to an empty state-wide view for that período (see
        // activeExecutive below) rather than breaking the whole page — the single-school detailed
        // table still works fine, since it reads période granularity from the raw partition, not
        // from this precomputed layer, and says the reference could not be loaded.
        requestedPeriodoVariants.current.delete(period);
        setFailedPeriodoVariants((current) => new Set([...current, period]));
      });
  }, [filters.period]);

  // Resolves which precomputed executive source is active for the current Período filter — null
  // means "variant requested but hasn't arrived yet" (GERAL and "Todos" both use the default file,
  // since a GERAL row is present in 100% of groups — see PERIODO_VARIANT_FILES above).
  const activeExecutive = useMemo((): ExecutiveRow[] | null => {
    const filename = PERIODO_VARIANT_FILES[filters.period];
    if (!filename) return defaultExecutive;
    return periodoVariants[filters.period] ?? null;
  }, [filters.period, defaultExecutive, periodoVariants]);

  // State-wide baseline for the current recorte (all filters except the school search) — powers
  // StateOverview's charts, the benchmark, AND (filtered further by codesc) every
  // single-school executive indicator. No fetch: this is a client-side filter over already-loaded
  // data, per componente/série/rede (all present on ExecutiveRow) and ano (restrictToYear).
  const stateExecutiveRows = useMemo(() => {
    if (!activeExecutive) return [];
    return activeExecutive
      .filter((row) => {
        if (filters.series && row.serieAno !== filters.series) return false;
        if (filters.component && row.componente !== filters.component) return false;
        if (filters.network && row.rede !== filters.network) return false;
        return true;
      })
      .map((row) => restrictToYear(row, filters.year))
      .filter((row) => Number.isFinite(row.prof2024) || Number.isFinite(row.prof2025));
  }, [activeExecutive, filters.series, filters.component, filters.network, filters.year]);

  const stateBenchmark = useMemo(() => buildStateBenchmark(stateExecutiveRows), [stateExecutiveRows]);

  const hasSchoolQuery = filters.school.trim() !== "";

  // Exact combobox pick always wins (one entry, no ambiguity); otherwise every school whose
  // (already-loaded, lightweight) index entry matches the free-typed query — same matcher the
  // combobox itself uses for its suggestion list, so "what's suggested" and "what resolves" can
  // never disagree.
  const matchedEntries = useMemo(() => {
    if (exactSchool) return [exactSchool];
    const normalized = normalizeSearch(filters.school);
    return normalized ? matchSchoolIndex(schoolIndex, normalized) : [];
  }, [exactSchool, filters.school, schoolIndex]);

  const matchedCodes = useMemo(() => matchedEntries.map((entry) => entry.codesc), [matchedEntries]);
  const matchedCount = matchedEntries.length;
  const hasMatches = matchedCount > 0;
  const isSingleSchool = hasSchoolQuery && matchedCount === 1;
  const isAmbiguousWithinCap = hasSchoolQuery && matchedCount > 1 && matchedCount <= SCHOOL_MATCH_LIMIT;
  const isAmbiguousOverCap = hasSchoolQuery && matchedCount > SCHOOL_MATCH_LIMIT;
  const showsDetailedView = isSingleSchool || isAmbiguousWithinCap;

  // Instant — a client-side filter over the already-loaded executive layer, not a fetch. This is
  // what lets a school's summary cards, comparison and text render before its détail
  // partition (below) even starts downloading.
  const schoolExecutiveRows = useMemo(() => {
    if (!matchedCodes.length) return [];
    const codeSet = new Set(matchedCodes);
    return stateExecutiveRows.filter((row) => codeSet.has(row.codesc));
  }, [stateExecutiveRows, matchedCodes]);

  const schoolStateRows = useMemo(
    () => (isSingleSchool ? buildSchoolStateComparison(schoolExecutiveRows, stateBenchmark) : []),
    [isSingleSchool, schoolExecutiveRows, stateBenchmark]
  );
  const selectedSchoolLabel = useMemo(() => (isSingleSchool ? formatSchoolLabel(matchedEntries[0]) : null), [isSingleSchool, matchedEntries]);
  const referenceLabel = benchmarkLabels(filters.period).long;
  const consultedSchool = !hasSchoolQuery
    ? "nenhuma selecionada (visão geral do recorte)"
    : (selectedSchoolLabel ??
      (hasMatches ? `${matchedCount} escolas correspondem à busca “${filters.school}”` : `nenhuma escola encontrada para a busca “${filters.school}”`));

  // --- Per-school detail partitions (público/data/saresp/schools/<codesc>.json, ~1-8KB each),
  // fetched only for matched schools within the cap — an ambiguous "prof" (4.417 matches in the
  // real data) never triggers a fetch storm; it just shows "refine sua busca" (see
  // isAmbiguousOverCap above) with no network request at all.
  const [schoolDetails, setSchoolDetails] = useState<Map<string, RawRow[]>>(new Map());
  const [detailError, setDetailError] = useState("");
  const fetchedSchoolCodes = useRef(new Set<string>());
  const schoolIndexByCode = useMemo(() => new Map(schoolIndex.map((entry) => [entry.codesc, entry])), [schoolIndex]);

  useEffect(() => {
    if (!showsDetailedView) return;
    const missingCodes = matchedCodes.filter((codesc) => !fetchedSchoolCodes.current.has(codesc));
    if (!missingCodes.length) return;
    missingCodes.forEach((codesc) => fetchedSchoolCodes.current.add(codesc));

    Promise.all(
      missingCodes.map(async (codesc) => {
        const detailRows = await loadJson<SchoolDetailRow[]>(`/data/saresp/schools/${codesc}.json`);
        const identity = schoolIndexByCode.get(codesc);
        const hydrated: RawRow[] = detailRows.map((row) => ({
          ...row,
          codesc,
          nomesc: identity?.nomesc ?? "",
          rede: identity?.rede ?? "",
          codrmet: identity?.codrmet ?? "",
        }));
        return [codesc, hydrated] as const;
      })
    )
      .then((entries) => {
        setSchoolDetails((current) => {
          const next = new Map(current);
          entries.forEach(([codesc, hydrated]) => next.set(codesc, hydrated));
          return next;
        });
      })
      .catch((loadError) => {
        missingCodes.forEach((codesc) => fetchedSchoolCodes.current.delete(codesc));
        setDetailError(loadError instanceof Error && loadError.message === LOAD_ERROR ? loadError.message : LOAD_ERROR);
      });
  }, [showsDetailedView, matchedCodes, schoolIndexByCode]);

  const detailReady = matchedCodes.length > 0 && matchedCodes.every((codesc) => schoolDetails.has(codesc));

  const needsPeriodBenchmarks = showsDetailedView && !filters.period;
  useEffect(() => {
    if (!needsPeriodBenchmarks || requestedPeriodBenchmarks.current) return;
    requestedPeriodBenchmarks.current = true;

    loadJson<PeriodBenchmarkRow[]>("/data/saresp/period-benchmarks.json")
      .then((rows) => {
        setPeriodBenchmarks(rows);
        setPeriodBenchmarksFailed(false);
      })
      .catch(() => {
        requestedPeriodBenchmarks.current = false;
        setPeriodBenchmarksFailed(true);
      });
  }, [needsPeriodBenchmarks]);

  // The references of the detailed table, CSV and printable report: the selected período's average
  // (the same one the rest of the page shows) or, with no período selected, each período's own.
  const references = useMemo((): DetailReferences => {
    if (filters.period) {
      if (!activeExecutive) return { status: failedPeriodoVariants.has(filters.period) ? "error" : "loading", byPeriod: new Map() };
      return { status: "ready", byPeriod: new Map([[filters.period, stateBenchmark]]) };
    }
    if (!periodBenchmarks) return { status: periodBenchmarksFailed ? "error" : "loading", byPeriod: new Map() };
    return { status: "ready", byPeriod: selectPeriodBenchmarks(periodBenchmarks, filters.network) };
  }, [filters.period, filters.network, activeExecutive, failedPeriodoVariants, stateBenchmark, periodBenchmarks, periodBenchmarksFailed]);

  // Detailed (período-inclusive) layer — feeds only ComparisonTable and CSV export. Re-applies
  // every filter (raw partitions retain full período/ano granularity the executive layer doesn't).
  const comparison = useMemo(() => {
    if (!detailReady) return [];
    const rowsForMatched = matchedCodes.flatMap((codesc) => schoolDetails.get(codesc) ?? []);
    return makeComparison(rowsForMatched.filter((row) => matchesRowFilters(row, filters)));
  }, [detailReady, matchedCodes, schoolDetails, filters]);

  const options: FilterOptions = useMemo(() => ({ schools: schoolIndex, ...allowedValues(defaultExecutive) }), [schoolIndex, defaultExecutive]);

  function updateFilter(key: keyof FilterState, value: string) {
    setFilters((current) => ({ ...current, [key]: value }));
    if (key === "school") setExactSchool(null);
  }

  function handleSchoolSelect(entry: SearchableIdentity) {
    setFilters((current) => ({ ...current, school: entry.nomesc }));
    setExactSchool(entry);
  }

  function handleReset() {
    setFilters(INITIAL_FILTERS);
    setExactSchool(null);
  }

  function exportCsv() {
    downloadFile("comparativo-saresp-filtrado.csv", `${CSV_BOM}${toCsv(comparison, references, filters.year)}`, "text/csv;charset=utf-8");
  }

  function printReport() {
    const report = buildReportText({
      schoolLabel: isSingleSchool ? selectedSchoolLabel : null,
      period: filters.period,
      filters,
      schoolRows: schoolStateRows,
      matchedRows: schoolExecutiveRows,
      detailRows: comparison,
      references,
    });

    const win = window.open("", "_blank");
    if (!win) return;
    win.document.write(buildReportHtml(report));
    win.document.close();
    win.print();
  }

  return (
    <>
      <section className="dashboard-intro">
        <div className="container dashboard-intro-grid">
          <div>
            <span className="section-kicker">
              <span /> Avaliação externa · SEDUC-SP
            </span>
            <h1>Relatório SARESP — 2024 x 2025</h1>
            <p>
              Consulte uma escola e veja, por componente curricular e série, os resultados de 2024 e 2025 ao lado da {referenceLabel}.
            </p>
          </div>
          <div className="intro-stats">
            <div>
              <span className="intro-stat-icon">
                <Database size={19} />
              </span>
              <span>
                <strong>{stateExecutiveRows.length.toLocaleString("pt-BR")}</strong> registros no recorte atual
              </span>
            </div>
            <div>
              <span className="intro-stat-icon">
                <CalendarRange size={19} />
              </span>
              <span>
                <strong>2024 → 2025</strong>período comparado
              </span>
            </div>
            <div>
              <span className="intro-stat-icon">
                <ShieldCheck size={19} aria-hidden="true" />
              </span>
              <span>
                <strong>Fonte oficial</strong>
                <a className="intro-source-link" href={SARESP_SOURCE.url} target="_blank" rel="noopener noreferrer">
                  SEDUC-SP · {SARESP_SOURCE.portal}
                </a>
              </span>
            </div>
          </div>
        </div>
      </section>

      {loading && (
        <section className="state-panel">
          <Database size={28} />
          <strong>Carregando dados do SARESP...</strong>
        </section>
      )}

      {error && (
        <section className="state-panel error">
          <FileWarning size={28} />
          <strong>{error}</strong>
          <span>Tente recarregar a página.</span>
        </section>
      )}

      {!loading && !error && (
        <Filters filters={filters} options={options} onChange={updateFilter} onSchoolSelect={handleSchoolSelect} onReset={handleReset} />
      )}

      <UsoResponsavel />

      {!loading && !error && (
        <>
          <ContextoImpressao school={consultedSchool} filters={filters} />

          <p className="scope-note">
            <Info size={17} />
            <span>
              Esta base cobre apenas 2º, 5º e 9º Ano do Ensino Fundamental — os arquivos de origem não trazem resultados de Ensino Médio. Desde 2023 o
              Ensino Médio é avaliado pelo Provão Paulista Seriado, publicado separadamente e sem resultados por escola equivalentes à proficiência
              usada aqui.
            </span>
          </p>

          <p className="scope-note">
            <Info size={17} />
            <span>
              {/* Sem período escolhido, a tabela detalhada usa também a média de cada período. */}
              <strong>{methodologyHeading(filters.period, showsDetailedView)}:</strong> {BENCHMARK_METHODOLOGY}
            </span>
          </p>

          {!hasSchoolQuery && <StateOverview comparison={stateExecutiveRows} period={filters.period} />}

          {hasSchoolQuery && !hasMatches && (
            <p className="overview-hint">
              <FileWarning size={17} />
              <span>Nenhuma escola encontrada para &quot;{filters.school}&quot;. Verifique o nome digitado.</span>
            </p>
          )}

          {isAmbiguousOverCap && (
            <p className="overview-hint">
              <Database size={17} />
              <span>
                {matchedCount} escolas correspondem a &quot;{filters.school}&quot; — refine a busca para ver o relatório de uma escola específica.
              </span>
            </p>
          )}

          {isSingleSchool && selectedSchoolLabel && (
            <p className="overview-hint">
              <Database size={17} />
              <span>
                Escola selecionada: <strong>{selectedSchoolLabel}</strong>
              </span>
            </p>
          )}

          {isAmbiguousWithinCap && (
            <p className="overview-hint">
              <Database size={17} />
              <span>
                {matchedCount} escolas correspondem a &quot;{filters.school}&quot; — refine a busca para ver o relatório completo de uma única escola.
              </span>
            </p>
          )}

          {isSingleSchool && (
            <>
              <ResultSummaryCards rows={schoolExecutiveRows} />
              <SchoolVsState schoolLabel={selectedSchoolLabel ?? filters.school} rows={schoolStateRows} period={filters.period} />
              <EvolutionChart rows={schoolStateRows} period={filters.period} />
              <ResultadosEmTexto rows={schoolStateRows} schoolLabel={selectedSchoolLabel ?? filters.school} period={filters.period} />
            </>
          )}

          {showsDetailedView &&
            (detailError ? (
              <section className="state-panel error">
                <FileWarning size={24} />
                <strong>{detailError}</strong>
              </section>
            ) : detailReady ? (
              <ComparisonTable
                rows={comparison}
                references={references}
                period={filters.period}
                year={filters.year}
                showNote={!isSingleSchool}
                onExport={exportCsv}
                onPrint={printReport}
              />
            ) : (
              <section className="state-panel">
                <Database size={24} />
                <strong>Carregando detalhes da escola...</strong>
              </section>
            ))}
        </>
      )}

      <FonteOficial />
    </>
  );
}
