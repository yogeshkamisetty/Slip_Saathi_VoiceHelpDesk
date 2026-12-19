import { handleTranscribeRequest } from "../shared/transcribeHandler";

/**
 * Thin Vercel Web-Standard Serverless / Edge route (`POST /api/transcribe`).
 * Keeps GEMINI_API_KEY strictly server-side; never exposed to browser JS.
 */
export async function POST(request: Request): Promise<Response> {
  return handleTranscribeRequest(request, {
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GEMINI_MODEL: process.env.GEMINI_MODEL,
  });
}
