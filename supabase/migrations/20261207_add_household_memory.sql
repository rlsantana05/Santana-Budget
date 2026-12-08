ALTER TABLE public.budget_settings
  ADD COLUMN IF NOT EXISTS household_memory jsonb;
