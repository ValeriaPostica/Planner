import type { PlannerData } from '../types';

export const localDate = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export function createDefaultData(): PlannerData {
  return {
    version: 1,
    selectedDate: localDate(new Date()),
    targets: {
      calories: 2100,
      protein: 120,
      carbs: 230,
      fat: 70,
      sugar: 35,
      water: 8,
      sleep: 8,
      yearlyBooks: 24,
      yearlyKm: 500,
      weeklyRunningKm: 20,
      weeklyWorkouts: 3,
      countdownTitle: 'Your next milestone',
      countdownDate: '2027-01-01',
    },
    theme: {
      mode: 'Dark',
      bgColor: '#0b0f19',
      cardColor: '#151b29',
      cardBorder: '#ffffff14',
      textPrimary: '#f4f2fb',
      textMuted: '#8b91a5',
      accentPrimary: '#a78bfa',
      accentSecondary: '#efbd69',
      glassOpacity: 88,
      blur: 18,
      radius: 20,
      font: 'DM Sans',
    },
    themePresets: [],
    visibleCalendarIds: [],
    calendarSelectionConfigured: false,
    days: {},
    todos: [],
    habits: [],
    habitChecks: {},
    streaks: [],
    runs: [],
    workouts: [],
    books: [],
    areas: [],
    snapshots: [],
    nodes: [],
    staples: [],
    pantry: [],
  };
}
