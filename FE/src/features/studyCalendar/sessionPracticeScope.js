export const isCurrentSessionPractice = (set, session) =>
  !session?.sessionScopeHash ||
  set?.sessionScopeHash === session.sessionScopeHash;
