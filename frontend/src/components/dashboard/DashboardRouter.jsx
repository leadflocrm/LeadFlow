import React from 'react';
import { useAuth } from '../../context/AuthContext';
import AdminDashboard from './Dashboard';
import EmployeeDashboard from '../employee/EmployeeDashboard';

/**
 * Smart router — admin sees the full analytics Dashboard,
 * employee sees their personal lead management view.
 */
const DashboardRouter = (props) => {
  const { isAdmin } = useAuth();
  return isAdmin ? <AdminDashboard {...props} /> : <EmployeeDashboard {...props} />;
};

export default DashboardRouter;
