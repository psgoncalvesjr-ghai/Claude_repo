import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import Anthropic from "@anthropic-ai/sdk";

const __dirname = dirname(fileURLToPath(import.meta.url));
const client = new Anthropic(); // le ANTHROPIC_API_KEY do ambiente

const MODEL = "claude-opus-4-7";

// (A) As ferramentas que o Claude PODE pedir. Voce so as declara aqui.
const tools: Anthropic.Tool[] = [
  {
    name: "get_weather",
    description: "Retorna o clima atual de uma cidade.",
    input_schema: {
      type: "object",
      properties: {
        city: { type: "string", description: "Nome da cidade" },
      },
      required: ["city"],
    },
  },
  {
    name: "get_time",
    description: "Retorna a hora atual em uma cidade.",
    input_schema: {
      type: "object",
      properties: {
        city: { type: "string", description: "Nome da cidade" },
      },
      required: ["city"],
    },
  },
];

// (B) A implementacao REAL de cada ferramenta. Isso e' seu codigo; a API nao roda nada.
async function runTool(name: string, input: any): Promise<string> {
  switch (name) {
    case "get_weather":
      return JSON.stringify({ city: input.city, tempC: 18, sky: "nublado", humidity: 0.72 });
    case "get_time":
      return JSON.stringify({ city: input.city, time: new Date().toISOString() });
    default:
      return `Tool desconhecida: ${name}`;
  }
}

// (C) O LOOP da conversa. Roda ate o Claude parar de pedir ferramentas.
//     'send' empurra um evento de trace pro navegador (via SSE).
async function runConversation(
  userText: string,
  send: (event: Record<string, unknown>) => void,
): Promise<void> {
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: userText }];

  while (true) {
    const stream = client.messages.stream({
      model: MODEL,
      max_tokens: 1024,
      tools,
      messages,
    });

    // Mapeia o indice do bloco -> id da chamada da tool (capturado no content_block_start).
    const indexToId = new Map<number, string>();
    const inputBuffers = new Map<number, string>();

    // Eventos CRUS de streaming = o protocolo descrito na doc. E' daqui que sai o trace.
    stream.on("streamEvent", (event) => {
      switch (event.type) {
        case "content_block_start": {
          const block = event.content_block;
          if (block.type === "tool_use") {
            indexToId.set(event.index, block.id);
            inputBuffers.set(event.index, "");
            // Nasce uma nova linha de trace: "Chamando <tool>".
            send({ type: "tool_start", id: block.id, name: block.name });
          }
          break;
        }
        case "content_block_delta": {
          const delta = event.delta;
          if (delta.type === "text_delta") {
            // Texto normal do Claude, token a token.
            send({ type: "text", text: delta.text });
          } else if (delta.type === "input_json_delta") {
            // O INPUT da tool chegando em pedacos (efeito "digitando").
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
    });

    const final = await stream.finalMessage();
    messages.push({ role: "assistant", content: final.content });

    // Se o Claude nao pediu ferramenta, terminou o turno.
    if (final.stop_reason !== "tool_use") {
      send({ type: "done" });
      return;
    }

    // (D) Executa cada tool pedida e devolve os resultados pro Claude.
    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const block of final.content) {
      if (block.type === "tool_use") {
        const output = await runTool(block.name, block.input);
        send({ type: "tool_output", id: block.id, output }); // a SAIDA da tool
        results.push({
          type: "tool_result",
          tool_use_id: block.id, // liga o resultado a chamada certa
          content: output,
        });
      }
    }
    messages.push({ role: "user", content: results });
    // volta ao topo do while: o Claude continua, agora com os resultados em maos.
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
  console.log(`Streaming Tool Trace rodando em http://localhost:${PORT}`);
});
