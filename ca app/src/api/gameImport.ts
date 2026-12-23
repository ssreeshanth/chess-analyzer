export interface ImportedGame {
  id: string;
  source: 'chesscom' | 'lichess' | 'sample';
  white: string;
  black: string;
  whiteElo?: number;
  blackElo?: number;
  result: string;
  timeControl: string;
  date: string;
  opening?: string;
  pgn: string;
}

export const SAMPLE_GAMES: ImportedGame[] = [
  {
    id: 'sample-opera-game',
    source: 'sample',
    white: 'Paul Morphy',
    black: 'Duke Karl / Count Isouard',
    result: '1-0',
    timeControl: 'Classical',
    date: '1858-11-02',
    opening: 'Philidor Defense',
    pgn: `[Event "Paris Opera"]
[Site "Paris FRA"]
[Date "1858.11.02"]
[Round "?"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]
[ECO "C41"]
[Opening "Philidor Defense"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`,
  },
  {
    id: 'sample-immortal-game',
    source: 'sample',
    white: 'Adolf Anderssen',
    black: 'Lionel Kieseritzky',
    result: '1-0',
    timeControl: 'Casual',
    date: '1851-06-21',
    opening: "King's Gambit Accepted: Bishop's Gambit",
    pgn: `[Event "London (Casual)"]
[Site "London ENG"]
[Date "1851.06.21"]
[Round "?"]
[White "Adolf Anderssen"]
[Black "Lionel Kieseritzky"]
[Result "1-0"]
[ECO "C33"]
[Opening "King's Gambit Accepted: Bishop's Gambit"]

1. e4 e5 2. f4 exf4 3. Bc4 Qh4+ 4. Kf1 b5 5. Bxb5 Nf6 6. Nf3 Qh6 7. d3 Nh5 8. Nh4 Qg5 9. Nf5 c6 10. g4 Nf6 11. Rg1 cxb5 12. h4 Qg6 13. h5 Qg5 14. Qf3 Ng8 15. Bxf4 Qf6 16. Nc3 Bc5 17. Nd5 Qxb2 18. Bd6 Bxg1 19. e5 Qxa1+ 20. Ke2 Na6 21. Nxg7+ Kd8 22. Qf6+ Nxf6 23. Be7# 1-0`,
  },
];

interface ChessComPlayer {
  username?: string;
  rating?: number;
  result?: string;
}

interface ChessComGame {
  uuid?: string;
  url?: string;
  pgn?: string;
  end_time?: number;
  time_class?: string;
  time_control?: string;
  eco?: string;
  white?: ChessComPlayer;
  black?: ChessComPlayer;
}

interface ChessComArchivesResponse {
  archives?: string[];
}

interface ChessComGamesResponse {
  games?: ChessComGame[];
}

interface LichessPlayer {
  user?: {
    name?: string;
    id?: string;
  };
  rating?: number;
  aiLevel?: number;
}

interface LichessGame {
  id?: string;
  speed?: string;
  createdAt?: number;
  lastMoveAt?: number;
  status?: string;
  winner?: 'white' | 'black';
  clock?: {
    initial?: number;
    increment?: number;
  };
  opening?: {
    eco?: string;
    name?: string;
  };
  players?: {
    white?: LichessPlayer;
    black?: LichessPlayer;
  };
  pgn?: string;
}

const CHESS_COM_DRAW_RESULTS = new Set([
  'agreed',
  'repetition',
  'stalemate',
  'insufficient',
  '50move',
  'timevsinsufficient',
]);

const LICHESS_DRAW_STATUSES = new Set([
  'draw',
  'stalemate',
  'insufficientMaterial',
  'repetition',
  'fiftyMoves',
]);

function extractPgnHeader(pgn: string, tag: string): string | undefined {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = pgn.match(new RegExp(`\\[${escaped}\\s+"([^"]+)"\\]`));
  return match?.[1];
}

function formatIsoDate(ms: number | undefined): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) {
    return '';
  }
  return new Date(ms).toISOString().slice(0, 10);
}

