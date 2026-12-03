-- Gmail's forwarding confirmation now arrives as a long link instead of a code, and the
-- link is shown to the user in Settings, so the note can be up to 1000 characters.
-- Safe to run more than once.
alter table public.inbound_emails drop constraint if exists inbound_emails_note_check;
alter table public.inbound_emails add constraint inbound_emails_note_check check (note is null or char_length(note) <= 1000);
