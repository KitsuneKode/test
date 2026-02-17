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

interface Provider {
  stream(
    model: string,
    message: string,
    onChunk: (text: string) => void,
  ): Promise<void>;
  call(model: string, message: string): Promise<string>;
}

const anthropic: Provider = {
  async stream(model, message, onChunk) {
    const client = new Anthropic();
    const stream = client.messages.stream({
      max_tokens: 1024,
      messages: [{ role: "user", content: message }],
      model,
    });
    for await (const event of stream) {
      if (
        event.type === "content_block_delta" &&
        event.delta.type === "text_delta"
      ) {
        onChunk(event.delta.text);
      }
    }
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
  async stream(model, message, onChunk) {
    const ai = new GoogleGenAI({ apiKey: googleApiKey });
    const response = await ai.models.generateContentStream({
      model,
      contents: message,
    });
    for await (const chunk of response) {
      if (chunk.text) onChunk(chunk.text);
    }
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
  async stream(model, message, onChunk) {
    const client = new OpenAI();
    const stream = await client.responses.create({
      model,
      input: [{ role: "user", content: message }],
      stream: true,
    });
    for await (const event of stream) {
      if (event.type === "response.output_text.delta" && event.delta) {
        onChunk(event.delta);
      }
    }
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
  onChunk: (text: string) => void,
): Promise<string> {
  const provider = modelToProvider.get(model);
  if (!provider) return "";

  if (streamActivated) {
    await provider.stream(model, message, onChunk);
    return "";
  }

  return provider.call(model, message);
}

const streamActivated = true;
const onChunk = (text: string) => console.log(text);

const response = await redirect(
  "gemini-2.5-flash",
  "Hello who are you, Make a long streaming tex for me",
  streamActivated,
  onChunk,
);

if (response) console.log(response);
