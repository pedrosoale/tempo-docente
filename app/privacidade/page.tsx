import type { Metadata } from "next";

const CONTACT_EMAIL = "tempodocente@gmail.com";
const CLOUDFLARE_PRIVACY_URL = "https://www.cloudflare.com/privacypolicy/";

const PAGE_DESCRIPTION =
  "Como o Tempo Docente utiliza métricas agregadas da Cloudflare, sem cookies de analytics ou criação de perfis individuais.";

export const metadata: Metadata = {
  title: "Privacidade | Tempo Docente",
  description: PAGE_DESCRIPTION,
  alternates: { canonical: "/privacidade" },
  openGraph: {
    title: "Privacidade | Tempo Docente",
    description: PAGE_DESCRIPTION,
    url: "/privacidade",
  },
};

export default function PrivacidadePage() {
  return (
    <>
      <section className="privacidade-intro">
        <div className="container">
          <nav className="privacidade-breadcrumb" aria-label="Breadcrumb">
            <a href="/">Início</a><span aria-hidden="true">/</span>
            <span aria-current="page">Privacidade</span>
          </nav>
          <div className="section-kicker"><span /> Privacidade</div>
          <h1>Privacidade</h1>
          <p className="privacidade-lede">
            O Tempo Docente é uma ferramenta gratuita de consulta à <strong>BNCC</strong>, à{" "}
            <strong>BNCC Computação</strong>, ao <strong>SAEB</strong> e ao <strong>SARESP</strong>. Não exige
            cadastro nem login: você digita uma busca ou escolhe uma escola, e o site mostra o resultado na hora.
          </p>
          <p className="privacidade-lede">Esta página explica o que acontece quando você usa o site.</p>
        </div>
      </section>

      <section className="section">
        <div className="container privacidade-prose">
          <div className="section-heading">
            <div>
              <span className="section-kicker">Busca</span>
              <h2>Buscas, filtros e o endereço da página</h2>
            </div>
          </div>
          <p>Usamos o termo que você digita para mostrar os resultados da busca.</p>
          <p>
            Na BNCC e na BNCC Computação, esse termo fica no próprio endereço da página (por exemplo,{" "}
            <code>/bncc?q=frações</code>). No SARESP, a escola e os filtros que você escolhe também ficam no
            endereço (por exemplo, <code>/saresp?busca=...&escola=...</code>). Quando isso acontece, essa
            informação pode ficar guardada no histórico do seu navegador e acompanha o link se você copiá-lo e
            enviar para alguém — quem receber verá o mesmo termo de busca ou a mesma escola. No SAEB, a escolha
            de município e escola não aparece no endereço da página.
          </p>
          <p>
            Em qualquer um desses casos, a infraestrutura que hospeda o site (a Cloudflare) processa o endereço
            completo da página para atender ao seu pedido.
          </p>
          <p>
            Os textos e resultados exibidos vêm de fontes oficiais, como o MEC para a BNCC e a BNCC Computação,
            o Inep para o SAEB e a Secretaria da Educação do Estado de São Paulo para o SARESP, e são os mesmos
            para qualquer visitante.
          </p>
        </div>
      </section>

      <section className="section">
        <div className="container privacidade-prose">
          <div className="section-heading">
            <div>
              <span className="section-kicker">Métricas</span>
              <h2>Medição de uso (Cloudflare Web Analytics)</h2>
            </div>
          </div>
          <p>
            O site usa o Cloudflare Web Analytics, inserido automaticamente pela Cloudflare (a mesma empresa que
            hospeda o Tempo Docente), sem que o projeto precise escrever ou manter esse código. Enquanto você
            navega, o navegador envia ao Cloudflare medições de visita à página e de desempenho (como o tempo de
            carregamento); a Cloudflare apresenta essas medições como estatísticas num painel.
          </p>
          <p>
            Segundo a própria documentação da Cloudflare, o Web Analytics <strong>não registra os parâmetros do
            endereço</strong> (a parte depois do <code>?</code>, como o termo buscado ou o filtro escolhido) —
            isso é separado do processamento técnico do endereço completo pela hospedagem, descrito acima.
          </p>
          <p>
            O Tempo Docente ainda não tem uma medição própria (por exemplo, para saber quantas vezes um filtro
            específico foi usado).
          </p>
        </div>
      </section>

      <section className="section">
        <div className="container privacidade-prose">
          <div className="section-heading">
            <div>
              <span className="section-kicker">Limites</span>
              <h2>Cookies e o que o Tempo Docente não faz</h2>
            </div>
          </div>
          <p>
            O próprio código do Tempo Docente não grava cookies de publicidade ou de rastreamento, não exibe
            publicidade, não cria perfis individuais de visitantes e não usa técnicas de identificação indireta
            pelo navegador ou aparelho (fingerprinting). Também não vende nem compartilha dados de uso com
            terceiros para fins comerciais.
          </p>
          <p>
            Isso não cobre o que a infraestrutura de hospedagem (Cloudflare) possa usar por conta própria, como
            cookies técnicos de segurança — não confirmamos esse ponto. Para isso, e para o prazo de retenção dos
            dados técnicos e das medições, consulte a{" "}
            <a className="text-link" href={CLOUDFLARE_PRIVACY_URL} target="_blank" rel="noopener noreferrer">
              Política de Privacidade da Cloudflare
            </a>
            .
          </p>
          <p>Usar o Tempo Docente continua sem exigir cadastro ou login.</p>
        </div>
      </section>

      <section className="section privacidade-closing">
        <div className="container privacidade-prose">
          <div className="section-heading">
            <div>
              <span className="section-kicker">Contato</span>
              <h2>Dúvidas</h2>
            </div>
          </div>
          <p>
            Dúvidas sobre esta página podem ser enviadas para <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
          </p>
          <p className="privacidade-updated">Última atualização: [preencher com a data de publicação].</p>
        </div>
      </section>
    </>
  );
}
