"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";

// Melhoria progressiva do painel de filtros de /bncc/computacao. A página continua sendo renderizada no servidor e o
// formulário continua sendo um <form method="get"> comum (funciona sem JavaScript, pelo botão "Buscar"). Com JavaScript,
// este componente só cuida do comportamento do formulário: (1) quando um <select> do painel muda, pede o envio do próprio
// formulário em vez de esperar um clique; (2) envia o formulário por navegação suave (sem recarregar a página) e mostra um
// estado de atualização acessível; (3) depois da navegação, devolve o foco e a posição de rolagem em que a pessoa estava.
// Ele NÃO carrega catálogo nenhum, NÃO filtra nada e NÃO conhece a regra de quais filtros se aplicam a cada etapa: essa regra
// é do servidor (lib/bncc/computacao-consulta.ts: controlesDaEtapa/resolverEnvioDoPainel), que limpa o que não se aplica e
// redireciona para a URL canônica.
//
// Os controles contextuais (ano, eixo, competência) carregam data-contextual: enquanto a resposta não chega ficam inertes
// (não podem ser acionados) e esmaecidos, para a tela nunca oferecer um filtro de uma etapa que já foi trocada. O grupo onde
// está o foco não fica inerte (senão o foco se perderia).
const SEM_RESPOSTA_MS = 8000;
// Setas num <select> disparam "change" a cada opção; esperar um instante junta as teclas e evita navegar para opções intermediárias.
const JUNTAR_MUDANCAS_MS = 300;
// A navegação suave pode remontar o formulário (o servidor devolve uma árvore nova); o controle em que a pessoa estava fica em
// sessionStorage, que sobrevive à remontagem, para o foco voltar a ele. Só vale por alguns segundos.
const CHAVE_FOCO = "bncc-computacao-painel-foco";
const VALIDADE_DO_FOCO_MS = 10000;
// Quanto tempo a rolagem é reposta depois que a página nova chega.
const ESPERA_ROLAGEM_MS = 800;

type FocoGuardado = { id: string | null; ano: boolean; buscar: boolean; y: number; em: number };

function guardarFoco(foco: FocoGuardado) {
  try {
    window.sessionStorage.setItem(CHAVE_FOCO, JSON.stringify(foco));
  } catch {
    /* sessionStorage indisponível: o foco simplesmente não é restaurado */
  }
}

function retirarFoco(): FocoGuardado | null {
  try {
    const bruto = window.sessionStorage.getItem(CHAVE_FOCO);
    window.sessionStorage.removeItem(CHAVE_FOCO);
    const foco = bruto ? (JSON.parse(bruto) as FocoGuardado) : null;
    return foco && Date.now() - foco.em < VALIDADE_DO_FOCO_MS ? foco : null;
  } catch {
    return null;
  }
}

// O redirecionamento do servidor para a URL canônica faz o roteador tratar a resposta como uma página nova e rolar até o topo
// (a página fica momentaneamente curta e depois volta ao tamanho). Como o painel não deve "pular", a posição de rolagem em que a
// pessoa estava é restaurada assim que a página volta a ter altura para isso; qualquer rolagem feita pela pessoa cancela a restauração.
function restaurarRolagem(y: number) {
  let intervalo = 0;
  const encerrar = () => {
    window.clearInterval(intervalo);
    window.removeEventListener("wheel", encerrar);
    window.removeEventListener("touchstart", encerrar);
    window.removeEventListener("keydown", encerrar);
  };
  window.addEventListener("wheel", encerrar, { once: true, passive: true });
  window.addEventListener("touchstart", encerrar, { once: true, passive: true });
  window.addEventListener("keydown", encerrar, { once: true });
  const passo = () => {
    if (Math.abs(window.scrollY - y) > 1) window.scrollTo(0, y);
  };
  passo();
  intervalo = window.setInterval(passo, 16);
  window.setTimeout(encerrar, ESPERA_ROLAGEM_MS);
}

// A navegação pode devolver o foco ao início do documento (corpo da página ou link "Pular para o conteúdo"). Se o foco foi parar
// ali, volta ao controle em que a pessoa estava (o botão de ano ativo, o botão "Buscar" ou o campo com id); nunca rouba o foco de
// quem já o levou para outro lugar. Tenta algumas vezes porque o navegador mexe no foco logo depois de renderizar.
function restaurarFoco(guardado: FocoGuardado) {
  const tentar = () => {
    const ativo = document.activeElement;
    const perdido = !ativo || ativo === document.body || ativo.classList.contains("skip-link");
    if (!perdido) return;
    const seletor = guardado.ano ? ".comp-ano button[aria-pressed='true']" : guardado.buscar ? ".comp-form [data-padrao]" : null;
    const alvo = seletor ? document.querySelector<HTMLElement>(seletor) : guardado.id ? document.getElementById(guardado.id) : null;
    (alvo ?? document.getElementById("comp-etapa"))?.focus({ preventScroll: true });
  };
  tentar();
  [60, 200, 500].forEach((atraso) => window.setTimeout(tentar, atraso));
}

