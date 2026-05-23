# Streaming Tool Trace — Node / TypeScript

Demo de como mostrar, num chat web, o **trace das chamadas de ferramenta** do Claude:
cada ação vira uma linha colapsável com **entrada** e **saída**, e o texto aparece em streaming.

## As duas metades

| Metade | Onde está | O que faz |
|---|---|---|
| **Loop de ferramentas** (o "cérebro") | `server.ts`, função `runConversation` | Chama o Claude, executa a tool que ele pede, devolve o resultado e continua até terminar. |
| **Renderização** (a "tela") | `public/index.html` | Recebe os eventos e desenha cada chamada como uma linha colapsável. |

O backend repassa os eventos pro navegador via **SSE** (Server-Sent Events). A
`ANTHROPIC_API_KEY` fica só no servidor, nunca no navegador.

## Como rodar

```bash
cd node
npm install
export ANTHROPIC_API_KEY=sk-ant-...   # sua chave
npm run dev
```

Abra http://localhost:3000 e pergunte algo como:

> Como está o tempo em Seattle e que horas são lá?

O Claude vai pedir `get_weather` e `get_time`; você verá as linhas surgirem,
o input "digitando" e a saída sendo preenchida quando a ferramenta roda.

## Mapa: evento de streaming -> elemento na tela

| Evento (cru, da API) | O que vira na UI |
|---|---|
| `content_block_start` (tool_use) | nova linha colapsável "Chamando <tool>" |
| `content_block_delta` / `input_json_delta` | input "digitando" dentro da linha |
| (você executa `runTool`) | saída preenchida na linha |
| `content_block_delta` / `text_delta` | texto normal do Claude |
| `stop_reason: "tool_use"` | dispara o loop: executa e devolve `tool_result` |

## Sobre `eager_input_streaming`

O input já chega em pedaços com o streaming padrão. Ligar `eager_input_streaming`
em uma tool deixa esses pedaços ainda mais granulares (input "digitando" mais
suave), ao custo de o JSON parcial poder estar temporariamente inválido — por
isso só fazemos o parse quando o bloco termina.
