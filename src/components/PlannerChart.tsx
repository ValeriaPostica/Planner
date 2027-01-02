import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line,
  PolarAngleAxis, PolarGrid, Radar, RadarChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
  ReferenceLine,
} from 'recharts';

export type ChartKind = 'sleep' | 'screen-time' | 'review-screen-time' | 'running' | 'review-running' | 'nutrition' | 'life-wheel';
export interface ChartPoint {
  day?: string;
  today?: boolean;
  logged?: boolean;
  hours?: number;
  target?: number;
  minutes?: number;
  month?: string;
  km?: number;
  name?: string;
  score?: number;
  calories?: number;
  protein?: number;
}

export default function PlannerChart({ kind, data }: { kind: ChartKind; data: ChartPoint[] }) {
  const hasData = data.length > 0 && data.some(point => {
    if (kind === 'sleep') return point.logged || (point.hours ?? 0) > 0;
    if (kind === 'screen-time' || kind === 'review-screen-time') return point.logged || (point.minutes ?? 0) > 0;
    if (kind === 'running' || kind === 'review-running') return (point.km ?? 0) > 0;
    if (kind === 'nutrition') return (point.calories ?? 0) > 0 || (point.protein ?? 0) > 0;
    return (point.score ?? 0) > 0;
  });
  if (!hasData && kind !== 'sleep') return <div className="chart-empty">Nothing to chart yet</div>;

  if (kind === 'sleep') {
    return <ResponsiveContainer width="100%" height="100%"><BarChart data={data} barSize={15} margin={{ top: 10, right: 3, bottom: 0, left: 3 }}>
      <Tooltip cursor={false} contentStyle={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 10, color: 'var(--text-primary)' }} />
      <ReferenceLine y={data[0]?.target} stroke="var(--accent-secondary)" strokeDasharray="4 4" strokeOpacity={0.75} />
      <Bar dataKey="hours" radius={[7, 7, 3, 3]} minPointSize={2}>{data.map(entry => <Cell key={`${entry.day}-${entry.today ? 'today' : 'day'}`} fill={entry.today ? 'var(--accent-primary)' : 'var(--accent-secondary)'} opacity={entry.today ? 1 : entry.hours ? 0.58 : 0.12} style={entry.today ? { filter: 'drop-shadow(0 0 5px var(--accent-primary))' } : undefined} />)}</Bar>
      <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: 'var(--text-muted)', fontSize: 10 }} />
      <YAxis hide domain={[0, 12]} />
    </BarChart></ResponsiveContainer>;
  }
  if (kind === 'screen-time' || kind === 'review-screen-time') {
    const weekly = kind === 'screen-time';
    return <ResponsiveContainer width="100%" height="100%"><BarChart data={data} barSize={weekly ? 15 : 18} margin={{ top: 10, right: 3, bottom: 0, left: 3 }}>
      <Tooltip cursor={false} formatter={(value: number) => [`${Math.round(value)} min`, 'Screen time']} contentStyle={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 10, color: 'var(--text-primary)' }} />
      <ReferenceLine y={data[0]?.target} stroke="var(--accent-secondary)" strokeDasharray="4 4" strokeOpacity={0.75} />
      <Bar dataKey="minutes" name="Screen time" fill="var(--accent-primary)" radius={[7, 7, 3, 3]} minPointSize={2} />
      <XAxis dataKey={weekly ? 'day' : 'month'} axisLine={false} tickLine={false} tick={{ fill: 'var(--text-muted)', fontSize: 10 }} />
      <YAxis hide domain={[0, 1440]} />
    </BarChart></ResponsiveContainer>;
  }
  if (kind === 'running' || kind === 'review-running') {
    const color = kind === 'running' ? 'var(--accent-primary)' : 'var(--accent-secondary)';
    const gradient = kind === 'running' ? 'runGradient' : 'reviewRunGradient';
    return <ResponsiveContainer width="100%" height="100%"><AreaChart data={data}>
      <defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity={0.35} /><stop offset="100%" stopColor={color} stopOpacity={0} /></linearGradient></defs>
      <CartesianGrid stroke="color-mix(in srgb, var(--text-muted) 12%, transparent)" vertical={false} />
      <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: 'var(--text-muted)', fontSize: kind === 'running' ? 11 : 10 }} />
      <YAxis axisLine={false} tickLine={false} tick={{ fill: 'var(--text-muted)', fontSize: 11 }} width={kind === 'running' ? 28 : 23} hide={kind === 'review-running'} />
      <Tooltip contentStyle={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 10, color: 'var(--text-primary)' }} />
      <Area dataKey="km" type="monotone" stroke={color} strokeWidth={2} fill={`url(#${gradient})`} />
    </AreaChart></ResponsiveContainer>;
  }
  if (kind === 'nutrition') {
    return <ResponsiveContainer width="100%" height="100%"><ComposedChart data={data}>
      <CartesianGrid stroke="color-mix(in srgb, var(--text-muted) 12%, transparent)" vertical={false} />
      <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: 'var(--text-muted)', fontSize: 10 }} />
      <YAxis yAxisId="calories" axisLine={false} tickLine={false} tick={{ fill: 'var(--text-muted)', fontSize: 9 }} width={35} />
      <YAxis yAxisId="protein" orientation="right" hide />
      <Tooltip contentStyle={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 10, color: 'var(--text-primary)' }} />
      <Bar yAxisId="calories" dataKey="calories" name="Avg. calories" fill="var(--accent-secondary)" opacity={0.75} radius={[4, 4, 0, 0]} />
      <Line yAxisId="protein" dataKey="protein" name="Avg. protein (g)" stroke="var(--accent-primary)" strokeWidth={2} dot={{ r: 2 }} />
    </ComposedChart></ResponsiveContainer>;
  }
  return <ResponsiveContainer width="100%" height="100%"><RadarChart data={data}>
    <PolarGrid stroke="color-mix(in srgb, var(--text-muted) 18%, transparent)" />
    <PolarAngleAxis dataKey="name" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} />
    <Radar dataKey="score" stroke="var(--accent-primary)" fill="var(--accent-primary)" fillOpacity={0.28} strokeWidth={2} />
  </RadarChart></ResponsiveContainer>;
}
