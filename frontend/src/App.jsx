import React, { lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Outlet, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import Landing from './components/landing/Landing';

// Pages load on demand to keep the first download small.
const Layout = lazy(() => import('./components/Layout'));
const DashboardRouter = lazy(() => import('./components/dashboard/DashboardRouter'));
const Campaign = lazy(() => import('./components/campaign/Campaign'));
const LeadManage = lazy(() => import('./components/lead-manage/LeadManage'));
const CampaignDetail = lazy(() => import('./components/campaign/CampaignDetail'));
const WhatsAppSettings = lazy(() => import('./components/settings/WhatsAppSettings'));
const BrandingSettings = lazy(() => import('./components/settings/BrandingSettings'));
const SmtpSettings = lazy(() => import('./components/settings/SmtpSettings'));
const LeadRulesSettings = lazy(() => import('./components/settings/LeadRulesSettings'));
const TeamSettings = lazy(() => import('./components/settings/TeamSettings'));
const PrivacySettings = lazy(() => import('./components/settings/PrivacySettings'));
const DataExportSettings = lazy(() => import('./components/settings/DataExportSettings'));
const MetaAdsSettings = lazy(() => import('./components/settings/MetaAdsSettings'));
const Login = lazy(() => import('./components/auth/Login'));
const Signup = lazy(() => import('./components/auth/Signup'));
const AuthSuccess = lazy(() => import('./components/auth/AuthSuccess'));
const Chat = lazy(() => import('./components/chat/Chat'));
const MetaCallback = lazy(() => import('./components/meta/MetaCallback'));
const AnalyticsDashboard = lazy(() => import('./components/analytics/AnalyticsDashboard'));
const Subscription = lazy(() => import('./components/subscription/Subscription'));
const Help = lazy(() => import('./components/help/Help'));
const ResetPassword = lazy(() => import('./components/auth/ResetPassword'));
const NotFound = lazy(() => import('./components/NotFound'));
const MyDay = lazy(() => import('./components/engage/MyDay'));
const MarketingROI = lazy(() => import('./components/marketing/MarketingROI'));
const AdsManager = lazy(() => import('./components/ads/AdsManager'));
const AdWizard = lazy(() => import('./components/ads/AdWizard'));
const Sequences = lazy(() => import('./components/sequences/Sequences'));
const LeadCaptureSettings = lazy(() => import('./components/settings/LeadCaptureSettings'));
const IntegrationsSettings = lazy(() => import('./components/settings/IntegrationsSettings'));
const PlatformAdmin = lazy(() => import('./components/platform/PlatformAdmin'));
const LicenseBlocked = lazy(() => import('./components/LicenseBlocked'));
const Terms = lazy(() => import('./components/legal/Terms'));
const Privacy = lazy(() => import('./components/legal/Privacy'));
const DataDeletion = lazy(() => import('./components/legal/DataDeletion'));

const PageLoader = () => (
  <div style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
    <span className="login-spinner" aria-label="Loading" />
  </div>
);

function App() {
  return (
    <AuthProvider>
      <Router>
        <Suspense fallback={<PageLoader />}>
        <Routes>
          {/* Public */}
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/auth/success" element={<AuthSuccess />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/license-blocked" element={<LicenseBlocked />} />
          <Route path="/platform" element={<PlatformAdmin />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/privacy-policy" element={<Privacy />} />
          <Route path="/privacy" element={<Navigate to="/privacy-policy" replace />} />
          <Route path="/data-deletion" element={<DataDeletion />} />

          {/* Protected Dashboard — all roles */}
          <Route path="/app" element={
            <ProtectedRoute>
              <Layout />
            </ProtectedRoute>
          }>
            <Route index element={<DashboardRouter />} />
            <Route path="campaign" element={<Campaign />} />
            <Route path="campaign/:id" element={<CampaignDetail />} />
            <Route path="leads" element={<LeadManage />} />
            <Route path="chat" element={<Chat />} />
            <Route path="today" element={<MyDay />} />

            {/* Admin only - Settings with sub-routes */}
            <Route path="settings" element={
              <ProtectedRoute adminOnly>
                <div className="settings-outlet">
                  <Outlet />
                </div>
              </ProtectedRoute>
            }>
              <Route index element={<WhatsAppSettings />} />
              <Route path="whatsapp" element={<WhatsAppSettings />} />
              <Route path="branding" element={<BrandingSettings />} />
              <Route path="email" element={<SmtpSettings />} />
              <Route path="rules" element={<LeadRulesSettings />} />
              <Route path="team" element={<TeamSettings />} />
              <Route path="security" element={<PrivacySettings />} />
              <Route path="export" element={<DataExportSettings />} />
              <Route path="meta-ads" element={<MetaAdsSettings />} />
              <Route path="capture" element={<LeadCaptureSettings />} />
              <Route path="integrations" element={<IntegrationsSettings />} />
            </Route>
 
             <Route path="subscription" element={
               <ProtectedRoute adminOnly>
                 <Subscription />
               </ProtectedRoute>
             } />
 
             <Route path="help" element={
               <ProtectedRoute>
                 <Help />
               </ProtectedRoute>
             } />

            <Route path="analytics" element={
              <ProtectedRoute adminOnly>
                <AnalyticsDashboard />
              </ProtectedRoute>
            } />

            <Route path="sequences" element={
              <ProtectedRoute adminOnly>
                <Sequences />
              </ProtectedRoute>
            } />

            <Route path="ads" element={<ProtectedRoute adminOnly><AdsManager /></ProtectedRoute>} />
            <Route path="ads/new" element={<ProtectedRoute adminOnly><AdWizard /></ProtectedRoute>} />

            <Route path="roi" element={
              <ProtectedRoute adminOnly>
                <MarketingROI />
              </ProtectedRoute>
            } />

            {/* Workflows were replaced by Sequences; keep old links working */}
            <Route path="workflows" element={<Navigate to="/app/sequences" replace />} />

            {/* Meta OAuth callback — protected so authFetch is available */}
            <Route path="meta/callback" element={
              <ProtectedRoute>
                <MetaCallback />
              </ProtectedRoute>
            } />
          </Route>
          {/* 404 fallback */}
          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
      </Router>
    </AuthProvider>
  );
}

export default App;
