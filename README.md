# Streaming Tool Trace

Coleção de exemplos mostrando como renderizar, num chat, o **streaming das
chamadas de ferramenta** do Claude — cada ação como uma linha colapsável com
entrada e saída, no estilo "tracing" que apps como o Claude Code exibem.

O objetivo é comparar a **mesma ideia** implementada em stacks diferentes.

| Stack | Pasta | Auth | Status |
|---|---|---|---|
| Node / TypeScript (API crua) | [`node/`](./node) | API key | pronto |
| Claude Agent SDK | [`agent-sdk/`](./agent-sdk) | **assinatura** | pronto |
| Python (com SDK) | `python/` | API key | a fazer |
| SSE puro (sem SDK) | `sse/` | API key | a fazer |

## A ideia em uma frase

A API manda **eventos tipados** em streaming; você mantém um **loop** que executa
as ferramentas pedidas e devolve os resultados, e desenha cada chamada como uma
linha de trace (entrada + saída) na tela.

Comece pelo [`node/`](./node) — o README de lá explica as duas metades (o loop e
a renderização) e o mapa de eventos.
