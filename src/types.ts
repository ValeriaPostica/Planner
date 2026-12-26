export type NavPage = 'Today' | 'Nutrition' | 'Sport' | 'Week' | 'Maps' | 'Review' | 'Me';
export type MealType = 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack';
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
  yearlyBooks: number;
  yearlyKm: number;
  weeklyRunningKm: number;
  weeklyWorkouts: number;
  countdownTitle: string;
  countdownDate: string;
}

export interface PlanItem {
  id: string;
  title: string;
  time: string;
  period: 'Morning' | 'Afternoon' | 'Evening';
  done: boolean;
  color: string;
  source: 'local' | 'google';
  googleId?: string;
  googleCalendarId?: string;
}

export interface TodoItem {
  id: string;
  title: string;
  done: boolean;
  date: string;
}

export interface Meal {
  id: string;
  name: string;
  type: MealType;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  sugar: number;
}

export interface DayRecord {
  date: string;
  water: number;
  sleep: number;
  mood: number;
  journal: string;
  plans: PlanItem[];
  meals: Meal[];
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
  currentPage: number;
  status: BookStatus;
  rating: number;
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

export interface PantryItem {
  id: string;
  name: string;
  checked: boolean;
  expiresOn?: string;
}

export interface PlannerData {
  version: 1;
  selectedDate: string;
  targets: Targets;
  theme: ThemeSettings;
  themePresets: Array<{ name: string; theme: ThemeSettings }>;
  visibleCalendarIds: string[];
  calendarSelectionConfigured: boolean;
  days: Record<string, DayRecord>;
  todos: TodoItem[];
  habits: Habit[];
  habitChecks: Record<string, string[]>;
  streaks: Streak[];
  runs: Run[];
  workouts: Workout[];
  books: Book[];
  areas: LifeArea[];
  snapshots: Array<{ date: string; scores: Record<string, number> }>;
  nodes: MindNode[];
  staples: Meal[];
  pantry: PantryItem[];
}
