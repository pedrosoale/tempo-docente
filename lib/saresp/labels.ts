// Centralized SARESP benchmark nomenclature. The comparison figure shown everywhere in this
// module is a simple (unweighted) mean of the school-level proficiencies inside the current
// filter recorte (série/ano, componente, período, ano, and rede WHEN a rede filter is applied —
// with no rede filter, the recorte blends every network together) — it is NOT SEDUC-SP's official
// state average, which may use enrollment-weighting or a different aggregation. Every place that
// surfaces this number must import these strings instead of hardcoding "Estado"/"estadual", so
// the wording can't drift out of sync again. See README "Metodologia do benchmark".
//
// There is more than one such mean: without a período filter it uses each school's GERAL result;
// with a turno selected it uses only that turno's results. So no label says just "média".
const TURN_NAMES: Record<string, string> = { "MANHÃ": "da manhã", TARDE: "da tarde", NOITE: "da noite" };

export function benchmarkLabels(period: string): { short: string; long: string } {
  const turn = TURN_NAMES[period];
  return turn
    ? { short: `Média ${turn} no recorte`, long: `média das escolas do recorte no período ${turn}` }
    : { short: "Média geral do recorte", long: "média geral das escolas do recorte" };
}

// Sem período escolhido ("Todos"), há duas leituras na mesma tela e no mesmo relatório: o resumo usa o
// resultado geral e a comparação detalhada usa a média do período de cada linha. As duas são ditas juntas.
export const ALL_PERIODS = {
  selected: "Período selecionado: Todos.",
  summary: "Resumo e gráficos: resultado geral.",
  detail: "Comparação detalhada: cada linha usa a média do próprio período.",
} as const;

// Título da nota de metodologia. Quando há comparação por período, não fala só da média geral.
export function methodologyHeading(period: string, hasPeriodComparison: boolean): string {
  return !period && hasPeriodComparison
    ? "Como calculamos cada média das escolas do recorte (a geral e a de cada período)"
    : `Como calculamos a ${benchmarkLabels(period).long}`;
}

// Aviso da tabela detalhada, que mostra uma linha por período.
export function comparisonScopeNote(period: string): string {
  return period
    ? `Cada linha é comparada com a ${benchmarkLabels(period).long}.`
    : "Sem período selecionado, cada linha é comparada com a média das escolas do recorte no mesmo período da linha: Geral com Geral, Manhã com Manhã, Tarde com Tarde e Noite com Noite.";
}

// Colunas da tabela detalhada. Sem período escolhido, as linhas têm períodos diferentes, e o cabeçalho
// não pode prometer uma média só.
export function referenceColumnHeaders(period: string): { reference: string; gap: string } {
  if (!period) return { reference: "Média do mesmo período no recorte 2025", gap: "Escola − média do mesmo período no recorte 2025" };
  const { short } = benchmarkLabels(period);
  return { reference: `${short} 2025`, gap: `Escola − ${short.toLowerCase()} 2025` };
}

// Nome da média de uma linha ("Média da manhã"), para identificar a referência dentro da célula.
export function periodMeanName(period: string): string {
  if (period === "GERAL") return "Média geral";
  const turn = TURN_NAMES[period];
  return turn ? `Média ${turn}` : `Média do período ${period}`;
}

// Por que não há referência (ou diferença). Nunca um "não comparado" genérico, e nunca um zero.
export const REFERENCE_MESSAGES = {
  none: "Nenhuma escola com dados neste período em 2025",
  year: "O filtro Ano está em 2024 e esta comparação é de 2025",
  loading: "Carregando referência…",
  error: "Não foi possível carregar a referência deste período",
} as const;
export const GAP_MESSAGES = {
  noReference: "Sem referência",
  loading: "Aguardando referência",
  noSchoolResult: "Escola sem resultado em 2025",
} as const;

// Quantas escolas formam uma média calculada pelo site. Escrito por extenso, nunca "n=3".
export function schoolsWithData(count: number): string {
  if (!count) return "nenhuma escola com dados";
  return `${count.toLocaleString("pt-BR")} ${count === 1 ? "escola" : "escolas"} com dados`;
}

// Não há limite oficial nem critério documentado no projeto para dizer que uma base é pequena, e o site
// não cria um corte automático. A cautela vale para o caso confirmado em 30/11/2026: no período
// noturno, a média do 9º ano de 2024 vem de três escolas (menos, se filtrada por rede). Um teste
// confere esse número nos dados publicados; um critério geral segue pendente de decisão.
export const REDUCED_BASE_NOTICE = "Base reduzida; interprete esta média com cautela.";
export const CONFIRMED_REDUCED_BASES = [{ period: "NOITE", serieAno: "9º Ano EF", year: 2024 }] as const;

