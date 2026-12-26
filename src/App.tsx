import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type ChangeEvent, type CSSProperties, type FormEvent } from 'react';
import {
  Activity, Apple, ArrowDown, ArrowRight, ArrowUpRight, BookOpen, CalendarDays,
  Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Cloud, CloudOff,
  Droplets, Dumbbell, Flame, Flower2, Heart, Map, Menu, Moon, MoreHorizontal,
  Plus, Search, Settings2, Sparkles, Sun, Target, Trash2, TrendingUp,
  Trophy, Upload, X,
} from 'lucide-react';
import type { Book, DayRecord, Habit, Meal, MealType, MindNode, NavPage, PlanItem, PlannerData, Streak, ThemeSettings, TodoItem } from './types';
import type { ChartKind, ChartPoint } from './components/PlannerChart';
import { createDefaultData, localDate } from './services/defaults';
import { clearPlannerData, loadPlannerData, savePlannerData, supabase } from './services/supabase';

const PlannerChart = lazy(() => import('./components/PlannerChart'));
const pages: Array<{ name: NavPage; icon: typeof Sun }> = [
  { name: 'Today', icon: Sun }, { name: 'Nutrition', icon: Apple }, { name: 'Sport', icon: Activity },
  { name: 'Week', icon: CalendarDays }, { name: 'Maps', icon: Map }, { name: 'Review', icon: TrendingUp },
  { name: 'Me', icon: Heart },
];
const uid = (): string => crypto.randomUUID();
const todayKey = (): string => localDate(new Date());
const formatDate = (key: string, options: Intl.DateTimeFormatOptions = { weekday: 'long', month: 'long', day: 'numeric' }): string =>
  new Date(`${key}T12:00:00`).toLocaleDateString(undefined, options);
const shiftDate = (key: string, amount: number): string => {
  const date = new Date(`${key}T12:00:00`);
  date.setDate(date.getDate() + amount);
  return localDate(date);
};
const emptyDay = (date: string): DayRecord => ({ date, water: 0, sleep: 0, mood: 3, journal: '', plans: [], meals: [] });
const getDay = (data: PlannerData, date: string): DayRecord => data.days[date] ?? emptyDay(date);
const isPlannerData = (value: unknown): value is PlannerData =>
  typeof value === 'object' && value !== null && 'version' in value && value.version === 1 && 'days' in value;
const normalizePlannerData = (saved: PlannerData): PlannerData => {
  const defaults = createDefaultData();
  return {
    ...defaults,
    ...saved,
    targets: { ...defaults.targets, ...saved.targets },
    theme: { ...defaults.theme, ...saved.theme },
    themePresets: saved.themePresets ?? [],
    visibleCalendarIds: saved.visibleCalendarIds ?? [],
    calendarSelectionConfigured: saved.calendarSelectionConfigured ?? false,
  };
};
const colorNames = ['#a78bfa', '#efbd69', '#7fc9bc', '#ef9ac1', '#7dacf5', '#f08c83'];
const mealTypes: MealType[] = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];
const ChartView = ({ kind, data }: { kind: ChartKind; data: ChartPoint[] }) =>
  <Suspense fallback={<div className="chart-loading" aria-label="Loading chart" />}><PlannerChart kind={kind} data={data} /></Suspense>;
const reorderList = <T extends { id: string }>(items: T[], id: string, direction: -1 | 1): T[] => {
  const index = items.findIndex(item => item.id === id);
  const destination = index + direction;
  if (index < 0 || destination < 0 || destination >= items.length) return items;
  const reordered = [...items];
  [reordered[index], reordered[destination]] = [reordered[destination], reordered[index]];
  return reordered;
};
const reorderInGroup = <T extends { id: string }>(items: T[], id: string, direction: -1 | 1, belongs: (item: T) => boolean): T[] => {
  const grouped = items.filter(belongs);
  const reordered = reorderList(grouped, id, direction);
  let index = 0;
  return items.map(item => belongs(item) ? reordered[index++] : item);
};

