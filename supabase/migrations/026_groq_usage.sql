ALTER TABLE public.ai_usage_events
  DROP CONSTRAINT IF EXISTS ai_usage_events_provider_check,
  ADD CONSTRAINT ai_usage_events_provider_check
    CHECK (provider IN ('gemini', 'groq', 'openai', 'local-test-stub'));
