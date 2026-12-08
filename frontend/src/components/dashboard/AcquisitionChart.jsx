import React from 'react';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';
import { useReducedMotion } from '../../utils/motion';
import { tooltipStyle } from '../../utils/chartStyle';

const AcquisitionChart = ({ data }) => {
  const reduceMotion = useReducedMotion();
  return (
  <div style={{ height: '240px', padding: '16px 20px 8px 4px' }}>
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -10 }}>
        <defs>
          <linearGradient id="acqGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%"  stopColor="var(--app-accent)" stopOpacity={0.18} />
            <stop offset="95%" stopColor="var(--app-accent)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid
          strokeDasharray="3 3"
          vertical={false}
          stroke="var(--app-border)"
        />
        <XAxis
          dataKey="label"
          stroke="transparent"
          tick={{ fontSize: 11, fill: '#8898b8' }}
          tickLine={false}
          axisLine={false}
          dy={8}
        />
        <YAxis
          stroke="transparent"
          tick={{ fontSize: 11, fill: '#8898b8' }}
          tickLine={false}
          axisLine={false}
          allowDecimals={false}
          width={28}
        />
        <Tooltip {...tooltipStyle} cursor={{ stroke: 'var(--app-accent2)', strokeWidth: 1, strokeDasharray: '4 4' }} />
        <Area isAnimationActive={!reduceMotion}
          type="monotone"
          dataKey="count"
          stroke="var(--app-accent)"
          strokeWidth={2.5}
          dot={{ fill: 'var(--app-surface)', strokeWidth: 2, r: 3.5, stroke: 'var(--app-accent)' }}
          activeDot={{ r: 5, fill: 'var(--app-accent)', stroke: 'var(--app-surface)', strokeWidth: 2 }}
          fillOpacity={1}
          fill="url(#acqGradient)"
          animationDuration={900}
        />
      </AreaChart>
    </ResponsiveContainer>
  </div>
);
};

export default AcquisitionChart;
