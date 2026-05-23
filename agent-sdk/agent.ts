import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { query, tool, createSdkMcpServer } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";

const __dirname = dirname(fileURLToPath(import.meta.url));

// (A) As ferramentas. No Agent SDK voce ja entrega a IMPLEMENTACAO junto:
//     o proprio SDK chama essa funcao quando o Claude pede a tool.
const toolsServer = createSdkMcpServer({
  name: "tools",
  version: "1.0.0",
  tools: [
    tool(
      "get_weather",
      "Retorna o clima atual de uma cidade.",
      { city: z.string().describe("Nome da cidade") },
      async ({ city }) => ({
        content: [
          { type: "text", text: JSON.stringify({ city, tempC: 18, sky: "nublado", humidity: 0.72 }) },
        ],
      }),
    ),
    tool(
      "get_time",
      "Retorna a hora atual em uma cidade.",
      { city: z.string().describe("Nome da cidade") },
      async ({ city }) => ({
        content: [{ type: "text", text: JSON.stringify({ city, time: new Date().toISOString() }) }],
      }),
    ),
  ],
});

// nome amigavel: "mcp__tools__get_weather" -> "get_weather"
const prettyName = (name: string) => name.split("__").pop() ?? name;

// resultado de tool pode vir como string ou array de blocos
function toText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.map((c: any) => (c?.type === "text" ? c.text : JSON.stringify(c))).join("");
  }
  return JSON.stringify(content);
}

// (B) A conversa. Note que NAO ha 'while' aqui: o SDK roda o loop e executa
//     as tools sozinho. Nos so consumimos o stream e desenhamos o trace.
async function runConversation(
  userText: string,
  send: (event: Record<string, unknown>) => void,
): Promise<void> {
  const response = query({
    prompt: userText,
    options: {
      mcpServers: { tools: toolsServer },
      // desliga TODAS as ferramentas built-in (Bash, Read, etc.) -> so as nossas MCP sobram
      tools: [],
      // auto-aprova nossas tools (sem prompt de permissao)
      allowedTools: ["mcp__tools__get_weather", "mcp__tools__get_time"],
      // entrega os eventos CRUS de streaming (deltas) alem das mensagens
      includePartialMessages: true,
      systemPrompt:
        "Voce e um assistente prestativo. Responda em portugues e use as ferramentas de clima e hora quando fizer sentido.",
      maxTurns: 10,
    },
  });

  // indice do bloco -> id da tool (reiniciado a cada mensagem do assistente)
  const indexToId = new Map<number, string>();
  const inputBuffers = new Map<number, string>();

  for await (const message of response) {
    // 1) Eventos crus de streaming = texto e input "digitando" da tool
    if (message.type === "stream_event") {
      const event = message.event;
      switch (event.type) {
        case "message_start":
          indexToId.clear();
          inputBuffers.clear();
          break;
        case "content_block_start": {
          const block = event.content_block;
          if (block.type === "tool_use") {
            indexToId.set(event.index, block.id);
            inputBuffers.set(event.index, "");
            send({ type: "tool_start", id: block.id, name: prettyName(block.name) });
          }
          break;
        }
        case "content_block_delta": {
          const delta = event.delta;
          if (delta.type === "text_delta") {
            send({ type: "text", text: delta.text });
          } else if (delta.type === "input_json_delta") {
            const id = indexToId.get(event.index);
            if (id) {
              const buf = (inputBuffers.get(event.index) ?? "") + delta.partial_json;
              inputBuffers.set(event.index, buf);
              send({ type: "tool_input", id, partial: buf });
            }
          }
          break;
        }
      }
    }

    // 2) O SDK executou a tool e devolve o resultado numa mensagem 'user'
    else if (message.type === "user") {
      const content = message.message.content;
      if (Array.isArray(content)) {
        for (const block of content) {
          if (block.type === "tool_result") {
            send({ type: "tool_output", id: block.tool_use_id, output: toText(block.content) });
          }
        }
      }
    }

    // 3) Fim do turno
    else if (message.type === "result") {
      send({ type: "done" });
    }
  }
}

// ---- servidor HTTP minimo: serve a pagina e o endpoint SSE ----
const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host}`);

  if (req.method === "GET" && url.pathname === "/") {
    const html = await readFile(join(__dirname, "public", "index.html"));
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(html);
    return;
  }

  if (req.method === "GET" && url.pathname === "/chat") {
    const q = url.searchParams.get("q") ?? "";
    res.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
      connection: "keep-alive",
    });
    const send = (event: Record<string, unknown>) =>
      res.write(`data: ${JSON.stringify(event)}\n\n`);

    try {
      await runConversation(q, send);
    } catch (err) {
      send({ type: "error", message: err instanceof Error ? err.message : String(err) });
    } finally {
      res.end();
    }
    return;
  }

  res.writeHead(404);
  res.end("not found");
});

const PORT = Number(process.env.PORT ?? 3000);
server.listen(PORT, () => {
  console.log(`Streaming Tool Trace (Agent SDK) rodando em http://localhost:${PORT}`);
});
