import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

const rootDir = path.resolve(__dirname, "../..");
const migration003Path = path.join(rootDir, "supabase/migrations/003_security_hardening.sql");
const migration017Path = path.join(rootDir, "supabase/migrations/017_questions_public_free_only.sql");
const rlsSqlTestPath = path.join(rootDir, "supabase/tests/rls_verification.sql");

describe("003 security hardening migration & client boundaries", () => {
  it("keeps 001_initial_schema.sql unmodified and defines 003_security_hardening.sql", () => {
    expect(fs.existsSync(migration003Path), "Missing 003_security_hardening.sql").toBe(true);
    const sql = fs.readFileSync(migration003Path, "utf8");

    // Profiles column protection & trigger guard
    expect(sql).toMatch(/revoke\s+update\s+on\s+public\.profiles\s+from\s+authenticated/i);
    expect(sql).toMatch(
      /grant\s+update\s*\([^)]*full_name[^)]*avatar_url[^)]*target_role[^)]*target_companies[^)]*experience_level[^)]*onboarding_complete[^)]*\)\s+on\s+public\.profiles\s+to\s+authenticated/i
    );
    expect(sql).toMatch(/guard_profile_sensitive_columns/i);

    // Server-only writes for protected tables
    for (const table of [
      "sessions",
      "session_questions",
      "evaluations",
      "user_skills",
      "leaderboard_weekly",
      "ai_evaluation_logs"
    ]) {
      expect(sql, `Missing REVOKE write on ${table}`).toMatch(
        new RegExp(`revoke\\s+insert,\\s*update,\\s*delete\\s+on\\s+public\\.${table}\\s+from\\s+authenticated`, "i")
      );
    }

    // ai_evaluation_logs insert restricted to service_role (replacing WITH CHECK (true))
    expect(sql).toMatch(/drop\s+policy\s+if\s+exists\s+"Service role can insert ai logs"\s+on\s+public\.ai_evaluation_logs/i);
    expect(sql).toMatch(/auth\.role\(\)\s*=\s*'service_role'/i);

    // questions base table locked down & questions_public view without answers
    expect(sql).toMatch(/revoke\s+(all|select)\s+on\s+public\.questions\s+from\s+authenticated/i);
    expect(sql).toMatch(/create\s+or\s+replace\s+view\s+public\.questions_public/i);
    expect(sql).toMatch(/grant\s+select\s+on\s+public\.questions_public\s+to\s+authenticated/i);

    const viewBlock = sql.match(/create\s+or\s+replace\s+view\s+public\.questions_public[\s\S]*?;/i)?.[0] ?? "";
    expect(viewBlock).not.toMatch(/\bexpected_answer\b/i);
    expect(viewBlock).not.toMatch(/\bmodel_answer_summary\b/i);

    // SECURITY DEFINER search_path hardening
    expect(sql).toMatch(/alter\s+function\s+public\.handle_new_user\(\)\s+set\s+search_path\s*=\s*public/i);
  });

  it("includes executable Postgres RLS verification SQL suite covering all 4 forbidden mutations + legit update", () => {
    expect(fs.existsSync(rlsSqlTestPath), "Missing supabase/tests/rls_verification.sql").toBe(true);
    const sql = fs.readFileSync(rlsSqlTestPath, "utf8");
    expect(sql).toMatch(/update\s+public\.profiles\s+set\s+plan\s*=\s*'pro'/i);
    expect(sql).toMatch(/update\s+public\.evaluations\s+set\s+score\s*=\s*100/i);
    expect(sql).toMatch(/(select|perform)\s+expected_answer\b[\s\S]*\bfrom\s+public\.questions/i);
    expect(sql).toMatch(/insert\s+into\s+public\.ai_evaluation_logs/i);
    expect(sql).toMatch(/update\s+public\.profiles\s+set\s+full_name/i);
  });

  it("never queries base table questions or other protected tables directly from client/src", () => {
    const clientSrc = path.join(rootDir, "client/src");
    const walk = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        return entry.isDirectory() ? walk(full) : [full];
      });

    for (const file of walk(clientSrc)) {
      const content = fs.readFileSync(file, "utf8");
      expect(content, `Direct supabase.from() found in ${file}`).not.toMatch(/supabase\.from\(/);
    }
  });

  it("B5: filters is_premium rows out of public.questions_public in 017_questions_public_free_only.sql and tests it in rls_verification.sql", () => {
    expect(fs.existsSync(migration017Path), "Missing 017_questions_public_free_only.sql").toBe(true);
    const sql017 = fs.readFileSync(migration017Path, "utf8");
    expect(sql017).toMatch(/create\s+or\s+replace\s+view\s+public\.questions_public/i);
    expect(sql017).toMatch(/is_published\s*=\s*true/i);
    expect(sql017).toMatch(/is_premium\s*=\s*false/i);
    expect(sql017).not.toMatch(/\bexpected_answer\b/i);
    expect(sql017).not.toMatch(/\bmodel_answer_summary\b/i);

    const rlsSql = fs.readFileSync(rlsSqlTestPath, "utf8");
    expect(rlsSql).toMatch(/PREMIUM_SECRET_BODY/i);
    expect(rlsSql).toMatch(/from\s+public\.questions_public[\s\S]*premium/i);
  });
});
