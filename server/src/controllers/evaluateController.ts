import { z } from "zod";
import {
  findCompletedEvaluationForSessionQuestion,
  findOwnedSessionQuestionForEvaluation
} from "../repositories/evaluationRepository";
import { consumeEvaluationQuota, refundEvaluationQuota } from "../services/entitlements";
import { evaluateSessionQuestion } from "../services/ai/evaluator";
import { ApiError, asyncHandler } from "../middleware/errorHandler";
import { requireUser } from "../middleware/authMiddleware";

const evaluateBodySchema = z.object({
  sessionQuestionId: z.string().uuid()
});

const inflightEvaluations = new Map<string, Promise<unknown>>();

export const evaluateController = asyncHandler(async (req, res) => {
  const user = requireUser(req);
  const body = evaluateBodySchema.parse(req.body);
  const force = req.query.force === "true";

  const { data: ownedSq, error: ownerError } = await findOwnedSessionQuestionForEvaluation(
    body.sessionQuestionId,
    user.id
  );
  if (ownerError || !ownedSq) {
    throw new ApiError(404, "Session question not found", ownerError);
  }

  const streaming = req.query.streaming === "true";

  if (streaming) {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive"
    });
    res.write(`event: status\ndata: ${JSON.stringify({ status: "started" })}\n\n`);
  }

  const runEvaluation = async () => {
    if (!force) {
      const { data: existing, error: existingErr } = await findCompletedEvaluationForSessionQuestion(
        body.sessionQuestionId,
        user.id
      );
      if (existingErr) {
        throw new ApiError(500, "Failed to check existing evaluation", existingErr);
      }
      if (existing) {
        return existing;
      }
    }

    await consumeEvaluationQuota(user);
    try {
      return await evaluateSessionQuestion(body.sessionQuestionId, user.id, { force });
    } catch (evalError) {
      await refundEvaluationQuota(user);
      throw evalError;
    }
  };

  try {
    const flightKey = `${user.id}:${body.sessionQuestionId}:${force ? "force" : "idempotent"}`;
    let pending = inflightEvaluations.get(flightKey);
    if (!pending) {
      pending = runEvaluation().finally(() => {
        inflightEvaluations.delete(flightKey);
      });
      inflightEvaluations.set(flightKey, pending);
    }

    const evaluation = await pending;
    if (streaming) {
      res.write(`event: evaluation\ndata: ${JSON.stringify(evaluation)}\n\n`);
      res.write("event: done\ndata: {}\n\n");
      return res.end();
    }
    return res.json({ evaluation });
  } catch (error) {
    if (streaming) {
      res.write(
        `event: error\ndata: ${JSON.stringify({ error: error instanceof Error ? error.message : "Evaluation failed" })}\n\n`
      );
      return res.end();
    }
    throw error;
  }
});

export const assertOwnSessionQuestion = asyncHandler(async (req, _res, next) => {
  const user = requireUser(req);
  const id = typeof req.params.id === "string" ? req.params.id : req.body?.sessionQuestionId;
  if (!id) throw new ApiError(400, "sessionQuestionId is required");
  const { data, error } = await findOwnedSessionQuestionForEvaluation(id, user.id);
  if (error || !data) throw new ApiError(404, "Session question not found", error);
  next();
});
