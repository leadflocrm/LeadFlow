import React from 'react';
import './DashboardComponents.css';

const PipelineFunnel = ({ data }) => {
  const max = Math.max(...data.map(d => d.count), 1);
  const colors = ['#6366F1', '#8B5CF6', '#F59E0B', '#10B981', '#EF4444'];

  return (
    <div className="pipeline-funnel-container glass-card animate-fade-in">
      <div className="chart-header">
        <div className="header-info">
          <h3 className="chart-title">Lead Pipeline</h3>
          <p className="chart-subtitle">Breakdown by stage</p>
        </div>
        <select className="funnel-select">
          <option>All Pipelines</option>
        </select>
      </div>

      <div className="funnel-body">
        <div className="funnel-viz">
          {data.map((stage, i) => {
            const width = 100 - (i * 15); // Simple funnel shape simulation
            const pctOfMax = (stage.count / max) * 100;
            
            return (
              <div key={stage.label} className="funnel-row">
                <div className="stage-label-box">
                  <span className="stage-tag" style={{ background: `${colors[i % colors.length]}20`, color: colors[i % colors.length] }}>
                    {stage.label}
                  </span>
                </div>
                <div className="stage-bar-wrap">
                  <div 
                    className="stage-bar" 
                    style={{ 
                      width: `${width}%`, 
                      background: colors[i % colors.length],
                      opacity: 0.8 + (pctOfMax / 500)
                    }}
                  >
                    <span className="stage-count">{stage.count.toLocaleString()} ({((stage.count / (max || 1)) * 100).toFixed(0)}%)</span>
                  </div>
                </div>
                <div className="stage-conversion">
                  <span className="conv-pct">{i === 0 ? '--' : `${((stage.count / data[i-1].count) * 100 || 0).toFixed(0)}%`}</span>
                  <span className="conv-icon">↓</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default PipelineFunnel;
