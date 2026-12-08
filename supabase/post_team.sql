-- Squad numbers keep up (v242, Job 8 Dec): when a training partner finishes after you, your phone updates the team
-- box on your own workout post in place, so its reactions and comments stay. Only your own stamp posts from the last
-- 24 hours, only the team fields (pt rows, tv total, h line), with the same shapes and the 2 KB body cap as before.
create or replace function public.jobdone_post_team(p_id bigint, p_pt jsonb, p_tv text, p_h text)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := public.jobdone_gym_me();
begin
  if me is null then raise exception 'Sign in first'; end if;
  if public.jobdone_suspended(me) then raise exception 'Suspended' using errcode = '42501'; end if;
  if jsonb_typeof(p_pt) <> 'array' or jsonb_array_length(p_pt) not between 1 and 6
     or exists (select 1 from jsonb_array_elements(p_pt) x where jsonb_typeof(x) <> 'array' or jsonb_array_length(x) <> 2
                or jsonb_typeof(x->0) <> 'string' or jsonb_typeof(x->1) <> 'string' or char_length(x->>0) > 20 or char_length(x->>1) > 24)
  then raise exception 'Bad team rows'; end if;
  update public.jobdone_posts
     set body = body || jsonb_build_object('pt', p_pt, 'tv', left(coalesce(p_tv, ''), 24))
                     || case when coalesce(p_h, '') = '' then '{}'::jsonb else jsonb_build_object('h', left(p_h, 90)) end
   where id = p_id and user_id = me and kind = 'stamp' and created_at > now() - interval '24 hours';
end $$;
revoke execute on function public.jobdone_post_team(bigint, jsonb, text, text) from public, anon;
grant execute on function public.jobdone_post_team(bigint, jsonb, text, text) to authenticated;
