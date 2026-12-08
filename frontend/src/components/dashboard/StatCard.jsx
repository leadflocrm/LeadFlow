import React from 'react';
import { AreaChart, Area, ResponsiveContainer } from 'recharts';
import './DashboardComponents.css';
import { useReducedMotion } from '../../utils/motion';

const StatCard = ({ title, value, change, trend, icon, color, sparkData }) => {
  const reduceMotion = useReducedMotion();
  const isPositive = trend === 'up';
  
  return (
    <div className="stat-card-high-precision glass-card animate-fade-in">
      <div className="stat-card-top-row">
        <div className="stat-icon-circle" style={{ background: `${color}15`, color }}>
          {icon}
        </div>
        <button className="stat-menu-btn">•••</button>
      </div>

      <div className="stat-content-box">
        <p className="stat-label-tiny">{title}</p>
        <h2 className="stat-value-large">{value}</h2>
        <div className={`stat-trend-row ${trend}`}>
          <span className="trend-arrow">{isPositive ? '▲' : '▼'}</span>
          <span className="trend-percentage">{change}%</span>
          <span className="trend-timeframe">vs last 7 days</span>
        </div>
      </div>
      
      <div className="stat-sparkline-wrap" style={{ minHeight: '50px' }}>
        <ResponsiveContainer width="100%" height={50} minWidth={0} minHeight={0}>
          <AreaChart data={sparkData}>
            <defs>
              <linearGradient id={`grad-stat-${color.replace('#','')}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={color} stopOpacity={0.4}/>
                <stop offset="95%" stopColor={color} stopOpacity={0}/>
              </linearGradient>
            </defs>
            <Area isAnimationActive={!reduceMotion} 
              type="monotone" 
              dataKey="value" 
              stroke={color} 
              strokeWidth={3}
              fillOpacity={1} 
              fill={`url(#grad-stat-${color.replace('#','')})`} 
              isAnimationActive={true}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

export default StatCard;
