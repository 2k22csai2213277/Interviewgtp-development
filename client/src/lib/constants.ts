export const pageTransition = {
  initial: { opacity: 0, y: 16 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -8 },
  transition: { duration: 0.28, ease: "easeOut" }
} as const;

export const demoSkills = [
  "arrays",
  "system-design",
  "react",
  "sql",
  "communication",
  "leadership",
  "performance",
  "cache"
];

export const companies = ["Google", "Amazon", "Meta", "Microsoft", "Stripe", "Netflix"];

export const demoScoreSeries = [
  { date: "Mon", score: 62, mode: "practice" },
  { date: "Tue", score: 68, mode: "practice" },
  { date: "Wed", score: 73, mode: "mock" },
  { date: "Thu", score: 71, mode: "voice" },
  { date: "Fri", score: 80, mode: "practice" },
  { date: "Sat", score: 84, mode: "mock" }
];