function extractPgnDate(pgn: string): string {
  const raw = extractPgnHeader(pgn, 'UTCDate') ?? extractPgnHeader(pgn, 'Date') ?? '';
  return raw.replace(/\./g, '-');
}

function resolveChessComResult(game: ChessComGame, pgn: string): string {
  if (game.white?.result === 'win') return '1-0';
  if (game.black?.result === 'win') return '0-1';
  if (
    (game.white?.result && CHESS_COM_DRAW_RESULTS.has(game.white.result)) ||
    (game.black?.result && CHESS_COM_DRAW_RESULTS.has(game.black.result))
  ) {
    return '1/2-1/2';
  }
  return extractPgnHeader(pgn, 'Result') ?? '*';
}

function extractChessComOpening(game: ChessComGame, pgn: string): string | undefined {
  const fromPgn = extractPgnHeader(pgn, 'Opening');
  if (fromPgn) return fromPgn;

  if (game.eco) {
    const slug = game.eco.split('/').filter(Boolean).pop();
    if (slug) {
      return decodeURIComponent(slug).replace(/-/g, ' ');
    }
  }
  return undefined;
}

function formatChessComTimeControl(timeClass?: string, timeControl?: string): string {
  if (timeClass && timeControl) {
    return `${timeClass} (${timeControl})`;
  }
  return timeClass || timeControl || 'Unknown';
}

function resolveLichessResult(game: LichessGame, pgn: string): string {
  if (game.winner === 'white') return '1-0';
  if (game.winner === 'black') return '0-1';
  if (game.status && LICHESS_DRAW_STATUSES.has(game.status)) {
    return '1/2-1/2';
  }
  return extractPgnHeader(pgn, 'Result') ?? '*';
}

function formatLichessPlayerName(player: LichessPlayer | undefined, fallback: string): string {
  if (player?.user?.name) return player.user.name;
  if (player?.user?.id) return player.user.id;
  if (typeof player?.aiLevel === 'number') return `Stockfish Lvl ${player.aiLevel}`;
  return fallback;
}

function formatLichessTimeControl(
  speed?: string,
  clock?: { initial?: number; increment?: number },
): string {
  if (typeof clock?.initial === 'number' && typeof clock?.increment === 'number') {
    const mins = Math.round(clock.initial / 60);
    const clockStr = `${mins}+${clock.increment}`;
    return speed ? `${speed} (${clockStr})` : clockStr;
  }
  return speed || 'Correspondence';
}

const MAX_USERNAME_LENGTH = 64;
const MAX_LICHESS_RESPONSE_CHARS = 5_000_000;

function validateUsername(username: string, provider: string): string {
  const trimmed = username.trim();
  if (!trimmed) {
    throw new Error(`Please enter a ${provider} username.`);
  }
  if (trimmed.length > MAX_USERNAME_LENGTH) {
    throw new Error(`${provider} username is too long (maximum ${MAX_USERNAME_LENGTH} characters).`);
  }
  return trimmed;
}

function assertTrustedChessComArchiveUrl(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string') {
    throw new Error('Untrusted or invalid archive URL returned by Chess.com.');
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Untrusted or invalid archive URL returned by Chess.com.');
  }
  if (
    parsed.protocol !== 'https:' ||
    parsed.hostname !== 'api.chess.com' ||
    !parsed.pathname.startsWith('/pub/player/')
  ) {
    throw new Error('Untrusted or invalid archive URL returned by Chess.com.');
  }
  return parsed.toString();
}