function App() {
  const [data, setData] = useState<PlannerData>(() => {
    try {
      const saved = localStorage.getItem('daylight-planner-v1');
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        if (isPlannerData(parsed)) return normalizePlannerData(parsed);
      }
    } catch {
      // An unreadable local save is replaced by a blank planner.
    }
    return createDefaultData();
  });
  const [page, setPage] = useState<NavPage>('Today');
  const [toast, setToast] = useState('');
  const [cloudUser, setCloudUser] = useState<{ id: string; email?: string } | null>(null);
  const [syncState, setSyncState] = useState<'local' | 'saving' | 'saved' | 'error'>('local');
  const [cloudReady, setCloudReady] = useState(!supabase);
  const [calendarConnected, setCalendarConnected] = useState(false);
  const [calendarList, setCalendarList] = useState<Array<{ id: string; summary: string; color: string }>>([]);
  const [visibleCalendars, setVisibleCalendars] = useState<string[]>(() => data.visibleCalendarIds ?? []);
  const [calendarBusy, setCalendarBusy] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [brainDump, setBrainDump] = useState('');
  const [dumpTarget, setDumpTarget] = useState<'plan' | 'todo'>('plan');
  const [newPlan, setNewPlan] = useState('');
  const [newPlanPeriod, setNewPlanPeriod] = useState<PlanItem['period']>('Morning');
  const [newPlanTarget, setNewPlanTarget] = useState<'local' | 'google'>('local');
  const [newTodo, setNewTodo] = useState('');
  const [newMeal, setNewMeal] = useState('');
  const [mealKind, setMealKind] = useState<MealType>('Lunch');
  const [newRunDistance, setNewRunDistance] = useState('');
  const [newRunMinutes, setNewRunMinutes] = useState('');
  const [newRunType, setNewRunType] = useState('Easy');
  const [newRunNotes, setNewRunNotes] = useState('');
  const [newBookTitle, setNewBookTitle] = useState('');
  const [newHabit, setNewHabit] = useState('');
  const [newStreak, setNewStreak] = useState('');
  const [newPantry, setNewPantry] = useState('');
  const [newNode, setNewNode] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [bookFilter, setBookFilter] = useState<'All' | Book['status']>('All');
  const [heatmapYear, setHeatmapYear] = useState(new Date().getFullYear());
  const [weekOffset, setWeekOffset] = useState(0);
  const [mapScale, setMapScale] = useState(1);
  const [draggingNode, setDraggingNode] = useState<string | null>(null);
  const [dragOrigin, setDragOrigin] = useState<{ x: number; y: number } | null>(null);

  const day = getDay(data, data.selectedDate);
  const donePlans = day.plans.filter(item => item.done).length;
  const doneTodos = data.todos.filter(item => item.date === data.selectedDate && item.done).length;
  const completed = donePlans + doneTodos;
  const totalItems = day.plans.length + data.todos.filter(item => item.date === data.selectedDate).length;
  const completion = totalItems ? Math.round((completed / totalItems) * 100) : 0;
  const totals = day.meals.reduce((sum, meal) => ({
    calories: sum.calories + meal.calories, protein: sum.protein + meal.protein,
    carbs: sum.carbs + meal.carbs, fat: sum.fat + meal.fat, sugar: sum.sugar + meal.sugar,
  }), { calories: 0, protein: 0, carbs: 0, fat: 0, sugar: 0 });
  const theme = data.theme;
  const cssVars: CSSProperties = {
    '--bg-color': theme.mode === 'Light' ? '#f0eff7' : theme.bgColor,
    '--card-bg': theme.mode === 'Light' ? '#ffffffd9' : theme.cardColor,
    '--card-border': theme.mode === 'Light' ? '#24283a18' : theme.cardBorder,
    '--text-primary': theme.mode === 'Light' ? '#202033' : theme.textPrimary,
    '--text-muted': theme.mode === 'Light' ? '#707487' : theme.textMuted,
    '--accent-primary': theme.accentPrimary,
    '--accent-secondary': theme.accentSecondary,
    '--glass-opacity': `${theme.glassOpacity}%`,
    '--blur-amount': `${theme.blur}px`,
    '--border-radius': `${theme.radius}px`,
    '--font-family': theme.font,
  } as CSSProperties;

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(''), 2600);
  }, []);

  const updateDay = useCallback((date: string, update: (current: DayRecord) => DayRecord) => {
    setData(current => ({ ...current, days: { ...current.days, [date]: update(getDay(current, date)) } }));
  }, []);

  useEffect(() => {
    if (!supabase) {
      try {
        localStorage.setItem('daylight-planner-v1', JSON.stringify(data));
      } catch {
        setSyncState('error');
        notify('Could not save this browser storage. Export a backup before continuing.');
      }
      return;
    }
    if (!cloudUser || !cloudReady) {
      try {
        localStorage.setItem('daylight-planner-v1', JSON.stringify(data));
        setSyncState(cloudUser ? 'saving' : 'local');
      } catch {
        setSyncState('error');
        notify('Could not save this browser storage. Export a backup before continuing.');
      }
      return;
    }
    setSyncState('saving');
    const timer = window.setTimeout(() => {
      void savePlannerData(cloudUser.id, data)
        .then(() => setSyncState('saved'))
        .catch((error: unknown) => {
          setSyncState('error');
          notify(error instanceof Error ? `Cloud save failed: ${error.message}` : 'Cloud save failed. Check your connection.');
        });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [data, cloudUser, cloudReady, notify]);

  useEffect(() => {
    if (!supabase) return;
    void supabase.auth.getSession().then(async ({ data: sessionData }) => {
      const user = sessionData.session?.user;
      if (user) {
        setCloudUser({ id: user.id, email: user.email });
        setCalendarConnected(Boolean(sessionData.session?.provider_token));
        try {
          const remote = await loadPlannerData(user.id);
          if (remote && isPlannerData(remote)) setData(normalizePlannerData(remote));
        } catch (error) {
          notify(error instanceof Error ? `Cloud load failed: ${error.message}` : 'Cloud load failed.');
        } finally {
          setCloudReady(true);
        }
      } else {
        setCloudReady(true);
      }
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      const user = session?.user;
      setCloudUser(user ? { id: user.id, email: user.email } : null);
      setCalendarConnected(Boolean(session?.provider_token));
      if (!user) {
        setCloudReady(true);
      } else {
        setCloudReady(false);
        void loadPlannerData(user.id).then(remote => {
          if (remote && isPlannerData(remote)) setData(normalizePlannerData(remote));
          setCloudReady(true);
        }).catch((error: unknown) => {
          setCloudReady(true);
          notify(error instanceof Error ? `Cloud load failed: ${error.message}` : 'Cloud load failed.');
        });
      }
    });
    return () => listener.subscription.unsubscribe();
  }, [notify]);

  const changeTheme = (updates: Partial<ThemeSettings>) =>
    setData(current => ({ ...current, theme: { ...current.theme, ...updates } }));
  const changeTarget = (key: keyof PlannerData['targets'], value: number | string) =>
    setData(current => ({ ...current, targets: { ...current.targets, [key]: value } }));
  const persistCalendarSelection = (ids: string[]) => {
    setVisibleCalendars(ids);
    setData(current => ({ ...current, visibleCalendarIds: ids, calendarSelectionConfigured: true }));
  };
  const saveThemePreset = (name: string) => setData(current => ({
    ...current,
    themePresets: [...(current.themePresets ?? []).filter(preset => preset.name !== name), { name, theme: current.theme }],
  }));
  const deleteThemePreset = (name: string) => setData(current => ({
    ...current, themePresets: (current.themePresets ?? []).filter(preset => preset.name !== name),
  }));

  const addPlan = (title: string, period: PlanItem['period'] = 'Morning', time?: string, target: 'local' | 'google' = 'local') => {
    const clean = title.trim();
    if (!clean) return;
    const item: PlanItem = { id: uid(), title: clean, time: time ?? '09:00', period, done: false, color: colorNames[day.plans.length % colorNames.length], source: 'local' };
    updateDay(data.selectedDate, current => ({ ...current, plans: [...current.plans, item] }));
    if (target === 'google') void createGoogleEvent(item, data.selectedDate).catch((error: unknown) => notify(error instanceof Error ? error.message : 'Could not create Google Calendar event.'));
  };
  const addTodo = (title: string) => {
    if (!title.trim()) return;
    const item: TodoItem = { id: uid(), title: title.trim(), done: false, date: data.selectedDate };
    setData(current => ({ ...current, todos: [item, ...current.todos] }));
  };
  const togglePlan = (id: string) => updateDay(data.selectedDate, current => ({
    ...current, plans: current.plans.map(item => item.id === id ? { ...item, done: !item.done } : item),
  }));
  const removePlan = (id: string) => {
    const item = day.plans.find(plan => plan.id === id);
    if (!item) return;
    if (item.source === 'google' && item.googleId) void deleteGoogleEvent(item);
    updateDay(data.selectedDate, current => ({ ...current, plans: current.plans.filter(plan => plan.id !== id) }));
  };
  const addMeal = (name: string, type = mealKind, preset?: Meal) => {
    const clean = name.trim();
    if (!clean) return;
    const meal: Meal = preset
      ? { ...preset, id: uid(), type }
      : { id: uid(), name: clean, type, calories: 420, protein: 25, carbs: 48, fat: 14, sugar: 8 };
    updateDay(data.selectedDate, current => ({ ...current, meals: [...current.meals, meal] }));
    setNewMeal('');
    notify('Meal added to your day');
  };
  const editMeal = (meal: Meal) => {
    const name = window.prompt('Meal name', meal.name);
    if (name === null || !name.trim()) return;
    const typeInput = window.prompt('Meal type (Breakfast, Lunch, Dinner, Snack)', meal.type);
    if (typeInput === null) return;
    const type = mealTypes.find(value => value.toLowerCase() === typeInput.trim().toLowerCase());
    if (!type) {
      notify('Choose Breakfast, Lunch, Dinner, or Snack.');
      return;
    }
    const macros = window.prompt('Calories, protein (g), carbs (g), fat (g), added sugar (g)', `${meal.calories}, ${meal.protein}, ${meal.carbs}, ${meal.fat}, ${meal.sugar}`);
    if (macros === null) return;
    const values = macros.split(',').map(value => Number(value.trim()));
    if (values.length !== 5 || values.some(value => !Number.isFinite(value) || value < 0)) {
      notify('Enter five non-negative numbers separated by commas.');
      return;
    }
    updateDay(data.selectedDate, current => ({
      ...current,
      meals: current.meals.map(item => item.id === meal.id
        ? { ...item, name: name.trim(), type, calories: values[0], protein: values[1], carbs: values[2], fat: values[3], sugar: values[4] }
        : item),
    }));
  };
  const editStaple = (staple: Meal) => {
    const name = window.prompt('Staple name', staple.name);
    if (!name?.trim()) return;
    const typeInput = window.prompt('Meal type (Breakfast, Lunch, Dinner, Snack)', staple.type);
    if (typeInput === null) return;
    const type = mealTypes.find(value => value.toLowerCase() === typeInput.trim().toLowerCase());
    if (!type) {
      notify('Choose Breakfast, Lunch, Dinner, or Snack.');
      return;
    }
    const macros = window.prompt('Calories, protein (g), carbs (g), fat (g), added sugar (g)', `${staple.calories}, ${staple.protein}, ${staple.carbs}, ${staple.fat}, ${staple.sugar}`);
    if (macros === null) return;
    const values = macros.split(',').map(value => Number(value.trim()));
    if (values.length !== 5 || values.some(value => !Number.isFinite(value) || value < 0)) {
      notify('Enter five non-negative numbers separated by commas.');
      return;
    }
    setData(current => ({
      ...current,
      staples: current.staples.map(item => item.id === staple.id
        ? { ...item, name: name.trim(), type, calories: values[0], protein: values[1], carbs: values[2], fat: values[3], sugar: values[4] }
        : item),
    }));
  };
  const removeMeal = (id: string) => updateDay(data.selectedDate, current => ({ ...current, meals: current.meals.filter(meal => meal.id !== id) }));
  const addHabit = () => {
    if (!newHabit.trim()) return;
    const habit: Habit = { id: uid(), name: newHabit.trim(), icon: '✦', color: colorNames[data.habits.length % colorNames.length] };
    setData(current => ({ ...current, habits: [...current.habits, habit] }));
    setNewHabit('');
  };
  const addStreak = () => {
    if (!newStreak.trim()) return;
    const streak: Streak = { id: uid(), name: newStreak.trim(), days: 0, best: 0 };
    setData(current => ({ ...current, streaks: [...current.streaks, streak] }));
    setNewStreak('');
  };
  const addWorkout = () => {
    const name = window.prompt('Workout name');
    if (!name?.trim()) return;
    const detail = window.prompt('Exercises, sets, and notes', '');
    if (detail !== null) setData(current => ({
      ...current,
      workouts: [{ id: uid(), date: current.selectedDate, name: name.trim(), detail }, ...current.workouts],
    }));
  };
  const addLifeArea = () => {
    const name = window.prompt('Name a life area');
    if (name?.trim()) setData(current => ({
      ...current,
      areas: [...current.areas, { id: uid(), name: name.trim(), score: 5, color: colorNames[current.areas.length % colorNames.length] }],
    }));
  };
  const addMindNode = (label: string) => {
    const node: MindNode = { id: uid(), label, x: 50 + (Math.random() * 28 - 14), y: 48 + (Math.random() * 30 - 15), color: colorNames[data.nodes.length % colorNames.length] };
    setData(current => ({ ...current, nodes: [...current.nodes, node] }));
  };
  const promptAddMindNode = () => {
    const label = window.prompt('Add an idea to your mind map');
    if (label?.trim()) addMindNode(label.trim());
  };
  const addRun = (event: FormEvent) => {
    event.preventDefault();
    const distance = Number(newRunDistance);
    const minutes = Number(newRunMinutes);
    if (!distance || !minutes) return;
    setData(current => ({ ...current, runs: [{ id: uid(), date: current.selectedDate, distance, minutes, type: newRunType, notes: newRunNotes.trim() }, ...current.runs] }));
    setNewRunDistance('');
    setNewRunMinutes('');
    setNewRunNotes('');
    notify('Run saved');
  };
  const editRun = (runId: string) => {
    const run = data.runs.find(item => item.id === runId);
    if (!run) return;
    const distance = window.prompt('Distance in km', String(run.distance));
    const duration = window.prompt('Duration in minutes', String(run.minutes));
    const type = window.prompt('Run type (Easy, Intervals, Long Run, Race)', run.type);
    const notes = window.prompt('Notes', run.notes);
    if (distance === null || duration === null || type === null || notes === null) return;
    const distanceValue = Number(distance);
    const durationValue = Number(duration);
    if (!Number.isFinite(distanceValue) || distanceValue <= 0 || !Number.isFinite(durationValue) || durationValue <= 0) {
      notify('Distance and duration must be positive numbers.');
      return;
    }
    setData(current => ({ ...current, runs: current.runs.map(item => item.id === runId ? { ...item, distance: distanceValue, minutes: durationValue, type: type.trim() || 'Easy', notes } : item) }));
  };
  const editWorkout = (workoutId: string) => {
    const workout = data.workouts.find(item => item.id === workoutId);
    if (!workout) return;
    const name = window.prompt('Workout name', workout.name);
    const detail = window.prompt('Exercises, sets, and notes', workout.detail);
    if (name?.trim() && detail !== null) setData(current => ({ ...current, workouts: current.workouts.map(item => item.id === workoutId ? { ...item, name: name.trim(), detail } : item) }));
  };
  const addBook = (event: FormEvent) => {
    event.preventDefault();
    if (!newBookTitle.trim()) return;
    const book: Book = { id: uid(), title: newBookTitle.trim(), author: 'Add author', pages: 250, currentPage: 0, status: 'To Read', rating: 0 };
    setData(current => ({ ...current, books: [book, ...current.books] }));
    setNewBookTitle('');
  };
  const editBook = (book: Book) => {
    const title = window.prompt('Book title', book.title);
    if (!title?.trim()) return;
    const author = window.prompt('Author', book.author);
    if (author === null) return;
    setData(current => ({ ...current, books: current.books.map(item => item.id === book.id ? { ...item, title: title.trim(), author: author.trim() } : item) }));
  };
  const addNode = (event: FormEvent) => {
    event.preventDefault();
    if (!newNode.trim()) return;
    addMindNode(newNode.trim());
    setNewNode('');
  };

  const handleGoogleConnect = async () => {
    if (!supabase) {
      notify('Add Supabase credentials to .env to connect a Google account.');
      return;
    }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        scopes: 'https://www.googleapis.com/auth/calendar',
        redirectTo: `${window.location.origin}/`,
        queryParams: { access_type: 'offline', prompt: 'consent' },
      },
    });
    if (error) notify(`Google sign-in failed: ${error.message}`);
  };

  const syncGoogleCalendar = async () => {
    if (!supabase) {
      notify('Connect Supabase and Google in Settings to sync calendars.');
      return;
    }
    setCalendarBusy(true);
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      const token = sessionData.session?.provider_token;
      if (!token) throw new Error('Google Calendar is not connected. Reconnect Google from Settings.');
      const headers = { Authorization: `Bearer ${token}` };
      const calendarResponse = await fetch('https://www.googleapis.com/calendar/v3/users/me/calendarList', { headers });
      if (!calendarResponse.ok) throw new Error(`Calendar list request failed (${calendarResponse.status}).`);
      const calendarJson = await calendarResponse.json() as { items?: Array<{ id: string; summary?: string; backgroundColor?: string; selected?: boolean }> };
      const calendars = (calendarJson.items ?? []).map(calendar => ({
        id: calendar.id,
        summary: calendar.summary ?? 'Untitled calendar',
        color: calendar.backgroundColor ?? colorNames[0],
      }));
      setCalendarList(calendars);
      const chosen = data.calendarSelectionConfigured ? visibleCalendars : calendars.map(calendar => calendar.id);
      if (!data.calendarSelectionConfigured) persistCalendarSelection(chosen);
      const monday = new Date(`${data.selectedDate}T00:00:00`);
      const mondayIndex = (monday.getDay() + 6) % 7;
      monday.setDate(monday.getDate() - mondayIndex);
      monday.setDate(monday.getDate() + weekOffset * 7);
      const weekStart = localDate(monday);
      const weekEndDate = new Date(monday);
      weekEndDate.setDate(weekEndDate.getDate() + 7);
      const timeMin = `${weekStart}T00:00:00`;
      const timeMax = `${localDate(weekEndDate)}T00:00:00`;
      const allEvents: Array<{ date: string; item: PlanItem }> = [];
      for (const calendar of calendars.filter(item => chosen.includes(item.id))) {
        const url = new URL(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendar.id)}/events`);
        url.searchParams.set('timeMin', new Date(timeMin).toISOString());
        url.searchParams.set('timeMax', new Date(timeMax).toISOString());
        url.searchParams.set('singleEvents', 'true');
        url.searchParams.set('orderBy', 'startTime');
        const response = await fetch(url, { headers });
        if (!response.ok) throw new Error(`Could not load ${calendar.summary} (${response.status}).`);
        const json = await response.json() as { items?: Array<{ id: string; summary?: string; start?: { dateTime?: string; date?: string }; colorId?: string }> };
        for (const event of json.items ?? []) {
          const date = event.start?.dateTime ? localDate(new Date(event.start.dateTime)) : event.start?.date;
          if (!date) continue;
          const eventTime = event.start?.dateTime ? new Date(event.start.dateTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }) : '09:00';
          const hours = Number(eventTime.slice(0, 2));
          allEvents.push({
            date,
            item: {
              id: `google-${event.id}`, googleId: event.id, title: event.summary ?? 'Google Calendar event',
              googleCalendarId: calendar.id,
              time: eventTime, period: hours < 12 ? 'Morning' : hours < 17 ? 'Afternoon' : 'Evening',
              done: false, color: calendar.color, source: 'google',
            },
          });
        }
      }
      setData(current => {
        const nextDays = { ...current.days };
        for (let offset = -1; offset <= 7; offset += 1) {
          const date = shiftDate(weekStart, offset);
          const existing = getDay(current, date);
          nextDays[date] = { ...existing, plans: existing.plans.filter(item => item.source !== 'google') };
        }
        for (const event of allEvents) {
          const existing = nextDays[event.date] ?? getDay(current, event.date);
          nextDays[event.date] = { ...existing, plans: [...existing.plans, event.item] };
        }
        return { ...current, days: nextDays };
      });
      setCalendarConnected(true);
      notify(`Synced ${allEvents.length} calendar events`);
    } catch (error) {
      notify(error instanceof Error ? `Calendar sync failed: ${error.message}` : 'Calendar sync failed. Check your connection.');
    } finally {
      setCalendarBusy(false);
    }
  };

  const createGoogleEvent = async (item: PlanItem, date: string) => {
    if (!supabase) throw new Error('Add Supabase credentials before connecting Google Calendar.');
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.provider_token;
    if (!token) {
      notify('Reconnect Google Calendar to create events.');
      return;
    }
    const calendarId = visibleCalendars[0] ?? 'primary';
    const start = new Date(`${date}T${item.time}:00`);
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    const response = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ summary: item.title, start: { dateTime: start.toISOString() }, end: { dateTime: end.toISOString() } }),
    });
    if (!response.ok) throw new Error(`Google event create failed (${response.status}).`);
    const json = await response.json() as { id: string };
    updateDay(date, current => ({ ...current, plans: current.plans.map(plan => plan.id === item.id ? { ...plan, source: 'google', googleId: json.id, googleCalendarId: calendarId } : plan) }));
  };

  const updateGoogleEvent = async (item: PlanItem, title: string) => {
    if (!supabase || !item.googleId) return;
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.provider_token;
    if (!token) throw new Error('Reconnect Google Calendar to edit events.');
    const calendarId = item.googleCalendarId ?? visibleCalendars[0] ?? 'primary';
    const response = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(item.googleId)}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ summary: title }),
    });
    if (!response.ok) throw new Error(`Google event update failed (${response.status}).`);
  };

  const moveGoogleEvent = async (item: PlanItem, date: string, time: string) => {
    if (!supabase || !item.googleId) return;
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.provider_token;
    if (!token) throw new Error('Reconnect Google Calendar to move events.');
    const start = new Date(`${date}T${time}:00`);
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    const calendarId = item.googleCalendarId ?? visibleCalendars[0] ?? 'primary';
    const response = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(item.googleId)}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ start: { dateTime: start.toISOString() }, end: { dateTime: end.toISOString() } }),
    });
    if (!response.ok) throw new Error(`Google event move failed (${response.status}).`);
  };

  const movePlanItem = (itemId: string, targetDate: string, targetHour: number) => {
    const source = weekDays.map(date => ({ date, item: getDay(data, date).plans.find(plan => plan.id === itemId) }))
      .find(entry => entry.item);
    if (!source?.item) return;
    const time = `${String(targetHour).padStart(2, '0')}:00`;
    const item = { ...source.item, time, period: targetHour < 12 ? 'Morning' as const : targetHour < 17 ? 'Afternoon' as const : 'Evening' as const };
    setData(current => {
      const sourceDay = getDay(current, source.date);
      if (source.date === targetDate) {
        return { ...current, days: { ...current.days, [targetDate]: { ...sourceDay, plans: sourceDay.plans.map(plan => plan.id === itemId ? item : plan) } } };
      }
      const target = getDay(current, targetDate);
      return {
        ...current,
        days: {
          ...current.days,
          [source.date]: { ...sourceDay, plans: sourceDay.plans.filter(plan => plan.id !== itemId) },
          [targetDate]: { ...target, plans: [...target.plans, item] },
        },
      };
    });
    if (item.source === 'google') void moveGoogleEvent(item, targetDate, time).catch((error: unknown) => notify(error instanceof Error ? error.message : 'Could not move Google Calendar event.'));
  };

  const deleteGoogleEvent = async (item: PlanItem) => {
    if (!supabase || !item.googleId) return;
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.provider_token;
    if (!token) {
      notify('Reconnect Google Calendar to delete events.');
      return;
    }
    const response = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(item.googleCalendarId ?? visibleCalendars[0] ?? 'primary')}/events/${encodeURIComponent(item.googleId)}`, {
      method: 'DELETE', headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok && response.status !== 404) notify(`Google event delete failed (${response.status}).`);
  };

  const signIn = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase) {
      notify('Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env first.');
      return;
    }
    const { data: authData, error } = await supabase.auth.signInWithPassword({ email: authEmail, password: authPassword });
    if (error) {
      notify(`Sign-in failed: ${error.message}`);
      return;
    }
    if (authData.user) {
      setCloudReady(false);
      setCloudUser({ id: authData.user.id, email: authData.user.email });
      const remote = await loadPlannerData(authData.user.id);
      if (remote && isPlannerData(remote)) setData(normalizePlannerData(remote));
      else await savePlannerData(authData.user.id, data);
      setCloudReady(true);
      notify('Your planner is connected to the cloud');
    }
  };

  const signUp = async () => {
    if (!supabase) {
      notify('Set Supabase credentials in .env first.');
      return;
    }
    const { error } = await supabase.auth.signUp({ email: authEmail, password: authPassword });
    if (error) notify(`Account creation failed: ${error.message}`);
    else notify('Check your email to confirm your new account.');
  };

  const signOut = async () => {
    const { error } = await supabase?.auth.signOut() ?? { error: null };
    if (error) notify(`Sign-out failed: ${error.message}`);
    else {
      setCloudUser(null);
      setCloudReady(true);
      notify('Signed out. This device keeps its local planner copy.');
    }
  };

  const disconnectGoogleCalendar = async () => {
    if (!supabase) return;
    const { data: identityData, error: identitiesError } = await supabase.auth.getUserIdentities();
    if (identitiesError) {
      notify(`Could not load linked accounts: ${identitiesError.message}`);
      return;
    }
    const googleIdentity = identityData.identities.find(identity => identity.provider === 'google');
    if (!googleIdentity) {
      setCalendarConnected(false);
      return;
    }
    const { error } = await supabase.auth.unlinkIdentity(googleIdentity);
    if (error) {
      notify(`Could not disconnect Google: ${error.message}`);
      return;
    }
    setCalendarConnected(false);
    setVisibleCalendars([]);
    setData(current => ({ ...current, visibleCalendarIds: [], calendarSelectionConfigured: false }));
    notify('Google Calendar disconnected');
  };

  const exportBackup = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `daylight-backup-${data.selectedDate}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
    notify('Backup downloaded');
  };

  const clearAllData = async () => {
    if (!window.confirm(cloudUser
      ? 'Clear all Daylight data on this device and in your signed-in account? This cannot be undone.'
      : 'Clear all Daylight data on this device? This cannot be undone.')) return;
    try {
      if (cloudUser) await clearPlannerData(cloudUser.id);
      setData(createDefaultData());
      setVisibleCalendars([]);
      setCalendarList([]);
      setPage('Today');
      setWeekOffset(0);
      setBookFilter('All');
      notify('All planner data cleared');
    } catch (error) {
      notify(error instanceof Error ? `Could not clear planner data: ${error.message}` : 'Could not clear planner data.');
    }
  };

  const importBackup = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!isPlannerData(parsed)) throw new Error('This file is not a Daylight planner backup.');
      if (!window.confirm('Replace your current planner with this backup?')) return;
      setData(normalizePlannerData(parsed));
      notify('Planner backup restored');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not read the selected backup.');
    } finally {
      event.target.value = '';
    }
  };

  const selectedDateObject = new Date(`${data.selectedDate}T12:00:00`);
  const weekDays = useMemo(() => {
    const date = new Date(selectedDateObject);
    date.setDate(date.getDate() - ((date.getDay() + 6) % 7) + weekOffset * 7);
    return Array.from({ length: 7 }, (_, index) => {
      const current = new Date(date);
      current.setDate(date.getDate() + index);
      return localDate(current);
    });
  }, [data.selectedDate, weekOffset]);
  useEffect(() => {
    setVisibleCalendars(data.visibleCalendarIds ?? []);
  }, [data.visibleCalendarIds]);
  const sleepChart = useMemo(() => Array.from({ length: 7 }, (_, index) => {
    const date = shiftDate(data.selectedDate, index - 6);
    return { day: new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short' }), hours: getDay(data, date).sleep, target: data.targets.sleep };
  }), [data, data.selectedDate]);
  const monthlyRunChart = useMemo(() => Array.from({ length: 6 }, (_, index) => {
    const date = new Date();
    date.setMonth(date.getMonth() - (5 - index), 1);
    const month = date.getMonth();
    return { month: date.toLocaleDateString(undefined, { month: 'short' }), km: data.runs.filter(run => new Date(`${run.date}T12:00:00`).getMonth() === month && new Date(`${run.date}T12:00:00`).getFullYear() === date.getFullYear()).reduce((sum, run) => sum + run.distance, 0) };
  }), [data.runs]);
  const reviewMonthlyChart = useMemo(() => Array.from({ length: 12 }, (_, monthIndex) => {
    const monthKey = `${heatmapYear}-${String(monthIndex + 1).padStart(2, '0')}`;
    const records = Object.values(data.days).filter(record => record.date.startsWith(monthKey));
    const loggedNutrition = records.filter(record => record.meals.length > 0);
    const total = loggedNutrition.reduce((sum, record) => ({
      calories: sum.calories + record.meals.reduce((mealSum, meal) => mealSum + meal.calories, 0),
      protein: sum.protein + record.meals.reduce((mealSum, meal) => mealSum + meal.protein, 0),
    }), { calories: 0, protein: 0 });
    return {
      month: new Date(heatmapYear, monthIndex, 1).toLocaleDateString(undefined, { month: 'short' }),
      sleep: records.length ? records.reduce((sum, record) => sum + record.sleep, 0) / records.length : 0,
      calories: loggedNutrition.length ? total.calories / loggedNutrition.length : 0,
      protein: loggedNutrition.length ? total.protein / loggedNutrition.length : 0,
      waterRate: records.length ? records.filter(record => record.water >= data.targets.water).length / records.length * 100 : 0,
    };
  }), [data.days, data.targets.water, heatmapYear]);
  const reviewRecords = Object.values(data.days).filter(record => record.date.startsWith(`${heatmapYear}-`));
  const reviewNutritionRecords = reviewRecords.filter(record => record.meals.length > 0);
  const averageSleep = reviewRecords.length ? reviewRecords.reduce((sum, record) => sum + record.sleep, 0) / reviewRecords.length : 0;
  const averageCalories = reviewNutritionRecords.length
    ? reviewNutritionRecords.reduce((sum, record) => sum + record.meals.reduce((mealSum, meal) => mealSum + meal.calories, 0), 0) / reviewNutritionRecords.length
    : 0;
  const averageProtein = reviewNutritionRecords.length
    ? reviewNutritionRecords.reduce((sum, record) => sum + record.meals.reduce((mealSum, meal) => mealSum + meal.protein, 0), 0) / reviewNutritionRecords.length
    : 0;
  const waterRate = reviewRecords.length
    ? Math.round(reviewRecords.filter(record => record.water >= data.targets.water).length / reviewRecords.length * 100)
    : 0;
  const completedHabitChecks = Object.entries(data.habitChecks)
    .filter(([date]) => date.startsWith(`${heatmapYear}-`))
    .reduce((sum, [, checks]) => sum + checks.length, 0);
  const habitConsistency = reviewRecords.length && data.habits.length
    ? Math.min(100, Math.round(completedHabitChecks / (reviewRecords.length * data.habits.length) * 100))
    : 0;
  const longestStreak = Math.max(0, ...data.streaks.map(streak => streak.best));

  const currentGreeting = new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 18 ? 'Good afternoon' : 'Good evening';
  const countdownDays = Math.max(0, Math.ceil((new Date(`${data.targets.countdownDate}T00:00:00`).getTime() - new Date(`${todayKey()}T00:00:00`).getTime()) / 86400000));
  const selectedWeekRunKm = data.runs.filter(run => weekDays.includes(run.date)).reduce((sum, run) => sum + run.distance, 0);
  const selectedWeekWorkouts = data.workouts.filter(workout => weekDays.includes(workout.date)).length;

  return (
    <div className="app-shell" style={cssVars}>
      <aside className={`sidebar ${mobileMenu ? 'sidebar-open' : ''}`}>
        <div className="brand"><div className="brand-mark"><Sparkles size={17} /></div><span>daylight</span></div>
        <div className="workspace-label">YOUR SPACE <button aria-label="More workspace options"><MoreHorizontal size={17} /></button></div>
        <nav className="side-nav" aria-label="Main navigation">
          {pages.map(item => {
            const Icon = item.icon;
            return <button key={item.name} className={`nav-item ${page === item.name ? 'active' : ''}`} onClick={() => { setPage(item.name); setMobileMenu(false); }} aria-current={page === item.name ? 'page' : undefined}>
              <Icon size={18} strokeWidth={1.8} /><span>{item.name}</span>{item.name === 'Today' && <span className="nav-indicator" />}
            </button>;
          })}
        </nav>
        <div className="sidebar-bottom">
          <div className="weekly-mini">
            <div className="weekly-mini-icon"><Target size={17} /></div>
            <div><strong>Start fresh</strong><span>Your week, your pace</span></div>
            <ArrowUpRight size={15} />
          </div>
          <button className="profile-button" onClick={() => setPage('Me')}>
            <div className="avatar">D</div><div className="profile-text"><strong>My planner</strong><span>{cloudUser ? 'Synced account' : 'Personal planner'}</span></div><ChevronDown size={16} />
          </button>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <button className="mobile-menu-button icon-button" onClick={() => setMobileMenu(!mobileMenu)} aria-label="Open navigation"><Menu size={19} /></button>
          <div className="breadcrumbs"><span>My space</span><ChevronRight size={14} /><strong>{page}</strong></div>
          <div className="top-actions">
            <span className={`sync-label ${syncState}`}><i />{syncState === 'local' ? 'Saved on this device' : syncState === 'saving' ? 'Saving' : syncState === 'saved' ? 'Synced' : 'Needs attention'}</span>
            <button className="icon-button search-button" aria-label="Search planner" onClick={() => notify('Tip: use the page tabs to browse your planner')}><Search size={18} /></button>
            <button className="settings-top" onClick={() => setPage('Me')}><Settings2 size={16} /><span>Settings</span></button>
          </div>
        </header>

        <div className="page-container">
          {page === 'Today' && <section>
            <div className="page-heading today-heading">
              <div>
                <div className="date-switcher">
                  <button className="icon-button subtle" onClick={() => setData(current => ({ ...current, selectedDate: shiftDate(current.selectedDate, -1) }))} aria-label="Previous day"><ChevronLeft size={17} /></button>
                  <input aria-label="Select planner date" type="date" value={data.selectedDate} onChange={event => setData(current => ({ ...current, selectedDate: event.target.value }))} />
                  <button className="icon-button subtle" onClick={() => setData(current => ({ ...current, selectedDate: shiftDate(current.selectedDate, 1) }))} aria-label="Next day"><ChevronRight size={17} /></button>
                  {data.selectedDate !== todayKey() && <button className="today-jump" onClick={() => setData(current => ({ ...current, selectedDate: todayKey() }))}>Today</button>}
                </div>
                <h1>{data.selectedDate === todayKey() ? currentGreeting : 'A day to return to'}<span className="heading-period">.</span></h1>
                <p className="subheading">{formatDate(data.selectedDate)} <span className="dot-separator">·</span> Make room for what matters.</p>
              </div>
              <div className="heading-right">
                <div className="countdown-chip"><span className="countdown-icon"><Sparkles size={15} /></span><span><b>{countdownDays}</b> days to {data.targets.countdownTitle}</span></div>
                <div className="completion-ring" style={{ background: `conic-gradient(var(--accent-primary) ${completion * 3.6}deg, #ffffff12 0deg)` }}>
                  <div><strong>{completion}%</strong><span>day done</span></div>
                </div>
              </div>
            </div>

            <div className="dashboard-grid">
              <div className="column-main">
                <article className="card plan-card">
                  <div className="card-heading"><div><div className="eyebrow"><span className="eyebrow-dot" /> YOUR DAY</div><h2>Today's plan</h2></div><div className="plan-heading-actions"><button className="text-button" onClick={() => { void syncGoogleCalendar(); }} disabled={calendarBusy}><CalendarDays size={14} /> Sync</button><button className="text-button" onClick={() => setPage('Week')}>Week view <ArrowRight size={14} /></button></div></div>
                  {(['Morning', 'Afternoon', 'Evening'] as const).map(period => {
                    const items = day.plans.filter(item => item.period === period).sort((a, b) => a.time.localeCompare(b.time));
                    return <div className="time-group" key={period}>
                      <div className="time-label">{period}<span>{items.length ? `${items.length} ${items.length === 1 ? 'thing' : 'things'}` : 'Open space'}</span></div>
                      {items.map(item => <div className={`plan-row ${item.done ? 'is-done' : ''}`} key={item.id}>
                        <button className={`check-circle ${item.done ? 'checked' : ''}`} onClick={() => togglePlan(item.id)} aria-label={`${item.done ? 'Mark incomplete' : 'Complete'} ${item.title}`}>{item.done && <Check size={12} />}</button>
                        <span className="plan-time">{item.time}</span><span className="plan-color" style={{ background: item.color }} />
                        <button className="plan-title" onClick={() => {
                          const title = window.prompt('Edit this plan item', item.title);
                          if (title?.trim()) {
                            updateDay(data.selectedDate, current => ({ ...current, plans: current.plans.map(plan => plan.id === item.id ? { ...plan, title: title.trim() } : plan) }));
                            if (item.source === 'google') void updateGoogleEvent(item, title.trim()).catch((error: unknown) => notify(error instanceof Error ? error.message : 'Could not update Google Calendar event.'));
                          }
                        }}>{item.title}</button>
                        {item.source === 'google' && <span className="google-tag">G</span>}
                        <button className="row-delete" aria-label={`Delete ${item.title}`} onClick={() => { if (window.confirm(`Delete "${item.title}"?`)) removePlan(item.id); }}><Trash2 size={14} /></button>
                      </div>)}
                    </div>;
                  })}
                  <form className="inline-add" onSubmit={event => { event.preventDefault(); addPlan(newPlan, newPlanPeriod, undefined, newPlanTarget); setNewPlan(''); }}>
                    <Plus size={16} /><input value={newPlan} onChange={event => setNewPlan(event.target.value)} placeholder="Add a little something..." aria-label="New plan item" />
                  <select value={newPlanPeriod} onChange={event => setNewPlanPeriod(event.target.value as PlanItem['period'])} aria-label="Time of day"><option>Morning</option><option>Afternoon</option><option>Evening</option></select>
                  <select value={newPlanTarget} onChange={event => setNewPlanTarget(event.target.value as 'local' | 'google')} aria-label="Add to calendar"><option value="local">Planner</option><option value="google">Google</option></select>
                    <button className="add-submit" type="submit" disabled={!newPlan.trim()}>Add</button>
                  </form>
                </article>

                <article className="card brain-card">
                  <div className="brain-symbol"><Sparkles size={18} /></div>
                  <div className="brain-content">
                    <div className="card-heading compact"><div><h3>Clear your head</h3><p>Get it out of your mind, then make it part of your plan.</p></div><span className="soft-badge">BRAIN DUMP</span></div>
                    <textarea value={brainDump} onChange={event => setBrainDump(event.target.value)} placeholder="That thing you keep remembering..."></textarea>
                    <div className="brain-footer"><select value={dumpTarget} onChange={event => setDumpTarget(event.target.value as 'plan' | 'todo')} aria-label="Convert notes to"><option value="plan">Today's plan</option><option value="todo">To-do list</option></select><button className="button-primary small" disabled={!brainDump.trim()} onClick={() => {
                      const lines = brainDump.split('\n').map(line => line.trim()).filter(Boolean);
                      lines.forEach(line => dumpTarget === 'plan' ? addPlan(line) : addTodo(line));
                      setBrainDump('');
                      if (lines.length) notify(`${lines.length} note${lines.length === 1 ? '' : 's'} added to ${dumpTarget === 'plan' ? 'your plan' : 'your list'}`);
                    }}>Turn into {dumpTarget === 'plan' ? 'plan' : 'to-dos'} <ArrowRight size={14} /></button></div>
                  </div>
                </article>

                <article className="card todo-card">
                  <div className="card-heading"><div><div className="eyebrow"><span className="eyebrow-dot amber" /> LOOSE ENDS</div><h2>The list</h2></div><span className="count-pill">{data.todos.filter(item => item.date === data.selectedDate && !item.done).length} left</span></div>
                  <form className="inline-add todo-add" onSubmit={event => { event.preventDefault(); addTodo(newTodo); setNewTodo(''); }}>
                    <Plus size={16} /><input value={newTodo} onChange={event => setNewTodo(event.target.value)} placeholder="Add something to remember..." aria-label="New to-do" />
                    <button className="icon-button" disabled={!newTodo.trim()} aria-label="Add to-do"><ArrowRight size={17} /></button>
                  </form>
                  <div className="todo-items">
                    {data.todos.filter(item => item.date === data.selectedDate).map(item => <div className={`todo-row ${item.done ? 'is-done' : ''}`} key={item.id}>
                      <button className={`check-circle ${item.done ? 'checked' : ''}`} onClick={() => setData(current => ({ ...current, todos: current.todos.map(todo => todo.id === item.id ? { ...todo, done: !todo.done } : todo) }))} aria-label={item.done ? 'Undo complete' : 'Complete to-do'}>{item.done && <Check size={12} />}</button>
                      <button className="todo-title" onClick={() => { const title = window.prompt('Edit to-do', item.title); if (title?.trim()) setData(current => ({ ...current, todos: current.todos.map(todo => todo.id === item.id ? { ...todo, title: title.trim() } : todo) })); }}>{item.title}</button>
                      <ReorderButtons label={item.title} onMove={direction => setData(current => ({ ...current, todos: reorderInGroup(current.todos, item.id, direction, todo => todo.date === current.selectedDate) }))} />
                      <button className="row-delete" aria-label={`Delete ${item.title}`} onClick={() => { if (window.confirm('Delete this to-do?')) setData(current => ({ ...current, todos: current.todos.filter(todo => todo.id !== item.id) })); }}><X size={15} /></button>
                    </div>)}
                    {!data.todos.some(item => item.date === data.selectedDate) && <div className="empty-note">No tasks yet — add your first one above.</div>}
                  </div>
                </article>
              </div>

              <div className="column-side">
                <article className="card water-card">
                  <div className="card-heading compact"><div><div className="eyebrow"><span className="eyebrow-dot blue" /> LITTLE REFRESH</div><h3>Water</h3></div><Droplets size={18} className="muted-icon" /></div>
                  <div className="water-count"><strong>{day.water}</strong><span>/ {data.targets.water} glasses</span></div>
                  <div className="water-glasses" aria-label={`${day.water} of ${data.targets.water} glasses of water`}>
                    {Array.from({ length: Math.min(data.targets.water, 12) }, (_, index) => <span className={`water-glass ${index < day.water ? 'filled' : ''}`} key={index}><Droplets size={15} /></span>)}
                  </div>
                  <div className="water-actions"><button className="button-secondary" onClick={() => updateDay(data.selectedDate, current => ({ ...current, water: Math.max(0, current.water - 1) }))}>−</button><button className="button-primary" onClick={() => updateDay(data.selectedDate, current => ({ ...current, water: current.water + 1 }))}><Plus size={15} /> Add a glass</button></div>
                </article>

                <article className="card sleep-card">
                  <div className="card-heading compact"><div><div className="eyebrow"><span className="eyebrow-dot lilac" /> REST & RESET</div><h3>Sleep</h3></div><Moon size={18} className="muted-icon" /></div>
                  <div className="sleep-summary"><div><strong>{day.sleep.toFixed(1)}<small>h</small></strong><span>Last night</span></div><div className="sleep-target"><span>Target</span><b>{data.targets.sleep}h</b><button aria-label="Edit sleep hours" onClick={() => { const value = window.prompt('Last night sleep hours', String(day.sleep)); if (value !== null && Number.isFinite(Number(value))) updateDay(data.selectedDate, current => ({ ...current, sleep: Number(value) })); }}><Settings2 size={14} /></button></div></div>
                  <div className="chart-wrap sleep-chart"><ChartView kind="sleep" data={sleepChart} /></div>
                </article>

                <article className="card nutrition-mini">
                  <div className="card-heading compact"><div><div className="eyebrow"><span className="eyebrow-dot peach" /> NOURISH</div><h3>Today's nutrition</h3></div><button className="icon-button tiny" aria-label="Open nutrition" onClick={() => setPage('Nutrition')}><ArrowUpRight size={16} /></button></div>
                  <div className="macro-list">
                    {([
                      ['Calories', totals.calories, data.targets.calories, 'kcal', '#edbd67'],
                      ['Protein', totals.protein, data.targets.protein, 'g', '#a78bfa'],
                      ['Carbs', totals.carbs, data.targets.carbs, 'g', '#7fc9bc'],
                      ['Fat', totals.fat, data.targets.fat, 'g', '#ef9ac1'],
                      ['Added sugar', totals.sugar, data.targets.sugar, 'g', '#f08c83'],
                    ] as const).map(([label, amount, target, unit, color]) => <div className="macro-row" key={label}>
                      <div><span>{label}</span><span>{amount}<small> / {target} {unit}</small></span></div><div className="progress-track"><span style={{ width: `${Math.min(100, (amount / target) * 100)}%`, background: color }} /></div>
                    </div>)}
                  </div>
                  <button className="button-secondary full-button" onClick={() => setPage('Nutrition')}><Plus size={15} /> Add a meal</button>
                </article>
              </div>
            </div>

            <div className="lower-grid">
              <article className="card habit-card">
                <div className="card-heading"><div><div className="eyebrow"><span className="eyebrow-dot green" /> SMALL PROMISES</div><h2>Habits</h2></div><button className="icon-button tiny" onClick={() => { const name = window.prompt('New daily habit'); if (name?.trim()) setData(current => ({ ...current, habits: [...current.habits, { id: uid(), name: name.trim(), icon: '✦', color: colorNames[current.habits.length % colorNames.length] }] })); }} aria-label="Add habit"><Plus size={17} /></button></div>
                {data.habits.map(habit => {
                  const done = (data.habitChecks[data.selectedDate] ?? []).includes(habit.id);
                  return <div className="habit-row" key={habit.id}>
                    <button className="habit-icon" style={{ color: habit.color, background: `${habit.color}1e` }} aria-label={`Edit ${habit.name} icon`} onClick={() => {
                      const icon = window.prompt('Habit icon or emoji', habit.icon);
                      const color = window.prompt('Habit color (hex)', habit.color);
                      if (icon?.trim() && color && /^#[0-9a-f]{6}$/i.test(color)) setData(current => ({ ...current, habits: current.habits.map(item => item.id === habit.id ? { ...item, icon: icon.trim(), color } : item) }));
                      else if (color && !/^#[0-9a-f]{6}$/i.test(color)) notify('Use a six-digit hex color such as #A78BFA.');
                    }}>{habit.icon}</button>
                    <button className="habit-name" onClick={() => {
                      const name = window.prompt('Edit habit name', habit.name);
                      if (name?.trim()) setData(current => ({ ...current, habits: current.habits.map(item => item.id === habit.id ? { ...item, name: name.trim() } : item) }));
                    }}>{habit.name}<div className="habit-dots">{Array.from({ length: 7 }, (_, index) => {
                      const key = shiftDate(data.selectedDate, index - 6);
                      const completedDays = data.habitChecks[key] ?? [];
                      return <i key={key} className={completedDays.includes(habit.id) ? 'dot-done' : ''} />;
                    })}</div></button>
                    <input className="mini-color" type="color" value={habit.color} aria-label={`${habit.name} color`} onChange={event => setData(current => ({ ...current, habits: current.habits.map(item => item.id === habit.id ? { ...item, color: event.target.value } : item) }))} />
                    <button className={`check-circle ${done ? 'checked' : ''}`} aria-label={`${done ? 'Undo' : 'Complete'} ${habit.name}`} onClick={() => setData(current => {
                      const currentChecks = current.habitChecks[current.selectedDate] ?? [];
                      return { ...current, habitChecks: { ...current.habitChecks, [current.selectedDate]: done ? currentChecks.filter(id => id !== habit.id) : [...currentChecks, habit.id] } };
                    })}>{done && <Check size={12} />}</button>
                    <ReorderButtons label={habit.name} onMove={direction => setData(current => ({ ...current, habits: reorderList(current.habits, habit.id, direction) }))} />
                    <button className="row-delete" aria-label={`Delete habit ${habit.name}`} onClick={() => { if (window.confirm(`Delete habit "${habit.name}" and its history?`)) setData(current => ({ ...current, habits: current.habits.filter(item => item.id !== habit.id) })); }}><X size={14} /></button>
                  </div>;
                })}
                {!data.habits.length && <div className="empty-note">No habits yet — add your first habit below.</div>}
                <form className="small-add-form" onSubmit={event => { event.preventDefault(); addHabit(); }}><Plus size={14} /><input value={newHabit} onChange={event => setNewHabit(event.target.value)} placeholder="Add a habit" aria-label="Add a habit" /><button aria-label="Save habit"><ArrowRight size={15} /></button></form>
              </article>
              <article className="card streak-card">
                <div className="card-heading"><div><div className="eyebrow"><span className="eyebrow-dot coral" /> KEEP THE PROMISE</div><h2>Streaks</h2></div><button className="icon-button tiny" aria-label="Add streak" onClick={() => { const name = window.prompt('What would you like to keep up?'); if (name?.trim()) setData(current => ({ ...current, streaks: [...current.streaks, { id: uid(), name: name.trim(), days: 0, best: 0 }] })); }}><Plus size={17} /></button></div>
                {data.streaks.map(streak => <div className="streak-row" key={streak.id}><div className="streak-flame"><Flame size={17} /></div><button className="streak-info" onClick={() => { const name = window.prompt('Edit streak name', streak.name); if (name?.trim()) setData(current => ({ ...current, streaks: current.streaks.map(item => item.id === streak.id ? { ...item, name: name.trim() } : item) })); }}><strong>{streak.name}</strong><span>Best: {streak.best} days</span></button><div className="streak-number"><b>{streak.days}</b><span>days</span></div><ReorderButtons label={streak.name} onMove={direction => setData(current => ({ ...current, streaks: reorderList(current.streaks, streak.id, direction) }))} /><button className="slipped-button" aria-label={`Reset ${streak.name} streak`} title="Reset streak" onClick={() => { if (window.confirm(`Reset the "${streak.name}" streak?`)) setData(current => ({ ...current, streaks: current.streaks.map(item => item.id === streak.id ? { ...item, best: Math.max(item.best, item.days), days: 0 } : item) })); }}>Slipped</button><button className="row-delete" aria-label={`Delete ${streak.name}`} onClick={() => { if (window.confirm(`Delete "${streak.name}"?`)) setData(current => ({ ...current, streaks: current.streaks.filter(item => item.id !== streak.id) })); }}><Trash2 size={13} /></button></div>)}
                {!data.streaks.length && <div className="empty-note">No streaks yet — create one when you're ready.</div>}
                <form className="small-add-form" onSubmit={event => { event.preventDefault(); addStreak(); }}><Plus size={14} /><input value={newStreak} onChange={event => setNewStreak(event.target.value)} placeholder="Add a streak" aria-label="Add a streak" /><button aria-label="Save streak"><ArrowRight size={15} /></button></form>
              </article>
              <article className="card reading-card">
                <div className="card-heading"><div><div className="eyebrow"><span className="eyebrow-dot amber" /> A LITTLE ESCAPE</div><h2>Reading</h2></div><BookOpen size={18} className="muted-icon" /></div>
                {data.books.find(book => book.status === 'Reading') ? (() => {
                  const book = data.books.find(entry => entry.status === 'Reading')!;
                  return <><div className="book-mini"><div className="book-cover"><BookOpen size={23} /></div><div><strong>{book.title}</strong><span>{book.author}</span><div className="book-page"><span>{book.currentPage} / {book.pages} pages</span><b>{Math.round(book.currentPage / book.pages * 100)}%</b></div></div></div><div className="progress-track book-progress"><span style={{ width: `${Math.min(100, book.currentPage / book.pages * 100)}%` }} /></div><button className="book-update" onClick={() => setData(current => ({ ...current, books: current.books.map(entry => entry.id === book.id ? { ...entry, currentPage: Math.min(entry.pages, entry.currentPage + 10), status: entry.currentPage + 10 >= entry.pages ? 'Finished' : 'Reading' } : entry) }))}>+ Read 10 pages <ArrowRight size={14} /></button></>;
                })() : <div className="empty-note">No book in progress yet. Add one from Me → Bookshelf.</div>}
                <div className="journal-input"><span>ONE LINE A DAY</span><input value={day.journal} onChange={event => updateDay(data.selectedDate, current => ({ ...current, journal: event.target.value }))} placeholder="What would you like to remember?" aria-label="One line a day journal" maxLength={180} /><label className="mood-control"><span>Today's mood</span><input type="range" min="1" max="5" value={day.mood} aria-label="Today's mood, one to five" onChange={event => updateDay(data.selectedDate, current => ({ ...current, mood: Number(event.target.value) }))} /><b>{['', '🌧️', '☁️', '🌤️', '☀️', '✨'][day.mood]}</b></label></div>
              </article>
            </div>
          </section>}

          {page === 'Nutrition' && <section>
            <PageTitle eyebrow="FOOD, WITHOUT THE FUSS" title="Nourish yourself." subtitle={`A little check-in for ${formatDate(data.selectedDate, { month: 'long', day: 'numeric' })}.`} />
            <div className="toolbar-card card"><label className="date-label">LOG FOR <input type="date" value={data.selectedDate} onChange={event => setData(current => ({ ...current, selectedDate: event.target.value }))} /></label><div className="toolbar-right"><span className="soft-badge">SAVED LOCALLY</span></div></div>
            <div className="nutrition-layout">
              <div className="meal-column">
                {mealTypes.map(type => {
                  const meals = day.meals.filter(meal => meal.type === type);
                  return <article className="card meal-card" key={type}>
                    <div className="card-heading"><div><div className="eyebrow">{type.toUpperCase()}</div><h2>{type === 'Snack' ? 'Snacks' : type}</h2></div><span className="count-pill">{meals.length} logged</span></div>
                    {meals.map(meal => <div className="meal-row" key={meal.id}><div className="meal-symbol"><Apple size={15} /></div><button className="meal-name" onClick={() => editMeal(meal)} aria-label={`Edit meal ${meal.name}`}><strong>{meal.name}</strong><span>{meal.protein}g protein · {meal.carbs}g carbs · {meal.fat}g fat · {meal.sugar}g sugar</span></button><b>{meal.calories}<small> kcal</small></b><ReorderButtons label={meal.name} onMove={direction => updateDay(data.selectedDate, current => ({ ...current, meals: reorderInGroup(current.meals, meal.id, direction, entry => entry.type === type) }))} /><button className="row-delete" onClick={() => removeMeal(meal.id)} aria-label={`Delete meal ${meal.name}`}><Trash2 size={14} /></button></div>)}
                    {!meals.length && <div className="empty-note">No {type.toLowerCase()} logged today — add one below.</div>}
                    <form className="inline-add" onSubmit={event => { event.preventDefault(); addMeal(newMeal, type); }}><Plus size={16} /><input value={mealKind === type ? newMeal : ''} onFocus={() => setMealKind(type)} onChange={event => { setMealKind(type); setNewMeal(event.target.value); }} placeholder={`Add ${type.toLowerCase()}...`} aria-label={`Add ${type.toLowerCase()}`} /><button className="add-submit" disabled={!newMeal.trim()} type="submit">Add</button></form>
                  </article>;
                })}
              </div>
              <div className="nutrition-side">
                <article className="card calorie-card">
                  <div className="eyebrow"><span className="eyebrow-dot amber" /> TODAY'S BALANCE</div><h2>A good day to nourish.</h2><p>There is no score to chase — just a gentle guide.</p>
                  <div className="calorie-ring" style={{ background: `conic-gradient(var(--accent-secondary) ${Math.min(100, totals.calories / data.targets.calories * 100) * 3.6}deg, #ffffff10 0deg)` }}><div><strong>{totals.calories}</strong><span>of {data.targets.calories} kcal</span></div></div>
                  <div className="nutrition-targets">{([['Protein', totals.protein, data.targets.protein], ['Carbs', totals.carbs, data.targets.carbs], ['Fat', totals.fat, data.targets.fat], ['Added sugar', totals.sugar, data.targets.sugar]] as const).map(([name, value, target]) => <div key={name}><span>{name}</span><b>{value}<small> / {target}g</small></b><div className="progress-track"><span style={{ width: `${Math.min(100, value / target * 100)}%` }} /></div></div>)}</div>
                </article>
                <article className="card staple-card"><div className="card-heading"><div><div className="eyebrow">YOUR USUALS</div><h3>Quick-add staples</h3></div><button className="icon-button tiny" aria-label="Add staple" onClick={() => {
                  const name = window.prompt('Name your staple');
                  if (name?.trim()) setData(current => ({ ...current, staples: [...current.staples, { id: uid(), name: name.trim(), type: 'Snack', calories: 250, protein: 12, carbs: 30, fat: 9, sugar: 6 }] }));
                }}><Plus size={16} /></button></div>
                  {data.staples.map(staple => <div className="staple-row" key={staple.id}><button className="staple-edit" onClick={() => editStaple(staple)}><strong>{staple.name}</strong><span>{staple.calories} kcal · {staple.protein}g protein</span></button><button className="quick-add" onClick={() => addMeal(staple.name, staple.type, staple)}>+ Add</button><ReorderButtons label={staple.name} onMove={direction => setData(current => ({ ...current, staples: reorderList(current.staples, staple.id, direction) }))} /><button className="row-delete" aria-label={`Delete staple ${staple.name}`} onClick={() => { if (window.confirm(`Delete "${staple.name}"?`)) setData(current => ({ ...current, staples: current.staples.filter(item => item.id !== staple.id) })); }}><X size={14} /></button></div>)}
                  {!data.staples.length && <div className="empty-note">No food staples yet — add your first favorite above.</div>}
                </article>
                <article className="card pantry-card"><div className="card-heading"><div><div className="eyebrow"><span className="eyebrow-dot peach" /> USE THESE FIRST</div><h3>Pantry & fridge</h3></div><span className="soft-badge">PANTRY</span></div>
                  {data.pantry.map(item => <div className="pantry-row" key={item.id}><button className={`check-circle ${item.checked ? 'checked' : ''}`} onClick={() => setData(current => ({ ...current, pantry: current.pantry.map(entry => entry.id === item.id ? { ...entry, checked: !entry.checked } : entry) }))} aria-label={item.checked ? 'Uncheck pantry item' : 'Mark pantry item used'}>{item.checked && <Check size={12} />}</button><button className={`pantry-edit ${item.checked ? 'strike' : ''}`} onClick={() => { const name = window.prompt('Edit pantry item', item.name); if (name?.trim()) setData(current => ({ ...current, pantry: current.pantry.map(entry => entry.id === item.id ? { ...entry, name: name.trim() } : entry) })); }}>{item.name}</button><input className="pantry-date" type="date" value={item.expiresOn ?? ''} aria-label={`${item.name} expiry date`} onChange={event => setData(current => ({ ...current, pantry: current.pantry.map(entry => entry.id === item.id ? { ...entry, expiresOn: event.target.value } : entry) }))} /><ReorderButtons label={item.name} onMove={direction => setData(current => ({ ...current, pantry: reorderList(current.pantry, item.id, direction) }))} /><button className="row-delete" onClick={() => { if (window.confirm(`Delete "${item.name}"?`)) setData(current => ({ ...current, pantry: current.pantry.filter(entry => entry.id !== item.id) })); }} aria-label={`Delete ${item.name}`}><X size={14} /></button></div>)}
                  {!data.pantry.length && <div className="empty-note">Your pantry is empty — add an item below.</div>}
                  <form className="small-add-form" onSubmit={event => { event.preventDefault(); if (!newPantry.trim()) return; setData(current => ({ ...current, pantry: [...current.pantry, { id: uid(), name: newPantry.trim(), checked: false, expiresOn: '' }] })); setNewPantry(''); }}><Plus size={14} /><input value={newPantry} onChange={event => setNewPantry(event.target.value)} placeholder="Add an item" aria-label="Add pantry item" /><button aria-label="Save pantry item"><ArrowRight size={15} /></button></form>
                </article>
              </div>
            </div>
          </section>}

          {page === 'Sport' && <section>
            <PageTitle eyebrow="MOVE IN YOUR OWN WAY" title="Find your rhythm." subtitle="Every walk, stretch, and workout counts." />
            <div className="sport-summary-grid">
              <SummaryCard icon={Activity} label="TOTAL DISTANCE" value={`${data.runs.reduce((sum, run) => sum + run.distance, 0).toFixed(1)}`} suffix="km" hint="from all recorded runs" />
              <SummaryCard icon={Activity} label="THIS WEEK" value={`${selectedWeekRunKm.toFixed(1)}`} suffix="km" hint={`${data.targets.weeklyRunningKm} km weekly target`} />
              <SummaryCard icon={Dumbbell} label="WORKOUTS THIS WEEK" value={`${selectedWeekWorkouts}`} suffix={` / ${data.targets.weeklyWorkouts}`} hint="your weekly movement goal" />
              <SummaryCard icon={Trophy} label="YEARLY GOAL" value={`${Math.round(data.runs.reduce((sum, run) => sum + run.distance, 0) / data.targets.yearlyKm * 100)}`} suffix="%" hint={`${data.targets.yearlyKm} km target`} />
            </div>
            <div className="sport-layout">
              <article className="card run-card"><div className="card-heading"><div><div className="eyebrow"><span className="eyebrow-dot green" /> OUT THE DOOR</div><h2>Running</h2></div><span className="soft-badge">PACE TRACKER</span></div>
                <form className="run-form" onSubmit={addRun}><label>Distance<input type="number" step="0.1" min="0.1" value={newRunDistance} onChange={event => setNewRunDistance(event.target.value)} placeholder="5.0" required /><span>km</span></label><label>Duration<input type="number" min="1" value={newRunMinutes} onChange={event => setNewRunMinutes(event.target.value)} placeholder="30" required /><span>min</span></label><label>Type<select value={newRunType} onChange={event => setNewRunType(event.target.value)}><option>Easy</option><option>Intervals</option><option>Long Run</option><option>Race</option></select></label><button className="button-primary" type="submit"><Plus size={15} /> Log run</button><input className="run-notes" value={newRunNotes} onChange={event => setNewRunNotes(event.target.value)} placeholder="A note about the run (optional)" aria-label="Run notes" /></form>
                <div className="chart-wrap run-chart"><ChartView kind="running" data={monthlyRunChart} /></div>
                <div className="section-subhead"><h3>Recent runs</h3><span>{data.runs.length} total</span></div>
                {data.runs.slice(0, 8).map(run => <div className="run-row" key={run.id}><div className="run-date-icon"><Activity size={16} /></div><button className="run-meta" onClick={() => editRun(run.id)} aria-label={`Edit ${run.type} run`}><strong>{run.type} run</strong><span>{formatDate(run.date, { month: 'short', day: 'numeric' })}{run.notes ? ` · ${run.notes}` : ''}</span></button><b>{run.distance} <small>km</small></b><span className="run-pace">{Math.floor(run.minutes / run.distance)}:{String(Math.round((run.minutes / run.distance % 1) * 60)).padStart(2, '0')} /km</span><ReorderButtons label={`${run.type} run`} onMove={direction => setData(current => ({ ...current, runs: reorderList(current.runs, run.id, direction) }))} /><button className="row-delete" aria-label="Delete run" onClick={() => { if (window.confirm('Delete this run?')) setData(current => ({ ...current, runs: current.runs.filter(item => item.id !== run.id) })); }}><Trash2 size={14} /></button></div>)}
                {!data.runs.length && <div className="empty-note">No runs recorded yet — log your first run above.</div>}
              </article>
              <div className="sport-side">
                <article className="card workouts-card"><div className="card-heading"><div><div className="eyebrow"><span className="eyebrow-dot lilac" /> SHOWED UP</div><h3>Workouts</h3></div><button className="icon-button tiny" aria-label="Add workout" onClick={addWorkout}><Plus size={16} /></button></div>
                  {data.workouts.map(workout => <div className="workout-row" key={workout.id}><div className="workout-icon"><Dumbbell size={17} /></div><button onClick={() => editWorkout(workout.id)} aria-label={`Edit ${workout.name}`}><strong>{workout.name}</strong><span>{formatDate(workout.date, { month: 'short', day: 'numeric' })} · {workout.detail}</span></button><ReorderButtons label={workout.name} onMove={direction => setData(current => ({ ...current, workouts: reorderList(current.workouts, workout.id, direction) }))} /><button className="row-delete" aria-label="Delete workout" onClick={() => { if (window.confirm('Delete this workout?')) setData(current => ({ ...current, workouts: current.workouts.filter(item => item.id !== workout.id) })); }}><X size={14} /></button></div>)}
                  {!data.workouts.length && <div className="empty-note">No workouts logged yet — add one with the + button.</div>}
                </article>
                <article className="card mobility-card"><div className="mobility-glow"><Flower2 size={22} /></div><div className="eyebrow">TAKE A BREATH</div><h3>Mobility & stretching</h3><p>Log a session whenever you stretch or move.</p><button className="button-secondary full-button" onClick={addWorkout}><Plus size={14} /> Add a mobility workout</button></article>
              </div>
            </div>
          </section>}

          {page === 'Week' && <section>
            <PageTitle eyebrow="MAKE SPACE FOR YOURSELF" title="Your week, gently mapped." subtitle="A plan is a suggestion, not a contract." />
            <div className="week-toolbar card"><button className="button-secondary" onClick={() => setWeekOffset(value => value - 1)}><ChevronLeft size={16} /> Previous</button><strong>{formatDate(weekDays[0], { month: 'short', day: 'numeric' })} — {formatDate(weekDays[6], { month: 'short', day: 'numeric', year: 'numeric' })}</strong><button className="button-secondary" onClick={() => setWeekOffset(value => value + 1)}>Next <ChevronRight size={16} /></button><button className="button-primary" onClick={syncGoogleCalendar} disabled={calendarBusy}>{calendarBusy ? <span className="spinner" /> : <CalendarDays size={15} />} Sync calendar</button></div>
            <div className="card week-card">
              <div className="week-grid">
                <div className="week-time-gutter"><div className="week-head-spacer" />{Array.from({ length: 14 }, (_, hour) => <div className="week-hour" key={hour}>{String(hour + 7).padStart(2, '0')}:00</div>)}</div>
                {weekDays.map(date => <div className="week-day-column" key={date}>
                  <button className={`week-day-header ${date === data.selectedDate ? 'selected' : ''}`} onClick={() => setData(current => ({ ...current, selectedDate: date }))}><span>{new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short' })}</span><b>{new Date(`${date}T12:00:00`).getDate()}</b></button>
                  <div className="week-slots" onDragOver={event => event.preventDefault()} onDrop={event => {
                    event.preventDefault();
                    const itemId = event.dataTransfer.getData('text/plain');
                    const rect = event.currentTarget.getBoundingClientRect();
                    const targetHour = Math.min(20, Math.max(7, 7 + Math.floor((event.clientY - rect.top) / 43)));
                    movePlanItem(itemId, date, targetHour);
                  }}>{Array.from({ length: 14 }, (_, hour) => <button key={hour} className="week-slot" onClick={() => {
                    const title = window.prompt(`Add an item at ${String(hour + 7).padStart(2, '0')}:00`, '');
                    if (title?.trim()) {
                      setData(current => {
                        const item: PlanItem = { id: uid(), title: title.trim(), time: `${String(hour + 7).padStart(2, '0')}:00`, period: hour < 5 ? 'Morning' : hour < 10 ? 'Afternoon' : 'Evening', done: false, color: colorNames[hour % colorNames.length], source: 'local' };
                        return { ...current, days: { ...current.days, [date]: { ...getDay(current, date), plans: [...getDay(current, date).plans, item] } } };
                      });
                    }
                  }} aria-label={`Add event ${String(hour + 7).padStart(2, '0')}:00 ${formatDate(date, { weekday: 'long' })}`} />)}
                  {getDay(data, date).plans.map(item => {
                    const hour = Number(item.time.slice(0, 2)) - 7;
                    if (hour < 0 || hour > 13) return null;
                    return <div className={`week-event ${item.source === 'google' ? 'google-event' : ''}`} key={item.id} draggable onDragStart={event => { event.dataTransfer.setData('text/plain', item.id); event.dataTransfer.effectAllowed = 'move'; }} style={{ top: `${hour * 43 + 3}px`, borderLeftColor: item.color }} title="Drag to move this time block"><b>{item.time}</b><span>{item.title}</span><button onClick={() => { setData(current => ({ ...current, selectedDate: date })); removePlan(item.id); }} aria-label={`Delete ${item.title}`}><X size={11} /></button></div>;
                  })}
                  </div>
                </div>)}
              </div>
            </div>
            <div className="calendar-note"><span className="calendar-dot" /> Planner blocks <span className="google-dot">G</span> Google events <button className="text-button" onClick={() => setPage('Me')}>Calendar settings <ArrowRight size={13} /></button></div>
          </section>}

          {page === 'Maps' && <section>
            <PageTitle eyebrow="LOOK A LITTLE FURTHER" title="A life with intention." subtitle="Your ideas don't have to be fully formed to have a place here." />
            <div className="map-toolbar card"><div><div className="eyebrow"><span className="eyebrow-dot lilac" /> YOUR MIND MAP</div><strong>Your ideas, in one place</strong></div><div className="map-actions"><form onSubmit={addNode}><Plus size={14} /><input value={newNode} onChange={event => setNewNode(event.target.value)} placeholder="Add a thought..." aria-label="New mind map idea" /><button aria-label="Add map idea"><ArrowRight size={15} /></button></form><button className="icon-button" onClick={() => setMapScale(Math.max(0.7, mapScale - 0.1))} aria-label="Zoom out">−</button><span>{Math.round(mapScale * 100)}%</span><button className="icon-button" onClick={() => setMapScale(Math.min(1.4, mapScale + 0.1))} aria-label="Zoom in">+</button></div></div>
            <div className="card mind-map-card" onPointerMove={event => {
              if (!draggingNode || !dragOrigin) return;
              const rect = event.currentTarget.getBoundingClientRect();
              const dx = (event.clientX - dragOrigin.x) / rect.width * 100;
              const dy = (event.clientY - dragOrigin.y) / rect.height * 100;
              setData(current => ({ ...current, nodes: current.nodes.map(node => node.id === draggingNode ? { ...node, x: Math.max(7, Math.min(93, node.x + dx)), y: Math.max(10, Math.min(90, node.y + dy)) } : node) }));
              setDragOrigin({ x: event.clientX, y: event.clientY });
            }} onPointerUp={() => { setDraggingNode(null); setDragOrigin(null); }}>
              <div className="map-canvas" style={{ transform: `scale(${mapScale})` }}>
                <svg className="map-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">{data.nodes.filter(node => node.id !== 'center').map(node => <line key={node.id} x1={50} y1={48} x2={node.x} y2={node.y} stroke={`${node.color}80`} strokeWidth=".22" strokeDasharray=".6 .6" />)}</svg>
                {!data.nodes.length && <div className="map-empty"><p>No ideas yet — start with the one on your mind.</p><button className="button-primary small" onClick={promptAddMindNode}><Plus size={14} /> Add your first idea</button></div>}
                {data.nodes.map(node => <div key={node.id} className={`mind-node ${node.id === 'center' ? 'center-node' : ''}`} style={{ left: `${node.x}%`, top: `${node.y}%`, '--node-color': node.color } as CSSProperties} onPointerDown={event => {
                  if (node.id === 'center') return;
                  event.currentTarget.setPointerCapture(event.pointerId);
                  setDraggingNode(node.id);
                  setDragOrigin({ x: event.clientX, y: event.clientY });
                }} onContextMenu={event => {
                  if (node.id === 'center') return;
                  event.preventDefault();
                  const color = window.prompt('Node color (six-digit hex)', node.color);
                  if (color && /^#[0-9a-f]{6}$/i.test(color)) setData(current => ({ ...current, nodes: current.nodes.map(entry => entry.id === node.id ? { ...entry, color } : entry) }));
                  else if (color) notify('Use a six-digit hex color such as #A78BFA.');
                }} onDoubleClick={() => {
                  const label = window.prompt('Rename this idea', node.label);
                  if (label?.trim()) setData(current => ({ ...current, nodes: current.nodes.map(entry => entry.id === node.id ? { ...entry, label: label.trim() } : entry) }));
                }} title="Drag to move · double click to rename">
                  <i />{node.label}{node.id !== 'center' && <><input className="node-color" type="color" value={node.color} aria-label={`Change ${node.label} color`} onPointerDown={event => event.stopPropagation()} onChange={event => setData(current => ({ ...current, nodes: current.nodes.map(entry => entry.id === node.id ? { ...entry, color: event.target.value } : entry) }))} /><button className="node-delete" onPointerDown={event => event.stopPropagation()} onClick={() => setData(current => ({ ...current, nodes: current.nodes.filter(entry => entry.id !== node.id) }))} aria-label={`Delete ${node.label}`}><X size={12} /></button></>}
                </div>)}
              </div>
              <div className="map-help">Drag ideas to move · double-click to rename · add branches with the box above</div>
            </div>
          </section>}

          {page === 'Review' && <section>
            <PageTitle eyebrow="NOTICE HOW FAR YOU'VE COME" title="A life, in little moments." subtitle="Progress isn't always loud. Sometimes it's just showing up again." />
            <div className="review-top-grid">
              <article className="card review-stat"><div className="eyebrow">DAYS IN YOUR STORY</div><strong>{reviewRecords.length}</strong><span>days with a little detail saved</span><div className="stat-decoration">✦</div></article>
              <article className="card review-stat"><div className="eyebrow">YEARLY RUNNING GOAL</div><strong>{Math.round(data.runs.filter(run => run.date.startsWith(`${heatmapYear}-`)).reduce((sum, run) => sum + run.distance, 0) / data.targets.yearlyKm * 100)}<small>%</small></strong><span>of {data.targets.yearlyKm} km</span><div className="stat-decoration">⌁</div></article>
              <article className="card review-stat"><div className="eyebrow">BOOKS FINISHED</div><strong>{data.books.filter(book => book.status === 'Finished').length}<small> / {data.targets.yearlyBooks}</small></strong><span>stories and ideas collected</span><div className="stat-decoration">◉</div></article>
              <article className="card review-stat"><div className="eyebrow">WORKOUTS LOGGED</div><strong>{data.workouts.filter(workout => workout.date.startsWith(`${heatmapYear}-`)).length}</strong><span>sessions to celebrate</span><div className="stat-decoration">✦</div></article>
              <article className="card review-stat"><div className="eyebrow">LONGEST STREAK</div><strong>{longestStreak}<small> days</small></strong><span>your best run of showing up</span><div className="stat-decoration">✧</div></article>
            </div>
            <div className="review-layout">
              <article className="card heatmap-card"><div className="card-heading"><div><div className="eyebrow"><span className="eyebrow-dot lilac" /> YOUR YEAR, AT A GLANCE</div><h2>Days that made a difference</h2></div><select value={heatmapYear} onChange={event => setHeatmapYear(Number(event.target.value))} aria-label="Heatmap year">{[2025, 2026, 2027].map(year => <option value={year} key={year}>{year}</option>)}</select></div>
                <div className="heatmap-scroll"><div className="heatmap-months">{Array.from({ length: 12 }, (_, month) => <span key={month}>{new Date(heatmapYear, month, 1).toLocaleDateString(undefined, { month: 'short' })}</span>)}</div><div className="heatmap-grid">{Array.from({ length: 53 * 7 }, (_, index) => {
                  const date = new Date(heatmapYear, 0, 1);
                  date.setDate(date.getDate() + index - new Date(heatmapYear, 0, 1).getDay());
                  const key = localDate(date);
                  const record = data.days[key];
                  const intensity = record ? Math.min(4, Math.max(1, Math.round(record.plans.filter(item => item.done).length + (record.journal ? 1 : 0) + (record.water >= data.targets.water ? 1 : 0)))) : 0;
                  return <button key={index} className={`heat-day intensity-${intensity}`} title={`${formatDate(key)}${record ? ` · ${record.plans.filter(item => item.done).length} plans complete` : ''}`} onClick={() => { if (record) { setData(current => ({ ...current, selectedDate: key })); setPage('Today'); } }} />;
                })}</div></div>
                <div className="heatmap-legend"><span>Less</span>{[0, 1, 2, 3, 4].map(level => <i className={`intensity-${level}`} key={level} />)}<span>More</span><small>Choose a day to revisit it</small></div>
              </article>
              <article className="card trend-card"><div className="card-heading"><div><div className="eyebrow"><span className="eyebrow-dot green" /> MAKING ROOM TO MOVE</div><h3>Running, month by month</h3></div><Activity size={17} className="muted-icon" /></div>
                <div className="chart-wrap trend-chart"><ChartView kind="review-running" data={monthlyRunChart} /></div>
                <div className="trend-caption"><span>Total distance logged</span><b>{data.runs.reduce((sum, run) => sum + run.distance, 0).toFixed(1)} km</b></div>
              </article>
            </div>
            <div className="review-averages">
              <article className="card"><span>AVG. SLEEP</span><strong>{averageSleep.toFixed(1)}<small> hrs</small></strong></article>
              <article className="card"><span>AVG. CALORIES</span><strong>{Math.round(averageCalories).toLocaleString()}<small> kcal</small></strong></article>
              <article className="card"><span>AVG. PROTEIN</span><strong>{Math.round(averageProtein)}<small> g</small></strong></article>
              <article className="card"><span>WATER GOAL HIT</span><strong>{waterRate}<small>%</small></strong></article>
              <article className="card"><span>HABIT CONSISTENCY</span><strong>{habitConsistency}<small>%</small></strong></article>
            </div>
            <article className="card nutrition-trend-card"><div className="card-heading"><div><div className="eyebrow"><span className="eyebrow-dot peach" /> FUEL & REST, OVER TIME</div><h2>Monthly averages · {heatmapYear}</h2></div><span className="soft-badge">BASED ON LOGGED DAYS</span></div>
              <div className="chart-wrap nutrition-trend-chart"><ChartView kind="nutrition" data={reviewMonthlyChart} /></div>
            </article>
            <div className="card journal-timeline"><div className="card-heading"><div><div className="eyebrow"><span className="eyebrow-dot amber" /> NOTES TO YOURSELF</div><h2>One line at a time</h2></div><span className="count-pill">{Object.values(data.days).filter(record => record.journal.trim()).length} memories</span></div>
              {Object.values(data.days).filter(record => record.journal.trim()).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20).map(record => <button className="timeline-row" key={record.date} onClick={() => { setData(current => ({ ...current, selectedDate: record.date })); setPage('Today'); }}><span className="timeline-date">{formatDate(record.date, { month: 'short', day: 'numeric' })}</span><span className="timeline-copy">{record.journal}</span><ArrowUpRight size={14} /></button>)}
              {!Object.values(data.days).some(record => record.journal.trim()) && <div className="empty-note">A blank page for memories that aren't here yet.</div>}
            </div>
          </section>}

          {page === 'Me' && <section>
            <PageTitle eyebrow="THE PERSON BEHIND THE PLANS" title="A little more you." subtitle="Check in with the big picture, one small adjustment at a time." />
            <div className="me-tabs"><button className="me-tab active" onClick={() => document.getElementById('life-wheel-section')?.scrollIntoView({ behavior: 'smooth' })}><Heart size={15} /> Life wheel</button><button className="me-tab" onClick={() => document.getElementById('bookshelf-section')?.scrollIntoView({ behavior: 'smooth' })}><BookOpen size={15} /> Bookshelf</button><button className="me-tab" onClick={() => document.getElementById('settings-area')?.scrollIntoView({ behavior: 'smooth' })}><Settings2 size={15} /> Settings</button></div>
            <div className="me-layout">
              <article className="card wheel-card" id="life-wheel-section"><div className="card-heading"><div><div className="eyebrow"><span className="eyebrow-dot lilac" /> THE WHOLE PICTURE</div><h2>Life wheel</h2></div><button className="icon-button tiny" aria-label="Save wheel snapshot" disabled={!data.areas.length} onClick={() => setData(current => ({ ...current, snapshots: [...current.snapshots, { date: current.selectedDate, scores: Object.fromEntries(current.areas.map(area => [area.name, area.score])) }] }))}><Upload size={15} /></button></div>
                <p className="section-description">Not a grade — just a snapshot of how things feel today.</p>
                <div className="chart-wrap radar-chart"><ChartView kind="life-wheel" data={data.areas} /></div>
                {data.areas.length
                  ? <div className="lowest-area"><Sparkles size={15} /><span>Your gentlest nudge might be <b>{[...data.areas].sort((a, b) => a.score - b.score)[0]?.name}</b></span></div>
                  : <div className="empty-note">No life areas yet. Add your first category to begin.</div>}
                <button className="button-primary full-button" disabled={!data.areas.length} onClick={() => setData(current => ({ ...current, snapshots: [...current.snapshots, { date: current.selectedDate, scores: Object.fromEntries(current.areas.map(area => [area.name, area.score])) }] }))}>Save this snapshot <ArrowRight size={14} /></button>
                {data.snapshots.length > 0 && <div className="snapshot-list"><div className="eyebrow">PAST SNAPSHOTS</div>{data.snapshots.slice(-5).reverse().map(snapshot => <div key={`${snapshot.date}-${Object.values(snapshot.scores).join('-')}`}><span>{formatDate(snapshot.date, { month: 'short', day: 'numeric', year: 'numeric' })}</span><b>Average {((Object.values(snapshot.scores).reduce((a, b) => a + b, 0)) / (Object.values(snapshot.scores).length || 1)).toFixed(1)} / 10</b></div>)}</div>}
              </article>
              <div className="me-side">
                <article className="card life-areas-card"><div className="card-heading"><div><div className="eyebrow">HOW DOES IT FEEL?</div><h3>Your life areas</h3></div><button className="icon-button tiny" aria-label="Add life area" onClick={addLifeArea}><Plus size={16} /></button></div>
                  {data.areas.map(area => <div className="area-row" key={area.id}><span className="area-dot" style={{ background: area.color }} /><button className="area-name" onClick={() => { const name = window.prompt('Edit life area', area.name); if (name?.trim()) setData(current => ({ ...current, areas: current.areas.map(item => item.id === area.id ? { ...item, name: name.trim() } : item) })); }}>{area.name}</button><input type="range" min="1" max="10" value={area.score} aria-label={`${area.name} score`} onChange={event => setData(current => ({ ...current, areas: current.areas.map(item => item.id === area.id ? { ...item, score: Number(event.target.value) } : item) }))} /><input className="mini-color" type="color" value={area.color} aria-label={`${area.name} color`} onChange={event => setData(current => ({ ...current, areas: current.areas.map(item => item.id === area.id ? { ...item, color: event.target.value } : item) }))} /><b>{area.score}</b><ReorderButtons label={area.name} onMove={direction => setData(current => ({ ...current, areas: reorderList(current.areas, area.id, direction) }))} /><button className="row-delete" aria-label={`Delete life area ${area.name}`} onClick={() => { if (window.confirm(`Delete life area "${area.name}"?`)) setData(current => ({ ...current, areas: current.areas.filter(item => item.id !== area.id) })); }}><X size={14} /></button></div>)}
                  {!data.areas.length && <div className="empty-note">No categories yet — add a life area above.</div>}
                </article>
                <article className="card bookshelf-card" id="bookshelf-section"><div className="card-heading"><div><div className="eyebrow"><span className="eyebrow-dot amber" /> STORIES YOU'RE KEEPING</div><h3>Your bookshelf</h3></div><span className="count-pill">{data.books.length} books</span></div>
                  <div className="book-filters">{(['All', 'To Read', 'Reading', 'Finished'] as const).map(filter => <button key={filter} className={bookFilter === filter ? 'selected' : ''} onClick={() => setBookFilter(filter)}>{filter}</button>)}</div>
                  {data.books.filter(book => bookFilter === 'All' || book.status === bookFilter).map(book => <div className="library-book" key={book.id}><div className="book-spine" style={{ background: colorNames[data.books.indexOf(book) % colorNames.length] }}><BookOpen size={17} /></div><div className="library-book-main"><button className="book-edit" onClick={() => editBook(book)}>{book.title} <span>· {book.author}</span></button><div className="library-book-controls"><select aria-label={`${book.title} reading status`} value={book.status} onChange={event => setData(current => ({ ...current, books: current.books.map(item => item.id === book.id ? { ...item, status: event.target.value as Book['status'] } : item) }))}><option>To Read</option><option>Reading</option><option>Finished</option></select><span>{book.currentPage}/{book.pages} pages</span><select aria-label={`${book.title} rating`} value={book.rating} onChange={event => setData(current => ({ ...current, books: current.books.map(item => item.id === book.id ? { ...item, rating: Number(event.target.value) } : item) }))}><option value={0}>No rating</option>{[1, 2, 3, 4, 5].map(rating => <option value={rating} key={rating}>{rating} ★</option>)}</select></div><input type="range" min="0" max={book.pages} value={book.currentPage} aria-label={`${book.title} page progress`} onChange={event => setData(current => ({ ...current, books: current.books.map(item => item.id === book.id ? { ...item, currentPage: Number(event.target.value) } : item) }))} /></div><ReorderButtons label={book.title} onMove={direction => setData(current => ({ ...current, books: reorderList(current.books, book.id, direction) }))} /><button className="row-delete" aria-label={`Delete ${book.title}`} onClick={() => { if (window.confirm(`Remove "${book.title}" from your bookshelf?`)) setData(current => ({ ...current, books: current.books.filter(item => item.id !== book.id) })); }}><Trash2 size={14} /></button></div>)}
                  {!data.books.length && <div className="empty-note">Your bookshelf is empty — add a book below.</div>}
                  <form className="small-add-form" onSubmit={addBook}><Plus size={14} /><input value={newBookTitle} onChange={event => setNewBookTitle(event.target.value)} placeholder="Add a book to your list" aria-label="Add a book" /><button aria-label="Save book"><ArrowRight size={15} /></button></form>
                </article>
              </div>
            </div>
            <SettingsPanel data={data} theme={theme} cloudUser={cloudUser} email={authEmail} password={authPassword} setEmail={setAuthEmail} setPassword={setAuthPassword} changeTheme={changeTheme} changeTarget={changeTarget} saveThemePreset={saveThemePreset} deleteThemePreset={deleteThemePreset} notify={notify} signIn={signIn} signUp={signUp} signOut={signOut} googleConnected={calendarConnected} connectGoogle={handleGoogleConnect} disconnectGoogle={disconnectGoogleCalendar} syncGoogle={syncGoogleCalendar} calendarList={calendarList} visibleCalendars={visibleCalendars} setVisibleCalendars={persistCalendarSelection} exportBackup={exportBackup} importBackup={importBackup} clearAllData={clearAllData} />
          </section>}
        </div>
        <footer className="app-footer"><span>Made for the life you're actually living.</span><span><i className={`footer-dot ${syncState}`} />{cloudUser ? 'Your days are syncing' : 'Your days stay on this device'}</span></footer>
      </main>
      <nav className="mobile-nav" aria-label="Mobile navigation">{pages.map(item => {
        const Icon = item.icon;
        return <button key={item.name} onClick={() => setPage(item.name)} className={page === item.name ? 'active' : ''} aria-label={item.name}><Icon size={19} /><span>{item.name === 'Nutrition' ? 'Food' : item.name === 'Review' ? 'Review' : item.name}</span></button>;
      })}</nav>
      {toast && <div role="status" className="toast"><CheckCircle2 size={16} />{toast}</div>}
    </div>
  );
}

function PageTitle({ eyebrow, title, subtitle }: { eyebrow: string; title: string; subtitle: string }) {
  return <div className="page-heading other-heading"><div className="eyebrow"><span className="eyebrow-dot" />{eyebrow}</div><h1>{title.replace(/\.+$/, '')}<span className="heading-period">.</span></h1><p className="subheading">{subtitle}</p></div>;
}

function SummaryCard({ icon: Icon, label, value, suffix, hint }: { icon: typeof Activity; label: string; value: string; suffix: string; hint: string }) {
  return <article className="card summary-card"><div className="summary-icon"><Icon size={17} /></div><div className="eyebrow">{label}</div><div className="summary-value">{value}<small> {suffix}</small></div><span>{hint}</span></article>;
}

function ReorderButtons({ label, onMove }: { label: string; onMove: (direction: -1 | 1) => void }) {
  return <div className="move-controls">
    <button aria-label={`Move ${label} up`} title="Move up" onClick={() => onMove(-1)}><ChevronUp size={13} /></button>
    <button aria-label={`Move ${label} down`} title="Move down" onClick={() => onMove(1)}><ChevronDown size={13} /></button>
  </div>;
}

function SettingsPanel({
  data, theme, cloudUser, email, password, setEmail, setPassword, changeTheme, changeTarget,
  saveThemePreset, deleteThemePreset,
  notify, signIn, signUp, signOut, googleConnected, connectGoogle, syncGoogle, calendarList,
  disconnectGoogle, visibleCalendars, setVisibleCalendars, exportBackup, importBackup, clearAllData,
}: {
  data: PlannerData;
  theme: ThemeSettings;
  cloudUser: { id: string; email?: string } | null;
  email: string;
  password: string;
  setEmail: (value: string) => void;
  setPassword: (value: string) => void;
  changeTheme: (updates: Partial<ThemeSettings>) => void;
  changeTarget: (key: keyof PlannerData['targets'], value: number | string) => void;
  saveThemePreset: (name: string) => void;
  deleteThemePreset: (name: string) => void;
  notify: (message: string) => void;
  signIn: (event: FormEvent) => void;
  signUp: () => void;
  signOut: () => void;
  googleConnected: boolean;
  connectGoogle: () => Promise<void>;
  disconnectGoogle: () => Promise<void>;
  syncGoogle: () => Promise<void>;
  calendarList: Array<{ id: string; summary: string; color: string }>;
  visibleCalendars: string[];
  setVisibleCalendars: (ids: string[]) => void;
  exportBackup: () => void;
  importBackup: (event: ChangeEvent<HTMLInputElement>) => void;
  clearAllData: () => Promise<void>;
}) {
  const preset = (name: string, colors: Partial<ThemeSettings>) => ({
    name,
    theme: { ...theme, ...colors },
  });
  const presets = [
    preset('Midnight', { mode: 'Dark', bgColor: '#0b0f19', cardColor: '#151b29', accentPrimary: '#a78bfa', accentSecondary: '#efbd69' }),
    preset('Lavender dusk', { mode: 'Custom', bgColor: '#171425', cardColor: '#211c34', accentPrimary: '#c4a4ff', accentSecondary: '#f0bb9b' }),
    preset('Olive & ink', { mode: 'Custom', bgColor: '#111714', cardColor: '#1b2420', accentPrimary: '#a1c88c', accentSecondary: '#e5c27b' }),
  ];
  return   <div className="settings-area" id="settings-area">
    <PageTitle eyebrow="MAKE IT FEEL LIKE YOUR SPACE" title="Settings & appearance." subtitle="Your planner should feel like yours, not another app to keep up with." />
    <div className="settings-grid">
      <article className="card settings-card"><div className="card-heading"><div><div className="eyebrow"><span className="eyebrow-dot lilac" /> YOUR WAY OF SEEING IT</div><h2>Appearance</h2></div><Sparkles size={17} className="muted-icon" /></div>
        <div className="setting-row"><div><strong>Color mode</strong><span>Pick a starting point for your canvas.</span></div><div className="segmented-control">{(['Dark', 'Light', 'Custom'] as const).map(mode => <button key={mode} className={theme.mode === mode ? 'active' : ''} onClick={() => changeTheme({ mode })}>{mode === 'Dark' ? <Moon size={14} /> : mode === 'Light' ? <Sun size={14} /> : <Sparkles size={14} />}{mode}</button>)}</div></div>
        <div className="theme-colors">{([
          ['Background', 'bgColor'], ['Glass surface', 'cardColor'], ['Card border', 'cardBorder'], ['Primary accent', 'accentPrimary'], ['Warm highlight', 'accentSecondary'], ['Main text', 'textPrimary'], ['Muted text', 'textMuted'],
        ] as const).map(([label, key]) => <label className="color-control" key={key}><span>{label}</span><input type="color" value={theme[key].length === 9 ? theme[key].slice(0, 7) : theme[key]} onChange={event => changeTheme({ [key]: key === 'cardBorder' ? `${event.target.value}24` : event.target.value })} aria-label={label} /></label>)}</div>
        <label className="setting-slider"><span>Glass opacity <b>{theme.glassOpacity}%</b></span><input type="range" min="35" max="100" value={theme.glassOpacity} onChange={event => changeTheme({ glassOpacity: Number(event.target.value) })} /></label>
        <label className="setting-slider"><span>Glass blur <b>{theme.blur}px</b></span><input type="range" min="0" max="32" value={theme.blur} onChange={event => changeTheme({ blur: Number(event.target.value) })} /></label>
        <label className="setting-slider"><span>Card roundness <b>{theme.radius}px</b></span><input type="range" min="8" max="32" value={theme.radius} onChange={event => changeTheme({ radius: Number(event.target.value) })} /></label>
        <div className="setting-row"><div><strong>Type style</strong><span>A little choice of personality.</span></div><select value={theme.font} onChange={event => changeTheme({ font: event.target.value })}><option>DM Sans</option><option>Manrope</option><option>Georgia</option></select></div>
        <div className="preset-list"><div className="eyebrow">A FEW STARTING POINTS</div>{presets.map(item => <button key={item.name} onClick={() => changeTheme(item.theme)}><span className="preset-swatch" style={{ background: item.theme.bgColor, borderColor: item.theme.accentPrimary }}><i style={{ background: item.theme.accentSecondary }} /></span>{item.name}<ArrowRight size={14} /></button>)}
          {(data.themePresets ?? []).map(item => <div className="custom-preset-row" key={item.name}><button onClick={() => changeTheme(item.theme)}><span className="preset-swatch" style={{ background: item.theme.bgColor, borderColor: item.theme.accentPrimary }}><i style={{ background: item.theme.accentSecondary }} /></span>{item.name}<ArrowRight size={14} /></button><button className="row-delete" aria-label={`Delete ${item.name} theme preset`} onClick={() => deleteThemePreset(item.name)}><Trash2 size={13} /></button></div>)}
        </div>
        <button className="button-secondary full-button" onClick={() => {
          const name = window.prompt('Name this theme preset');
          if (name?.trim()) {
            saveThemePreset(name.trim());
            notify(`Theme preset "${name.trim()}" saved`);
          }
        }}><Plus size={14} /> Save current as a preset</button>
      </article>

      <div className="settings-stack">
        <article className="card settings-card"><div className="card-heading"><div><div className="eyebrow"><span className="eyebrow-dot amber" /> YOUR OWN MEASURES</div><h2>Targets & countdown</h2></div><Target size={17} className="muted-icon" /></div>
          <div className="target-grid">{([
            ['Calories', 'calories', 'kcal'], ['Protein', 'protein', 'g'], ['Carbs', 'carbs', 'g'], ['Fat', 'fat', 'g'], ['Added sugar limit', 'sugar', 'g'], ['Water glasses', 'water', 'glasses'], ['Sleep hours', 'sleep', 'hours'], ['Books this year', 'yearlyBooks', 'books'], ['Running this year', 'yearlyKm', 'km'], ['Weekly running', 'weeklyRunningKm', 'km'], ['Weekly workouts', 'weeklyWorkouts', 'sessions'],
          ] as const).map(([label, key, unit]) => <label className="target-field" key={key}><span>{label}</span><div><input type="number" min="1" value={data.targets[key]} onChange={event => changeTarget(key, Math.max(1, Number(event.target.value)))} /><small>{unit}</small></div></label>)}</div>
          <div className="setting-row countdown-settings"><div><strong>Countdown</strong><span>What are you looking forward to?</span></div><input type="text" value={data.targets.countdownTitle} onChange={event => changeTarget('countdownTitle', event.target.value)} aria-label="Countdown title" /></div>
          <label className="setting-row countdown-date"><span><strong>Its date</strong></span><input type="date" value={data.targets.countdownDate} onChange={event => changeTarget('countdownDate', event.target.value)} /></label>
        </article>
        <article className="card settings-card"><div className="card-heading"><div><div className="eyebrow"><span className="eyebrow-dot blue" /> YOUR DAYS, WHEREVER YOU ARE</div><h2>Cloud & calendar</h2></div><Cloud size={18} className="muted-icon" /></div>
          {cloudUser ? <div className="cloud-connected"><div className="connected-mark"><Check size={15} /></div><div><strong>Synced to your account</strong><span>{cloudUser.email}</span></div><button className="button-secondary" onClick={signOut}>Sign out</button></div> : <form className="auth-form" onSubmit={signIn}><p>Optional cloud sync keeps your planner available on every device. Without Supabase setup, everything stays local.</p><input type="email" placeholder="Email address" value={email} onChange={event => setEmail(event.target.value)} aria-label="Email address" required /><input type="password" placeholder="Password" value={password} onChange={event => setPassword(event.target.value)} aria-label="Password" minLength={6} required /><div className="auth-buttons"><button className="button-primary" type="submit">Sign in</button><button className="button-secondary" type="button" onClick={signUp}>Create account</button></div></form>}
          <div className="integration-row"><div className="google-g">G</div><div><strong>Google Calendar</strong><span>{googleConnected ? 'Connected · Calendar scope granted' : 'Two-way sync through Supabase OAuth'}</span></div>{googleConnected && <button className="button-secondary" onClick={() => { void disconnectGoogle(); }}>Disconnect</button>}<button className="button-secondary" onClick={() => { void connectGoogle(); }}>{googleConnected ? 'Reconnect' : 'Connect'}</button></div>
          <button className="button-secondary full-button calendar-sync-button" onClick={() => { void syncGoogle(); }}><CalendarDays size={15} /> Sync calendars now</button>
          {calendarList.length > 0 && <div className="calendar-select-list"><div className="eyebrow">VISIBLE CALENDARS</div>{calendarList.map(calendar => <label key={calendar.id}><input type="checkbox" checked={visibleCalendars.includes(calendar.id)} onChange={event => setVisibleCalendars(event.target.checked ? [...visibleCalendars, calendar.id] : visibleCalendars.filter(id => id !== calendar.id))} /><i style={{ background: calendar.color }} />{calendar.summary}</label>)}</div>}
        </article>
        <article className="card settings-card backup-card"><div className="card-heading"><div><div className="eyebrow">YOUR DATA BELONGS TO YOU</div><h3>Back up & restore</h3></div><CloudOff size={17} className="muted-icon" /></div><p>Download a complete JSON copy, or restore from an earlier backup.</p><div className="backup-actions"><button className="button-secondary" onClick={exportBackup}><ArrowDown size={14} /> Export JSON</button><label className="button-secondary import-button"><Upload size={14} /> Import JSON<input type="file" accept="application/json,.json" onChange={importBackup} /></label></div></article>
        <article className="card settings-card backup-card"><div className="card-heading"><div><div className="eyebrow">START FRESH</div><h3>Clear all data</h3></div><Trash2 size={17} className="muted-icon" /></div><p>Remove your planner data from this device{cloudUser ? ' and your signed-in account' : ''}. This cannot be undone.</p><button className="button-secondary button-danger full-button" onClick={() => { void clearAllData(); }}><Trash2 size={14} /> Reset / Clear All Data</button></article>
      </div>
    </div>
  </div>;
}

export default App;
