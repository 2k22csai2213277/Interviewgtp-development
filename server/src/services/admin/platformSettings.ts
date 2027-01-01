import { supabase } from "../supabase/client";

export interface PlanEntitlementLimits {
  evaluationsPerDay: number;
  mocksPerMonth: number;
  maxResumes: number;
  canAccessPremiumQuestions: boolean;
}

export interface PlatformFeatureFlags {
  voicePractice: boolean;
  companyPacks: boolean;
  resumeDrills: boolean;
  leaderboard: boolean;
}

export interface PlatformSettingsSnapshot {
  maintenanceMode: boolean;
  aiEmergencyStop: boolean;
  groqEnabled: boolean;
  geminiEnabled: boolean;
  openaiFallbackEnabled: boolean;
  dailyAiBudgetUsd: number;
  monthlyAiBudgetUsd: number;
  planLimitsFree: PlanEntitlementLimits;
  planLimitsPro: PlanEntitlementLimits;
  featureFlags: PlatformFeatureFlags;
  source: "database" | "defaults";
}

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettingsSnapshot = {
  maintenanceMode: false,
  aiEmergencyStop: false,
  groqEnabled: true,
  geminiEnabled: true,
  openaiFallbackEnabled: true,
  dailyAiBudgetUsd: 5,
  monthlyAiBudgetUsd: 50,
  planLimitsFree: {
    evaluationsPerDay: 5,
    mocksPerMonth: 1,
    maxResumes: 1,
    canAccessPremiumQuestions: false
  },
  planLimitsPro: {
    evaluationsPerDay: 200,
    mocksPerMonth: 50,
    maxResumes: 20,
    canAccessPremiumQuestions: true
  },
  featureFlags: {
    voicePractice: true,
    companyPacks: true,
    resumeDrills: true,
    leaderboard: true
  },
  source: "defaults"
};

const CACHE_TTL_MS = 30_000;
let cached: { snapshot: PlatformSettingsSnapshot; expiresAt: number } | null = null;

export const invalidatePlatformSettingsCache = () => {
  cached = null;
};

const asBool = (v: unknown, fallback: boolean): boolean => (typeof v === "boolean" ? v : fallback);
const asPositiveNum = (v: unknown, fallback: number): number =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : fallback;

const asLimits = (v: unknown, fallback: PlanEntitlementLimits): PlanEntitlementLimits => {
  if (!v || typeof v !== "object") return fallback;
  const obj = v as Record<string, unknown>;
  return {
    evaluationsPerDay: Math.max(
      0,
      Math.floor(asPositiveNum(obj.evaluationsPerDay, fallback.evaluationsPerDay))
    ),
    mocksPerMonth: Math.max(0, Math.floor(asPositiveNum(obj.mocksPerMonth, fallback.mocksPerMonth))),
    maxResumes: Math.max(0, Math.floor(asPositiveNum(obj.maxResumes, fallback.maxResumes))),
    canAccessPremiumQuestions: asBool(obj.canAccessPremiumQuestions, fallback.canAccessPremiumQuestions)
  };
};

const asFlags = (v: unknown, fallback: PlatformFeatureFlags): PlatformFeatureFlags => {
  if (!v || typeof v !== "object") return fallback;
  const obj = v as Record<string, unknown>;
  return {
    voicePractice: asBool(obj.voicePractice, fallback.voicePractice),
    companyPacks: asBool(obj.companyPacks, fallback.companyPacks),
    resumeDrills: asBool(obj.resumeDrills, fallback.resumeDrills),
    leaderboard: asBool(obj.leaderboard, fallback.leaderboard)
  };
};

export const getPlatformSettings = async (forceRefresh = false): Promise<PlatformSettingsSnapshot> => {
  if (!forceRefresh && cached && Date.now() < cached.expiresAt) {
    return cached.snapshot;
  }

  try {
    const { data, error } = await supabase.from("platform_settings").select("key, value");
    if (error || !Array.isArray(data) || data.length === 0) {
      return DEFAULT_PLATFORM_SETTINGS;
    }

    const map = new Map<string, unknown>();
    for (const row of data as Array<{ key: string; value: unknown }>) {
      map.set(row.key, row.value);
    }

    const snapshot: PlatformSettingsSnapshot = {
      maintenanceMode: asBool(map.get("maintenance_mode"), DEFAULT_PLATFORM_SETTINGS.maintenanceMode),
      aiEmergencyStop: asBool(map.get("ai_emergency_stop"), DEFAULT_PLATFORM_SETTINGS.aiEmergencyStop),
      groqEnabled: asBool(map.get("groq_enabled"), DEFAULT_PLATFORM_SETTINGS.groqEnabled),
      geminiEnabled: asBool(map.get("gemini_enabled"), DEFAULT_PLATFORM_SETTINGS.geminiEnabled),
      openaiFallbackEnabled: asBool(
        map.get("openai_fallback_enabled"),
        DEFAULT_PLATFORM_SETTINGS.openaiFallbackEnabled
      ),
      dailyAiBudgetUsd: asPositiveNum(
        map.get("daily_ai_budget_usd"),
        DEFAULT_PLATFORM_SETTINGS.dailyAiBudgetUsd
      ),
      monthlyAiBudgetUsd: asPositiveNum(
        map.get("monthly_ai_budget_usd"),
        DEFAULT_PLATFORM_SETTINGS.monthlyAiBudgetUsd
      ),
      planLimitsFree: asLimits(map.get("plan_limits_free"), DEFAULT_PLATFORM_SETTINGS.planLimitsFree),
      planLimitsPro: asLimits(map.get("plan_limits_pro"), DEFAULT_PLATFORM_SETTINGS.planLimitsPro),
      featureFlags: asFlags(map.get("feature_flags"), DEFAULT_PLATFORM_SETTINGS.featureFlags),
      source: "database"
    };

    cached = { snapshot, expiresAt: Date.now() + CACHE_TTL_MS };
    return snapshot;
  } catch {
    return DEFAULT_PLATFORM_SETTINGS;
  }
};

export const upsertPlatformSetting = async (
  key: string,
  value: unknown,
  adminUserId: string
): Promise<void> => {
  const { error } = await supabase.from("platform_settings").upsert(
    {
      key,
      value,
      updated_by: adminUserId,
      updated_at: new Date().toISOString()
    },
    { onConflict: "key" }
  );
  if (error) {
    throw new Error(`Failed to persist platform setting '${key}': ${error.message}`);
  }
  invalidatePlatformSettingsCache();
};
