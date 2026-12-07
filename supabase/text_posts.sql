-- Text posts (v240, Job 7 Dec): ask friends something or share a thought.
-- Uses the existing jobdone_post() and jobdone_feed(): no function changes. The text lives in body.c, like a story caption,
-- so jobdone_report() copies it into reports as it is. Same 24-hour feed, 12-posts-a-day limit and friends-only reads.
alter table public.jobdone_posts drop constraint jobdone_posts_kind_check;
alter table public.jobdone_posts add constraint jobdone_posts_kind_check check (kind in ('stamp', 'snap', 'text'));
-- A text post has no photo and 1 to 280 characters of text. An attached set is body.s = [lift, "80 kg × 8"].
alter table public.jobdone_posts add constraint jobdone_posts_text_shape check (
  kind <> 'text' or (photo is null and char_length(btrim(coalesce(body->>'c', ''))) between 1 and 280
    and (body->'s' is null or (jsonb_typeof(body->'s') = 'array' and jsonb_array_length(body->'s') <= 2))));
