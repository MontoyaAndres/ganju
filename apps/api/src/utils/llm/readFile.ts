import { GoogleGenAI } from '@google/genai';
import { utils } from '@ganju/utils';

import type { ChannelFileReading } from '@ganju/utils';

// Which Gemini key reads a customer's file, and who pays for it.
export interface FileReader {
  apiKey: string;
  paidBy: 'organization' | 'platform';
}

export interface FileReading extends ChannelFileReading {
  model: string;
  tokensIn: number;
  tokensOut: number;
}

/**
 * Read an image or PDF a customer sent into a summary for the team and the
 * content the bot answers from, with one Gemini call. The same prompt serves
 * every organization whatever model answers its customers: the bot only
 * ever sees the text this returns.
 */
export const readChannelFile = async (
  reader: FileReader,
  input: { bytes: Uint8Array; mimeType: string; language: string },
  // Stops the call when the caller has given up on it.
  signal?: AbortSignal
): Promise<FileReading> => {
  const ai = new GoogleGenAI({ apiKey: reader.apiKey });
  const model = utils.constants.DEFAULT_LLM_MODEL;
  const response = await ai.models.generateContent({
    model,
    contents: [
      {
        role: 'user',
        parts: [
          { text: utils.CHANNEL_FILE_READING_PROMPT(input.language) },
          {
            inlineData: {
              mimeType: input.mimeType,
              data: utils.bytesToBase64(input.bytes)
            }
          }
        ]
      }
    ],
    config: {
      temperature: 0,
      abortSignal: signal,
      responseMimeType: 'application/json',
      responseJsonSchema: utils.CHANNEL_FILE_RESPONSE_SCHEMA
    }
  });
  const text = (response.candidates?.[0]?.content?.parts || [])
    .map(part => (typeof part.text === 'string' ? part.text : ''))
    .join('');
  return {
    ...utils.parseChannelFileReading(text),
    model,
    tokensIn: response.usageMetadata?.promptTokenCount || 0,
    tokensOut: response.usageMetadata?.candidatesTokenCount || 0
  };
};
