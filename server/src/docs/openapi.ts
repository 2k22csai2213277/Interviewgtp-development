import { OpenApiGeneratorV31, OpenAPIRegistry, extendZodWithOpenApi } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";

extendZodWithOpenApi(z);

const registry = new OpenAPIRegistry();

registry.registerComponent("securitySchemes", "bearerAuth", {
  type: "http",
  scheme: "bearer",
  bearerFormat: "JWT"
});

const errorResponseSchema = z.object({
  error: z.string(),
  requestId: z.string().optional()
});

const createSessionBody = z.object({
  mode: z.enum(["practice", "mock", "voice", "code"]),
  questionId: z.string().uuid().optional(),
  categoryId: z.string().uuid().optional(),
  difficultyFilter: z.enum(["easy", "medium", "hard"]).optional(),
  topicFilter: z.string().optional(),
  resumeId: z.string().uuid().optional(),
  questionCount: z.number().int().min(1).max(20),
  companyFilter: z.string().optional()
});

const evaluateBody = z.object({
  sessionQuestionId: z.string().uuid()
});

const mockStartBody = z.object({
  role: z.string().min(1),
  company: z.string().min(1),
  topicFilter: z.string().optional(),
  resumeId: z.string().uuid().optional(),
  difficulty: z.enum(["easy", "medium", "hard"]).optional(),
  strictness: z.enum(["friendly", "standard", "ruthless"]).optional(),
  duration: z.number().int().min(10).max(60).optional()
});

const codeRunBody = z.object({
  language: z.enum(["javascript", "typescript", "python", "java", "cpp", "sql"]),
  code: z.string().min(1).max(25_000),
  stdin: z.string().max(10_000).optional()
});

const checkoutBody = z.object({
  interval: z.enum(["monthly", "annual"]),
  successUrl: z.string().url().optional(),
  cancelUrl: z.string().url().optional()
});

registry.registerPath({
  method: "get",
  path: "/health",
  summary: "Liveness probe",
  responses: { 200: { description: "Process is alive" } }
});

registry.registerPath({
  method: "get",
  path: "/ready",
  summary: "Readiness probe (DB & Redis)",
  responses: { 200: { description: "Dependencies healthy" }, 503: { description: "Dependency unavailable" } }
});

registry.registerPath({
  method: "get",
  path: "/api/v1/auth/me",
  summary: "Current authenticated profile and usage quotas",
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: "Profile returned" }, 401: { description: "Unauthorized" } }
});

registry.registerPath({
  method: "get",
  path: "/api/v1/questions",
  summary: "Paginated public question catalog",
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: "Question list" } }
});

registry.registerPath({
  method: "post",
  path: "/api/v1/sessions",
  summary: "Create practice, code, or voice session",
  security: [{ bearerAuth: [] }],
  request: {
    body: { content: { "application/json": { schema: createSessionBody } } }
  },
  responses: {
    201: { description: "Session created" },
    400: {
      description: "Validation failure",
      content: { "application/json": { schema: errorResponseSchema } }
    }
  }
});

registry.registerPath({
  method: "post",
  path: "/api/v1/evaluate",
  summary: "Evaluate a submitted answer via AI rubric",
  security: [{ bearerAuth: [] }],
  request: {
    body: { content: { "application/json": { schema: evaluateBody } } }
  },
  responses: { 200: { description: "Evaluation scored" }, 402: { description: "Free quota reached" } }
});

registry.registerPath({
  method: "post",
  path: "/api/v1/mock/start",
  summary: "Start server-managed mock interview",
  security: [{ bearerAuth: [] }],
  request: {
    body: { content: { "application/json": { schema: mockStartBody } } }
  },
  responses: { 201: { description: "Mock interview started" } }
});

registry.registerPath({
  method: "get",
  path: "/api/v1/code/languages",
  summary: "Supported code sandbox languages",
  responses: { 200: { description: "Language catalog" } }
});

registry.registerPath({
  method: "post",
  path: "/api/v1/code/run",
  summary: "Execute code in external sandbox",
  security: [{ bearerAuth: [] }],
  request: {
    body: { content: { "application/json": { schema: codeRunBody } } }
  },
  responses: { 200: { description: "Execution result" }, 503: { description: "Sandbox disabled" } }
});

registry.registerPath({
  method: "post",
  path: "/api/v1/stripe/create-checkout",
  summary: "Create Stripe Pro checkout session",
  security: [{ bearerAuth: [] }],
  request: {
    body: { content: { "application/json": { schema: checkoutBody } } }
  },
  responses: { 200: { description: "Checkout URL created" } }
});

export const buildOpenApiDocument = () => {
  const generator = new OpenApiGeneratorV31(registry.definitions);
  return generator.generateDocument({
    openapi: "3.1.0",
    info: {
      title: "InterviewGPT API",
      version: "1.0.0",
      description: "Versioned REST API for InterviewGPT (/api/v1 with /api compatibility alias)."
    },
    servers: [{ url: "/api/v1" }]
  });
};

export const renderApiDocsHtml = () => {
  const spec = buildOpenApiDocument();
  const endpoints = Object.entries(spec.paths ?? {})
    .map(([pathKey, ops]) => {
      const methods = Object.entries(ops as Record<string, { summary?: string }>)
        .map(
          ([m, info]) =>
            `<li><code>${m.toUpperCase()}</code> <strong>${pathKey}</strong> — ${info.summary ?? ""}</li>`
        )
        .join("");
      return methods;
    })
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>InterviewGPT API Docs</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; max-width: 860px; margin: 40px auto; padding: 0 20px; color: #0f172a; line-height: 1.6; }
    code { background: #f1f5f9; padding: 2px 6px; border-radius: 4px; font-weight: 600; }
    li { margin-bottom: 10px; }
  </style>
</head>
<body>
  <h1>InterviewGPT API v1 Documentation</h1>
  <p>OpenAPI JSON spec: <a href="/api/docs/openapi.json">/api/docs/openapi.json</a></p>
  <ul>${endpoints}</ul>
</body>
</html>`;
};
