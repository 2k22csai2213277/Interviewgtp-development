import { BarChart3, BookOpen, Bot, Building2, History, Home, Mic, Target, Trophy } from "lucide-react";

export const APP_NAV_ITEMS = [
  { to: "/dashboard", label: "Overview", shortLabel: "Overview", icon: Home, group: "top" },
  { to: "/questions", label: "Question Bank", shortLabel: "Questions", icon: BookOpen, group: "practice" },
  { to: "/mock", label: "Mock Room", shortLabel: "Mock Room", icon: Bot, group: "practice" },
  { to: "/voice", label: "Voice Practice", shortLabel: "Voice", icon: Mic, group: "practice" },
  {
    to: "/company-packs",
    label: "Company Packs",
    shortLabel: "Companies",
    icon: Building2,
    group: "practice"
  },
  { to: "/history", label: "Interview History", shortLabel: "History", icon: History, group: "progress" },
  { to: "/skills", label: "Skill Assessment", shortLabel: "Skills", icon: Target, group: "progress" },
  { to: "/analytics", label: "Analytics", shortLabel: "Analytics", icon: BarChart3, group: "progress" },
  { to: "/leaderboard", label: "Leaderboard", shortLabel: "Ranks", icon: Trophy, group: "progress" }
] as const;

export const MOBILE_PRIMARY_ROUTES = new Set(["/dashboard", "/questions", "/mock", "/analytics"]);

export const PUBLIC_NAV_LINKS = [
  { to: "/features", label: "Features" },
  { to: "/#workflow", label: "How it works" },
  { to: "/pricing", label: "Pricing" },
  { to: "/about", label: "About" },
  { to: "/faq", label: "FAQ" }
] as const;
