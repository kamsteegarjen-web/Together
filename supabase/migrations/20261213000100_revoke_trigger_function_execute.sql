-- Trigger and admin functions are never callable through the API.
revoke execute on function public.decision_content_changed(), public.decision_votes_changed(),
  public.handle_new_user(), public.decision_vote_guard(), public.touch_row(), public.touch_profile(),
  public.touch_household(), public.bootstrap_household(text,text,text,text,text,text,text),
  public.recompute_decision(uuid) from authenticated, anon, public;
