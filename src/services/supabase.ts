import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { PlannerData } from '../types';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabase: SupabaseClient | null = url && anonKey ? createClient(url, anonKey) : null;

export async function savePlannerData(userId: string, data: PlannerData): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('planner_state').upsert({
    user_id: userId,
    data,
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;

  const dailyRows = Object.values(data.days).map(day => ({
    user_id: userId,
    record_date: day.date,
    water_glasses: day.water,
    sleep_hours: day.sleep,
    mood: day.mood,
    journal: day.journal,
    completed_tasks: [
      ...day.plans.map(item => ({ ...item, kind: 'plan' })),
      ...data.todos.filter(item => item.date === day.date).map(item => ({ ...item, kind: 'todo' })),
    ],
    habit_completions: data.habitChecks[day.date] ?? [],
    nutrition: day.nutrition ?? { calories: 0, protein: 0, carbs: 0, fat: 0, sugar: 0, note: '' },
    daily_snapshot: {
      plans: day.plans,
      todos: data.todos.filter(item => item.date === day.date),
      sleepQuality: day.sleepQuality,
      sleepLogged: day.sleepLogged,
      bedtime: day.bedtime,
      wakeTime: day.wakeTime,
    },
  }));
  for (let index = 0; index < dailyRows.length; index += 500) {
    const { error: archiveError } = await supabase.from('daily_records').upsert(
      dailyRows.slice(index, index + 500),
      { onConflict: 'user_id,record_date' },
    );
    if (archiveError) throw archiveError;
  }
}

export async function loadPlannerData(userId: string): Promise<PlannerData | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('planner_state')
    .select('data')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return data?.data as PlannerData | undefined ?? null;
}

export async function clearPlannerData(userId: string): Promise<void> {
  if (!supabase) return;
  const { error: recordsError } = await supabase
    .from('daily_records')
    .delete()
    .eq('user_id', userId);
  if (recordsError) throw recordsError;

  const { error: plannerError } = await supabase
    .from('planner_state')
    .delete()
    .eq('user_id', userId);
  if (plannerError) throw plannerError;
}
