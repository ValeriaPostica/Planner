import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line,
  PolarAngleAxis, PolarGrid, Radar, RadarChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
  ReferenceLine,
} from 'recharts';

export type ChartKind = 'sleep' | 'running' | 'review-running' | 'nutrition' | 'life-wheel';
export interface ChartPoint {
  day?: string;
  hours?: number;
  target?: number;
  month?: string;
  km?: number;
  name?: string;
  score?: number;
  calories?: number;
  protein?: number;
}

export default function PlannerChart({ kind, data }: { kind: ChartKind; data: ChartPoint[] }) {
  const hasData = data.length > 0 && data.some(point => {
    if (kind === 'sleep') return (point.hours ?? 0) > 0;
    if (kind === 'running' || kind === 'review-running') return (point.km ?? 0) > 0;
    if (kind === 'nutrition') return (point.calories ?? 0) > 0 || (point.protein ?? 0) > 0;
    return (point.score ?? 0) > 0;
  });
  if (!hasData) return <div className="chart-empty">Nothing to chart yet</div>;

  if (kind === 'sleep') {
    return <ResponsiveContainer width="100%" height="100%"><BarChart data={data} barSize={14}>
      <Tooltip cursor={false} contentStyle={{ background: '#171c2b', border: '1px solid #ffffff20', borderRadius: 10, color: '#f5f2fb' }} />
      <ReferenceLine y={data[0]?.target} stroke="#edbd69" strokeDasharray="3 3" />
      <Bar dataKey="hours" radius={[5, 5, 2, 2]}>{data.map((entry, index) => <Cell key={entry.day} fill={index === 6 ? 'var(--accent-primary)' : '#67559c'} opacity={index === 6 ? 1 : 0.62} />)}</Bar>
      <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: '#858a9b', fontSize: 10 }} />
      <YAxis hide domain={[0, 10]} />
    </BarChart></ResponsiveContainer>;
  }
  if (kind === 'running' || kind === 'review-running') {
    const color = kind === 'running' ? '#a78bfa' : '#7fc9bc';
    const gradient = kind === 'running' ? 'runGradient' : 'reviewRunGradient';
    return <ResponsiveContainer width="100%" height="100%"><AreaChart data={data}>
      <defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity={0.35} /><stop offset="100%" stopColor={color} stopOpacity={0} /></linearGradient></defs>
      <CartesianGrid stroke="#ffffff0c" vertical={false} />
      <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: '#8b91a5', fontSize: kind === 'running' ? 11 : 10 }} />
      <YAxis axisLine={false} tickLine={false} tick={{ fill: '#8b91a5', fontSize: 11 }} width={kind === 'running' ? 28 : 23} hide={kind === 'review-running'} />
      <Tooltip contentStyle={{ background: '#171c2b', border: '1px solid #ffffff20', borderRadius: 10 }} />
      <Area dataKey="km" type="monotone" stroke={color} strokeWidth={2} fill={`url(#${gradient})`} />
    </AreaChart></ResponsiveContainer>;
  }
  if (kind === 'nutrition') {
    return <ResponsiveContainer width="100%" height="100%"><ComposedChart data={data}>
      <CartesianGrid stroke="#ffffff0c" vertical={false} />
      <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: '#8b91a5', fontSize: 10 }} />
      <YAxis yAxisId="calories" axisLine={false} tickLine={false} tick={{ fill: '#8b91a5', fontSize: 9 }} width={35} />
      <YAxis yAxisId="protein" orientation="right" hide />
      <Tooltip contentStyle={{ background: '#171c2b', border: '1px solid #ffffff20', borderRadius: 10 }} />
      <Bar yAxisId="calories" dataKey="calories" name="Avg. calories" fill="#edbd69" opacity={0.75} radius={[4, 4, 0, 0]} />
      <Line yAxisId="protein" dataKey="protein" name="Avg. protein (g)" stroke="#a78bfa" strokeWidth={2} dot={{ r: 2 }} />
    </ComposedChart></ResponsiveContainer>;
  }
  return <ResponsiveContainer width="100%" height="100%"><RadarChart data={data}>
    <PolarGrid stroke="#ffffff14" />
    <PolarAngleAxis dataKey="name" tick={{ fill: '#a3a6b6', fontSize: 11 }} />
    <Radar dataKey="score" stroke="#a78bfa" fill="#a78bfa" fillOpacity={0.28} strokeWidth={2} />
  </RadarChart></ResponsiveContainer>;
}
