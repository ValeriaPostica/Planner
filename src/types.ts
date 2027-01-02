export type NavPage = 'Today' | 'Nutrition' | 'Sport' | 'Maps' | 'Review' | 'Bookshelf' | 'Me';
export type BookStatus = 'To Read' | 'Reading' | 'Finished';

export interface ThemeSettings {
  mode: 'Dark' | 'Light' | 'Custom';
  bgColor: string;
  cardColor: string;
  cardBorder: string;
  textPrimary: string;
  textMuted: string;
  accentPrimary: string;
  accentSecondary: string;
  glassOpacity: number;
  blur: number;
  radius: number;
  font: string;
}

export interface Targets {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  sugar: number;
  water: number;
  sleep: number;
  screenTimeLimitMinutes: number;
  yearlyBooks: number;
  yearlyKm: number;
  weeklyRunningKm: number;
  weeklyWorkouts: number;
  countdownTitle: string;
  countdownDate: string;
}

export interface NutritionTotals {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  sugar: number;
  note: string;
}

export interface DayRecord {
  date: string;
  water: number;
  sleep: number;
  sleepLogged?: boolean;
  screenTimeMinutes: number;
  screenTimeLogged?: boolean;
  sleepQuality?: number;
  bedtime?: string;
  wakeTime?: string;
  mood: number;
  journal: string;
  cheatDay?: boolean;
  readingLog?: { bookId: string; bookTitle: string; pages: number };
  nutrition?: NutritionTotals;
}

export interface Habit {
  id: string;
  name: string;
  icon: string;
  color: string;
}

export interface Streak {
  id: string;
  name: string;
  days: number;
  best: number;
}

export interface Run {
  id: string;
  date: string;
  distance: number;
  minutes: number;
  type: string;
  notes: string;
}

export interface Workout {
  id: string;
  date: string;
  name: string;
  detail: string;
}

export interface Book {
  id: string;
  title: string;
  author: string;
  pages: number;
  pagesRead: number;
  status: BookStatus;
  rating: number;
  link?: string;
  coverUrl?: string;
}

export interface LifeArea {
  id: string;
  name: string;
  score: number;
  color: string;
}

export interface MindNode {
  id: string;
  label: string;
  x: number;
  y: number;
  color: string;
}

export interface PlannerData {
  version: 1;
  selectedDate: string;
  targets: Targets;
  theme: ThemeSettings;
  themePresets: Array<{ name: string; theme: ThemeSettings }>;
  days: Record<string, DayRecord>;
  habits: Habit[];
  habitChecks: Record<string, string[]>;
  streaks: Streak[];
  runs: Run[];
  workouts: Workout[];
  books: Book[];
  areas: LifeArea[];
  snapshots: Array<{ date: string; scores: Record<string, number> }>;
  nodes: MindNode[];
}
