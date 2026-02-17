import { OpenAI } from "openai";
import Anthropic from "@anthropic-ai/sdk";
import { GoogleGenAI } from "@google/genai";

const googleApiKey = process.env.GOOGLE_GEN_AI_KEY;
const googleModels = ["gemini-2.5-flash"] as const;
const anthropicModels = [] as const;
const openaiModels = [] as const;

type GModelType = (typeof googleModels)[number];
type AModelType = (typeof openaiModels)[number];
type OModelType = (typeof openaiModels)[number];

type ModelType = GModelType | AModelType | OModelType;

type ProviderType = "google" | "openai" | "anthropic";

const modelToProviderMap = new Map<ModelType, ProviderType>();

googleModels.map((m) => modelToProviderMap.set(m, "google"));
openaiModels.map((m) => modelToProviderMap.set(m, "openai"));
anthropicModels.map((m) => modelToProviderMap.set(m, "anthropic"));

async function redirect(
  modelName: ModelType,
  message: string,
  streamActivated: boolean,
): Promise<string | ReadableStream | undefined> {
  const provider = modelToProviderMap.get(modelName);
  if (!provider) {
    return;
  }

  switch (provider) {
    case "anthropic": {
      const client = new Anthropic();

      if (streamActivated) {
        const response = await client.messages.create({
          max_tokens: 1024,
          messages: [{ role: "user", content: message }],
          model: modelName,
          stream: true,
        });

        return response.toReadableStream();
      }

      const response = await client.messages.create({
        max_tokens: 1024,
        messages: [{ role: "user", content: message }],
        model: modelName,
      });

      const responseFromLlm = response.content.find((c) => c.type === "text");
      return responseFromLlm?.text;
    }
    case "google": {
      const ai = new GoogleGenAI({ apiKey: googleApiKey });

      if (streamActivated) {
        const response = await ai.interactions.create({
          model: modelName,
          input: message,
          stream: true,
        });

        return response.toReadableStream();
      }

      const response = await ai.models.generateContent({
        model: modelName,
        contents: message,
      });

      return response.text;
    }
    case "openai": {
      const client = new OpenAI();

      if (streamActivated) {
        const response = await client.responses.create({
          model: modelName,
          input: [
            {
              role: "user",
              content: message,
            },
          ],
          stream: true,
        });

        return response.toReadableStream();
      } else {
        const response = await client.responses.create({
          model: modelName,
          input: [
            {
              role: "user",
              content: message,
            },
          ],
          stream: false,
        });
        return response.output_text;
      }
    }
    default: {
      return undefined;
    }
  }

  // forward the call to the right llm and respond
}

const response = await redirect(
  "gemini-2.5-flash",
  "Hello who are you ",
  false,
);

console.log(response);
