import { Chess } from 'chess.js';
import { describe, expect, it, vi } from 'vitest';
import {
  SAMPLE_GAMES,
  fetchChessComGames,
  fetchLichessGames,
} from './gameImport';

describe('SAMPLE_GAMES', () => {
  it('contains Paul Morphy Opera Game and Anderssen Immortal Game with valid PGNs', () => {
    expect(SAMPLE_GAMES).toHaveLength(2);

    for (const game of SAMPLE_GAMES) {
      expect(game.source).toBe('sample');
      expect(game.id).toBeTruthy();
      expect(game.white).toBeTruthy();
      expect(game.black).toBeTruthy();
      expect(game.result).toBe('1-0');
      expect(game.pgn).toBeTruthy();

      const chess = new Chess();
      expect(() => chess.loadPgn(game.pgn)).not.toThrow();
      expect(chess.isCheckmate()).toBe(true);
    }

    const opera = SAMPLE_GAMES[0];
    expect(opera.white).toContain('Morphy');
    const operaChess = new Chess();
    operaChess.loadPgn(opera.pgn);
    const operaHistory = operaChess.history();
    expect(operaHistory).toHaveLength(33);
    expect(operaHistory[operaHistory.length - 1]).toBe('Rd8#');

    const immortal = SAMPLE_GAMES[1];
    expect(immortal.white).toContain('Anderssen');
    const immortalChess = new Chess();
    immortalChess.loadPgn(immortal.pgn);
    const immortalHistory = immortalChess.history();
    expect(immortalHistory).toHaveLength(45);
    expect(immortalHistory[immortalHistory.length - 1]).toBe('Be7#');
  });
});

describe('fetchChessComGames', () => {
  it('throws a clear error on empty or whitespace username without fetching', async () => {
    const mockFetch = vi.fn();
    await expect(
      fetchChessComGames('   ', mockFetch as unknown as typeof fetch),
    ).rejects.toThrow(/username/i);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('fetches archives, reads the latest archive, filters out games without PGN, returns top 20 newest-first', async () => {
    const games = Array.from({ length: 24 }, (_, idx) => {
      const i = idx + 1;
      // Include 2 games without PGN so we verify filtering before slicing
      if (i === 5 || i === 10) {
        return {
          url: `https://www.chess.com/game/live/${i}`,
          end_time: 1700000000 + i * 100,
          time_class: 'blitz',
          time_control: '180',
          white: { username: 'Hikaru', rating: 3200, result: 'win' },
          black: { username: `Opponent${i}`, rating: 2900, result: 'resigned' },
        };
      }
      return {
        uuid: `uuid-${i}`,
        url: `https://www.chess.com/game/live/${i}`,
        end_time: 1700000000 + i * 100,
        time_class: i % 2 === 0 ? 'rapid' : 'blitz',
        time_control: i % 2 === 0 ? '600' : '180+2',
        eco: 'https://www.chess.com/openings/Sicilian-Defense',
        white: {
          username: 'Hikaru',
          rating: 3250,
          result: i === 24 ? 'agreed' : 'win',
        },
        black: {
          username: `Opponent${i}`,
          rating: 2950,
          result: i === 24 ? 'agreed' : 'checkmated',
        },
        pgn: `[Event "Live Chess"]\n[White "Hikaru"]\n[Black "Opponent${i}"]\n[Result "${i === 24 ? '1/2-1/2' : '1-0'}"]\n\n1. e4 e5 2. Nf3 Nc6 ${i === 24 ? '1/2-1/2' : '1-0'}`,
      };
    });

    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          archives: [
            'https://api.chess.com/pub/player/hikaru/games/2024/01',
            'https://api.chess.com/pub/player/hikaru/games/2024/02',
          ],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ games }),
      });

    const result = await fetchChessComGames(
      '  Hikaru Nakamura  '.replace(' Nakamura', ''),
      mockFetch as unknown as typeof fetch,
    );

    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(mockFetch).toHaveBeenNthCalledWith(
      1,
      'https://api.chess.com/pub/player/hikaru/games/archives',
    );
    expect(mockFetch).toHaveBeenNthCalledWith(
      2,
      'https://api.chess.com/pub/player/hikaru/games/2024/02',
    );

    expect(result).toHaveLength(20);
    expect(result[0]).toEqual({
      id: 'uuid-24',
      source: 'chesscom',
      white: 'Hikaru',
      black: 'Opponent24',
      whiteElo: 3250,
      blackElo: 2950,
      result: '1/2-1/2',
      timeControl: 'rapid (600)',
      date: new Date((1700000000 + 2400) * 1000).toISOString().slice(0, 10),
      opening: 'Sicilian Defense',
      pgn: expect.stringContaining('1. e4 e5 2. Nf3 Nc6'),
    });
    expect(result[1].result).toBe('1-0');
    expect(result[19].id).toBe('uuid-3');
  });

  it('encodes special characters in Chess.com username', async () => {
    const mockFetch = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 404,
      json: async () => ({}),
    });

    await expect(
      fetchChessComGames('user name', mockFetch as unknown as typeof fetch),
    ).rejects.toThrow(/404|not found/i);

    expect(mockFetch).toHaveBeenCalledWith(
      'https://api.chess.com/pub/player/user%20name/games/archives',
    );
  });

  it('throws a clear error when archives list is empty', async () => {
    const mockFetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ archives: [] }),
    });

    await expect(
      fetchChessComGames('newplayer', mockFetch as unknown as typeof fetch),
    ).rejects.toThrow(/no.*archives/i);
  });
});

