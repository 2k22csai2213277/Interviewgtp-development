export const sanitizeQuestionRecord = (
  question: Record<string, unknown>,
  options: { revealExpectedAnswer: boolean }
): Record<string, unknown> => {
  const clone = { ...question };
  delete clone.embedding;
  if (!options.revealExpectedAnswer) {
    delete clone.expected_answer;
    delete clone.model_answer_summary;
    if (clone.is_premium === true) {
      clone.body = "Upgrade to Pro to unlock this premium interview question.";
      delete clone.hint;
    }
  }
  return clone;
};

export const sanitizeSessionQuestionsPayload = <T extends Record<string, unknown>>(
  rows: T[],
  options: { revealExpectedAnswer: boolean }
): T[] =>
  rows.map((row) => {
    const q = row.questions;
    if (!q || typeof q !== "object" || Array.isArray(q)) return row;
    return {
      ...row,
      questions: sanitizeQuestionRecord(q as Record<string, unknown>, options)
    };
  });
