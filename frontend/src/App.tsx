import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router'
import { Landing } from './landing/Landing'
import { AuthProvider, GuestOnly, RequireAuth, useAuth } from './app/auth'
import { AppShell } from './app/AppShell'
import {
  AuthRoute, ChatPage, DiscoverPage, ItemPage, NotFoundPage, OnboardingPage, SavedPage,
} from './app/pages'
import { SettingsLayout } from './app/settings/SettingsLayout'
import { InsightsPage } from './app/InsightsPage'
import { HistoryPage } from './app/HistoryPage'
import { ForgotPasswordPage, ResetPasswordPage } from './components/auth/RecoverPages'
import { DangerSection, ProfileSection, SecuritySection } from './app/settings/AccountSections'
import {
  AppearanceSection, AssistantSection, PersonalizationSection, PrivacySection, ResearchSection,
} from './app/settings/PreferenceSections'

function LandingRoute() {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  return (
    <Landing
      userName={user ? user.name || user.email : null}
      onSignOut={signOut}
      onSignIn={() => navigate(user ? '/app/chat' : '/login')}
      onGetStarted={() => navigate(user ? '/app/chat' : '/signup')}
      onOpenAppWithPrompt={prompt =>
        user
          ? navigate('/app/chat', { state: { prompt } })
          : navigate('/login', { state: { from: '/app/chat', prompt } })}
    />
  )
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<LandingRoute />} />
          <Route path="/login" element={<GuestOnly><AuthRoute mode="login" /></GuestOnly>} />
          <Route path="/signup" element={<GuestOnly><AuthRoute mode="register" /></GuestOnly>} />
          <Route path="/forgot-password" element={<GuestOnly><ForgotPasswordPage /></GuestOnly>} />
          {/* not GuestOnly: the reset link must work even in a browser that is still signed in */}
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/onboarding" element={<RequireAuth allowFirstTime><OnboardingPage /></RequireAuth>} />

          <Route path="/app" element={<RequireAuth><AppShell /></RequireAuth>}>
            <Route index element={<Navigate to="chat" replace />} />
            <Route path="chat" element={<ChatPage />} />
            <Route path="chat/:sessionId" element={<ChatPage />} />
            <Route path="discover" element={<DiscoverPage />} />
            <Route path="items/:itemId" element={<ItemPage />} />
            <Route path="saved" element={<SavedPage tab="saved" />} />
            <Route path="history" element={<HistoryPage />} />
            <Route path="history/:sessionId" element={<HistoryPage />} />
            <Route path="feedback" element={<SavedPage tab="feedback" />} />
            <Route path="insights" element={<InsightsPage />} />
            <Route path="research" element={<Navigate to="/app/settings/research" replace />} />
            <Route path="settings" element={<SettingsLayout />}>
              <Route index element={<Navigate to="profile" replace />} />
              <Route path="profile" element={<ProfileSection />} />
              <Route path="security" element={<SecuritySection />} />
              <Route path="assistant" element={<AssistantSection />} />
              <Route path="personalization" element={<PersonalizationSection />} />
              <Route path="privacy" element={<PrivacySection />} />
              <Route path="appearance" element={<AppearanceSection />} />
              <Route path="research" element={<ResearchSection />} />
              <Route path="danger" element={<DangerSection />} />
            </Route>
            <Route path="*" element={<NotFoundPage />} />
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}
export default App
