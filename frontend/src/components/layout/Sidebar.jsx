import React from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { 
  LayoutGrid, 
  BarChart3, 
  Users, 
  Megaphone, 
  Workflow, 
  MessageSquare, 
  Settings,
  CheckSquare,
  Users2,
  PieChart,
  Blocks,
  ChevronDown,
  LifeBuoy
} from 'lucide-react';

const Sidebar = () => {
  const { isAdmin } = useAuth();

  const navItems = [
    { name: 'Dashboard', path: '/app', icon: LayoutGrid, end: true },
    { name: 'Analytics', path: '/app/analytics', icon: BarChart3, adminOnly: true },
    { name: 'Leads', path: '/app/leads', icon: Users, adminOnly: true },
    { name: 'Campaigns', path: '/app/campaign', icon: Megaphone },
    { name: 'Workflows', path: '/app/workflows', icon: Workflow, adminOnly: true },
    { name: 'Chat', path: '/app/chat', icon: MessageSquare },
    { name: 'Settings', path: '/app/settings', icon: Settings, adminOnly: true },
  ];

  const comingSoon = [
    { name: 'Tasks', icon: CheckSquare },
    { name: 'Team', icon: Users2 },
    { name: 'Reports', icon: PieChart },
    { name: 'Integrations', icon: Blocks },
  ];

  return (
    <aside className="w-[240px] h-screen bg-[#09090b] border-r border-zinc-800 flex flex-col flex-shrink-0 text-zinc-100 relative z-20">
      
      {/* Header / Logo */}
      <div className="p-5 relative z-10">
        <div className="flex items-center justify-between cursor-pointer group">
          <div className="flex items-center">
            <img src="/logo.png" alt="LeadFlow Logo" className="h-8 w-auto object-contain" />
          </div>
          <ChevronDown size={16} className="text-zinc-500 group-hover:text-white transition-colors" />
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-2 custom-scrollbar relative z-10 flex flex-col gap-6">
        
        {/* Menu Section */}
        <div className="space-y-0.5">
          <p className="px-3 mb-2 text-xs font-medium text-zinc-500 uppercase tracking-wider">Menu</p>
          {navItems.map((item) => {
            if (item.adminOnly && !isAdmin) return null;
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.end}
                className={({ isActive }) => `group flex items-center gap-3 px-3 h-9 rounded-md transition-colors text-sm ${
                  isActive
                    ? 'bg-zinc-800 text-white font-medium'
                    : 'text-zinc-400 hover:bg-zinc-800/50 hover:text-white'
                }`}
              >
                <Icon size={16} strokeWidth={2} />
                <span>{item.name}</span>
              </NavLink>
            );
          })}
        </div>

        {/* Workspace Section */}
        <div className="space-y-0.5">
          <p className="px-3 mb-2 text-xs font-medium text-zinc-500 uppercase tracking-wider">Workspace</p>
          {comingSoon.map(item => {
            const Icon = item.icon;
            return (
              <div
                key={item.name}
                className="flex items-center justify-between px-3 h-9 rounded-md text-zinc-600 opacity-70 cursor-not-allowed text-sm"
              >
                <div className="flex items-center gap-3">
                  <Icon size={16} strokeWidth={2} />
                  <span>{item.name}</span>
                </div>
                <span className="text-[10px] bg-zinc-800 text-zinc-400 px-1.5 py-0.5 rounded font-medium">Soon</span>
              </div>
            );
          })}
        </div>
      </nav>

      {/* Bottom Section */}
      <div className="p-4 space-y-3 relative z-10 shrink-0 border-t border-zinc-800">
        
        {/* Pro Plan Card */}
        <div className="rounded-lg bg-zinc-900 border border-zinc-800 p-4 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-zinc-400">Pro Plan</span>
            <span className="text-[10px] font-medium bg-green-500/10 text-green-500 px-1.5 py-0.5 rounded">Active</span>
          </div>
          
          <div className="mb-3">
            <p className="text-sm font-medium text-white">Full Feature Access</p>
            <p className="text-xs text-zinc-500">Renews May 22, 2026</p>
          </div>

          <div className="mb-3">
            <div className="flex justify-between text-xs mb-1">
               <span className="text-zinc-500">Credits used</span>
               <span className="text-white font-medium">85%</span>
            </div>
            <div className="h-1.5 w-full bg-zinc-800 rounded-full overflow-hidden">
               <div className="h-full bg-white rounded-full" style={{ width: '85%' }}></div>
            </div>
          </div>

          <NavLink 
            to="/app/subscription" 
            className="w-full h-8 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 rounded-md text-xs font-medium text-white transition-colors flex justify-center items-center"
          >
            Manage Subscription
          </NavLink>
        </div>

        {/* Support Button */}
        <button className="w-full flex items-center justify-center gap-2 h-9 rounded-md border border-zinc-800 bg-transparent hover:bg-zinc-800 transition-colors text-zinc-400 hover:text-white text-sm">
          <LifeBuoy size={16} strokeWidth={2} />
          <span>Support & Help</span>
        </button>
      </div>
    </aside>
  );
};

export default Sidebar;