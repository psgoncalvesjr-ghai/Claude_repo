# Streaming Tool Trace — Claude Agent SDK

Mesma UI de trace colapsável da versão `node/`, mas usando o **Claude Agent SDK**.
A diferença principal: aqui você **não escreve o loop** — o SDK chama o Claude,
executa as ferramentas e devolve os resultados sozinho. Você só consome o stream
de mensagens e desenha o trace.

E o melhor: **roda na sua assinatura Pro/Max** (a mesma auth do Claude Code),
sem precisar de API key da Console.

## node/ (API crua) vs. agent-sdk/

| | `node/` (API crua) | `agent-sdk/` (este) |
|---|---|---|
| Auth | API key da Console (pré-pago) | **Assinatura** Pro/Max |
| Loop de ferramentas | você escreve o `while` | o SDK cuida |
| Implementação da tool | função sua, chamada por você | função sua, chamada **pelo SDK** |
| Tool use / streaming | nativo | nativo |

## Como rodar

```bash
cd agent-sdk
npm install
# garanta que esta logado no Claude Code com sua assinatura:
#   npx claude         (faca login uma vez)
# e que NAO ha API key no ambiente (senao ele cobra via API):
unset ANTHROPIC_API_KEY
npm run dev
```

Abra http://localhost:3000 e pergunte algo como:

> Como está o tempo em Seattle e que horas são lá?

## Pontos-chave da configuração (`agent.ts`)

```ts
query({
  prompt,
  options: {
    mcpServers: { tools: toolsServer }, // suas tools (com implementação junto)
    tools: [],                          // desliga TODAS as built-in (Bash, Read...)
    allowedTools: [                     // auto-aprova as suas (sem prompt)
      "mcp__tools__get_weather",
      "mcp__tools__get_time",
    ],
    includePartialMessages: true,       // entrega os deltas de streaming
    systemPrompt: "...",                // prompt de assistente simples
  },
});
```

Sem o `tools: []`, o agente vem com todo o ferramental do Claude Code (Bash etc.)
e age como agente de programação. Com `[]`, só as suas tools MCP existem.

## Mapa: mensagem do SDK -> elemento na tela

| Mensagem do `query()` | O que vira na UI |
|---|---|
| `stream_event` → `content_block_start` (tool_use) | nova linha colapsável |
| `stream_event` → `input_json_delta` | input "digitando" |
| `stream_event` → `text_delta` | texto do Claude |
| `user` (com `tool_result`) | saída preenchida na linha |
| `result` | fim do turno |

## Definindo ferramentas

No Agent SDK a tool já vem com a implementação:

```ts
tool(
  "get_weather",
  "Retorna o clima atual de uma cidade.",
  { city: z.string() },                 // schema em zod
  async ({ city }) => ({                 // o SDK chama isto quando o Claude pede
    content: [{ type: "text", text: JSON.stringify({ city, tempC: 18 }) }],
  }),
);
```
