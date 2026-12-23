/**
 * Canonical ECO opening book keyed by space-separated SAN move sequences.
 * All intermediate prefixes of every included line are present so each ply
 * along a theoretical line stays classified as a book move until deviation.
 */
export const OPENING_BOOK: Record<string, string> = {
  // Open Games (1.e4 e5)
  e4: "King's Pawn Opening",
  'e4 e5': 'Open Game',
  'e4 e5 Nf3': "King's Knight Opening",
  'e4 e5 Nf3 Nc6': "King's Knight Opening: Normal Variation",
  'e4 e5 Nf3 Nc6 Bb5': 'Ruy Lopez',
  'e4 e5 Nf3 Nc6 Bb5 a6': 'Ruy Lopez: Morphy Defense',
  'e4 e5 Nf3 Nc6 Bb5 a6 Ba4': 'Ruy Lopez: Morphy Defense, Columbus Variation',
  'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6': 'Ruy Lopez: Morphy Defense, Closed',
  'e4 e5 Nf3 Nc6 Bb5 Nf6': 'Ruy Lopez: Berlin Defense',
  'e4 e5 Nf3 Nc6 Bc4': 'Italian Game',
  'e4 e5 Nf3 Nc6 Bc4 Bc5': 'Italian Game: Giuoco Piano',
  'e4 e5 Nf3 Nc6 Bc4 Nf6': 'Italian Game: Two Knights Defense',
  'e4 e5 Nf3 Nc6 d4': 'Scotch Game',
  'e4 e5 Nf3 Nc6 d4 exd4': 'Scotch Game: Main Line',
  'e4 e5 Nf3 Nc6 d4 exd4 Nxd4': 'Scotch Game: Classical Variation',
  'e4 e5 Nf3 Nc6 Nc3': 'Three Knights Opening',
  'e4 e5 Nf3 Nc6 Nc3 Nf6': 'Four Knights Game',
  'e4 e5 Nf3 Nf6': "Petrov's Defense",
  'e4 e5 Nf3 d6': 'Philidor Defense',
  'e4 e5 f4': "King's Gambit",
  'e4 e5 f4 exf4': "King's Gambit Accepted",
  'e4 e5 Nc3': 'Vienna Game',
  'e4 e5 Nc3 Nf6': 'Vienna Game: Falkbeer Variation',
  'e4 e5 Bc4': "Bishop's Opening",

  // Semi-Open Games (1.e4 without 1...e5)
  'e4 c5': 'Sicilian Defense',
  'e4 c5 Nf3': 'Sicilian Defense: Open',
  'e4 c5 Nf3 d6': 'Sicilian Defense: Open, 2...d6',
  'e4 c5 Nf3 d6 d4': 'Sicilian Defense: Open, Main Line',
  'e4 c5 Nf3 d6 d4 cxd4': 'Sicilian Defense: Open, Exchange',
  'e4 c5 Nf3 d6 d4 cxd4 Nxd4': 'Sicilian Defense: Open, Recapture',
  'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6': 'Sicilian Defense: Open, 5...Nf6',
  'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3': 'Sicilian Defense: Open, 6.Nc3',
  'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6': 'Sicilian Defense: Najdorf Variation',
  'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6': 'Sicilian Defense: Dragon Variation',
  'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 Nc6': 'Sicilian Defense: Classical Variation',
  'e4 c5 Nf3 Nc6': 'Sicilian Defense: Old Sicilian',
  'e4 c5 Nf3 e6': 'Sicilian Defense: French Variation',
  'e4 c5 c3': 'Sicilian Defense: Alapin Variation',
  'e4 c5 Nc3': 'Sicilian Defense: Closed',
  'e4 e6': 'French Defense',
  'e4 e6 d4': 'French Defense: Normal Variation',
  'e4 e6 d4 d5': 'French Defense: Main Line',
  'e4 e6 d4 d5 Nc3': 'French Defense: Paulsen / Classical',
  'e4 e6 d4 d5 Nc3 Bb4': 'French Defense: Winawer Variation',
  'e4 e6 d4 d5 Nd2': 'French Defense: Tarrasch Variation',
  'e4 e6 d4 d5 e5': 'French Defense: Advance Variation',
  'e4 e6 d4 d5 exd5': 'French Defense: Exchange Variation',
  'e4 c6': 'Caro-Kann Defense',
  'e4 c6 d4': 'Caro-Kann Defense: Main Line',
  'e4 c6 d4 d5': 'Caro-Kann Defense: 2...d5',
  'e4 c6 d4 d5 Nc3': 'Caro-Kann Defense: Classical Variation',
  'e4 c6 d4 d5 e5': 'Caro-Kann Defense: Advance Variation',
  'e4 c6 d4 d5 exd5': 'Caro-Kann Defense: Exchange Variation',
  'e4 d6': 'Pirc Defense',
  'e4 d6 d4': 'Pirc Defense: 2.d4',
  'e4 d6 d4 Nf6': 'Pirc Defense: 2...Nf6',
  'e4 d6 d4 Nf6 Nc3': 'Pirc Defense: 3.Nc3',
  'e4 d6 d4 Nf6 Nc3 g6': 'Pirc Defense: Main Line',
  'e4 g6': 'Modern Defense',
  'e4 d5': 'Scandinavian Defense',
  'e4 d5 exd5': 'Scandinavian Defense: Main Line',
  'e4 d5 exd5 Qxd5': 'Scandinavian Defense: Mieses-Kotroc Variation',
  'e4 d5 exd5 Nf6': 'Scandinavian Defense: Modern Variation',
  'e4 Nf6': "Alekhine's Defense",

  // Closed Games (1.d4 d5)
  d4: "Queen's Pawn Opening",
  'd4 d5': 'Closed Game',
  'd4 d5 c4': "Queen's Gambit",
  'd4 d5 c4 e6': "Queen's Gambit Declined",
  'd4 d5 c4 e6 Nc3': "Queen's Gambit Declined: Normal",
  'd4 d5 c4 e6 Nc3 Nf6': "Queen's Gambit Declined: Orthodox Defense",
  'd4 d5 c4 dxc4': "Queen's Gambit Accepted",
  'd4 d5 c4 c6': 'Slav Defense',
  'd4 d5 c4 c6 Nf3': 'Slav Defense: Main Line',
  'd4 d5 c4 c6 Nf3 Nf6': 'Slav Defense: Three Knights Variation',
  'd4 d5 c4 c6 Nf3 Nf6 Nc3': 'Slav Defense: Modern Line',
  'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6': 'Semi-Slav Defense',
  'd4 d5 Nf3': "Queen's Pawn: Zukertort Variation",
  'd4 d5 Nf3 Nf6': "Queen's Pawn: Symmetrical",
  'd4 d5 Nf3 Nf6 Bf4': 'London System',
  'd4 d5 Bf4': 'London System: Accelerated',

  // Indian Defenses (1.d4 Nf6 / 1.d4 f5)
  'd4 Nf6': 'Indian Defense',
  'd4 Nf6 c4': 'Indian Defense: 2.c4',
  'd4 Nf6 c4 g6': "King's Indian / Grunfeld Setup",
  'd4 Nf6 c4 g6 Nc3': "King's Indian / Grunfeld",
  'd4 Nf6 c4 g6 Nc3 Bg7': "King's Indian Defense",
  'd4 Nf6 c4 g6 Nc3 Bg7 e4': "King's Indian Defense: Classical",
  'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6': "King's Indian Defense: Main Line",
  'd4 Nf6 c4 g6 Nc3 d5': 'Grunfeld Defense',
  'd4 Nf6 c4 e6': 'Indian Defense: East Indian',
  'd4 Nf6 c4 e6 Nc3': 'Nimzo-Indian / QGD Setup',
  'd4 Nf6 c4 e6 Nc3 Bb4': 'Nimzo-Indian Defense',
  'd4 Nf6 c4 e6 Nf3': "Queen's Indian / Bogo-Indian Setup",
  'd4 Nf6 c4 e6 Nf3 b6': "Queen's Indian Defense",
  'd4 Nf6 c4 e6 Nf3 Bb4+': 'Bogo-Indian Defense',
  'd4 Nf6 c4 e6 g3': 'Catalan Opening',
  'd4 Nf6 c4 e6 g3 d5': 'Catalan Opening: Closed',
  'd4 Nf6 c4 c5': 'Benoni Defense',
  'd4 Nf6 c4 c5 d5': 'Modern Benoni',
  'd4 Nf6 Nf3': 'Indian Defense: Knights Variation',
  'd4 Nf6 Bf4': 'London System: Indian',
  'd4 f5': 'Dutch Defense',

  // Flank Openings
  c4: 'English Opening',
  'c4 e5': 'English Opening: Reversed Sicilian',
  'c4 c5': 'English Opening: Symmetrical Variation',
  'c4 Nf6': 'English Opening: Anglo-Indian Defense',
  Nf3: 'Reti Opening',
  'Nf3 d5': 'Reti Opening: 1...d5',
  'Nf3 d5 c4': 'Reti Opening: Reti Gambit',
  'Nf3 Nf6': 'Reti Opening: Symmetrical',
  f4: "Bird's Opening",
  b3: 'Nimzo-Larsen Attack',
  g3: "King's Fianchetto Opening",
};

export interface OpeningMatch {
  isBook: boolean;
  name?: string;
}

/**
 * Checks whether the given SAN move sequence from move 1 matches an entry in the opening book.
 */
export function matchOpening(sanMoves: string[]): OpeningMatch {
  if (sanMoves.length === 0) {
    return { isBook: false };
  }

  const key = sanMoves.join(' ');
  const name = OPENING_BOOK[key];

  if (name === undefined) {
    return { isBook: false };
  }

  return { isBook: true, name };
}
