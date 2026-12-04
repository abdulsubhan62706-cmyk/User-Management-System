import React from 'react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

export default function Trend({ title, points, color, bars }) {
  const Chart = bars ? BarChart : AreaChart
  return <section className="panel chart"><h2>{title}</h2>{points.some(point => point.count > 0) ? <ResponsiveContainer width="100%" height={230}>
    <Chart data={points} margin={{ left: -24, right: 12, top: 20, bottom: 0 }}>
      <CartesianGrid vertical={false} stroke="var(--line)"/>
      <XAxis dataKey="_id" tickFormatter={value => value.slice(5)} tickLine={false} axisLine={false}/>
      <YAxis allowDecimals={false} tickLine={false} axisLine={false}/>
      <Tooltip contentStyle={{ background: 'var(--card)', borderColor: 'var(--line)' }}/>
      {bars ? <Bar isAnimationActive={false} dataKey="count" fill={color} radius={[5, 5, 0, 0]}/> :
        <Area isAnimationActive={false} type="monotone" dataKey="count" stroke={color} fill={color} fillOpacity={0.12} strokeWidth={3} dot/>}
    </Chart>
  </ResponsiveContainer> : <div className="empty">No data in this date range.</div>}</section>
}