describe('fetchLichessGames', () => {
  it('throws a clear error on empty username without fetching', async () => {
    const mockFetch = vi.fn();
    await expect(
      fetchLichessGames('', mockFetch as unknown as typeof fetch),
    ).rejects.toThrow(/username/i);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('sends Accept: application/x-ndjson, ignores blank lines, and normalizes Lichess games', async () => {
    const line1 = JSON.stringify({
      id: 'abc123',
      speed: 'blitz',
      createdAt: 1700000000000,
      status: 'mate',
      winner: 'white',
      clock: { initial: 180, increment: 2 },
      opening: { eco: 'C50', name: 'Italian Game' },
      players: {
        white: { user: { name: 'DrNykterstein' }, rating: 3100 },
        black: { user: { name: 'Firouzja2003' }, rating: 3050 },
      },
      pgn: '[Event "Rated Blitz game"]\n[White "DrNykterstein"]\n[Black "Firouzja2003"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 1-0',
    });
    const line2 = JSON.stringify({
      id: 'def456',
      speed: 'rapid',
      createdAt: 1699900000000,
      status: 'draw',
      clock: { initial: 600, increment: 0 },
      players: {
        white: { user: { name: 'Opponent' }, rating: 2700 },
        black: { user: { name: 'DrNykterstein' }, rating: 3100 },
      },
      pgn: '[Event "Rated Rapid game"]\n[Result "1/2-1/2"]\n\n1. d4 d5 1/2-1/2',
    });
    const ndjson = `\n  ${line1}  \n\n${line2}\n   \n`;

    const mockFetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      text: async () => ndjson,
    });

    const result = await fetchLichessGames(
      ' DrNykterstein ',
      mockFetch as unknown as typeof fetch,
    );

    expect(mockFetch).toHaveBeenCalledWith(
      'https://lichess.org/api/games/user/DrNykterstein?max=20&pgnInJson=true&opening=true',
      { headers: { Accept: 'application/x-ndjson' } },
    );

    expect(result).toHaveLength(2);
    expect(result[0]).toEqual({
      id: 'abc123',
      source: 'lichess',
      white: 'DrNykterstein',
      black: 'Firouzja2003',
      whiteElo: 3100,
      blackElo: 3050,
      result: '1-0',
      timeControl: 'blitz (3+2)',
      date: new Date(1700000000000).toISOString().slice(0, 10),
      opening: 'Italian Game',
      pgn: expect.stringContaining('1. e4 e5 2. Nf3 Nc6 3. Bc4'),
    });
    expect(result[1]).toMatchObject({
      id: 'def456',
      source: 'lichess',
      white: 'Opponent',
      black: 'DrNykterstein',
      result: '1/2-1/2',
      timeControl: 'rapid (10+0)',
    });
  });

  it('throws a clear error on Lichess HTTP failure', async () => {
    const mockFetch = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 404,
      text: async () => 'Not found',
    });

    await expect(
      fetchLichessGames('missing_user', mockFetch as unknown as typeof fetch),
    ).rejects.toThrow(/404|not found/i);
  });

  it('rejects untrusted Chess.com archive URLs (origin/path check) and overly long usernames', async () => {
    const mockFetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        archives: ['https://evil.attacker.example/steal-data'],
      }),
    });

    await expect(
      fetchChessComGames('hikaru', mockFetch as unknown as typeof fetch),
    ).rejects.toThrow(/untrusted|invalid archive/i);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    const longUser = 'a'.repeat(65);
    await expect(
      fetchChessComGames(longUser, mockFetch as unknown as typeof fetch),
    ).rejects.toThrow(/username/i);
    await expect(
      fetchLichessGames(longUser, mockFetch as unknown as typeof fetch),
    ).rejects.toThrow(/username/i);
  });

  it('wraps malformed Lichess NDJSON payloads with a friendly error and rejects oversized responses', async () => {
    const badFetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      text: async () => 'not-json-at-all',
    });

    await expect(
      fetchLichessGames('hikaru', badFetch as unknown as typeof fetch),
    ).rejects.toThrow(/invalid.*response|lichess/i);

    const hugeFetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      text: async () => 'x'.repeat(6_000_000),
    });

    await expect(
      fetchLichessGames('hikaru', hugeFetch as unknown as typeof fetch),
    ).rejects.toThrow(/too large/i);
  });
});
