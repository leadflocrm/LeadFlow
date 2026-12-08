import React from 'react';

const PlaceholderSettings = ({ title }) => {
  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-8 text-center text-zinc-500">
      <h2 className="text-lg font-semibold text-white mb-2">{title}</h2>
      <p className="text-sm">{title} settings are coming soon...</p>
    </div>
  );
};

export default PlaceholderSettings;
