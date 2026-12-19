import { handleTtsRequest } from "../shared/ttsHandler";

/**
 * Thin Vercel Web-Standard Serverless / Edge route (`POST /api/speak`).
 * Keeps ELEVENLABS_API_KEY strictly server-side; never exposed to browser JS.
 */
export async function POST(request: Request): Promise<Response> {
  return handleTtsRequest(request, {
    ELEVENLABS_API_KEY: process.env.ELEVENLABS_API_KEY,
    ELEVENLABS_VOICE_ID: process.env.ELEVENLABS_VOICE_ID,
    ELEVENLABS_MODEL_ID: process.env.ELEVENLABS_MODEL_ID,
  });
}
