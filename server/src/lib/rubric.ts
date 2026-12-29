export const DEFAULT_INTERVIEW_RUBRIC = {
  criteria: [
    { name: "correctness", description: "Technical accuracy and completeness", max_points: 40 },
    { name: "depth", description: "Depth of reasoning and trade-off awareness", max_points: 25 },
    { name: "examples", description: "Specific examples, edge cases, or scenarios", max_points: 20 },
    { name: "clarity", description: "Structured, concise communication", max_points: 15 }
  ],
  total_points: 100
};
