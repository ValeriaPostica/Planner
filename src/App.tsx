import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type CSSProperties, type FormEvent } from 'react';
import {
  Activity, Apple, ArrowDown, ArrowRight, ArrowUpRight, BookOpen,
  Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Cloud, CloudOff,
  Droplets, Dumbbell, Flame, Flower2, Heart, Map, Menu, Moon, MoreHorizontal,
  Plus, Search, Settings2, Sparkles, Star, Sun, Target, Trash2, TrendingUp,
  Trophy, Upload, X,
} from 'lucide-react';
import type { Book, DayRecord, Habit, MindNode, NavPage, NutritionTotals, PlanItem, PlannerData, Streak, ThemeSettings, TodoItem } from './types';
import type { ChartKind, ChartPoint } from './components/PlannerChart';
import { createDefaultData, localDate } from './services/defaults';
import { clearPlannerData, loadPlannerData, savePlannerData, supabase } from './services/supabase';

const PlannerChart = lazy(() => import('./components/PlannerChart'));
const pages: Array<{ name: NavPage; icon: typeof Sun }> = [
  { name: 'Today', icon: Sun }, { name: 'Nutrition', icon: Apple }, { name: 'Sport', icon: Activity },
  { name: 'Maps', icon: Map }, { name: 'Review', icon: TrendingUp },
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
const emptyNutrition = (): NutritionTotals => ({ calories: 0, protein: 0, carbs: 0, fat: 0, sugar: 0, note: '' });
const emptyDay = (date: string): DayRecord => ({ date, water: 0, sleep: 0, mood: 3, journal: '', plans: [] });
const getDay = (data: PlannerData, date: string): DayRecord => data.days[date] ?? emptyDay(date);
const isPlannerData = (value: unknown): value is PlannerData =>
  typeof value === 'object' && value !== null && 'version' in value && value.version === 1 && 'days' in value;
const normalizePlannerData = (saved: PlannerData): PlannerData => {
  const defaults = createDefaultData();
  const legacy = saved as PlannerData & {
    days: Record<string, DayRecord & {
      meals?: Array<{ calories: number; protein: number; carbs: number; fat: number; sugar: number }>;
    }>;
  };
  const days = Object.fromEntries(Object.entries(legacy.days).map(([date, record]) => {
    const migratedNutrition = record.nutrition
      ? { ...emptyNutrition(), ...record.nutrition }
      : record.meals?.length
      ? record.meals.reduce<NutritionTotals>((sum, meal) => ({
        ...sum,
        calories: sum.calories + meal.calories,
        protein: sum.protein + meal.protein,
        carbs: sum.carbs + meal.carbs,
        fat: sum.fat + meal.fat,
        sugar: sum.sugar + meal.sugar,
      }), emptyNutrition())
      : undefined;
    return [date, {
      date: record.date ?? date,
      water: record.water ?? 0,
      sleep: record.sleep ?? 0,
      sleepLogged: record.sleepLogged ?? (record.sleep ?? 0) > 0,
      sleepQuality: record.sleepQuality,
      bedtime: record.bedtime,
      wakeTime: record.wakeTime,
      mood: record.mood ?? 3,
      journal: record.journal ?? '',
      plans: (record.plans ?? []).map(item => ({
        id: item.id,
        title: item.title,
        time: item.time,
        period: item.period,
        done: item.done,
        color: item.color,
      })),
      ...(migratedNutrition ? { nutrition: migratedNutrition } : {}),
    }];
  }));
  return {
    version: 1,
    selectedDate: todayKey(),
    targets: { ...defaults.targets, ...saved.targets },
    theme: { ...defaults.theme, ...saved.theme },
    themePresets: saved.themePresets ?? [],
    days,
    todos: saved.todos ?? [],
    habits: saved.habits ?? [],
    habitChecks: saved.habitChecks ?? {},
    streaks: saved.streaks ?? [],
    runs: saved.runs ?? [],
    workouts: saved.workouts ?? [],
    books: saved.books ?? [],
    areas: saved.areas ?? [],
    snapshots: saved.snapshots ?? [],
    nodes: saved.nodes ?? [],
  };
};
const colorNames = ['#a78bfa', '#efbd69', '#7fc9bc', '#ef9ac1', '#7dacf5', '#f08c83'];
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
  const toastTimer = useRef<number | undefined>(undefined);
  const [cloudUser, setCloudUser] = useState<{ id: string; email?: string } | null>(null);
  const [syncState, setSyncState] = useState<'local' | 'saving' | 'saved' | 'error'>('local');
  const [cloudReady, setCloudReady] = useState(!supabase);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [brainDump, setBrainDump] = useState('');
  const [dumpTarget, setDumpTarget] = useState<'plan' | 'todo'>('plan');
  const [newPlan, setNewPlan] = useState('');
  const [newPlanPeriod, setNewPlanPeriod] = useState<PlanItem['period']>('Morning');
  const [newTodo, setNewTodo] = useState('');
  const [newRunDistance, setNewRunDistance] = useState('');
  const [newRunMinutes, setNewRunMinutes] = useState('');
  const [newRunType, setNewRunType] = useState('Easy');
  const [newRunNotes, setNewRunNotes] = useState('');
  const [newBookTitle, setNewBookTitle] = useState('');
  const [newHabit, setNewHabit] = useState('');
  const [newStreak, setNewStreak] = useState('');
  const [newNode, setNewNode] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [bookFilter, setBookFilter] = useState<'All' | Book['status']>('All');
  const [heatmapYear, setHeatmapYear] = useState(new Date().getFullYear());
  const [mapScale, setMapScale] = useState(1);
  const [draggingNode, setDraggingNode] = useState<string | null>(null);
  const [dragOrigin, setDragOrigin] = useState<{ x: number; y: number } | null>(null);

  const day = getDay(data, data.selectedDate);
  const donePlans = day.plans.filter(item => item.done).length;
  const doneTodos = data.todos.filter(item => item.date === data.selectedDate && item.done).length;
  const completed = donePlans + doneTodos;
  const totalItems = day.plans.length + data.todos.filter(item => item.date === data.selectedDate).length;
  const completion = totalItems ? Math.round((completed / totalItems) * 100) : 0;
  const totals = day.nutrition ?? emptyNutrition();
  const sleepShortfall = Math.max(0, data.targets.sleep - day.sleep);
  const sleepStatus = !day.sleepLogged
    ? 'Not logged'
    : sleepShortfall === 0
      ? 'Target hit'
      : `${sleepShortfall % 1 === 0 ? sleepShortfall.toFixed(0) : sleepShortfall.toFixed(1)}h short`;
  const nutritionFields = [
    ['Calories', 'calories', 'kcal', 'var(--accent-secondary)'],
    ['Protein', 'protein', 'g', 'var(--accent-primary)'],
    ['Carbs', 'carbs', 'g', 'var(--accent-secondary)'],
    ['Fat', 'fat', 'g', 'var(--accent-primary)'],
    ['Added sugar', 'sugar', 'g', 'var(--accent-secondary)'],
  ] as const;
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
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 2600);
  }, []);
  const confirmChange = (question: string, action: () => void, message: string) => {
    if (!window.confirm(question)) return;
    action();
    notify(message);
  };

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
    let lastKnownDate = todayKey();
    const updateToLocalToday = () => {
      const currentDate = todayKey();
      if (currentDate === lastKnownDate) return;
      lastKnownDate = currentDate;
      setData(current => ({ ...current, selectedDate: currentDate }));
    };
    const interval = window.setInterval(updateToLocalToday, 60_000);
    document.addEventListener('visibilitychange', updateToLocalToday);
    window.addEventListener('focus', updateToLocalToday);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', updateToLocalToday);
      window.removeEventListener('focus', updateToLocalToday);
    };
  }, []);

  useEffect(() => {
    if (!supabase) return;
    void supabase.auth.getSession().then(async ({ data: sessionData }) => {
      const user = sessionData.session?.user;
      if (user) {
        setCloudUser({ id: user.id, email: user.email });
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
  const saveThemePreset = (name: string) => setData(current => ({
    ...current,
    themePresets: [...(current.themePresets ?? []).filter(preset => preset.name !== name), { name, theme: current.theme }],
  }));
  const deleteThemePreset = (name: string) => confirmChange(`Delete theme preset "${name}"?`, () => setData(current => ({
    ...current, themePresets: (current.themePresets ?? []).filter(preset => preset.name !== name),
  })), 'Theme preset deleted');

  const addPlan = (title: string, period: PlanItem['period'] = 'Morning', time?: string) => {
    const clean = title.trim();
    if (!clean) return;
    const item: PlanItem = { id: uid(), title: clean, time: time ?? '09:00', period, done: false, color: colorNames[day.plans.length % colorNames.length] };
    updateDay(data.selectedDate, current => ({ ...current, plans: [...current.plans, item] }));
    notify('Plan item added');
  };
  const addTodo = (title: string) => {
    if (!title.trim()) return;
    const item: TodoItem = { id: uid(), title: title.trim(), done: false, date: data.selectedDate };
    setData(current => ({ ...current, todos: [item, ...current.todos] }));
    notify('To-do added');
  };
  const togglePlan = (id: string) => updateDay(data.selectedDate, current => ({
    ...current, plans: current.plans.map(item => item.id === id ? { ...item, done: !item.done } : item),
  }));
  const removePlan = (id: string) => updateDay(data.selectedDate, current => ({
    ...current, plans: current.plans.filter(plan => plan.id !== id),
  }));
  const updateNutrition = (key: keyof NutritionTotals, value: number | string) => updateDay(data.selectedDate, current => ({
    ...current,
    nutrition: { ...emptyNutrition(), ...current.nutrition, [key]: value },
  }));
  const updateSleep = (value: number) => updateDay(data.selectedDate, current => ({
    ...current,
    sleep: Math.min(12, Math.max(0, Math.round(value * 2) / 2)),
    sleepLogged: true,
  }));
  const addHabit = () => {
    if (!newHabit.trim()) return;
    const habit: Habit = { id: uid(), name: newHabit.trim(), icon: '✦', color: colorNames[data.habits.length % colorNames.length] };
    setData(current => ({ ...current, habits: [...current.habits, habit] }));
    setNewHabit('');
    notify('Habit added');
  };
  const addStreak = () => {
    if (!newStreak.trim()) return;
    const streak: Streak = { id: uid(), name: newStreak.trim(), days: 0, best: 0 };
    setData(current => ({ ...current, streaks: [...current.streaks, streak] }));
    setNewStreak('');
    notify('Streak added');
  };
  const addWorkout = () => {
    const name = window.prompt('Workout name');
    if (!name?.trim()) return;
    const detail = window.prompt('Exercises, sets, and notes', '');
    if (detail !== null) setData(current => ({
      ...current,
      workouts: [{ id: uid(), date: current.selectedDate, name: name.trim(), detail }, ...current.workouts],
    }));
    if (detail !== null) notify('Workout added');
  };
  const addLifeArea = () => {
    const name = window.prompt('Name a life area');
    if (name?.trim()) {
      setData(current => ({
        ...current,
        areas: [...current.areas, { id: uid(), name: name.trim(), score: 5, color: colorNames[current.areas.length % colorNames.length] }],
      }));
      notify('Life area added');
    }
  };
  const saveLifeSnapshot = () => {
    if (!data.areas.length) return;
    setData(current => ({ ...current, snapshots: [...current.snapshots, { date: current.selectedDate, scores: Object.fromEntries(current.areas.map(area => [area.name, area.score])) }] }));
    notify('Life wheel snapshot saved');
  };
  const addMindNode = (label: string) => {
    const node: MindNode = { id: uid(), label, x: 50 + (Math.random() * 28 - 14), y: 48 + (Math.random() * 30 - 15), color: colorNames[data.nodes.length % colorNames.length] };
    setData(current => ({ ...current, nodes: [...current.nodes, node] }));
    notify('Mind map idea added');
  };
  const promptAddMindNode = () => {
    const label = window.prompt('Add an idea to your mind map');
    if (label?.trim()) addMindNode(label.trim());
  };
  const addRun = (event: FormEvent) => {
    event.preventDefault();
    const distance = Number(newRunDistance);
    const minutes = Number(newRunMinutes);
    if (!Number.isFinite(distance) || distance <= 0 || distance > 200 || !Number.isFinite(minutes) || minutes <= 0 || minutes > 1440) {
      notify('Enter a distance up to 200 km and a duration up to 1,440 minutes.');
      return;
    }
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
    if (!Number.isFinite(distanceValue) || distanceValue <= 0 || distanceValue > 200 || !Number.isFinite(durationValue) || durationValue <= 0 || durationValue > 1440) {
      notify('Distance must be up to 200 km and duration up to 1,440 minutes.');
      return;
    }
    setData(current => ({ ...current, runs: current.runs.map(item => item.id === runId ? { ...item, distance: distanceValue, minutes: durationValue, type: type.trim() || 'Easy', notes } : item) }));
    notify('Run updated');
  };
  const editWorkout = (workoutId: string) => {
    const workout = data.workouts.find(item => item.id === workoutId);
    if (!workout) return;
    const name = window.prompt('Workout name', workout.name);
    const detail = window.prompt('Exercises, sets, and notes', workout.detail);
    if (name?.trim() && detail !== null) {
      setData(current => ({ ...current, workouts: current.workouts.map(item => item.id === workoutId ? { ...item, name: name.trim(), detail } : item) }));
      notify('Workout updated');
    }
  };
  const addBook = (event: FormEvent) => {
    event.preventDefault();
    if (!newBookTitle.trim()) return;
    const book: Book = { id: uid(), title: newBookTitle.trim(), author: 'Add author', pages: 250, currentPage: 0, status: 'To Read', rating: 0 };
    setData(current => ({ ...current, books: [book, ...current.books] }));
    setNewBookTitle('');
    notify('Book added');
  };
  const editBook = (book: Book) => {
    const title = window.prompt('Book title', book.title);
    if (!title?.trim()) return;
    const author = window.prompt('Author', book.author);
    if (author === null) return;
    setData(current => ({ ...current, books: current.books.map(item => item.id === book.id ? { ...item, title: title.trim(), author: author.trim() } : item) }));
    notify('Book updated');
  };
  const addNode = (event: FormEvent) => {
    event.preventDefault();
    if (!newNode.trim()) return;
    addMindNode(newNode.trim());
    setNewNode('');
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
      setPage('Today');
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

  const sleepChart = useMemo(() => {
    const weekStart = new Date(`${data.selectedDate}T12:00:00`);
    weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
    const weekdayLabels = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(weekStart);
      date.setDate(weekStart.getDate() + index);
      const key = localDate(date);
      return {
        day: weekdayLabels[date.getDay()],
        hours: getDay(data, key).sleep,
        target: data.targets.sleep,
        today: key === todayKey(),
      };
    });
  }, [data.days, data.selectedDate, data.targets.sleep]);
  const monthlyRunChart = useMemo(() => Array.from({ length: 6 }, (_, index) => {
    const date = new Date();
    date.setMonth(date.getMonth() - (5 - index), 1);
    const month = date.getMonth();
    return { month: date.toLocaleDateString(undefined, { month: 'short' }), km: data.runs.filter(run => new Date(`${run.date}T12:00:00`).getMonth() === month && new Date(`${run.date}T12:00:00`).getFullYear() === date.getFullYear()).reduce((sum, run) => sum + run.distance, 0) };
  }), [data.runs]);
  const reviewMonthlyChart = useMemo(() => Array.from({ length: 12 }, (_, monthIndex) => {
    const monthKey = `${heatmapYear}-${String(monthIndex + 1).padStart(2, '0')}`;
    const records = Object.values(data.days).filter(record => record.date.startsWith(monthKey));
    const loggedNutrition = records.filter(record => record.nutrition);
    const total = loggedNutrition.reduce((sum, record) => ({
      calories: sum.calories + (record.nutrition?.calories ?? 0),
      protein: sum.protein + (record.nutrition?.protein ?? 0),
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
  const reviewNutritionRecords = reviewRecords.filter(record => record.nutrition);
  const averageSleep = reviewRecords.length ? reviewRecords.reduce((sum, record) => sum + record.sleep, 0) / reviewRecords.length : 0;
  const averageCalories = reviewNutritionRecords.length
    ? reviewNutritionRecords.reduce((sum, record) => sum + (record.nutrition?.calories ?? 0), 0) / reviewNutritionRecords.length
    : 0;
  const averageProtein = reviewNutritionRecords.length
    ? reviewNutritionRecords.reduce((sum, record) => sum + (record.nutrition?.protein ?? 0), 0) / reviewNutritionRecords.length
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
  const selectedWeekStart = new Date(`${data.selectedDate}T12:00:00`);
  selectedWeekStart.setDate(selectedWeekStart.getDate() - ((selectedWeekStart.getDay() + 6) % 7));
  const selectedWeekDays = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(selectedWeekStart);
    date.setDate(selectedWeekStart.getDate() + index);
    return localDate(date);
  });
  const selectedWeekRunKm = data.runs.filter(run => selectedWeekDays.includes(run.date)).reduce((sum, run) => sum + run.distance, 0);
  const selectedWeekWorkouts = data.workouts.filter(workout => selectedWeekDays.includes(workout.date)).length;

  const currentGreeting = new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 18 ? 'Good afternoon' : 'Good evening';
  const countdownDays = Math.max(0, Math.ceil((new Date(`${data.targets.countdownDate}T00:00:00`).getTime() - new Date(`${todayKey()}T00:00:00`).getTime()) / 86400000));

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
                  <input aria-label="Select planner date" type="date" value={data.selectedDate} onChange={event => { if (event.target.value) setData(current => ({ ...current, selectedDate: event.target.value })); }} />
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
                  <div className="card-heading"><div><div className="eyebrow"><span className="eyebrow-dot" /> YOUR DAY</div><h2>Today's plan</h2></div></div>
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
                            notify('Plan item updated');
                          }
                        }}>{item.title}</button>
                        <button className="row-delete" aria-label={`Delete ${item.title}`} onClick={() => confirmChange(`Delete "${item.title}"?`, () => removePlan(item.id), 'Plan item deleted')}><Trash2 size={14} /></button>
                      </div>)}
                    </div>;
                  })}
                  <form className="inline-add" onSubmit={event => { event.preventDefault(); addPlan(newPlan, newPlanPeriod); setNewPlan(''); }}>
                    <Plus size={16} /><input value={newPlan} onChange={event => setNewPlan(event.target.value)} placeholder="Add a little something..." aria-label="New plan item" />
                  <select value={newPlanPeriod} onChange={event => setNewPlanPeriod(event.target.value as PlanItem['period'])} aria-label="Time of day"><option>Morning</option><option>Afternoon</option><option>Evening</option></select>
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
                      <button className="todo-title" onClick={() => { const title = window.prompt('Edit to-do', item.title); if (title?.trim()) { setData(current => ({ ...current, todos: current.todos.map(todo => todo.id === item.id ? { ...todo, title: title.trim() } : todo) })); notify('To-do updated'); } }}>{item.title}</button>
                      <ReorderButtons label={item.title} onMove={direction => setData(current => ({ ...current, todos: reorderInGroup(current.todos, item.id, direction, todo => todo.date === current.selectedDate) }))} />
                      <button className="row-delete" aria-label={`Delete ${item.title}`} onClick={() => confirmChange('Delete this to-do?', () => setData(current => ({ ...current, todos: current.todos.filter(todo => todo.id !== item.id) })), 'To-do deleted')}><X size={15} /></button>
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
                  <div className="water-actions"><button className="button-secondary" onClick={() => updateDay(data.selectedDate, current => ({ ...current, water: Math.max(0, current.water - 1) }))} aria-label="Remove one glass of water" disabled={day.water <= 0}>−</button><button className="button-primary" onClick={() => updateDay(data.selectedDate, current => ({ ...current, water: Math.min(30, current.water + 1) }))} disabled={day.water >= 30}><Plus size={15} /> Add a glass</button></div>
                </article>

                <article className="card sleep-card">
                  <div className="card-heading compact"><div><div className="eyebrow"><span className="eyebrow-dot lilac" /> REST & RESET</div><h3>Sleep</h3></div><Moon size={18} className="muted-icon" /></div>
                  <div className="sleep-overview">
                    <div className="sleep-amount"><strong>{day.sleepLogged ? day.sleep.toFixed(1) : '—'}{day.sleepLogged && <small>h</small>}</strong><span>Last night</span></div>
                    <span className={`sleep-status ${!day.sleepLogged ? 'neutral' : sleepShortfall === 0 ? 'hit' : 'short'}`}>{sleepStatus}</span>
                  </div>
                  <div className="sleep-stepper" aria-label="Adjust hours slept">
                    <button className="button-secondary" onClick={() => updateSleep(day.sleep - 0.5)} aria-label="Subtract half an hour" disabled={day.sleep <= 0}>−</button>
                    <span>Adjust sleep</span>
                    <button className="button-secondary" onClick={() => updateSleep(day.sleep + 0.5)} aria-label="Add half an hour" disabled={day.sleep >= 12}>+</button>
                  </div>
                  <label className="sleep-range-label"><span>Hours slept</span><span>0–12h</span></label>
                  <div className="sleep-slider-wrap">
                    <input className="sleep-slider" type="range" min="0" max="12" step="0.5" value={day.sleep} style={{ '--sleep-progress': `${day.sleep / 12 * 100}%` } as CSSProperties} aria-label="Hours slept, zero to twelve" onChange={event => updateSleep(Number(event.target.value))} />
                    <div className="sleep-ticks" aria-hidden="true">{Array.from({ length: 13 }, (_, index) => <i key={index} style={{ left: `${index / 12 * 100}%` }} />)}</div>
                  </div>
                  <div className="sleep-times">
                    <label><span>Bedtime</span><input type="time" value={day.bedtime ?? ''} onChange={event => updateDay(data.selectedDate, current => ({ ...current, bedtime: event.target.value }))} /></label>
                    <label><span>Wake-up</span><input type="time" value={day.wakeTime ?? ''} onChange={event => updateDay(data.selectedDate, current => ({ ...current, wakeTime: event.target.value }))} /></label>
                  </div>
                  <div className="sleep-quality"><span>Sleep quality</span><div role="radiogroup" aria-label="Sleep quality">
                    {Array.from({ length: 5 }, (_, index) => {
                      const rating = index + 1;
                      return <button type="button" key={rating} role="radio" aria-checked={day.sleepQuality === rating} aria-label={`${rating} out of 5 stars`} title={`${rating} out of 5`} className={day.sleepQuality !== undefined && rating <= day.sleepQuality ? 'selected' : ''} onClick={() => updateDay(data.selectedDate, current => ({ ...current, sleepQuality: current.sleepQuality === rating ? undefined : rating }))}><Star size={16} fill={day.sleepQuality !== undefined && rating <= day.sleepQuality ? 'currentColor' : 'none'} /></button>;
                    })}
                  </div></div>
                  <div className="chart-wrap sleep-chart"><ChartView kind="sleep" data={sleepChart} /></div>
                </article>

                <article className="card nutrition-mini">
                  <div className="card-heading compact"><div><div className="eyebrow"><span className="eyebrow-dot peach" /> NOURISH</div><h3>Today's nutrition</h3></div><button className="icon-button tiny" aria-label="Open nutrition" onClick={() => setPage('Nutrition')}><ArrowUpRight size={16} /></button></div>
                  <div className="macro-list">
                    {([
                      ['Calories', totals.calories, data.targets.calories, 'kcal', 'var(--accent-secondary)'],
                      ['Protein', totals.protein, data.targets.protein, 'g', 'var(--accent-primary)'],
                      ['Carbs', totals.carbs, data.targets.carbs, 'g', 'var(--accent-secondary)'],
                      ['Fat', totals.fat, data.targets.fat, 'g', 'var(--accent-primary)'],
                      ['Added sugar', totals.sugar, data.targets.sugar, 'g', 'var(--accent-secondary)'],
                    ] as const).map(([label, amount, target, unit, color]) => <div className="macro-row" key={label}>
                      <div><span>{label}</span><span>{amount}<small> / {target} {unit}</small></span></div><div className="progress-track"><span style={{ width: `${Math.min(100, (amount / target) * 100)}%`, background: color }} /></div>
                    </div>)}
                  </div>
                  <button className="button-secondary full-button" onClick={() => setPage('Nutrition')}><ArrowUpRight size={15} /> View daily totals</button>
                </article>
              </div>
            </div>

            <div className="lower-grid">
              <article className="card habit-card">
                <div className="card-heading"><div><div className="eyebrow"><span className="eyebrow-dot green" /> SMALL PROMISES</div><h2>Habits</h2></div><button className="icon-button tiny" onClick={() => { const name = window.prompt('New daily habit'); if (name?.trim()) { setData(current => ({ ...current, habits: [...current.habits, { id: uid(), name: name.trim(), icon: '✦', color: colorNames[current.habits.length % colorNames.length] }] })); notify('Habit added'); } }} aria-label="Add habit"><Plus size={17} /></button></div>
                {data.habits.map(habit => {
                  const done = (data.habitChecks[data.selectedDate] ?? []).includes(habit.id);
                  return <div className="habit-row" key={habit.id}>
                    <button className="habit-icon" style={{ color: habit.color, background: `${habit.color}1e` }} aria-label={`Edit ${habit.name} icon`} onClick={() => {
                      const icon = window.prompt('Habit icon or emoji', habit.icon);
                      const color = window.prompt('Habit color (hex)', habit.color);
                      if (icon?.trim() && color && /^#[0-9a-f]{6}$/i.test(color)) { setData(current => ({ ...current, habits: current.habits.map(item => item.id === habit.id ? { ...item, icon: icon.trim(), color } : item) })); notify('Habit appearance updated'); }
                      else if (color && !/^#[0-9a-f]{6}$/i.test(color)) notify('Use a six-digit hex color such as #A78BFA.');
                    }}>{habit.icon}</button>
                    <button className="habit-name" onClick={() => {
                      const name = window.prompt('Edit habit name', habit.name);
                      if (name?.trim()) { setData(current => ({ ...current, habits: current.habits.map(item => item.id === habit.id ? { ...item, name: name.trim() } : item) })); notify('Habit updated'); }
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
                    <button className="row-delete" aria-label={`Delete habit ${habit.name}`} onClick={() => confirmChange(`Delete habit "${habit.name}" and its history?`, () => setData(current => ({ ...current, habits: current.habits.filter(item => item.id !== habit.id) })), 'Habit deleted')}><X size={14} /></button>
                  </div>;
                })}
                {!data.habits.length && <div className="empty-note">No habits yet — add your first habit below.</div>}
                <form className="small-add-form" onSubmit={event => { event.preventDefault(); addHabit(); }}><Plus size={14} /><input value={newHabit} onChange={event => setNewHabit(event.target.value)} placeholder="Add a habit" aria-label="Add a habit" /><button aria-label="Save habit"><ArrowRight size={15} /></button></form>
              </article>
              <article className="card streak-card">
                <div className="card-heading"><div><div className="eyebrow"><span className="eyebrow-dot coral" /> KEEP THE PROMISE</div><h2>Streaks</h2></div><button className="icon-button tiny" aria-label="Add streak" onClick={() => { const name = window.prompt('What would you like to keep up?'); if (name?.trim()) { setData(current => ({ ...current, streaks: [...current.streaks, { id: uid(), name: name.trim(), days: 0, best: 0 }] })); notify('Streak added'); } }}><Plus size={17} /></button></div>
                {data.streaks.map(streak => <div className="streak-row" key={streak.id}><div className="streak-flame"><Flame size={17} /></div><button className="streak-info" onClick={() => { const name = window.prompt('Edit streak name', streak.name); if (name?.trim()) { setData(current => ({ ...current, streaks: current.streaks.map(item => item.id === streak.id ? { ...item, name: name.trim() } : item) })); notify('Streak updated'); } }}><strong>{streak.name}</strong><span>Best: {streak.best} days</span></button><div className="streak-number"><b>{streak.days}</b><span>days</span></div><ReorderButtons label={streak.name} onMove={direction => setData(current => ({ ...current, streaks: reorderList(current.streaks, streak.id, direction) }))} /><button className="slipped-button" aria-label={`Reset ${streak.name} streak`} title="Reset streak" onClick={() => confirmChange(`Reset the "${streak.name}" streak?`, () => setData(current => ({ ...current, streaks: current.streaks.map(item => item.id === streak.id ? { ...item, best: Math.max(item.best, item.days), days: 0 } : item) })), 'Streak reset')} >Slipped</button><button className="row-delete" aria-label={`Delete ${streak.name}`} onClick={() => confirmChange(`Delete "${streak.name}"?`, () => setData(current => ({ ...current, streaks: current.streaks.filter(item => item.id !== streak.id) })), 'Streak deleted')}><Trash2 size={13} /></button></div>)}
                {!data.streaks.length && <div className="empty-note">No streaks yet — create one when you're ready.</div>}
                <form className="small-add-form" onSubmit={event => { event.preventDefault(); addStreak(); }}><Plus size={14} /><input value={newStreak} onChange={event => setNewStreak(event.target.value)} placeholder="Add a streak" aria-label="Add a streak" /><button aria-label="Save streak"><ArrowRight size={15} /></button></form>
              </article>
              <article className="card reading-card">
                <div className="card-heading"><div><div className="eyebrow"><span className="eyebrow-dot amber" /> A LITTLE ESCAPE</div><h2>Reading</h2></div><BookOpen size={18} className="muted-icon" /></div>
                {data.books.find(book => book.status === 'Reading') ? (() => {
                  const book = data.books.find(entry => entry.status === 'Reading')!;
                  return <><div className="book-mini"><div className="book-cover"><BookOpen size={23} /></div><div><strong>{book.title}</strong><span>{book.author}</span><div className="book-page"><span>{book.currentPage} / {book.pages} pages</span><b>{Math.round(book.currentPage / book.pages * 100)}%</b></div></div></div><div className="progress-track book-progress"><span style={{ width: `${Math.min(100, book.currentPage / book.pages * 100)}%` }} /></div><button className="book-update" onClick={() => { setData(current => ({ ...current, books: current.books.map(entry => entry.id === book.id ? { ...entry, currentPage: Math.min(entry.pages, entry.currentPage + 10), status: entry.currentPage + 10 >= entry.pages ? 'Finished' : 'Reading' } : entry) })); notify('Reading progress updated'); }}>+ Read 10 pages <ArrowRight size={14} /></button></>;
                })() : <div className="empty-note">No book in progress yet. Add one from Me → Bookshelf.</div>}
                <div className="journal-input"><span>ONE LINE A DAY</span><input value={day.journal} onChange={event => updateDay(data.selectedDate, current => ({ ...current, journal: event.target.value }))} placeholder="What would you like to remember?" aria-label="One line a day journal" maxLength={180} /><label className="mood-control"><span>Today's mood</span><input type="range" min="1" max="5" value={day.mood} aria-label="Today's mood, one to five" onChange={event => updateDay(data.selectedDate, current => ({ ...current, mood: Number(event.target.value) }))} /><b>{['', '🌧️', '☁️', '🌤️', '☀️', '✨'][day.mood]}</b></label></div>
              </article>
            </div>
          </section>}

          {page === 'Nutrition' && <section>
            <PageTitle eyebrow="END-OF-DAY CHECK-IN" title="Daily nutrition totals." subtitle={`Enter your totals for ${formatDate(data.selectedDate, { month: 'long', day: 'numeric' })}. Changes save automatically.`} />
            <div className="toolbar-card card"><label className="date-label">DAY <input type="date" value={data.selectedDate} onChange={event => { if (event.target.value) setData(current => ({ ...current, selectedDate: event.target.value })); }} /></label></div>
            <article className="card daily-nutrition-card">
              <div className="card-heading"><div><div className="eyebrow"><span className="eyebrow-dot peach" /> DAILY TOTALS</div><h2>{formatDate(data.selectedDate, { month: 'long', day: 'numeric', year: 'numeric' })}</h2></div><span className="soft-badge">SAVES AUTOMATICALLY</span></div>
              <div className="daily-nutrition-fields">
                {nutritionFields.map(([label, key, unit, color]) => {
                  const target = data.targets[key];
                  const amount = totals[key];
                  const maximum = key === 'calories' ? 10000 : 1000;
                  return <label className="daily-nutrition-field" key={key}>
                    <span>{label} <small>{unit}</small></span>
                    <div className="daily-nutrition-input"><input type="number" min="0" max={maximum} step={key === 'calories' ? '1' : '0.1'} value={amount} aria-label={`${label} total`} onChange={event => updateNutrition(key, Number.isFinite(event.target.valueAsNumber) ? Math.min(maximum, Math.max(0, event.target.valueAsNumber)) : 0)} /><small>{unit}</small></div>
                    <div className="daily-nutrition-progress"><div><span>{amount} / {target} {unit}</span><b>{target ? Math.round(amount / target * 100) : 0}%</b></div><div className="progress-track"><span style={{ width: `${Math.min(100, target ? amount / target * 100 : 0)}%`, background: color }} /></div></div>
                  </label>;
                })}
              </div>
              <label className="daily-nutrition-note">Note <textarea value={totals.note} maxLength={240} placeholder="A short note about the day (optional)" onChange={event => updateNutrition('note', event.target.value)} /></label>
            </article>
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
                <form className="run-form" onSubmit={addRun}><label>Distance<input type="number" step="0.1" min="0.1" max="200" value={newRunDistance} onChange={event => setNewRunDistance(event.target.value)} placeholder="5.0" required /><span>km</span></label><label>Duration<input type="number" min="1" max="1440" value={newRunMinutes} onChange={event => setNewRunMinutes(event.target.value)} placeholder="30" required /><span>min</span></label><label>Type<select value={newRunType} onChange={event => setNewRunType(event.target.value)}><option>Easy</option><option>Intervals</option><option>Long Run</option><option>Race</option></select></label><button className="button-primary" type="submit"><Plus size={15} /> Log run</button><input className="run-notes" value={newRunNotes} onChange={event => setNewRunNotes(event.target.value)} placeholder="A note about the run (optional)" aria-label="Run notes" /></form>
                <div className="chart-wrap run-chart"><ChartView kind="running" data={monthlyRunChart} /></div>
                <div className="section-subhead"><h3>Recent runs</h3><span>{data.runs.length} total</span></div>
                {data.runs.slice(0, 8).map(run => <div className="run-row" key={run.id}><div className="run-date-icon"><Activity size={16} /></div><button className="run-meta" onClick={() => editRun(run.id)} aria-label={`Edit ${run.type} run`}><strong>{run.type} run</strong><span>{formatDate(run.date, { month: 'short', day: 'numeric' })}{run.notes ? ` · ${run.notes}` : ''}</span></button><b>{run.distance} <small>km</small></b><span className="run-pace">{Math.floor(run.minutes / run.distance)}:{String(Math.round((run.minutes / run.distance % 1) * 60)).padStart(2, '0')} /km</span><ReorderButtons label={`${run.type} run`} onMove={direction => setData(current => ({ ...current, runs: reorderList(current.runs, run.id, direction) }))} /><button className="row-delete" aria-label="Delete run" onClick={() => confirmChange('Delete this run?', () => setData(current => ({ ...current, runs: current.runs.filter(item => item.id !== run.id) })), 'Run deleted')}><Trash2 size={14} /></button></div>)}
                {!data.runs.length && <div className="empty-note">No runs recorded yet — log your first run above.</div>}
              </article>
              <div className="sport-side">
                <article className="card workouts-card"><div className="card-heading"><div><div className="eyebrow"><span className="eyebrow-dot lilac" /> SHOWED UP</div><h3>Workouts</h3></div><button className="icon-button tiny" aria-label="Add workout" onClick={addWorkout}><Plus size={16} /></button></div>
                  {data.workouts.map(workout => <div className="workout-row" key={workout.id}><div className="workout-icon"><Dumbbell size={17} /></div><button onClick={() => editWorkout(workout.id)} aria-label={`Edit ${workout.name}`}><strong>{workout.name}</strong><span>{formatDate(workout.date, { month: 'short', day: 'numeric' })} · {workout.detail}</span></button><ReorderButtons label={workout.name} onMove={direction => setData(current => ({ ...current, workouts: reorderList(current.workouts, workout.id, direction) }))} /><button className="row-delete" aria-label="Delete workout" onClick={() => confirmChange('Delete this workout?', () => setData(current => ({ ...current, workouts: current.workouts.filter(item => item.id !== workout.id) })), 'Workout deleted')}><X size={14} /></button></div>)}
                  {!data.workouts.length && <div className="empty-note">No workouts logged yet — add one with the + button.</div>}
                </article>
                <article className="card mobility-card"><div className="mobility-glow"><Flower2 size={22} /></div><div className="eyebrow">TAKE A BREATH</div><h3>Mobility & stretching</h3><p>Log a session whenever you stretch or move.</p><button className="button-secondary full-button" onClick={addWorkout}><Plus size={14} /> Add a mobility workout</button></article>
              </div>
            </div>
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
                  if (color && /^#[0-9a-f]{6}$/i.test(color)) { setData(current => ({ ...current, nodes: current.nodes.map(entry => entry.id === node.id ? { ...entry, color } : entry) })); notify('Mind map color updated'); }
                  else if (color) notify('Use a six-digit hex color such as #A78BFA.');
                }} onDoubleClick={() => {
                  const label = window.prompt('Rename this idea', node.label);
                  if (label?.trim()) { setData(current => ({ ...current, nodes: current.nodes.map(entry => entry.id === node.id ? { ...entry, label: label.trim() } : entry) })); notify('Mind map idea updated'); }
                }} title="Drag to move · double click to rename">
                  <i />{node.label}{node.id !== 'center' && <><input className="node-color" type="color" value={node.color} aria-label={`Change ${node.label} color`} onPointerDown={event => event.stopPropagation()} onChange={event => setData(current => ({ ...current, nodes: current.nodes.map(entry => entry.id === node.id ? { ...entry, color: event.target.value } : entry) }))} /><button className="node-delete" onPointerDown={event => event.stopPropagation()} onClick={() => confirmChange(`Delete mind map idea "${node.label}"?`, () => setData(current => ({ ...current, nodes: current.nodes.filter(entry => entry.id !== node.id) })), 'Mind map idea deleted')} aria-label={`Delete ${node.label}`}><X size={12} /></button></>}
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
              <article className="card wheel-card" id="life-wheel-section"><div className="card-heading"><div><div className="eyebrow"><span className="eyebrow-dot lilac" /> THE WHOLE PICTURE</div><h2>Life wheel</h2></div>              <button className="icon-button tiny" aria-label="Save wheel snapshot" disabled={!data.areas.length} onClick={saveLifeSnapshot}><Upload size={15} /></button></div>
                <p className="section-description">Not a grade — just a snapshot of how things feel today.</p>
                <div className="chart-wrap radar-chart"><ChartView kind="life-wheel" data={data.areas} /></div>
                {data.areas.length
                  ? <div className="lowest-area"><Sparkles size={15} /><span>Your gentlest nudge might be <b>{[...data.areas].sort((a, b) => a.score - b.score)[0]?.name}</b></span></div>
                  : <div className="empty-note">No life areas yet. Add your first category to begin.</div>}
                <button className="button-primary full-button" disabled={!data.areas.length} onClick={saveLifeSnapshot}>Save this snapshot <ArrowRight size={14} /></button>
                {data.snapshots.length > 0 && <div className="snapshot-list"><div className="eyebrow">PAST SNAPSHOTS</div>{data.snapshots.slice(-5).reverse().map(snapshot => <div key={`${snapshot.date}-${Object.values(snapshot.scores).join('-')}`}><span>{formatDate(snapshot.date, { month: 'short', day: 'numeric', year: 'numeric' })}</span><b>Average {((Object.values(snapshot.scores).reduce((a, b) => a + b, 0)) / (Object.values(snapshot.scores).length || 1)).toFixed(1)} / 10</b></div>)}</div>}
              </article>
              <div className="me-side">
                <article className="card life-areas-card">                <div className="card-heading"><div><div className="eyebrow">HOW DOES IT FEEL?</div><h3>Your life areas</h3></div><button className="icon-button tiny" aria-label="Add life area" onClick={addLifeArea}><Plus size={16} /></button></div>
                  {data.areas.map(area => <div className="area-row" key={area.id}><span className="area-dot" style={{ background: area.color }} /><button className="area-name" onClick={() => { const name = window.prompt('Edit life area', area.name); if (name?.trim()) { setData(current => ({ ...current, areas: current.areas.map(item => item.id === area.id ? { ...item, name: name.trim() } : item) })); notify('Life area updated'); } }}>{area.name}</button><input type="range" min="1" max="10" value={area.score} aria-label={`${area.name} score`} onChange={event => setData(current => ({ ...current, areas: current.areas.map(item => item.id === area.id ? { ...item, score: Number(event.target.value) } : item) }))} /><input className="mini-color" type="color" value={area.color} aria-label={`${area.name} color`} onChange={event => setData(current => ({ ...current, areas: current.areas.map(item => item.id === area.id ? { ...item, color: event.target.value } : item) }))} /><b>{area.score}</b><ReorderButtons label={area.name} onMove={direction => setData(current => ({ ...current, areas: reorderList(current.areas, area.id, direction) }))} /><button className="row-delete" aria-label={`Delete life area ${area.name}`} onClick={() => confirmChange(`Delete life area "${area.name}"?`, () => setData(current => ({ ...current, areas: current.areas.filter(item => item.id !== area.id) })), 'Life area deleted')}><X size={14} /></button></div>)}
                  {!data.areas.length && <div className="empty-note">No categories yet — add a life area above.</div>}
                </article>
                <article className="card bookshelf-card" id="bookshelf-section"><div className="card-heading"><div><div className="eyebrow"><span className="eyebrow-dot amber" /> STORIES YOU'RE KEEPING</div><h3>Your bookshelf</h3></div><span className="count-pill">{data.books.length} books</span></div>
                  <div className="book-filters">{(['All', 'To Read', 'Reading', 'Finished'] as const).map(filter => <button key={filter} className={bookFilter === filter ? 'selected' : ''} onClick={() => setBookFilter(filter)}>{filter}</button>)}</div>
                  {data.books.filter(book => bookFilter === 'All' || book.status === bookFilter).map(book => <div className="library-book" key={book.id}>
                    <div className="book-spine" style={{ background: colorNames[data.books.indexOf(book) % colorNames.length] }}><BookOpen size={17} /></div>
                    <div className="library-book-main">
                      <button className="book-edit" onClick={() => editBook(book)}>{book.title} <span>· {book.author}</span></button>
                      <div className="library-book-controls">
                        <select aria-label={`${book.title} reading status`} value={book.status} onChange={event => { setData(current => ({ ...current, books: current.books.map(item => item.id === book.id ? { ...item, status: event.target.value as Book['status'] } : item) })); notify('Book status updated'); }}><option>To Read</option><option>Reading</option><option>Finished</option></select>
                        <span>{book.currentPage}/{book.pages} pages</span>
                        <select aria-label={`${book.title} rating`} value={book.rating} onChange={event => { setData(current => ({ ...current, books: current.books.map(item => item.id === book.id ? { ...item, rating: Number(event.target.value) } : item) })); notify('Book rating updated'); }}><option value={0}>No rating</option>{[1, 2, 3, 4, 5].map(rating => <option value={rating} key={rating}>{rating} ★</option>)}</select>
                      </div>
                      <input type="range" min="0" max={book.pages} value={book.currentPage} aria-label={`${book.title} page progress`} onChange={event => setData(current => ({ ...current, books: current.books.map(item => item.id === book.id ? { ...item, currentPage: Number(event.target.value) } : item) }))} />
                    </div>
                    <ReorderButtons label={book.title} onMove={direction => setData(current => ({ ...current, books: reorderList(current.books, book.id, direction) }))} />
                    <button className="row-delete" aria-label={`Delete ${book.title}`} onClick={() => confirmChange(`Remove "${book.title}" from your bookshelf?`, () => setData(current => ({ ...current, books: current.books.filter(item => item.id !== book.id) })), 'Book removed')}><Trash2 size={14} /></button>
                  </div>)}
                  {!data.books.length && <div className="empty-note">Your bookshelf is empty — add a book below.</div>}
                  <form className="small-add-form" onSubmit={addBook}><Plus size={14} /><input value={newBookTitle} onChange={event => setNewBookTitle(event.target.value)} placeholder="Add a book to your list" aria-label="Add a book" /><button aria-label="Save book"><ArrowRight size={15} /></button></form>
                </article>
              </div>
            </div>
            <SettingsPanel data={data} theme={theme} cloudUser={cloudUser} email={authEmail} password={authPassword} setEmail={setAuthEmail} setPassword={setAuthPassword} changeTheme={changeTheme} changeTarget={changeTarget} saveThemePreset={saveThemePreset} deleteThemePreset={deleteThemePreset} notify={notify} signIn={signIn} signUp={signUp} signOut={signOut} exportBackup={exportBackup} importBackup={importBackup} clearAllData={clearAllData} />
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
  notify, signIn, signUp, signOut, exportBackup, importBackup, clearAllData,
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
            ['Calories', 'calories', 'kcal'], ['Protein', 'protein', 'g'], ['Carbs', 'carbs', 'g'], ['Fat', 'fat', 'g'], ['Added sugar', 'sugar', 'g'], ['Water glasses', 'water', 'glasses'], ['Sleep hours', 'sleep', 'hours'], ['Books this year', 'yearlyBooks', 'books'], ['Running this year', 'yearlyKm', 'km'], ['Weekly running', 'weeklyRunningKm', 'km'], ['Weekly workouts', 'weeklyWorkouts', 'sessions'],
          ] as const).map(([label, key, unit]) => {
            const maximum = key === 'sleep' ? 12 : key === 'calories' ? 10000 : key === 'water' ? 30 : 1000;
            const step = key === 'sleep' ? 0.5 : ['protein', 'carbs', 'fat', 'sugar', 'yearlyKm', 'weeklyRunningKm'].includes(key) ? 0.1 : 1;
            return <label className="target-field" key={key}><span>{label}</span><div><input type="number" min="1" max={maximum} step={step} value={data.targets[key]} onChange={event => changeTarget(key, Math.min(maximum, Math.max(1, Number(event.target.value) || 1)))} /><small>{unit}</small></div></label>;
          })}</div>
          <div className="setting-row countdown-settings"><div><strong>Countdown</strong><span>What are you looking forward to?</span></div><input type="text" value={data.targets.countdownTitle} onChange={event => changeTarget('countdownTitle', event.target.value)} aria-label="Countdown title" /></div>
          <label className="setting-row countdown-date"><span><strong>Its date</strong></span><input type="date" value={data.targets.countdownDate} onChange={event => changeTarget('countdownDate', event.target.value)} /></label>
        </article>
        <article className="card settings-card"><div className="card-heading"><div><div className="eyebrow"><span className="eyebrow-dot blue" /> YOUR DAYS, WHEREVER YOU ARE</div><h2>Cloud sync</h2></div><Cloud size={18} className="muted-icon" /></div>
          {cloudUser ? <div className="cloud-connected"><div className="connected-mark"><Check size={15} /></div><div><strong>Synced to your account</strong><span>{cloudUser.email}</span></div><button className="button-secondary" onClick={signOut}>Sign out</button></div> : <form className="auth-form" onSubmit={signIn}><p>Optional cloud sync keeps your planner available on every device. Without Supabase setup, everything stays local.</p><input type="email" placeholder="Email address" value={email} onChange={event => setEmail(event.target.value)} aria-label="Email address" required /><input type="password" placeholder="Password" value={password} onChange={event => setPassword(event.target.value)} aria-label="Password" minLength={6} required /><div className="auth-buttons"><button className="button-primary" type="submit">Sign in</button><button className="button-secondary" type="button" onClick={signUp}>Create account</button></div></form>}
        </article>
        <article className="card settings-card backup-card"><div className="card-heading"><div><div className="eyebrow">YOUR DATA BELONGS TO YOU</div><h3>Back up & restore</h3></div><CloudOff size={17} className="muted-icon" /></div><p>Download a complete JSON copy, or restore from an earlier backup.</p><div className="backup-actions"><button className="button-secondary" onClick={exportBackup}><ArrowDown size={14} /> Export JSON</button><label className="button-secondary import-button"><Upload size={14} /> Import JSON<input type="file" accept="application/json,.json" onChange={importBackup} /></label></div></article>
        <article className="card settings-card backup-card"><div className="card-heading"><div><div className="eyebrow">START FRESH</div><h3>Clear all data</h3></div><Trash2 size={17} className="muted-icon" /></div><p>Remove your planner data from this device{cloudUser ? ' and your signed-in account' : ''}. This cannot be undone.</p><button className="button-secondary button-danger full-button" onClick={() => { void clearAllData(); }}><Trash2 size={14} /> Reset / Clear All Data</button></article>
      </div>
    </div>
  </div>;
}

export default App;
