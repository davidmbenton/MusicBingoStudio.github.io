import type { GameSession, Track } from '../types/bingo';
import { createDefaultSettings, makeTrackId } from './bingoEngine';

const SAMPLE_TRACK_TUPLES: [string, string][] = [
  // 1960s (16 tracks)
  ['Respect', 'Aretha Franklin'],
  ['Sweet Caroline', 'Neil Diamond'],
  ['Build Me Up Buttercup', 'The Foundations'],
  ["Ain't No Mountain High Enough", 'Marvin Gaye, Tammi Terrell'],
  ['My Girl', 'The Temptations'],
  ['Hey Jude', 'The Beatles'],
  ['I Want You Back', 'The Jackson 5'],
  ['Brown Eyed Girl', 'Van Morrison'],
  ['Stand by Me', 'Ben E. King'],
  ["(I Can't Get No) Satisfaction", 'The Rolling Stones'],
  ['Good Vibrations', 'The Beach Boys'],
  ["I'm a Believer", 'The Monkees'],
  ['Fortunate Son', 'Creedence Clearwater Revival'],
  ['Dancing in the Street', 'Martha & The Vandellas'],
  ["You Can't Hurry Love", 'The Supremes'],
  ['Ring of Fire', 'Johnny Cash'],

  // 1970s (17 tracks)
  ['Dancing Queen', 'ABBA'],
  ['September', 'Earth, Wind & Fire'],
  ['Dreams', 'Fleetwood Mac'],
  ['Bohemian Rhapsody', 'Queen'],
  ['Superstition', 'Stevie Wonder'],
  ["Stayin' Alive", 'Bee Gees'],
  ['Jolene', 'Dolly Parton'],
  ["Don't Stop Me Now", 'Queen'],
  ['Lean on Me', 'Bill Withers'],
  ['Hotel California', 'Eagles'],
  ['Mr. Blue Sky', 'Electric Light Orchestra'],
  ['Tiny Dancer', 'Elton John'],
  ['I Will Survive', 'Gloria Gaynor'],
  ['Y.M.C.A.', 'Village People'],
  ['Le Freak', 'CHIC'],
  ['Piano Man', 'Billy Joel'],
  ['More Than a Feeling', 'Boston'],

  // 1980s (17 tracks)
  ["Don't Stop Believin'", 'Journey'],
  ['I Wanna Dance with Somebody', 'Whitney Houston'],
  ['Take On Me', 'a-ha'],
  ['Billie Jean', 'Michael Jackson'],
  ['Africa', 'TOTO'],
  ["Livin' on a Prayer", 'Bon Jovi'],
  ['Walking on Sunshine', 'Katrina & The Waves'],
  ['Girls Just Want to Have Fun', 'Cyndi Lauper'],
  ["Sweet Child O' Mine", "Guns N' Roses"],
  ['Purple Rain', 'Prince'],
  ['Every Breath You Take', 'The Police'],
  ['Wake Me Up Before You Go-Go', 'Wham!'],
  ['Come On Eileen', 'Dexys Midnight Runners'],
  ['Jump', 'Van Halen'],
  ['Eye of the Tiger', 'Survivor'],
  ['Everybody Wants to Rule the World', 'Tears for Fears'],
  ['Total Eclipse of the Heart', 'Bonnie Tyler'],
];

export function createStarterTracks(): Track[] {
  return SAMPLE_TRACK_TUPLES.map(([title, artist], i) => ({
    id: `sample_${String(i + 1).padStart(2, '0')}`,
    title,
    artist,
  }));
}

export function createStarterSession(): GameSession {
  const now = new Date().toISOString();
  const tracks = createStarterTracks();

  return {
    id: makeTrackId('ses'),
    name: 'N86 Music Bingo',
    description: "Starter sample deck (50 60's, 70's & 80's classics) — edit, copy, delete, or import your own Spotify playlist.",
    sourceLabel: 'Sample Deck',
    deckSeed: 'SPIN-74K2',
    callOrderSeed: 'CALL-9M3Q',
    tracks,
    settings: {
      ...createDefaultSettings('N86 Music Bingo'),
      cardSubtitle: 'Listen closely, mark each song, and shout Bingo!',
      cardCount: 50,
      layout: '2-up',
      orientation: 'portrait',
      theme: 'emerald',
    },
    calledTrackIds: [],
    winPattern: 'line',
    createdAt: now,
    updatedAt: now,
  };
}
