-- Too many calls in one minute is not the end of the day's quota, so it is recorded on its own.
alter table public.gemini_calls drop constraint gemini_calls_outcome_check;
alter table public.gemini_calls add constraint gemini_calls_outcome_check
  check (outcome in ('ok', 'timeout', 'quota', 'rate_limit', 'bad_answer', 'error'));
