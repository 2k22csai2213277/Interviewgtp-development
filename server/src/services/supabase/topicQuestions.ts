import { supabase } from "./client";
import { ApiError } from "../../middleware/errorHandler";
import { findOwnedResume } from "../../repositories/resumeRepository";
import { config } from "../../config";
import { generateGeminiJson } from "../ai/gemini";
import { UNTRUSTED_INPUT_INSTRUCTION, wrapUntrustedBlock } from "../../prompts/sanitize";
import { z } from "zod";
import { DEFAULT_INTERVIEW_RUBRIC } from "../../lib/rubric";

export interface TopicOption {
  label: string;
  value: string;
  aliases: string[];
  categorySlug?: string;
}

export const topicCatalog: TopicOption[] = [
  { label: "Python", value: "python", aliases: ["python", "py"], categorySlug: "dsa" },
  { label: "Java", value: "java", aliases: ["java", "jvm"], categorySlug: "dsa" },
  {
    label: "System Design",
    value: "system-design",
    aliases: ["system-design", "system design"],
    categorySlug: "system-design"
  },
  { label: "Ruby", value: "ruby", aliases: ["ruby", "rails", "ruby-on-rails"], categorySlug: "domain" },
  { label: "Go / Golang", value: "go", aliases: ["go", "golang"], categorySlug: "domain" },
  {
    label: "JavaScript",
    value: "javascript",
    aliases: ["javascript", "js", "event-loop"],
    categorySlug: "frontend"
  },
  { label: "TypeScript", value: "typescript", aliases: ["typescript", "ts"], categorySlug: "frontend" },
  { label: "React", value: "react", aliases: ["react", "hooks", "virtual-dom"], categorySlug: "frontend" },
  { label: "SQL", value: "sql", aliases: ["sql", "database", "indexes"], categorySlug: "database" },
  {
    label: "DSA",
    value: "dsa",
    aliases: ["dsa", "arrays", "linked-list", "binary-search"],
    categorySlug: "dsa"
  },
  {
    label: "Behavioral",
    value: "behavioral",
    aliases: ["behavioral", "star", "leadership"],
    categorySlug: "behavioral"
  },
  { label: "HR", value: "hr", aliases: ["hr", "motivation", "career-goals"], categorySlug: "hr" }
];

const rubric = DEFAULT_INTERVIEW_RUBRIC;

const slugify = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/\+/g, "plus")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const generatedTopicQuestionSchema = z.array(
  z.object({
    title: z.string().min(6),
    body: z.string().min(20),
    expected_answer: z.string().min(80),
    difficulty: z.enum(["easy", "medium", "hard"]).optional(),
    hint: z.string().min(10),
    tags: z.array(z.string()).min(1).optional()
  })
);

const generatedResumeQuestionSchema = z.array(
  z.object({
    title: z.string().min(6),
    body: z.string().min(20),
    expected_answer: z.string().min(80),
    difficulty: z.enum(["easy", "medium", "hard"]).optional(),
    hint: z.string().min(10),
    tags: z.array(z.string()).min(1).optional()
  })
);

export const resolveTopic = (topic?: string | null): TopicOption | null => {
  if (!topic?.trim()) return null;
  const normalized = slugify(topic);
  const found = topicCatalog.find(
    (item) => item.value === normalized || item.aliases.some((alias) => slugify(alias) === normalized)
  );
  return (
    found ?? {
      label: topic.trim(),
      value: normalized,
      aliases: [normalized, topic.trim().toLowerCase()],
      categorySlug: "domain"
    }
  );
};

export const getTopicOptions = async () => {
  const { data } = await supabase.from("questions").select("tags").eq("is_published", true);
  const seen = new Set(topicCatalog.map((topic) => topic.value));
  const dynamicTopics =
    data
      ?.flatMap((row) => (Array.isArray(row.tags) ? row.tags : []))
      .filter((tag): tag is string => typeof tag === "string" && tag.trim().length > 0)
      .map((tag) => ({ label: tag.replaceAll("-", " "), value: slugify(tag), aliases: [tag] }))
      .filter((topic) => {
        if (seen.has(topic.value)) return false;
        seen.add(topic.value);
        return true;
      }) ?? [];

  return [...topicCatalog, ...dynamicTopics].sort((a, b) => a.label.localeCompare(b.label));
};

