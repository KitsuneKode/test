import { OpenAI } from "openai";
import Anthropic from "@anthropic-ai/sdk";
import { GoogleGenAI } from "@google/genai";

const googleApiKey = process.env.GOOGLE_GEN_AI_KEY;
const googleModels = ["gemini-2.5-flash"] as const;
const anthropicModels = [] as const;
const openaiModels = [] as const;

type GModelType = (typeof googleModels)[number];
type AModelType = (typeof anthropicModels)[number];
type OModelType = (typeof openaiModels)[number];

type ModelType = GModelType | AModelType | OModelType;

type RedirectResult =
  | { stream: true; body: ReadableStream<string> }
  | { stream: false; body: string };

interface Provider {
  stream(model: string, message: string): ReadableStream<string>;
  call(model: string, message: string): Promise<string>;
}

const anthropic: Provider = {
  stream(model, message) {
    const client = new Anthropic();
    const sdkStream = client.messages.stream({
      max_tokens: 1024,
      messages: [{ role: "user", content: message }],
      model,
    });
    return new ReadableStream<string>({
      async start(controller) {
        for await (const event of sdkStream) {
          if (
            event.type === "content_block_delta" &&
            event.delta.type === "text_delta"
          ) {
            controller.enqueue(event.delta.text);
          }
        }
        controller.close();
      },
    });
  },
  async call(model, message) {
    const client = new Anthropic();
    const response = await client.messages.create({
      max_tokens: 1024,
      messages: [{ role: "user", content: message }],
      model,
    });
    const text = response.content.find((c) => c.type === "text");
    return text?.text ?? "";
  },
};

const google: Provider = {
  stream(model, message) {
    const ai = new GoogleGenAI({ apiKey: googleApiKey });
    return new ReadableStream<string>({
      async start(controller) {
        const response = await ai.models.generateContentStream({
          model,
          contents: message,
        });
        for await (const chunk of response) {
          if (chunk.text) controller.enqueue(chunk.text);
        }
        controller.close();
      },
    });
  },
  async call(model, message) {
    const ai = new GoogleGenAI({ apiKey: googleApiKey });
    const response = await ai.models.generateContent({
      model,
      contents: message,
    });
    return response.text ?? "";
  },
};

const openai: Provider = {
  stream(model, message) {
    const client = new OpenAI();
    return new ReadableStream<string>({
      async start(controller) {
        const stream = await client.responses.create({
          model,
          input: [{ role: "user", content: message }],
          stream: true,
        });
        for await (const event of stream) {
          if (event.type === "response.output_text.delta" && event.delta) {
            controller.enqueue(event.delta);
          }
        }
        controller.close();
      },
    });
  },
  async call(model, message) {
    const client = new OpenAI();
    const response = await client.responses.create({
      model,
      input: [{ role: "user", content: message }],
      stream: false,
    });
    return response.output_text;
  },
};

const modelToProvider = new Map<ModelType, Provider>();
googleModels.forEach((m) => modelToProvider.set(m, google));
anthropicModels.forEach((m) => modelToProvider.set(m, anthropic));
openaiModels.forEach((m) => modelToProvider.set(m, openai));

async function redirect(
  model: ModelType,
  message: string,
  streamActivated: boolean,
): Promise<RedirectResult> {
  const provider = modelToProvider.get(model);
  if (!provider) return { stream: false, body: "" };

  if (streamActivated) {
    return { stream: true, body: provider.stream(model, message) };
  }

  return { stream: false, body: await provider.call(model, message) };
}

const streamActivated = true;

const result = await redirect(
  "gemini-2.5-flash",
  "Hello who are you, Make a long streaming tex for me",
  streamActivated,
);

if (result.stream) {
  for await (const chunk of result.body) {
    process.stdout.write(chunk);
  }
} else {
  console.log(result.body);
}
console.log();
