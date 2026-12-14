import { groq } from '@ai-sdk/groq';

// groq() reads GROQ_API_KEY from the environment automatically (server only).
// The key is resolved lazily, at request time, so constructing the model here
// is safe even when no key is configured.
export const extractionModel = groq('openai/gpt-oss-120b');

export const isAiEnabled = () => !!process.env.GROQ_API_KEY;