const createTopicQuestionPayloads = async (
  topic: TopicOption,
  count: number,
  difficulty?: string,
  company?: string
) => {
  const { data: category } = topic.categorySlug
    ? await supabase.from("categories").select("id").eq("slug", topic.categorySlug).maybeSingle()
    : { data: null };
  const display = topic.label;
  const chosenDifficulty = difficulty ?? "medium";

  if (config.groqApiKey || config.geminiApiKey) {
    const topicAliases = Array.from(new Set([topic.value, topic.label, ...topic.aliases])).join(", ");
    const companyContext = company ? ` Target company style: ${company}.` : "";
    const responseSchema = {
      type: "object",
      properties: {
        questions: {
          type: "array",
          items: {
            type: "object",
            properties: {
              title: { type: "string" },
              body: { type: "string" },
              expected_answer: { type: "string" },
              difficulty: { type: "string", enum: ["easy", "medium", "hard"] },
              hint: { type: "string" },
              tags: { type: "array", items: { type: "string" } }
            },
            required: ["title", "body", "expected_answer", "difficulty", "hint", "tags"]
          }
        }
      },
      required: ["questions"]
    };

    const generated = await generateGeminiJson<{ questions?: unknown }>({
      systemInstruction:
        "You are an expert technical interviewer. Generate only strict, topic-specific interview questions. Return valid JSON only.",
      prompt: `Generate exactly ${count} ${chosenDifficulty} interview questions for the topic "${display}".

Hard requirements:
- Every question must be directly about "${display}" or one of these aliases: ${topicAliases}.
- Do not ask generic HR, generic DSA, or unrelated stored-style questions unless the selected topic itself is HR/behavioral/DSA.
- Questions must sound like real interview questions asked by a senior interviewer.
- For language topics, ask language-specific concepts, debugging, production trade-offs, testing, performance, concurrency/runtime behavior, APIs, or idiomatic code decisions.
- For system design, ask system-design interview prompts with scale, architecture, data model, caching, queues, consistency, reliability, and trade-offs.
- Include a reference expected_answer that is 3-6 sentences and useful for Gemini grading later.
- Include one concise hint.
- Tags must include "${topic.value}".
- Difficulty must be "${chosenDifficulty}".
${companyContext}

Return JSON in this shape:
{
  "questions": [
    {
      "title": "string",
      "body": "string",
      "expected_answer": "string",
      "difficulty": "${chosenDifficulty}",
      "hint": "string",
      "tags": ["${topic.value}"]
    }
  ]
}`,
      temperature: 0.35,
      maxOutputTokens: Math.max(1400, count * 420),
      validate: (value) => {
        if (generatedTopicQuestionSchema.parse((value as { questions: unknown }).questions).length < count)
          throw Error("Insufficient questions");
      },
      responseSchema
    });

    const questions = generatedTopicQuestionSchema.parse(generated.questions ?? []).slice(0, count);
    if (questions.length < count) {
      throw new ApiError(502, "Gemini did not generate enough topic questions");
    }

    return questions.map((question) => {
      const tags = Array.from(
        new Set([
          topic.value,
          ...topic.aliases.slice(0, 2),
          ...(question.tags ?? []).map((tag) => slugify(tag))
        ])
      );
      return {
        category_id: category?.id ?? null,
        title: question.title.includes(display) ? question.title : `${display}: ${question.title}`,
        body: question.body,
        expected_answer: question.expected_answer,
        rubric,
        difficulty: chosenDifficulty,
        tags,
        company_tags: company ? [company] : [],
        estimated_minutes: 8,
        hint: question.hint,
        model_answer_summary: question.expected_answer.slice(0, 240),
        is_premium: false,
        is_published: true
      };
    });
  }

  throw new ApiError(503, "An AI provider is required to generate topic-specific interview questions");
};

export const ensureTopicQuestions = async (
  topic: TopicOption,
  count: number,
  difficulty?: string,
  company?: string
) => {
  const payloads = await createTopicQuestionPayloads(topic, count, difficulty, company);
  if (!payloads.length) return [];
  const { data, error } = await supabase
    .from("questions")
    .insert(payloads)
    .select("*, categories(name, slug, color, icon)");
  if (error) throw new ApiError(500, "Failed to create topic questions", error);
  return data ?? [];
};

