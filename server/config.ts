export interface ServerConfig {
  PORT: number;
  GEMINI_API_KEY: string;
  GEMINI_MODEL: string;
  GEMINI_TTS_MODEL: string;
  STAFF_PASSCODE: string;
  CORS_ORIGIN: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const parsedPort = Number(env.PORT);
  return {
    PORT: Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 3000,
    GEMINI_API_KEY: (env.GEMINI_API_KEY ?? "").trim(),
    GEMINI_MODEL: env.GEMINI_MODEL || "gemini-3.8-flash",
    GEMINI_TTS_MODEL: env.GEMINI_TTS_MODEL || "gemini-3.8-flash-tts",
    STAFF_PASSCODE: env.STAFF_PASSCODE || "demo123",
    CORS_ORIGIN: (env.CORS_ORIGIN ?? "").trim(),
  };
}

export const defaultConfig: ServerConfig = loadConfig();
export const PORT = defaultConfig.PORT;
export const GEMINI_API_KEY = defaultConfig.GEMINI_API_KEY;
export const GEMINI_MODEL = defaultConfig.GEMINI_MODEL;
export const GEMINI_TTS_MODEL = defaultConfig.GEMINI_TTS_MODEL;
export const STAFF_PASSCODE = defaultConfig.STAFF_PASSCODE;
export const CORS_ORIGIN = defaultConfig.CORS_ORIGIN;
