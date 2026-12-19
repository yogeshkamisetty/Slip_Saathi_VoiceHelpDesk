import { handleBuddyRequest } from "../shared/buddyHandler";

/**
 * Thin Vercel Web-Standard Serverless / Edge route (`POST /api/buddy`).
 * Keeps GEMINI_API_KEY strictly server-side; never exposed to browser JS.
 */
export async function POST(request: Request): Promise<Response> {
  return handleBuddyRequest(request, {
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GEMINI_MODEL: process.env.GEMINI_MODEL,
  });
}