export const loadResumeQuestions = async (
  resumeId: string,
  userId: string,
  limit: number,
  difficulty?: string
) => {
  const { data: resume, error: resumeError } = await findOwnedResume(resumeId, userId);

  if (resumeError || !resume) throw new ApiError(404, "Resume not found", resumeError);
  const ids = (resume.generated_question_ids ?? []) as string[];
  const loadExisting = async (questionIds: string[]) => {
    if (!questionIds.length) return [];
    let query = supabase
      .from("questions")
      .select("*, categories(name, slug, color, icon)")
      .in("id", questionIds)
      .eq("owner_user_id", userId)
      .eq("is_resume_question", true)
      .limit(limit);
    if (difficulty) query = query.eq("difficulty", difficulty);
    const { data, error } = await query;
    if (error) throw new ApiError(500, "Failed to load resume questions", error);
    return data ?? [];
  };

  const existing = await loadExisting(ids);
  if (existing.length >= limit) return existing.slice(0, limit);

  if (!(config.groqApiKey || config.geminiApiKey)) {
    if (existing.length) return existing;
    throw new ApiError(503, "An AI provider is required to generate resume-based interview questions");
  }

  const experience = (resume.extracted_experience ?? {}) as Record<string, unknown>;
  const resumeText = String(experience.textPreview ?? "");
  const skills = Array.isArray(resume.extracted_skills)
    ? (resume.extracted_skills as string[]).filter(Boolean)
    : [];
  const chosenDifficulty = difficulty ?? "medium";
  const needed = Math.max(1, limit - existing.length);
  const responseSchema = {
    type: "object",
    properties: {
      questions: {
        type: "array",
        items: {
          type: "object",
          properties: {
            title: { type: "string" },
            body: { type: "string" },
            expected_answer: { type: "string" },
            difficulty: { type: "string", enum: ["easy", "medium", "hard"] },
            hint: { type: "string" },
            tags: { type: "array", items: { type: "string" } }
          },
          required: ["title", "body", "expected_answer", "difficulty", "hint", "tags"]
        }
      }
    },
    required: ["questions"]
  };

  const generated = await generateGeminiJson<{ questions?: unknown }>({
    systemInstruction: `You are an expert technical interviewer. Generate resume-tailored interview questions only. ${UNTRUSTED_INPUT_INSTRUCTION} Return valid JSON only.`,
    prompt: `Generate exactly ${needed} ${chosenDifficulty} interview questions based on this resume.

Resume text:
${wrapUntrustedBlock("candidate_resume", resumeText || "No parsed text was available.", 12000)}

Extracted skills:
${skills.join(", ") || "not extracted"}

Hard requirements:
- Every question must be clearly based on the resume text or extracted skills.
- Questions must be professional interview questions, not generic study prompts.
- Probe project ownership, impact, trade-offs, debugging, architecture, production incidents, testing, or resume claims.
- Include a 3-6 sentence expected_answer suitable for AI grading.
- Include one concise hint.
- Tags must include "resume" plus the most relevant skill.
- Difficulty must be "${chosenDifficulty}".

Return JSON with a questions array.`,
    temperature: 0.35,
    maxOutputTokens: Math.max(1200, needed * 420),
    validate: (value) => {
      if (generatedResumeQuestionSchema.parse((value as { questions: unknown }).questions).length < needed)
        throw Error("Insufficient questions");
    },
    responseSchema
  });

  const parsed = generatedResumeQuestionSchema.parse(generated.questions ?? []).slice(0, needed);
  if (parsed.length < needed) throw new ApiError(502, "Gemini did not generate enough resume questions");

  const { data: category } = await supabase
    .from("categories")
    .select("id")
    .eq("slug", "behavioral")
    .maybeSingle();
  const { data: created, error: createError } = await supabase
    .from("questions")
    .insert(
      parsed.map((question) => ({
        category_id: category?.id ?? null,
        title: question.title,
        body: question.body,
        expected_answer: question.expected_answer,
        rubric,
        difficulty: chosenDifficulty,
        tags: Array.from(
          new Set(["resume", ...skills.slice(0, 2).map(slugify), ...(question.tags ?? []).map(slugify)])
        ),
        company_tags: [],
        estimated_minutes: 8,
        hint: question.hint,
        model_answer_summary: question.expected_answer.slice(0, 240),
        is_premium: false,
        owner_user_id: userId,
        is_resume_question: true,
        workflow_status: "draft",
        is_published: false
      }))
    )
    .select("*, categories(name, slug, color, icon)");

  if (createError) throw new ApiError(500, "Failed to create resume questions", createError);

  const createdIds = (created ?? []).map((question) => question.id);
  await supabase
    .from("resumes")
    .update({
      generated_question_ids: Array.from(new Set([...ids, ...createdIds])),
      extracted_experience: {
        ...experience,
        questionGenerationStatus: "ready",
        questionGenerationError: null
      }
    })
    .eq("id", resumeId)
    .eq("user_id", userId);

  return [...existing, ...(created ?? [])].slice(0, limit);
};

export const loadTopicQuestions = async (input: {
  topicFilter?: string;
  categoryId?: string;
  difficultyFilter?: string;
  companyFilter?: string;
  questionCount: number;
}) => {
  const topic = resolveTopic(input.topicFilter);

  if (topic) {
    return ensureTopicQuestions(topic, input.questionCount, input.difficultyFilter, input.companyFilter);
  }

  let query = supabase
    .from("questions")
    .select("*, categories(name, slug, color, icon)")
    .eq("is_published", true)
    .limit(input.questionCount);

  if (input.categoryId) query = query.eq("category_id", input.categoryId);
  if (input.difficultyFilter) query = query.eq("difficulty", input.difficultyFilter);
  if (input.companyFilter) query = query.contains("company_tags", [input.companyFilter]);

  const { data, error } = await query;
  if (error) throw new ApiError(500, "Failed to load questions", error);
  return data ?? [];
};