type Props = {
  action: string;
  ariaLabel: string;
  /** Nome do parâmetro que pede ao servidor a URL canônica sem a âncora #resultados (a página não deve rolar na navegação suave). */
  parametroSemAncora: string;
  children: ReactNode;
};

export function FormularioDoPainel({ action, ariaLabel, parametroSemAncora, children }: Props) {
  const roteador = useRouter();
  const parametros = useSearchParams().toString();
  const formulario = useRef<HTMLFormElement>(null);
  const espera = useRef<number | null>(null);
  // "Atualizando" = o formulário foi enviado e a resposta ainda não chegou. O estado acaba quando a URL muda ou quando a árvore nova
  // remonta o componente (inclusive se a URL canônica for a mesma de antes); por segurança, também depois de SEM_RESPOSTA_MS.
  const [enviadoDe, setEnviadoDe] = useState<string | null>(null);
  const atualizando = enviadoDe !== null && enviadoDe === parametros;

  useEffect(() => {
    const ativo = document.activeElement;
    formulario.current?.querySelectorAll("[data-contextual]").forEach((el) => {
      el.toggleAttribute("inert", atualizando && !(ativo && el.contains(ativo)));
    });
  }, [atualizando]);

  // O servidor respondeu (a URL mudou) ou o componente acabou de montar depois de uma atualização: repõe a rolagem e devolve o foco,
  // se ele se perdeu.
  useEffect(() => {
    const guardado = retirarFoco();
    if (!guardado) return;
    restaurarRolagem(guardado.y);
    restaurarFoco(guardado);
  }, [parametros]);

  useEffect(
    () => () => {
      if (espera.current !== null) window.clearTimeout(espera.current);
    },
    [],
  );

  function enviar(remetente: HTMLElement | null) {
    const form = formulario.current;
    if (!form) return;
    const dados = new FormData(form, remetente);
    const consulta = new URLSearchParams();
    for (const [nome, valor] of dados) if (typeof valor === "string") consulta.append(nome, valor);
    consulta.set(parametroSemAncora, "1");
    window.setTimeout(() => setEnviadoDe(null), SEM_RESPOSTA_MS);
    roteador.push(`${action}?${consulta.toString()}`, { scroll: false });
  }

  function marcarAtualizacao() {
    const ativo = document.activeElement;
    guardarFoco({
      id: ativo instanceof HTMLElement && ativo.id ? ativo.id : null,
      ano: !!ativo?.closest(".comp-ano"),
      buscar: !!ativo?.matches("[data-padrao]"),
      y: window.scrollY,
      em: Date.now(),
    });
    // Bloqueia já (sem esperar a renderização) os controles contextuais antigos, exceto o grupo que tem o foco.
    formulario.current?.querySelectorAll("[data-contextual]").forEach((el) => {
      el.toggleAttribute("inert", !(ativo && el.contains(ativo)));
    });
    setEnviadoDe(parametros);
  }

  function aoEnviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (atualizando) return;
    marcarAtualizacao();
    enviar((evento.nativeEvent as SubmitEvent).submitter);
  }

  function aoMudar(evento: ChangeEvent<HTMLFormElement>) {
    if (!(evento.target instanceof HTMLSelectElement)) return;
    marcarAtualizacao();
    if (espera.current !== null) window.clearTimeout(espera.current);
    // O botão "Buscar" é o primeiro submit do formulário e leva o ano atual; usá-lo como remetente mantém o ano compatível.
    espera.current = window.setTimeout(() => {
      espera.current = null;
      enviar(formulario.current?.querySelector<HTMLElement>("[data-padrao]") ?? null);
    }, JUNTAR_MUDANCAS_MS);
  }

  return (
    // key: a cada URL nova o formulário é remontado com os valores que o servidor renderizou. Sem isso, voltar/avançar no histórico
    // trocaria os resultados mas deixaria nos <select> o valor digitado antes (controles não controlados mantêm o valor do DOM).
    <form
      key={parametros}
      ref={formulario}
      className="comp-form"
      action={`${action}#resultados`}
      method="get"
      role="search"
      autoComplete="off"
      aria-label={ariaLabel}
      aria-busy={atualizando}
      data-atualizando={atualizando ? "true" : undefined}
      onSubmit={aoEnviar}
      onChange={aoMudar}
    >
      {children}
      <p className="sr-only" role="status" aria-live="polite">{atualizando ? "Atualizando os filtros e os resultados…" : ""}</p>
    </form>
  );
}
