import { randomUUID } from "crypto";
import { z } from "zod";
import { ApiError, asyncHandler } from "../middleware/errorHandler";
import { requireUser } from "../middleware/authMiddleware";
import { logger } from "../lib/logger";
import { extractResumeSkills } from "../lib/skillExtractor";
import {
  deleteOwnedResume,
  findOwnedResume,
  insertOwnedResume,
  listOwnedResumes
} from "../repositories/resumeRepository";
import { assertResumeUploadAllowed } from "../services/entitlements";
import { supabase } from "../services/supabase/client";

const MAX_PDF_PAGES = 20;
const MAX_PDF_TEXT_CHARS = 24_000;
const PDF_PARSE_TIMEOUT_MS = 5000;

export const hasPdfMagicHeader = (buffer: Buffer): boolean => {
  if (buffer.length < 5) return false;
  const header = buffer.subarray(0, 16).toString("latin1").trimStart();
  return header.startsWith("%PDF-");
};

interface UnpdfModule {
  getDocumentProxy: (data: Uint8Array) => Promise<{ numPages?: number }>;
  extractText: (
    pdf: { numPages?: number },
    options?: { mergePages?: boolean }
  ) => Promise<{ text: string | string[] }>;
}

export const pdfParserDeps: { loadUnpdf: () => Promise<UnpdfModule> } = {
  loadUnpdf: () => (new Function('return import("unpdf")') as () => Promise<UnpdfModule>)()
};

const parseResumePdfSafely = async (
  buffer: Buffer
): Promise<{ text: string; numpages: number; info: Record<string, unknown> | null }> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const parseTask = (async () => {
      const { getDocumentProxy, extractText } = await pdfParserDeps.loadUnpdf();
      const pdf = await getDocumentProxy(new Uint8Array(buffer));
      const totalPages = pdf.numPages ?? 0;
      if (totalPages > MAX_PDF_PAGES) {
        throw new ApiError(400, `PDF exceeds maximum ${MAX_PDF_PAGES} pages limit`);
      }
      const numpages = Math.min(totalPages, MAX_PDF_PAGES);
      const { text } = await extractText(pdf, { mergePages: true });
      const cleanText = (Array.isArray(text) ? text.join("\n") : String(text ?? "")).slice(
        0,
        MAX_PDF_TEXT_CHARS
      );
      return { text: cleanText, numpages, info: null };
    })();

    const timeoutTask = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("PDF parsing timed out")), PDF_PARSE_TIMEOUT_MS);
    });

    return await Promise.race([parseTask, timeoutTask]);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    const reason = error instanceof Error ? error.message : String(error);
    logger.warn({ reason }, "Resume PDF parsing failed");
    throw new ApiError(400, "Invalid or unreadable PDF resume. Please upload a valid non-encrypted PDF.");
  } finally {
    if (timer) clearTimeout(timer);
  }
};

export const uploadResume = asyncHandler(async (req, res) => {
  const user = requireUser(req);
  const file = req.file;
  if (!file) throw new ApiError(400, "PDF resume is required");
  if (file.mimetype !== "application/pdf") throw new ApiError(400, "Only PDF resumes are supported");
  if (!hasPdfMagicHeader(file.buffer)) {
    throw new ApiError(400, "Invalid PDF file signature");
  }
  const consentRaw = (req.body as Record<string, unknown> | undefined)?.aiConsent;
  if (consentRaw !== "true" && consentRaw !== true) {
    throw new ApiError(400, "Consent to process resume text with third-party AI providers is required");
  }

  await assertResumeUploadAllowed(user);

  const parsed = await parseResumePdfSafely(file.buffer);
  const text = parsed.text ?? "";
  const extractedSkills = extractResumeSkills(text);

  const storagePath = `${user.id}/${randomUUID()}-${file.originalname.replace(/[^a-zA-Z0-9.-]/g, "_")}`;
  const { error: uploadError } = await supabase.storage
    .from("resumes")
    .upload(storagePath, file.buffer, { contentType: "application/pdf", upsert: false });
  if (uploadError) throw new ApiError(500, "Failed to upload resume", uploadError);

  const { data: resume, error: resumeError } = await insertOwnedResume(user.id, {
    file_url: storagePath,
    file_name: file.originalname,
    extracted_skills: extractedSkills,
    extracted_experience: {
      pages: parsed.numpages,
      info: parsed.info ?? null,
      textPreview: text.slice(0, 12000),
      questionGenerationStatus: "pending",
      questionGenerationError: "Questions will be generated when a resume interview starts",
      aiConsentAcceptedAt: new Date().toISOString()
    },
    generated_question_ids: []
  });
  if (resumeError || !resume) {
    // Compensating cleanup so failed DB inserts never leave orphaned PDFs in Storage.
    await supabase.storage
      .from("resumes")
      .remove([storagePath])
      .catch((cleanupErr: unknown) => {
        logger.warn(
          { reason: cleanupErr instanceof Error ? cleanupErr.message : String(cleanupErr), storagePath },
          "Failed cleaning up orphaned resume file after DB insert failure"
        );
      });
    throw new ApiError(500, "Failed to save resume record", resumeError);
  }

  return res.status(201).json({ resume, generatedQuestions: [] });
});

export const listResumes = asyncHandler(async (req, res) => {
  const user = requireUser(req);
  const { data, error } = await listOwnedResumes(user.id);
  if (error) throw new ApiError(500, "Failed to load resumes", error);
  return res.json({ resumes: data ?? [] });
});

export const deleteResume = asyncHandler(async (req, res) => {
  const user = requireUser(req);
  const resumeId = z.string().uuid().parse(req.params.id);

  const { data: existing, error: lookupError } = await findOwnedResume(resumeId, user.id);
  if (lookupError || !existing) {
    throw new ApiError(404, "Resume not found", lookupError);
  }

  const fileUrl = String((existing as { file_url?: unknown }).file_url ?? "").trim();
  if (fileUrl) {
    const { error: storageError } = await supabase.storage.from("resumes").remove([fileUrl]);
    if (storageError) {
      logger.warn({ reason: storageError.message, resumeId }, "Failed deleting resume file from storage");
    }
  }

  const { error: deleteError } = await deleteOwnedResume(resumeId, user.id);
  if (deleteError) {
    throw new ApiError(500, "Failed to delete resume", deleteError);
  }

  return res.json({ deleted: true, id: resumeId });
});