export async function fetchChessComGames(
  username: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ImportedGame[]> {
  const trimmed = validateUsername(username, 'Chess.com');

  const normalized = trimmed.toLowerCase();
  const archivesUrl = `https://api.chess.com/pub/player/${encodeURIComponent(normalized)}/games/archives`;
  const archivesRes = await fetchImpl(archivesUrl);

  if (!archivesRes.ok) {
    if (archivesRes.status === 404) {
      throw new Error(`Chess.com user "${trimmed}" was not found (HTTP 404).`);
    }
    throw new Error(`Failed to fetch Chess.com archives (HTTP ${archivesRes.status}).`);
  }

  const archivesData = (await archivesRes.json()) as ChessComArchivesResponse;
  const archives = archivesData.archives;

  if (!Array.isArray(archives) || archives.length === 0) {
    throw new Error(`No Chess.com game archives found for "${trimmed}".`);
  }

  const latestArchiveUrl = assertTrustedChessComArchiveUrl(archives[archives.length - 1]);
  const gamesRes = await fetchImpl(latestArchiveUrl);

  if (!gamesRes.ok) {
    throw new Error(`Failed to fetch Chess.com games (HTTP ${gamesRes.status}).`);
  }

  const gamesData = (await gamesRes.json()) as ChessComGamesResponse;
  const rawGames = Array.isArray(gamesData.games) ? gamesData.games : [];

  const withPgn = rawGames
    .filter((g): g is ChessComGame & { pgn: string } => typeof g.pgn === 'string' && g.pgn.trim().length > 0)
    .reverse()
    .sort((a, b) => (b.end_time ?? 0) - (a.end_time ?? 0))
    .slice(0, 20);

  return withPgn.map((game, index) => {
    const pgn = game.pgn;
    const dateFromEndTime =
      typeof game.end_time === 'number' ? formatIsoDate(game.end_time * 1000) : '';

    return {
      id: game.uuid || game.url || `chesscom-${index}`,
      source: 'chesscom',
      white: game.white?.username || extractPgnHeader(pgn, 'White') || 'White',
      black: game.black?.username || extractPgnHeader(pgn, 'Black') || 'Black',
      whiteElo: typeof game.white?.rating === 'number' ? game.white.rating : undefined,
      blackElo: typeof game.black?.rating === 'number' ? game.black.rating : undefined,
      result: resolveChessComResult(game, pgn),
      timeControl: formatChessComTimeControl(game.time_class, game.time_control),
      date: dateFromEndTime || extractPgnDate(pgn),
      opening: extractChessComOpening(game, pgn),
      pgn,
    };
  });
}

export async function fetchLichessGames(
  username: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ImportedGame[]> {
  const trimmed = validateUsername(username, 'Lichess');

  const url = `https://lichess.org/api/games/user/${encodeURIComponent(trimmed)}?max=20&pgnInJson=true&opening=true`;
  const res = await fetchImpl(url, {
    headers: { Accept: 'application/x-ndjson' },
  });

  if (!res.ok) {
    if (res.status === 404) {
      throw new Error(`Lichess user "${trimmed}" was not found (HTTP 404).`);
    }
    throw new Error(`Failed to fetch Lichess games (HTTP ${res.status}).`);
  }

  const text = await res.text();
  if (text.length > MAX_LICHESS_RESPONSE_CHARS) {
    throw new Error('Lichess response payload is too large to parse safely.');
  }
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const parsedGames = lines
    .map((line) => {
      try {
        return JSON.parse(line) as LichessGame;
      } catch {
        throw new Error('Received invalid JSON response from Lichess API.');
      }
    })
    .filter((g): g is LichessGame & { pgn: string } => typeof g.pgn === 'string' && g.pgn.trim().length > 0)
    .slice(0, 20);

  return parsedGames.map((game, index) => {
    const pgn = game.pgn;
    const timestamp = game.createdAt ?? game.lastMoveAt;

    return {
      id: game.id || `lichess-${index}`,
      source: 'lichess',
      white: formatLichessPlayerName(game.players?.white, 'White'),
      black: formatLichessPlayerName(game.players?.black, 'Black'),
      whiteElo: typeof game.players?.white?.rating === 'number' ? game.players.white.rating : undefined,
      blackElo: typeof game.players?.black?.rating === 'number' ? game.players.black.rating : undefined,
      result: resolveLichessResult(game, pgn),
      timeControl: formatLichessTimeControl(game.speed, game.clock),
      date: formatIsoDate(timestamp) || extractPgnDate(pgn),
      opening: game.opening?.name || extractPgnHeader(pgn, 'Opening'),
      pgn,
    };
  });
}
