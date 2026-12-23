import { Chess } from 'chess.js';
import type { EngineLine, MoveClassification, PlyAnalysis } from '../types/chess';

const CLASSIFICATION_NAG: Partial<Record<MoveClassification, string>> = {
  brilliant: '$3',
  great: '$1',
  tricky: '$5',
  inaccuracy: '$6',
  mistake: '$2',
  blunder: '$4',
};

function formatEvalComment(evalAfter: EngineLine[]): string | null {
  const line = evalAfter.find((entry) => entry.pvIndex === 1) ?? evalAfter[0];
  if (!line) {
    return null;
  }
  if (line.mateIn !== null) {
    return `{[%eval #${line.mateIn}]}`;
  }
  if (line.scoreCp !== null) {
    const pawns = line.scoreCp / 100;
    const sign = pawns >= 0 ? '+' : '';
    return `{[%eval ${sign}${pawns.toFixed(2)}]}`;
  }
  return null;
}

function escapeHeaderValue(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('"', '\\"');
}

function extractHeaders(rawPgn: string): Record<string, string> {
  const trimmed = rawPgn.trim();
  if (!trimmed) {
    return {};
  }
  const chess = new Chess();
  try {
    chess.loadPgn(trimmed);
    return chess.getHeaders();
  } catch {
    return {};
  }
}

/**
 * Builds an annotated PGN string combining headers from `rawPgn` with move
 * classifications (NAGs) and `{[%eval ...]}` comments from `plies`.
 */
export function buildAnnotatedPgn(rawPgn: string, plies: PlyAnalysis[]): string {
  const headers = extractHeaders(rawPgn);
  const headerLines = Object.entries(headers).map(
    ([key, value]) => `[${key} "${escapeHeaderValue(value)}"]`,
  );

  const tokens: string[] = [];
  for (let i = 0; i < plies.length; i++) {
    const ply = plies[i];
    if (ply.color === 'w') {
      tokens.push(`${ply.moveNumber}. ${ply.moveSan}`);
    } else if (i === 0 || tokens.length > 0) {
      // Include black move-number ellipsis so PGN parsers handle preceding comments cleanly.
      tokens.push(`${ply.moveNumber}... ${ply.moveSan}`);
    }

    const nag = CLASSIFICATION_NAG[ply.classification];
    if (nag) {
      tokens.push(nag);
    }

    const evalComment = formatEvalComment(ply.evalAfter);
    if (evalComment) {
      tokens.push(evalComment);
    }
  }

  const result = headers.Result?.trim() || '*';
  tokens.push(result);

  const movetext = tokens.join(' ');
  if (headerLines.length === 0) {
    return movetext;
  }
  return `${headerLines.join('\n')}\n\n${movetext}`;
}
