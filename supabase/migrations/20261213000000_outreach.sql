------------------------------------------------------------------------------
-- The Outreach coach: what was sent and the follow-ups, kept on the student's
-- own tracker row so it syncs between their devices. Same row level security
-- as the rest of tracker_items (only its owner can read or write it).
--
-- outreach: { sentOn, role, name, variant, subject, subjectStyle, words, tone,
--   followUps: [dates], repliedOn, outcome, closedOn }. No email addresses:
--   the address stays in the browser that wrote the email.
------------------------------------------------------------------------------

alter table public.tracker_items
  add column outreach jsonb check (
    outreach is null or (
      jsonb_typeof(outreach) = 'object'
      and octet_length(outreach::text) <= 2000
      and outreach ? 'sentOn'
      and (outreach ->> 'sentOn') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    )
  );
