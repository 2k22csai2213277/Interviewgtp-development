import { BarChart3, BookOpen, Bot, Building2, Home, Mic, Trophy } from "lucide-react";

export const APP_NAV_ITEMS = [
  { to: "/dashboard", label: "Overview", shortLabel: "Overview", icon: Home },
  { to: "/questions", label: "Question Bank", shortLabel: "Questions", icon: BookOpen },
  { to: "/mock", label: "Mock Room", shortLabel: "Mock Room", icon: Bot },
  { to: "/voice", label: "Voice Practice", shortLabel: "Voice", icon: Mic },
  { to: "/company-packs", label: "Company Packs", shortLabel: "Companies", icon: Building2 },
  { to: "/analytics", label: "Analytics", shortLabel: "Analytics", icon: BarChart3 },
  { to: "/leaderboard", label: "Leaderboard", shortLabel: "Ranks", icon: Trophy }
] as const;

export const MOBILE_PRIMARY_ROUTES = new Set(["/dashboard", "/questions", "/mock", "/analytics"]);

export const PUBLIC_NAV_LINKS = [
  { to: "/#workflow", label: "How it works" },
  { to: "/#features", label: "Features" },
  { to: "/pricing", label: "Pricing" }
] as const;
