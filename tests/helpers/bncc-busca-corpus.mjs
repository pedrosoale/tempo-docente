// Corpus de equivalência da busca e da ordenação da BNCC (curricular e Computação).
//
// Gera, para dezenas de cenários, uma impressão digital (SHA-256) da REPRESENTAÇÃO LÓGICA dos resultados: quantidade, códigos
// na ordem completa, agrupamento, paginação, avisos e, na Computação, a projeção pública inteira. As impressões esperadas
// (tests/helpers/bncc-busca-fixados.json) foram geradas pelo código ANTERIOR à otimização da Rodada 54; o teste compara o
// código atual com elas. Só guarda hashes: nenhum dado do catálogo é duplicado.
import { createHash } from "node:crypto";

const hash = (valor) => createHash("sha256").update(JSON.stringify(valor)).digest("hex");
const chave = (r) => r.codigo ?? `${r.tipo}:${r.slug ?? r.numero ?? r.nome ?? r.id_interno ?? ""}`;

export const CONSULTAS_HUB = [
  "", " ", "EF07MA18", "ef07ma18", "EF07", "ma18", "EF05CO11", "fração", "fracao", "FRAÇÃO", "  frações   decimais ", "argumentação",
  "argumentacao", "7º ano", "7 ano", "7o ano", "equações 8º ano", "porcentagem", "zzzzqq", "12", "(", "?", "frações frações", "matemática",
  "língua portuguesa", "educação infantil", "ensino médio", "brincar", "bebês", "campo de atuação", "competência", "çãõ", "á é í ó ú", "\u0000\u0001abc",
  `${"a".repeat(300)}`, "texto,   com\tpontuação!", "1º ano", "9º", "geometria  espacial",
];

export const PARAMETROS_COMPUTACAO = [
  {}, { q: "" }, { q: "algoritmo" }, { q: "ALGORITMO" }, { q: "algoritmos" }, { q: "  pensamento   computacional " }, { q: "pensamento computacional" },
  { q: "EF05CO011" }, { q: "ef05co011" }, { q: "EF05CO11" }, { q: "EF05" }, { q: "EF05CO" }, { q: "co01" }, { q: "sequência" }, { q: "sequencia" },
  { q: "exemplo" }, { q: "dados" }, { q: "zzzzqq" }, { q: "12" }, { q: "(" }, { q: "dados dados" }, { q: "\u0000\u0001dados" }, { q: "d".repeat(200) },
  { q: ["dados", "algoritmo"] }, { q: "responsabilidade" }, { q: "informática" }, { q: "informatica" },
  { etapa: "anos-iniciais" }, { etapa: "anos-finais" }, { etapa: "educacao-infantil" }, { etapa: "ensino-medio" }, { etapa: "todas" },
  { etapa: "anos-iniciais", ano: "3" }, { etapa: "anos-iniciais", ano: "1-5" }, { etapa: "anos-finais", ano: "7" }, { etapa: "anos-finais", ano: "6-9" },
  { etapa: "anos-iniciais", eixo: "pensamento-computacional" }, { etapa: "anos-finais", eixo: "mundo-digital", q: "dados" }, { etapa: "ensino-medio", competencia: "3" },
  { etapa: "ensino-medio", competencia: "9" }, { etapa: "ensino-medio", q: "computação" }, { etapa: "anos-iniciais", q: "algoritmo", pagina: "2" },
  { etapa: "todas", q: "dados", pagina: "2" }, { etapa: "todas", pagina: "6" }, { etapa: "todas", pagina: "7" }, { etapa: "todas", pagina: "0" }, { etapa: "todas", pagina: "abc" },
  { etapa: "inexistente" }, { ano: "99" }, { eixo: "inexistente" }, { competencia: "abc" }, { etapa: ["anos-iniciais", "anos-finais"] }, { ano: "3", q: "algoritmo" },
  { eixo: "cultura-digital" }, { competencia: "2" },
];

function opcoesDoComponente(filterSkills, uniqueSorted, skills) {
  const anos = uniqueSorted(skills.flatMap((s) => s.anos_aplicaveis ?? [s.ano]));
  const unidades = uniqueSorted(skills.map((s) => s.unidade_tematica ?? s.campo_atuacao ?? ""));
  const objetos = uniqueSorted(skills.map((s) => s.objeto_conhecimento ?? "").filter(Boolean));
  const porAno = anos.map((a) => [a, uniqueSorted(skills.filter((s) => (s.anos_aplicaveis ?? [s.ano]).includes(a)).map((s) => s.unidade_tematica ?? s.campo_atuacao ?? ""))]);
  return { anos, unidades, objetos, porAno };
}