export function reducedBaseNotice(period: string, serieAno: string, year: number, count: number): string | null {
  if (!count) return null;
  const confirmed = CONFIRMED_REDUCED_BASES.some((item) => item.period === period && item.serieAno === serieAno && item.year === year);
  return confirmed ? REDUCED_BASE_NOTICE : null;
}

export const BENCHMARK_METHODOLOGY =
  "É a média simples (não ponderada por matrícula) da proficiência de todas as escolas que " +
  "atendem aos filtros aplicados agora — mesma série/ano, componente curricular, período e rede, " +
  "quando filtrada. Sem filtro de período, os resumos e gráficos usam o resultado GERAL de cada " +
  "escola, e a tabela detalhada compara cada linha com as escolas do mesmo período; com um turno " +
  "escolhido, entram só os resultados daquele turno. Quando o filtro de rede está em “Todos”, o " +
  "recorte mistura escolas de todas as redes disponíveis (estadual, municipal etc.) na mesma " +
  "conta. Não é a média oficial divulgada pela SEDUC-SP, que pode usar ponderação ou metodologia " +
  "diferente; mude os filtros e o valor muda junto, porque ele descreve só as escolas visíveis " +
  "nesse recorte. A média simples e a contagem de escolas são calculadas pelo Tempo Docente.";

// Nota de atribuição dos cálculos (redação aprovada pelo responsável: usar exatamente). Aparece uma
// vez por contexto, junto da primeira tela que mostra diferenças, e no relatório para impressão.
export const DERIVED_NOTE =
  "Diferenças em pontos e variações percentuais são calculadas pelo Tempo Docente com base nos valores oficiais das edições consultadas.";
export const DERIVED_NOTE_ID = "saresp-nota-calculos";

// Official source shown on /saresp. Checked on the official pages on the date below; the dataset page
// states the responsible unit and its own last-update date. Do not add claims the page does not make.
export const SARESP_SOURCE = {
  name: "Proficiência do SARESP por Escola",
  agency: "Secretaria da Educação do Estado de São Paulo (SEDUC-SP)",
  unit: "Subsecretaria de Planejamento da Rede Escolar (SUPLAN)",
  editions: "2024 e 2025 · 2º, 5º e 9º ano do Ensino Fundamental · Língua Portuguesa e Matemática",
  indicator: "Média da proficiência por escola, ano/série, período e componente curricular",
  portal: "Dados Abertos da Educação",
  url: "https://dados.educacao.sp.gov.br/dataset/profici%C3%AAncia-do-sistema-de-avalia%C3%A7%C3%A3o-de-rendimento-escolar-do-estado-de-s%C3%A3o-paulo-saresp-60",
  dictionaryUrl: "https://dados.educacao.sp.gov.br/dicionario-de-dados-proficiencia-saresp",
  consultedOn: "30/11/2026",
  portalUpdatedOn: "15/06/2026",
  limitation:
    "Em 30/11/2026, os arquivos de 2024 e 2025 usados aqui eram idênticos aos publicados no portal. O site não se atualiza automaticamente quando a fonte muda.",
} as const;

// Nome do período mostrado junto dos resultados. Sem filtro, a camada resumida usa a linha GERAL que a
// base traz para toda combinação de escola, série, componente e ano.
const PERIOD_LABELS: Record<string, string> = { GERAL: "geral", "MANHÃ": "manhã", TARDE: "tarde", NOITE: "noite" };
export function periodLabel(period: string): string {
  return PERIOD_LABELS[period || "GERAL"] ?? period;
}

// Responsible-reading guidance, written by Tempo Docente (not quoted from SEDUC-SP). It appears once
// on the page and in the printable report.
export const RESPONSIBLE_USE_TITLE = "Como ler estes resultados";
export const RESPONSIBLE_USE_ITEMS = [
  "Considere o contexto de cada escola: o número, sozinho, não explica o que aconteceu.",
  "A variação entre edições é um dado observável que deve ser interpretado no contexto da escola. Isoladamente, ela não explica as causas da mudança nem permite atribuir mérito ou responsabilidade.",
  "A base usada aqui não informa quantos estudantes foram avaliados, o que limita comparações mais seguras.",
  "Os dados servem para refletir e investigar, não para julgar nem para montar ranking de escolas.",
] as const;
