import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ArrowRight, BookOpenCheck, BookOpenText, Database, RotateCcw, Search, ShieldCheck, SlidersHorizontal } from "lucide-react";
import {
  ETAPAS_URL,
  ETAPA_TODAS,
  EIXOS_URL,
  PARAMETRO_ESCOLHA_DE_ANO,
  PARAMETRO_PAINEL,
  PARAMETRO_SEM_ANCORA,
  TAMANHO_MAXIMO_BUSCA,
  agruparResultados,
  buscar,
  contarPorEtapa,
  controlesDaEtapa,
  descreverSelecao,
  lerConsulta,
  listarNumerosCompetenciaMedio,
  listarOpcoesAno,
  montarQueryString,
  obterFontesPublicas,
  paginar,
  resolverEnvioDoPainel,
} from "@/lib/bncc/computacao-consulta";
import { NOME_OFICIAL_COMPUTACAO } from "@/lib/bncc/computacao";
import Paginacao from "./components/Paginacao";
import { FormularioDoPainel } from "./components/FormularioDoPainel";
import PremissasCompetencias from "./components/PremissasCompetencias";
import ResultadoItem from "./components/ResultadoItem";
import "./computacao.css";

const CAMINHO = "/bncc/computacao";
const TITULO = "BNCC Computação: habilidades e objetivos oficiais | Tempo Docente";
const DESCRICAO =
  "Consulte o complemento nacional à BNCC “Computação na Educação Básica”: objetivos e habilidades da Educação Infantil ao Ensino Médio, com explicações e exemplos do documento oficial.";

export const metadata: Metadata = {
  title: TITULO,
  description: DESCRICAO,
  alternates: { canonical: CAMINHO },
  openGraph: { title: TITULO, description: DESCRICAO, url: CAMINHO },
  twitter: { card: "summary", title: TITULO, description: DESCRICAO },
};

type ComputacaoPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export default async function BnccComputacaoPage({ searchParams }: ComputacaoPageProps) {
  // Nenhum parâmetro quebra a página: repetidos, inválidos, incompatíveis ou de formato inesperado
  // são saneados em lerConsulta() (lib/bncc/computacao-consulta.ts) e viram avisos visíveis.
  const params = await searchParams;
  // Envio do painel de filtros (troca de um seletor, botão de ano, "Buscar" ou Enter): a etapa escolhida tem precedência, o que não
  // se aplica a ela é descartado e a URL canônica volta sem aviso. Uma URL digitada à mão (sem a marca do painel) segue para lerConsulta().
  const destinoDoPainel = resolverEnvioDoPainel(params);
  if (destinoDoPainel) redirect(destinoDoPainel);
  const consulta = lerConsulta(params);
  const { filtros } = consulta;
  const todosOsResultados = consulta.ativa ? buscar(filtros) : [];
  // Só a página atual é renderizada: explicações e exemplos dos demais resultados não vão para o HTML.
  const pagina = paginar(todosOsResultados, consulta.pagina);
  const avisos = pagina.aviso ? [...consulta.avisos, pagina.aviso] : consulta.avisos;
  const grupos = agruparResultados(pagina.itens);
  const etapas = contarPorEtapa();
  const total = etapas.reduce((soma, e) => soma + e.total, 0);
  const selecao = descreverSelecao(filtros);
  // Etapa do painel: a escolhida; sem etapa específica, a que o ano ou a competência de uma URL direta já implicam (os resultados
  // só têm essa etapa), para o painel e os resultados nunca se contradizerem.
  const etapaDoPainel =
    filtros.etapa && filtros.etapa !== ETAPA_TODAS ? filtros.etapa : (filtros.ano?.escopo ?? (filtros.competencia !== null ? "ensino-medio" : filtros.etapa));
  const controles = controlesDaEtapa(etapaDoPainel);
  const mostrarAno = controles.ano;
  // Botões só da etapa atual (Anos Iniciais: 1º–5º; Anos Finais: 6º–9º); os blocos oficiais "1º ao 5º ano" e "6º ao 9º ano" não são
  // botões: entram sozinhos nos anos que abrangem.
  const anosBotoes = mostrarAno ? listarOpcoesAno().filter((o) => !o.bloco && o.escopo === etapaDoPainel) : [];
  const anoAtual = filtros.ano && !filtros.ano.bloco ? filtros.ano.valor : null;
  const notaDaEtapa =
    etapaDoPainel === "educacao-infantil"
      ? "A Educação Infantil não é organizada por ano neste documento."
      : etapaDoPainel === "ensino-medio"
        ? "O Ensino Médio é organizado por competências específicas neste documento, sem divisão por ano."
        : null;
  const fontes = obterFontesPublicas();

  // Mesma estrutura da consulta curricular da BNCC (app/bncc/components/BnccExplorer.tsx): introdução com cartão de
  // escopo, coluna lateral "Filtros" e coluna de resultados com contagem e cartões. Aqui a consulta é toda server-side (formulário
  // GET); o único Client Component da rota é FormularioDoPainel, que só cuida do comportamento do formulário.
  return (
    <>
      <section className="bncc-intro comp-intro">
        <div className="container">
          <nav className="bncc-breadcrumb comp-breadcrumb" aria-label="Breadcrumb">
            <a href="/">Início</a><span aria-hidden="true">/</span>
            <a href="/bncc">BNCC</a><span aria-hidden="true">/</span>
            <span aria-current="page">BNCC Computação</span>
          </nav>

          <div className="bncc-intro-grid">
            <div>
              <div className="section-kicker"><span /> BNCC Computação</div>
              <h1>{NOME_OFICIAL_COMPUTACAO}</h1>
              <p>
                Consulte os objetivos de aprendizagem e desenvolvimento da Educação Infantil e as habilidades do Ensino Fundamental e do Ensino
                Médio, com as explicações e os exemplos do documento oficial.
              </p>
            </div>
            <aside className="bncc-scope-card" aria-label="Escopo da consulta">
              <div><BookOpenCheck size={20} aria-hidden="true" /><span><strong>Complemento nacional à BNCC</strong>Instituído pela Resolução CNE/CEB nº 1/2022</span></div>
              <div><Database size={20} aria-hidden="true" /><span><strong>{total} objetivos e habilidades</strong>Educação Infantil, Ensino Fundamental e Ensino Médio</span></div>
              <div><ShieldCheck size={20} aria-hidden="true" /><span><strong>Fonte oficial</strong>Texto transcrito do documento do MEC/CNE e conferido página a página</span></div>
            </aside>
          </div>
        </div>
      </section>

      <section className="bncc-explorer-section comp-consulta" aria-labelledby="comp-consulta-titulo">
        <div className="container bncc-explorer-layout">
          <h2 id="comp-consulta-titulo" className="sr-only">Consultar habilidades e objetivos</h2>

          <aside className="bncc-filters comp-filtros" aria-label="Filtros da BNCC Computação">
            {/* O <form> vive no componente cliente mínimo FormularioDoPainel (melhoria progressiva: envia ao mudar um select e mostra o estado
                de atualização). Sem JavaScript ele é um formulário GET comum, aplicado pelo botão "Buscar". */}
            <FormularioDoPainel action={CAMINHO} ariaLabel="Consultar a BNCC Computação" parametroSemAncora={PARAMETRO_SEM_ANCORA}>
              {/* Marca o envio como vindo do painel: o servidor resolve etapa × filtros contextuais sem avisos (resolverEnvioDoPainel). */}
              <input type="hidden" name={PARAMETRO_PAINEL} value="1" />

              <div className="bncc-filter-heading">
                <span><SlidersHorizontal size={18} aria-hidden="true" /> Filtros</span>
                {consulta.ativa && <a className="comp-limpar" href={CAMINHO}><RotateCcw size={14} aria-hidden="true" /> Limpar</a>}
              </div>

              <div className="bncc-select-field comp-field comp-field-busca">
                <label htmlFor="comp-q">Código ou palavras</label>
                <div className="comp-busca">
                  <Search size={18} aria-hidden="true" />
                  <input
                    id="comp-q"
                    type="search"
                    name="q"
                    defaultValue={filtros.q}
                    maxLength={TAMANHO_MAXIMO_BUSCA}
                    placeholder="Ex.: EF05CO11, algoritmo, dados…"
                    autoComplete="off"
                  />
                  {/* Primeiro submit do formulário: é o botão padrão (Enter no campo) e leva o ano atual, para que buscar não limpe o ano. */}
                  <button type="submit" data-padrao="" name={mostrarAno ? "ano" : undefined} value={mostrarAno ? (filtros.ano?.valor ?? "") : undefined} className="comp-busca-botao">Buscar</button>
                </div>
              </div>

              {/* A etapa vem primeiro: abaixo dela só aparecem os filtros que se aplicam a ela (controlesDaEtapa). */}
              <div className="bncc-select-field comp-field comp-field-etapa">
                <label htmlFor="comp-etapa">Etapa</label>
                <select id="comp-etapa" name="etapa" defaultValue={etapaDoPainel ?? ETAPA_TODAS}>
                  <option value={ETAPA_TODAS}>Todas as etapas</option>
                  {ETAPAS_URL.map((e) => (
                    <option key={e.valor} value={e.valor}>{e.rotulo}</option>
                  ))}
                </select>
                {notaDaEtapa && <p className="comp-nota-etapa">{notaDaEtapa}</p>}
              </div>

              {/* Mesmo padrão do filtro de ano da BNCC curricular (BnccExplorer): fieldset + legend + .bncc-year-options. Os botões são
                  submits reais do formulário GET (sem JavaScript) e só existem nas etapas organizadas por ano: Anos Iniciais (1º–5º)
                  e Anos Finais (6º–9º). A etapa e os filtros incompatíveis são resolvidos no servidor (resolverEnvioDoPainel). */}
              {mostrarAno && (
                <fieldset className="comp-ano" data-contextual="">
                  <legend>Ano</legend>
                  <div className="bncc-year-options">
                    <button type="submit" name={PARAMETRO_ESCOLHA_DE_ANO} value="" className={!filtros.ano ? "active" : ""} aria-pressed={!filtros.ano}>Todos</button>
                    {anosBotoes.map((o) => (
                      <button key={o.valor} type="submit" name={PARAMETRO_ESCOLHA_DE_ANO} value={o.valor} className={anoAtual === o.valor ? "active" : ""} aria-pressed={anoAtual === o.valor}>{o.rotulo}</button>
                    ))}
                  </div>
                </fieldset>
              )}

              {controles.eixo && (
                <div className="bncc-select-field comp-field" data-contextual="">
                  <label htmlFor="comp-eixo">Eixo</label>
                  <select id="comp-eixo" name="eixo" defaultValue={filtros.eixo?.valor ?? ""}>
                    <option value="">Todos os eixos</option>
                    {EIXOS_URL.map((e) => (
                      <option key={e.valor} value={e.valor}>{e.rotulo}</option>
                    ))}
                  </select>
                </div>
              )}

              {controles.competencia && (
                <div className="bncc-select-field comp-field" data-contextual="">
                  <label htmlFor="comp-competencia">Competência específica</label>
                  <select id="comp-competencia" name="competencia" defaultValue={filtros.competencia ? String(filtros.competencia) : ""}>
                    <option value="">Todas</option>
                    {listarNumerosCompetenciaMedio().map((n) => (
                      <option key={n} value={n}>Competência {n}</option>
                    ))}
                  </select>
                </div>
              )}

              <noscript>
                <p className="comp-nota-etapa">Sem JavaScript, escolha os filtros e clique em “Buscar” para aplicá-los.</p>
              </noscript>

              <div className="comp-form-acoes">
                <a className="button button-secondary comp-botao" href={CAMINHO}>Limpar filtros</a>
              </div>

              <details className="comp-ajuda">
                <summary>Como funciona a busca</summary>
                <p className="comp-form-ajuda">
                  A busca ignora acentos e procura no código, no texto, no objeto de conhecimento, na explicação e nos exemplos; ela é aplicada com
                  Enter ou com o botão “Buscar”. Escolha primeiro a etapa: os filtros se atualizam na hora e abaixo dela aparecem só os que se aplicam
                  (ano nas etapas do Ensino Fundamental, eixo, e competência específica no Ensino Médio). Ao escolher um ano, aparecem também as
                  habilidades do bloco que o inclui (1º ao 5º ano ou 6º ao 9º ano).
                </p>
              </details>

              <div className="bncc-filter-source">
                <strong>Dados oficiais</strong>
                <span>BNCC Computação — Resolução CNE/CEB nº 1/2022</span>
              </div>
            </FormularioDoPainel>
          </aside>

          <div className="bncc-results-column comp-resultados" id="resultados" tabIndex={-1}>
            {avisos.length > 0 && (
              <ul className="comp-avisos" aria-label="Avisos sobre os filtros">
                {avisos.map((aviso) => (
                  <li key={aviso}>{aviso}</li>
                ))}
              </ul>
            )}

            {consulta.ativa ? (
              <>
                <div className="bncc-results-summary comp-resumo">
                  <p className="comp-contagem" role="status">
                    <strong>{pagina.total}</strong> {pagina.total === 1 ? "resultado" : "resultados"} <span>de {total}</span>
                    {pagina.totalPaginas > 1 && (
                      <span className="comp-intervalo">{` · mostrando ${pagina.de}–${pagina.ate} (página ${pagina.pagina} de ${pagina.totalPaginas})`}</span>
                    )}
                  </p>
                  {selecao.length > 0 && (
                    <p className="comp-selecao">
                      <span>Seleção atual:</span> {selecao.join(" · ")}
                    </p>
                  )}
                </div>

                {pagina.total === 0 ? (
                  <div className="bncc-empty-state comp-vazio">
                    <BookOpenText size={30} aria-hidden="true" />
                    <h3 className="bncc-empty-state-title">Nenhum resultado para esta seleção.</h3>
                    <p>Tente outro código ou outras palavras, ou remova algum filtro.</p>
                    <a className="button button-secondary comp-botao" href={CAMINHO}>Limpar filtros</a>
                  </div>
                ) : (
                  grupos.map((grupo) => (
                    <section className="comp-grupo" key={`${grupo.contexto}|${grupo.rotulo}`} aria-labelledby={`g-${grupo.itens[0].codigo.toLowerCase()}`}>
                      <h3 id={`g-${grupo.itens[0].codigo.toLowerCase()}`}>
                        {grupo.rotulo} <small>{grupo.contexto}</small>
                      </h3>
                      <div className="bncc-results-list">
                        {grupo.itens.map((item) => (
                          <ResultadoItem key={item.codigo} item={item} />
                        ))}
                      </div>
                    </section>
                  ))
                )}
                {pagina.totalPaginas > 1 && <Paginacao filtros={filtros} pagina={pagina.pagina} totalPaginas={pagina.totalPaginas} />}
              </>
            ) : (
              <div className="comp-etapas">
                <h3>Escolha uma etapa</h3>
                <p>{total} objetivos e habilidades no documento. Escolha uma etapa ou use a busca ao lado.</p>
                <ul>
                  {etapas.map((e) => (
                    <li key={e.escopo}>
                      <a href={`${CAMINHO}${montarQueryString({ etapa: e.escopo })}#resultados`}>
                        <span>{e.rotulo}</span>
                        <strong>{e.total}</strong>
                      </a>
                    </li>
                  ))}
                </ul>
                <a className="comp-todas" href={`${CAMINHO}${montarQueryString({ etapa: ETAPA_TODAS })}#resultados`}>
                  Ver todos os {total} <ArrowRight size={16} aria-hidden="true" />
                </a>
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="comp-secao comp-secao-sobre" aria-labelledby="comp-sobre-titulo">
        <div className="container">
          <div className="comp-sobre">
            <h2 id="comp-sobre-titulo">Sobre este documento</h2>
            <ul>
              <li>É um complemento nacional à BNCC, instituído pela Resolução CNE/CEB nº 1/2022.</li>
              <li>Abrange a Educação Infantil, o Ensino Fundamental e o Ensino Médio.</li>
              <li>Traz objetivos de aprendizagem e desenvolvimento (Educação Infantil) ou habilidades (Ensino Fundamental e Médio).</li>
              <li>
                Habilidades, objetivos, explicações e exemplos foram transcritos do documento oficial e conferidos com ele página a página.
                Normalizações apenas tipográficas e divergências do próprio documento são sinalizadas nesta consulta.
              </li>
              <li>Não é o Currículo Paulista nem o currículo de qualquer rede de ensino.</li>
              <li>Não é a matriz do SAEB e não representa associação automática com avaliações externas.</li>
            </ul>
          </div>
        </div>
      </section>

      <section className="comp-secao comp-secao-docs" aria-labelledby="comp-docs-titulo">
        <div className="container">
          <h2 id="comp-docs-titulo">Premissas e competências do documento</h2>
          <p className="comp-secao-lede">
            Texto introdutório do documento, separado dos resultados da consulta: as premissas da Educação Infantil e as competências específicas
            do Ensino Fundamental e do Ensino Médio.
          </p>
          <PremissasCompetencias />

          <aside className="comp-fontes" aria-labelledby="comp-fontes-titulo">
            <h2 id="comp-fontes-titulo">Fontes oficiais</h2>
            <ul>
              {fontes.map((f) => (
                <li key={f.url}>
                  <a href={f.url} target="_blank" rel="noopener noreferrer">{f.titulo}</a>
                </li>
              ))}
            </ul>
            <p>
              Os textos foram transcritos do documento oficial do MEC/CNE. Esta página é uma ferramenta de consulta e não substitui o documento.
            </p>
          </aside>
        </div>
      </section>
    </>
  );
}