/** Retorna { id: { qtd, hash } }. Recebe as funções e os dados reais para que o mesmo corpus rode antes e depois da otimização. */
export function gerarCorpus({ filterSkills, uniqueSorted, normalizarBuscaHub, registrosHub, componentes, medioSkills, infantilObjetivos, consulta, comp }) {
  const saida = {};
  const registrar = (id, qtd, valor) => { saida[id] = { qtd, hash: hash(valor) }; };

  // Busca da página principal (/bncc?q=)
  for (const bruto of CONSULTAS_HUB) {
    const { q, avisos } = normalizarBuscaHub(bruto);
    const resultados = q ? filterSkills(registrosHub, { query: q }) : [];
    registrar(`hub|q=${JSON.stringify(bruto).slice(0, 60)}`, resultados.length, { q, avisos, codigos: resultados.map(chave) });
  }
  for (const bruto of [["a", "b"], ["frações", "x"], [], undefined, null, 42, { q: "x" }]) {
    registrar(`hub|bruto=${JSON.stringify(bruto)}`, 0, normalizarBuscaHub(bruto));
  }

  // Exploradores por componente (filtros combinados) e opções ordenadas
  for (const { slug, skills } of componentes) {
    const o = opcoesDoComponente(filterSkills, uniqueSorted, skills);
    registrar(`opcoes|${slug}`, skills.length, o);
    const anos = o.anos.length ? [...o.anos.slice(0, 3), ""] : [""];
    for (const ano of anos) {
      for (const query of ["", "fração", "FRAÇÕES", "texto", "ema1", "ZZZ", "7º ano"]) {
        const filtros = { query, year: ano };
        const r = filterSkills(skills, filtros);
        registrar(`expl|${slug}|ano=${ano}|q=${query}`, r.length, r.map(chave));
      }
      const unidade = o.unidades.find(Boolean) ?? "";
      const objeto = o.objetos[0] ?? "";
      for (const filtros of [{ year: ano, unit: unidade }, { year: ano, object: objeto }, { year: ano, unit: unidade, object: objeto, query: "a" }]) {
        const r = filterSkills(skills, filtros);
        registrar(`expl|${slug}|${JSON.stringify(filtros)}`, r.length, r.map(chave));
      }
    }
  }
  // Ensino Médio (competência e campo) e Educação Infantil (faixa)
  const campos = uniqueSorted(medioSkills.map((s) => s.campo_atuacao ?? "").filter(Boolean));
  registrar("medio|campos", campos.length, campos);
  for (const filtros of [{ competencia: "1" }, { competencia: "3", query: "texto" }, { unit: campos[0] ?? "" }, { query: "matemática" }, { competencia: "9" }]) {
    const r = filterSkills(medioSkills, filtros);
    registrar(`medio|${JSON.stringify(filtros)}`, r.length, r.map(chave));
  }
  for (const faixa of ["", "01", "02", "03", "99"]) {
    for (const query of ["", "brincar", "corpo"]) {
      const r = filterSkills(infantilObjetivos, { query, faixa });
      registrar(`infantil|faixa=${faixa}|q=${query}`, r.length, r.map(chave));
    }
  }
  // uniqueSorted em listas variadas (números, acentos, vazios, repetidos)
  for (const [i, lista] of [["10", "9", "2", "1", "10"], ["é", "e", "f", "E", "á", "a"], ["", "a", "", "B", "b"], ["EF01MA01", "EF01MA10", "EF01MA2", "ef01ma3"], ["1º ano", "10º ano", "2º ano", "9º ano"], []].entries()) {
    registrar(`unico|${i}`, lista.length, uniqueSorted(lista));
  }

  // Computação
  for (const [i, parametros] of PARAMETROS_COMPUTACAO.entries()) {
    const c = consulta.lerConsulta(parametros);
    const itens = consulta.buscar(c.filtros);
    const grupos = consulta.agruparResultados(itens);
    const total = Math.max(1, Math.ceil(itens.length / consulta.TAMANHO_PAGINA));
    const paginas = [];
    for (let p = 1; p <= total; p++) { const pg = consulta.paginar(itens, p); paginas.push({ pagina: pg.pagina, de: pg.de, ate: pg.ate, codigos: pg.itens.map((x) => x.codigo) }); }
    const pedida = consulta.paginar(itens, c.pagina);
    registrar(`comp|${i}|${JSON.stringify(parametros).slice(0, 70)}`, itens.length, {
      filtros: c.filtros, pagina: c.pagina, avisos: c.avisos, ativa: c.ativa,
      codigos: itens.map((x) => x.codigo),
      projecao: itens,
      grupos: grupos.map((g) => ({ rotulo: g.rotulo, contexto: g.contexto, codigos: g.itens.map((x) => x.codigo) })),
      paginas, pedida: { pagina: pedida.pagina, aviso: pedida.aviso, de: pedida.de, ate: pedida.ate, totalPaginas: pedida.totalPaginas },
      selecao: consulta.descreverSelecao(c.filtros), query: consulta.montarQueryString(c.filtros, c.pagina),
    });
  }
  registrar("comp|contarPorEtapa", 4, consulta.contarPorEtapa());
  registrar("comp|opcoesAno", 0, consulta.listarOpcoesAno());
  registrar("comp|competenciasMedio", 0, consulta.listarNumerosCompetenciaMedio());
  const todas = comp.listarHabilidades();
  registrar("comp|listarHabilidades", todas.length, todas.map((h) => h.codigo));
  registrar("comp|codigoImpresso", todas.length, todas.map((h) => [h.codigo, comp.codigoImpressoNaFonte(h.codigo), comp.buscarPorCodigo(h.codigo)?.codigo]));
  registrar("comp|buscarPorCodigo-variantes", 0, ["EF05CO11", " ef05co11 ", "EF05CO011", "xx", ""].map((c) => comp.buscarPorCodigo(c)?.codigo ?? null));
  for (const q of ["algoritmo", "dados", "sequência", "zzzz", "", "Informática"]) {
    registrar(`comp|texto|${q}`, 0, comp.buscarPorTexto(q).map((h) => h.codigo));
    registrar(`comp|explicacao|${q}`, 0, comp.buscarPorExplicacao(q).map((h) => h.codigo));
    registrar(`comp|exemplos|${q}`, 0, comp.buscarPorExemplos(q).map((h) => h.codigo));
  }
  registrar("comp|filtrosPorAno", 0, ["1º ano", "3º ano", "7º ano", "9º ano"].map((a) => [comp.filtrarPorAno(a).map((h) => h.codigo), comp.filtrarPorAno(a, { incluirBlocos: true }).map((h) => h.codigo)]));
  return saida;
}
