import React, { useState, useEffect } from 'react'
import { Landing } from './landing/Landing'
import { AuthPage } from './components/auth/AuthPage'
import { PreferenceSetup } from './components/onboarding/PreferenceSetup'
import { Dashboard } from './components/dashboard/Dashboard'
import { MyPreferencesView } from './components/preferences/MyPreferencesView'
import { SavedItemsView } from './components/saved/SavedItemsView'
import { SettingsModal } from './components/modals/SettingsModal'
import { ItemDetailModal } from './components/ItemDetailModal'
import { CatalogExplorer } from './components/CatalogExplorer'
import { UserProfile, Item } from './types'
import { fetchCurrentUser, submitFeedback, toggleSavedItem, fetchSavedItems, loginUserWithEmail } from './api'

type AppView = 'landing' | 'auth' | 'onboarding' | 'dashboard' | 'preferences' | 'saved'

export function App() {
  const [currentView, setCurrentView] = useState<AppView>('landing')
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null)
  const [selectedItemForModal, setSelectedItemForModal] = useState<Item | null>(null)
  const [savedItemIds, setSavedItemIds] = useState<Set<string>>(new Set())
  const [settingsModalOpen, setSettingsModalOpen] = useState(false)
  const [catalogExplorerOpen, setCatalogExplorerOpen] = useState(false)
  const [initialLoading, setInitialLoading] = useState(true)
  const [initialPrompt, setInitialPrompt] = useState<string>('')

  // 1. Check local session on initial mount
  useEffect(() => {
    const storedUserId = localStorage.getItem('recoza_user_id')
    if (storedUserId) {
      fetchCurrentUser(storedUserId)
        .then(user => {
          setCurrentUser(user)
          // If first time user, take to onboarding, else keep current view or dashboard
          if (user.is_first_time) {
            setCurrentView('onboarding')
          }
          // Also fetch saved items for bookmark indicators
          fetchSavedItems(user.user_id)
            .then(res => setSavedItemIds(new Set(res.items.map(i => i.item_id))))
            .catch(() => {})
        })
        .catch(() => {
          localStorage.removeItem('recoza_user_id')
          localStorage.removeItem('recoza_token')
        })
        .finally(() => setInitialLoading(false))
    } else {
      setInitialLoading(false)
    }
  }, [])

  // Navigation handlers
  const handleGetStarted = async (promptArg?: unknown) => {
    // Guard: onClick handlers may pass a MouseEvent here; only a string is a prompt.
    const promptText = typeof promptArg === 'string' ? promptArg : undefined
    if (promptText) {
      setInitialPrompt(promptText)
      if (!currentUser) {
        try {
          const res = await loginUserWithEmail('alex@recoza.io', 'recoza123')
          localStorage.setItem('recoza_user_id', res.user.user_id)
          localStorage.setItem('recoza_token', res.token)
          setCurrentUser(res.user)
          setCurrentView('dashboard')
          return
        } catch {
          // If login fails, proceed to auth
        }
      }
    }
    if (currentUser) {
      if (currentUser.is_first_time) {
        setCurrentView('onboarding')
      } else {
        setCurrentView('dashboard')
      }
    } else {
      setCurrentView('auth')
    }
  }

  const handleAuthSuccess = (user: UserProfile) => {
    setCurrentUser(user)
    if (user.is_first_time) {
      setCurrentView('onboarding')
    } else {
      setCurrentView('dashboard')
    }
  }

  const handleOnboardingComplete = (updatedUser: UserProfile) => {
    setCurrentUser(updatedUser)
    setCurrentView('dashboard')
  }

  const handleLogout = () => {
    localStorage.removeItem('recoza_user_id')
    localStorage.removeItem('recoza_token')
    setCurrentUser(null)
    setCurrentView('landing')
    setSettingsModalOpen(false)
  }

  const handleModalFeedback = async (itemId: string, type: 'like' | 'dislike') => {
    if (!currentUser) return
    try {
      await submitFeedback({
        user_id: currentUser.user_id,
        item_id: itemId,
        feedback_type: type
      })
    } catch (err) {
      console.error('Failed to submit modal feedback:', err)
    }
  }

  const handleModalToggleSave = async (item: Item) => {
    if (!currentUser) return
    try {
      const res = await toggleSavedItem(currentUser.user_id, item.item_id)
      setSavedItemIds(prev => {
        const next = new Set(prev)
        if (res.is_saved) {
          next.add(item.item_id)
        } else {
          next.delete(item.item_id)
        }
        return next
      })
    } catch (err) {
      console.error('Failed to toggle save from modal:', err)
    }
  }

  // ── Render View 1: Auth Page ──
  if (currentView === 'auth') {
    return (
      <AuthPage
        onAuthSuccess={handleAuthSuccess}
        onBackToHome={() => setCurrentView('landing')}
      />
    )
  }

  // ── Render View 2: Onboarding Preference Setup ──
  if (currentView === 'onboarding' && currentUser) {
    return (
      <PreferenceSetup
        user={currentUser}
        onComplete={handleOnboardingComplete}
        onSkip={() => setCurrentView('dashboard')}
      />
    )
  }

  // ── Render View 3: Dashboard + Chat ──
  if (currentView === 'dashboard' && currentUser) {
    return (
      <>
        <Dashboard
          user={currentUser}
          initialPrompt={initialPrompt}
          onClearInitialPrompt={() => setInitialPrompt('')}
          onLogout={handleLogout}
          onNavigate={(view) => {
            if (view === 'preferences') setCurrentView('preferences')
            else if (view === 'saved') setCurrentView('saved')
            else if (view === 'landing') setCurrentView('landing')
            else setCurrentView('dashboard')
          }}
          onOpenSettings={() => setSettingsModalOpen(true)}
          onOpenItemDetail={(item) => setSelectedItemForModal(item)}
          onOpenCatalog={() => setCatalogExplorerOpen(true)}
        />

        {/* Catalog Explorer Modal */}
        <CatalogExplorer
          isOpen={catalogExplorerOpen}
          onClose={() => setCatalogExplorerOpen(false)}
          onOpenItemDetail={(item) => setSelectedItemForModal(item)}
        />

        {/* Item Detail Modal */}
        {selectedItemForModal && (
          <ItemDetailModal
            item={selectedItemForModal}
            isSaved={savedItemIds.has(selectedItemForModal.item_id)}
            onToggleSave={handleModalToggleSave}
            onClose={() => setSelectedItemForModal(null)}
            onFeedback={handleModalFeedback}
            onAskChat={(query) => {
              setSelectedItemForModal(null)
              setCurrentView('dashboard')
            }}
          />
        )}

        {/* Settings Modal */}
        <SettingsModal
          isOpen={settingsModalOpen}
          user={currentUser}
          onClose={() => setSettingsModalOpen(false)}
          onLogout={handleLogout}
        />
      </>
    )
  }

  // ── Render View 4: My Preferences ──
  if (currentView === 'preferences' && currentUser) {
    return (
      <MyPreferencesView
        user={currentUser}
        onBack={() => setCurrentView('dashboard')}
        onUpdateUser={(updated) => setCurrentUser(updated)}
      />
    )
  }

  // ── Render View 5: Saved Items & History ──
  if (currentView === 'saved' && currentUser) {
    return (
      <>
        <SavedItemsView
          user={currentUser}
          onBack={() => setCurrentView('dashboard')}
          onResumeChat={(sessionId) => setCurrentView('dashboard')}
          onOpenItemDetail={(item) => setSelectedItemForModal(item)}
        />

        {selectedItemForModal && (
          <ItemDetailModal
            item={selectedItemForModal}
            isSaved={savedItemIds.has(selectedItemForModal.item_id)}
            onToggleSave={handleModalToggleSave}
            onClose={() => setSelectedItemForModal(null)}
            onFeedback={handleModalFeedback}
            onAskChat={(query) => {
              setSelectedItemForModal(null)
              setCurrentView('dashboard')
            }}
          />
        )}
      </>
    )
  }

  // ── Render View 6: Landing Page (Default) ──
  return (
    <Landing
      signedIn={!!currentUser}
      onSignIn={() => setCurrentView(currentUser ? 'dashboard' : 'auth')}
      onGetStarted={() => handleGetStarted()}
      onOpenAppWithPrompt={(prompt) => handleGetStarted(prompt)}
    />
  )
}
export default App
