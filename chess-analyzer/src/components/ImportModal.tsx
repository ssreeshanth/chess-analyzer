import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Loader2, Search, Sparkles, Upload, X } from 'lucide-react';
import {
  fetchChessComGames,
  fetchLichessGames,
  SAMPLE_GAMES,
  type ImportedGame,
} from '../api/gameImport';

export interface ImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLoadPgn: (pgn: string, title?: string) => void;
}

type ImportTab = 'pgn' | 'chesscom' | 'lichess' | 'sample';

const TABS: { id: ImportTab; label: string }[] = [
  { id: 'pgn', label: 'Paste PGN' },
  { id: 'chesscom', label: 'Chess.com' },
  { id: 'lichess', label: 'Lichess' },
  { id: 'sample', label: 'Sample Games' },
];

/**
 * Modal dialog for loading games via PGN paste, Chess.com API,
 * Lichess API, or built-in classic sample games.
 */
export function ImportModal({ isOpen, onClose, onLoadPgn }: ImportModalProps) {
  const [activeTab, setActiveTab] = useState<ImportTab>('pgn');
  const [pgnText, setPgnText] = useState('');
  const [pgnError, setPgnError] = useState<string | null>(null);

  const [username, setUsername] = useState('');
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [fetchedGames, setFetchedGames] = useState<ImportedGame[]>([]);
  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);
  const requestIdRef = useRef(0);

  if (prevIsOpen !== isOpen) {
    setPrevIsOpen(isOpen);
    if (!isOpen) {
      setLoading(false);
      setPgnError(null);
      setFetchError(null);
    }
  }

  const handleClose = () => {
    requestIdRef.current += 1;
    setLoading(false);
    setPgnError(null);
    setFetchError(null);
    onClose();
  };

  useEffect(() => {
    if (!isOpen) {
      requestIdRef.current += 1;
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        requestIdRef.current += 1;
        setLoading(false);
        setPgnError(null);
        setFetchError(null);
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    return () => {
      requestIdRef.current += 1;
    };
  }, []);

  if (!isOpen) {
    return null;
  }

  const handleTabChange = (tab: ImportTab) => {
    requestIdRef.current += 1;
    setActiveTab(tab);
    setLoading(false);
    setPgnError(null);
    setFetchError(null);
    setFetchedGames([]);
  };

  const handleSubmitPgn = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = pgnText.trim();
    if (!trimmed) {
      setPgnError('Please paste a valid PGN before loading.');
      return;
    }
    setPgnError(null);
    onLoadPgn(trimmed);
    handleClose();
  };

  const handleFetchGames = async (event: FormEvent) => {
    event.preventDefault();
    const requestId = ++requestIdRef.current;
    const sourceTab = activeTab;
    setFetchError(null);
    setLoading(true);
    try {
      const games =
        sourceTab === 'chesscom'
          ? await fetchChessComGames(username)
          : await fetchLichessGames(username);
      if (requestIdRef.current !== requestId) {
        return;
      }
      setFetchedGames(games);
      if (games.length === 0) {
        setFetchError('No recent games with PGN found for this user.');
      }
    } catch (err) {
      if (requestIdRef.current !== requestId) {
        return;
      }
      const message = err instanceof Error ? err.message : 'Failed to fetch games.';
      setFetchError(message);
      setFetchedGames([]);
    } finally {
      if (requestIdRef.current === requestId) {
        setLoading(false);
      }
    }
  };

  const handleSelectGame = (game: ImportedGame) => {
    onLoadPgn(game.pgn, `${game.white} vs ${game.black}`);
    handleClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          handleClose();
        }
      }}
    >
      <div className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-[#312e2b] bg-[#262421] text-[#f0ece6] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#312e2b] px-4 py-3">
          <h2 id="import-modal-title" className="text-base font-semibold">
            Load Chess Game
          </h2>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close"
            className="rounded p-1 text-[#bab5ad] transition-colors hover:bg-[#312e2b] hover:text-[#f0ece6]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div
          role="tablist"
          aria-label="Import source"
          className="grid grid-cols-4 border-b border-[#312e2b] bg-[#1f1e1c]"
        >
          {TABS.map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => handleTabChange(tab.id)}
                className={`border-b-2 px-3 py-2.5 text-xs font-semibold transition-colors ${
                  selected
                    ? 'border-[#81b64c] bg-[#262421] text-[#f0ece6]'
                    : 'border-transparent text-[#bab5ad] hover:bg-[#262421]/60 hover:text-[#f0ece6]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4">
          {activeTab === 'pgn' && (
            <form onSubmit={handleSubmitPgn} className="flex flex-col gap-3">
              <label htmlFor="pgn-textarea" className="text-xs font-medium text-[#bab5ad]">
                Paste PGN
              </label>
              <textarea
                id="pgn-textarea"
                aria-label="PGN"
                rows={8}
                maxLength={250000}
                value={pgnText}
                onChange={(e) => {
                  setPgnText(e.target.value);
                  if (pgnError) setPgnError(null);
                }}
                placeholder="[Event &quot;...&quot;]&#10;1. e4 e5 2. Nf3 Nc6 ..."
                className="w-full rounded-lg border border-[#312e2b] bg-[#1f1e1c] p-3 font-mono text-xs text-[#f0ece6] placeholder-[#6d6861] focus:border-[#81b64c] focus:outline-none"
              />
              {pgnError ? (
                <p role="alert" className="text-xs text-[#ff7769]">
                  {pgnError}
                </p>
              ) : null}
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#81b64c] px-4 py-2 text-xs font-semibold text-[#1f1e1c] transition-colors hover:bg-[#95c95f]"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  Load PGN
                </button>
              </div>
            </form>
          )}

          {(activeTab === 'chesscom' || activeTab === 'lichess') && (
            <div className="flex flex-col gap-3">
              <form onSubmit={handleFetchGames} className="flex gap-2">
                <input
                  type="text"
                  aria-label="Username"
                  maxLength={64}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={
                    activeTab === 'chesscom'
                      ? 'Chess.com username (e.g. hikaru)'
                      : 'Lichess username (e.g. DrNykterstein)'
                  }
                  className="flex-1 rounded-lg border border-[#312e2b] bg-[#1f1e1c] px-3 py-2 text-xs text-[#f0ece6] placeholder-[#6d6861] focus:border-[#81b64c] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#81b64c] px-3.5 py-2 text-xs font-semibold text-[#1f1e1c] transition-colors hover:bg-[#95c95f] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {loading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Search className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Fetch Games
                </button>
              </form>

              {fetchError ? (
                <p role="alert" className="rounded-md bg-[#ca3431]/15 px-3 py-2 text-xs text-[#ff7769]">
                  {fetchError}
                </p>
              ) : null}

              {fetchedGames.length > 0 && (
                <div className="flex max-h-72 flex-col gap-1.5 overflow-y-auto pr-1">
                  {fetchedGames.map((game) => (
                    <button
                      key={game.id}
                      type="button"
                      onClick={() => handleSelectGame(game)}
                      className="flex flex-col gap-1 rounded-lg border border-[#312e2b] bg-[#1f1e1c] p-2.5 text-left transition-colors hover:border-[#81b64c]/60 hover:bg-[#312e2b]"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                        <span className="truncate">
                          {game.white}
                          {game.whiteElo ? ` (${game.whiteElo})` : ''} vs {game.black}
                          {game.blackElo ? ` (${game.blackElo})` : ''}
                        </span>
                        <span className="shrink-0 rounded bg-[#262421] px-1.5 py-0.5 font-mono text-[11px]">
                          {game.result}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[#bab5ad]">
                        <span>{game.timeControl}</span>
                        {game.date ? <span>{game.date}</span> : null}
                        {game.opening ? (
                          <span className="truncate text-[#d6d2cb]">{game.opening}</span>
                        ) : null}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'sample' && (
            <div className="flex flex-col gap-2">
              {SAMPLE_GAMES.map((game) => (
                <button
                  key={game.id}
                  type="button"
                  onClick={() => handleSelectGame(game)}
                  className="flex flex-col gap-1 rounded-lg border border-[#312e2b] bg-[#1f1e1c] p-3 text-left transition-colors hover:border-[#81b64c]/60 hover:bg-[#312e2b]"
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#f0ece6]">
                    <span className="flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-[#f7c631]" aria-hidden="true" />
                      {game.white} vs {game.black}
                    </span>
                    <span className="rounded bg-[#262421] px-1.5 py-0.5 font-mono text-[11px]">
                      {game.result}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[#bab5ad]">
                    <span>{game.opening}</span>
                    <span>{game.timeControl}</span>
                    <span>{game.date}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
