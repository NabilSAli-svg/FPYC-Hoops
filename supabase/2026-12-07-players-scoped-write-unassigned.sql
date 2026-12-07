-- players_scoped_write (2026-12-06) let a League Director write a player
-- row only when its CURRENT team already matches their scope. That broke
-- the actual common case: assigning a player OUT of the general pool
-- (team = 'Unassigned') INTO one of the director's own teams. The player's
-- old row has team = 'Unassigned', which matches no director's scope, so
-- the policy's USING clause silently failed that row -- not as a visible
-- RLS error, just an upsert that updates 0 rows. The app's optimistic UI
-- showed the move as saved; the next real fetch reverted it back to the
-- general pool, with no error toast at all (Dan: "I am adding players to
-- teams and then they get returned back to the general player pool").
--
-- Fix: let the USING clause pass for a row currently unassigned too, so
-- any director can claim it. WITH CHECK is unchanged -- the *new* team
-- still has to be within the director's own scope, so this doesn't let
-- them touch a player already on someone else's team.

drop policy if exists "players_scoped_write" on public.players;
create policy "players_scoped_write" on public.players for all
  using (
    team = 'Unassigned' or team is null
    or public.has_scope('team', team) or public.has_scope('age_group', team)
    or exists (
      select 1 from public.custom_teams ct
      where ct.name = players.team
        and (public.has_scope('team', ct.age_group) or public.has_scope('age_group', ct.age_group))
    )
  )
  with check (
    public.has_scope('team', team) or public.has_scope('age_group', team)
    or exists (
      select 1 from public.custom_teams ct
      where ct.name = players.team
        and (public.has_scope('team', ct.age_group) or public.has_scope('age_group', ct.age_group))
    )
  );
