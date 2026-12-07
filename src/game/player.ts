// Who is playing. The room app opens the game with the player's number and name in the link:
//   ?player_id=1056697&player_name=jo

export type Player = { id: string; name: string };

export const PLAYER_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
export const PLAYER_NAME_MAX = 24;

/** Reads the room player from the link's query string; null when the link carries no valid player. */
export function playerFromSearch(search: string): Player | null {
  const params = new URLSearchParams(search);
  const id = (params.get("player_id") ?? "").trim();
  if (!PLAYER_ID_PATTERN.test(id)) return null;
  const name = (params.get("player_name") ?? "").trim().slice(0, PLAYER_NAME_MAX);
  return { id, name: name || `لاعب ${id.slice(0, 12)}` };
}
