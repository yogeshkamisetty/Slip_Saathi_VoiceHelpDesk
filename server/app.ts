import crypto from "node:crypto";
import path from "node:path";
import express, {
  type ErrorRequestHandler,
  type Express,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { z } from "zod";
import { loadConfig, type ServerConfig } from "./config";
import {
  createGeminiService,
  GeminiServiceError,
  type GeminiInteractionsClient,
  type GeminiService,
} from "./gemini";
import { createStore, type MemoryStore } from "./store";

export interface CreateAppOptions {
  store?: MemoryStore;
  gemini?: GeminiService;
  geminiClient?: GeminiInteractionsClient;
  silentLogs?: boolean;
}

const langSchema = z.enum(["en", "hi", "te", "ta"]);
const emptyQuerySchema = z.object({}).strict();

const createTicketBodySchema = z
  .object({
    branchCode: z.string().trim().min(1).max(64),
    type: z.enum(["deposit", "withdraw", "fd", "address", "help"]),
    helpCategory: z.string().trim().max(64).optional(),
    message: z.string().max(500).optional(),
    maskedAccount: z
      .string()
      .max(64)
      .refine((value) => (value.match(/\d/g)?.length ?? 0) <= 4, {
        message: "maskedAccount cannot contain more than 4 digits",
      })
      .optional(),
    name: z.string().trim().max(120).optional(),
    amount: z.number().finite().nonnegative().max(100_000_000).optional(),
    lang: langSchema,
  })
  .strict();

const listTicketsQuerySchema = z
  .object({
    branch: z.string().trim().min(1).max(64).optional(),
  })
  .strict();

const patchTicketParamsSchema = z.object({
  id: z.string().trim().min(1).max(128),
});

const patchTicketBodySchema = z
  .object({
    status: z.literal("served"),
  })
  .strict();

const postMetricsBodySchema = z
  .object({
    event: z.enum(["completed", "abandoned", "staff_called"]),
    lang: langSchema,
    mode: z.enum(["voice", "test"]),
    seconds: z.number().finite().min(0).max(86_400),
    retries: z.number().int().min(0).max(1_000),
    usedPassbook: z.boolean(),
  })
  .strict();

const passbookBodySchema = z
  .object({
    imageBase64: z
      .string()
      .min(1)
      .max(8 * 1024 * 1024),
    mimeType: z.literal("image/jpeg"),
  })
  .strict();

const speakBodySchema = z
  .object({
    text: z.string().trim().min(1).max(200),
    lang: langSchema,
  })
  .strict();

export function verifyPasscode(provided: string | undefined, expected: string): boolean {
  if (typeof provided !== "string" || expected.length === 0) {
    return false;
  }
  const providedBytes = Buffer.from(provided, "utf8");
  const expectedBytes = Buffer.from(expected, "utf8");
  if (providedBytes.length !== expectedBytes.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBytes, expectedBytes);
}

function badRequest(res: Response): void {
  res.status(400).json({ error: "BAD_REQUEST" });
}

export function createApp(
  configInput: Partial<ServerConfig> = {},
  options: CreateAppOptions = {},
): Express {
  const config: ServerConfig = { ...loadConfig(), ...configInput };
  const store = options.store ?? createStore();
  const gemini = options.gemini ?? createGeminiService(config, options.geminiClient);

  const app = express();
  app.set("trust proxy", 1);

  const allowedOrigins = new Set(
    config.CORS_ORIGIN.split(",")
      .map((origin) => origin.trim().replace(/\/+$/, ""))
      .filter(Boolean),
  );

  // Log ONLY method, path, status and elapsed time (never headers, queries or bodies).
  app.use((req, res, next) => {
    const startedAt = performance.now();
    res.on("finish", () => {
      if (!options.silentLogs) {
        const durationMs = Math.round(performance.now() - startedAt);
        const cleanPath = (req.originalUrl || req.path).split("?")[0];
        console.info(`${req.method} ${cleanPath} ${res.statusCode} ${durationMs}ms`);
      }
    });
    next();
  });

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
          fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
          imgSrc: ["'self'", "blob:", "data:"],
          mediaSrc: ["'self'", "blob:", "data:"],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          upgradeInsecureRequests: null,
        },
      },
    }),
  );

  // Optional strict CORS for split frontend/backend deployments (e.g. Vercel or Firebase Hosting -> Docker backend)
  if (allowedOrigins.size > 0) {
    app.use("/api", (req, res, next) => {
      const reqOrigin = req.get("Origin")?.replace(/\/+$/, "");
      if (reqOrigin && (allowedOrigins.has("*") || allowedOrigins.has(reqOrigin))) {
        res.setHeader("Access-Control-Allow-Origin", allowedOrigins.has("*") ? "*" : reqOrigin);
        res.setHeader("Vary", "Origin");
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Staff-Passcode");
      }
      if (req.method === "OPTIONS") {
        res.status(204).end();
        return;
      }
      next();
    });
  }

  // Never cache sensitive API responses (tickets, tokens, passbook results, metrics)
  app.use("/api", (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });

  // Body parsers: 6mb for /api/passbook ONLY; 100kb for all other routes.
  const passbookJsonParser = express.json({ limit: "6mb" });
  const defaultJsonParser = express.json({ limit: "100kb" });

  app.use((req, res, next) => {
    if (req.path === "/api/passbook" || req.path === "/api/passbook/") {
      passbookJsonParser(req, res, next);
      return;
    }
    defaultJsonParser(req, res, next);
  });

  const requireStaffPasscode: RequestHandler = (req, res, next) => {
    const provided = req.get("X-Staff-Passcode");
    if (!verifyPasscode(provided, config.STAFF_PASSCODE)) {
      res.status(401).json({ error: "UNAUTHORIZED" });
      return;
    }
    next();
  };

  const ticketsLimiter = rateLimit({
    windowMs: 60_000,
    limit: 30,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: "BUSY" },
  });

  const staffTicketsLimiter = rateLimit({
    windowMs: 60_000,
    limit: 120,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: "BUSY" },
  });

  const passbookLimiter = rateLimit({
    windowMs: 60_000,
    limit: 10,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: "BUSY" },
  });

  const speakLimiter = rateLimit({
    windowMs: 60_000,
    limit: 30,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: "BUSY" },
  });

  // GET /api/health
  app.get("/api/health", (req: Request, res: Response) => {
    const parsedQuery = emptyQuerySchema.safeParse(req.query);
    if (!parsedQuery.success) {
      badRequest(res);
      return;
    }
    const enabled = gemini.isEnabled;
    res.status(200).json({
      ok: true,
      features: {
        passbook: enabled,
        cloudVoice: enabled,
      },
    });
  });

  // POST /api/tickets
  app.post("/api/tickets", ticketsLimiter, (req: Request, res: Response) => {
    if (!emptyQuerySchema.safeParse(req.query).success) {
      badRequest(res);
      return;
    }
    const parsedBody = createTicketBodySchema.safeParse(req.body);
    if (!parsedBody.success) {
      badRequest(res);
      return;
    }
    const created = store.createTicket(parsedBody.data);
    res.status(201).json(created);
  });

  // GET /api/tickets?branch=CODE
  app.get(
    "/api/tickets",
    staffTicketsLimiter,
    requireStaffPasscode,
    (req: Request, res: Response) => {
      const parsedQuery = listTicketsQuerySchema.safeParse(req.query);
      if (!parsedQuery.success) {
        badRequest(res);
        return;
      }
      const tickets = store.listTickets(parsedQuery.data.branch);
      res.status(200).json({ tickets });
    },
  );

  // PATCH /api/tickets/:id
  app.patch(
    "/api/tickets/:id",
    staffTicketsLimiter,
    requireStaffPasscode,
    (req: Request, res: Response) => {
      if (!emptyQuerySchema.safeParse(req.query).success) {
        badRequest(res);
        return;
      }
      const parsedParams = patchTicketParamsSchema.safeParse(req.params);
      const parsedBody = patchTicketBodySchema.safeParse(req.body);
      if (!parsedParams.success || !parsedBody.success) {
        badRequest(res);
        return;
      }
      const updated = store.markServed(parsedParams.data.id);
      if (!updated) {
        res.status(404).json({ error: "NOT_FOUND" });
        return;
      }
      res.status(204).end();
    },
  );

  // POST /api/metrics
  app.post("/api/metrics", (req: Request, res: Response) => {
    if (!emptyQuerySchema.safeParse(req.query).success) {
      badRequest(res);
      return;
    }
    const parsedBody = postMetricsBodySchema.safeParse(req.body);
    if (!parsedBody.success) {
      badRequest(res);
      return;
    }
    store.recordMetric(parsedBody.data);
    res.status(204).end();
  });

  // GET /api/metrics
  app.get("/api/metrics", requireStaffPasscode, (req: Request, res: Response) => {
    if (!emptyQuerySchema.safeParse(req.query).success) {
      badRequest(res);
      return;
    }
    res.status(200).json(store.getMetrics());
  });

  // POST /api/passbook
  app.post("/api/passbook", passbookLimiter, async (req: Request, res: Response) => {
    if (!emptyQuerySchema.safeParse(req.query).success) {
      badRequest(res);
      return;
    }
    const parsedBody = passbookBodySchema.safeParse(req.body);
    if (!parsedBody.success) {
      badRequest(res);
      return;
    }

    if (!gemini.isEnabled) {
      res.status(503).json({ error: "KEY_NOT_SET" });
      return;
    }

    try {
      const result = await gemini.readPassbook(parsedBody.data.imageBase64);
      res.status(200).json(result);
    } catch (err) {
      if (err instanceof GeminiServiceError) {
        if (err.code === "KEY_NOT_SET") {
          res.status(503).json({ error: "KEY_NOT_SET" });
          return;
        }
        if (err.code === "BUSY") {
          res.status(429).json({ error: "BUSY" });
          return;
        }
        res.status(422).json({ error: "UNREADABLE" });
        return;
      }
      res.status(422).json({ error: "UNREADABLE" });
    }
  });

  // POST /api/speak
  app.post("/api/speak", speakLimiter, async (req: Request, res: Response) => {
    if (!emptyQuerySchema.safeParse(req.query).success) {
      badRequest(res);
      return;
    }
    const parsedBody = speakBodySchema.safeParse(req.body);
    if (!parsedBody.success) {
      badRequest(res);
      return;
    }

    if (!gemini.isEnabled) {
      res.status(503).json({ error: "KEY_NOT_SET" });
      return;
    }

    try {
      const wavBuffer = await gemini.synthesizeSpeech(parsedBody.data.text, parsedBody.data.lang);
      res.status(200).type("audio/wav").send(wavBuffer);
    } catch (err) {
      if (err instanceof GeminiServiceError) {
        if (err.code === "KEY_NOT_SET") {
          res.status(503).json({ error: "KEY_NOT_SET" });
          return;
        }
        if (err.code === "BUSY") {
          res.status(429).json({ error: "BUSY" });
          return;
        }
      }
      res.status(502).json({ error: "UPSTREAM_ERROR" });
    }
  });

  // Unknown /api paths -> 404 JSON
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "NOT_FOUND" });
  });

  // Serve built client from path.join(process.cwd(), "dist")
  const distDir = path.join(process.cwd(), "dist");
  app.use(
    express.static(distDir, {
      setHeaders(res, filePath) {
        if (filePath.endsWith(".html")) {
          res.setHeader("Cache-Control", "no-cache");
        } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        }
      },
    }),
  );

  // Express 5 SPA page fallback using app.use after all API and static routes
  app.use((req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      next();
      return;
    }
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(path.join(distDir, "index.html"), (err) => {
      if (err) {
        next();
      }
    });
  });

  const jsonErrorHandler: ErrorRequestHandler = (err, _req, res, next) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const typedErr = err as { status?: number; type?: string };
    if (typedErr?.type === "entity.too.large" || typedErr?.status === 413) {
      res.status(413).json({ error: "PAYLOAD_TOO_LARGE" });
      return;
    }
    if (typedErr?.type === "entity.parse.failed" || typedErr?.status === 400) {
      res.status(400).json({ error: "BAD_REQUEST" });
      return;
    }
    res.status(500).json({ error: "INTERNAL_ERROR" });
  };
  app.use(jsonErrorHandler);

  return app;
}
