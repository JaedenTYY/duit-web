import {
  createRouter,
  createWebHistory,
  type NavigationGuard,
} from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useHabitsStore } from '@/stores/habits'
import { useLegalStore } from '@/stores/legal'
import {
  ensureSessionBootstrapped,
  refreshSessionSingleFlight,
} from '@/lib/sessionCoordinator'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  // A new page starts at its top, where the title and Back button are. Going back returns to the same place.
  scrollBehavior: (to, from, saved) => saved ?? (to.hash || to.path === from.path ? false : { top: 0 }),
  routes: [
    {
      path: '/',
      name: 'landing',
      component: () => import('@/views/LandingView.vue'),
      meta: { hideNav: true }
    },
    {
      path: '/dashboard',
      name: 'dashboard',
      component: () => import('@/views/DashboardView.vue'),
    },
    {
      path: '/login',
      name: 'login',
      component: () => import('@/views/LoginView.vue'),
      meta: { hideNav: true }
    },
    {
      path: '/register',
      name: 'register',
      component: () => import('@/views/LoginView.vue'),
      meta: { hideNav: true }
    },
    {
      path: '/forgot-password',
      name: 'forgot-password',
      component: () => import('@/views/PasswordResetView.vue'),
      meta: { hideNav: true }
    },
    {
      path: '/reset-password',
      name: 'reset-password',
      component: () => import('@/views/PasswordResetView.vue'),
      meta: { hideNav: true }
    },
    {
      path: '/confirm-email',
      name: 'confirm-email',
      component: () => import('@/views/ConfirmEmailView.vue'),
      meta: { hideNav: true }
    },
    {
      path: '/welcome',
      name: 'welcome',
      component: () => import('@/views/WelcomeView.vue'),
      meta: { hideNav: true, requiresAuth: true }
    },
    {
      path: '/transactions',
      name: 'transactions',
      component: () => import('@/views/TransactionsView.vue'),
    },
    {
      path: '/statements',
      name: 'statements',
      component: () => import('@/views/StatementImportView.vue'),
    },
    {
      path: '/inbox',
      name: 'inbox',
      component: () => import('@/views/InboxView.vue'),
    },
    {
      path: '/gmail',
      name: 'gmail-receipts',
      component: () => import('@/views/GmailReceiptsView.vue'),
    },
    {
      path: '/insights',
      name: 'insights',
      component: () => import('../views/InsightsView.vue')
    },
    {
      path: '/insights/:id',
      name: 'insight-week',
      component: () => import('@/views/InsightWeekView.vue'),
    },
    {
      path: '/review',
      name: 'review',
      component: () => import('@/views/ReviewView.vue'),
    },
    {
      path: '/anomalies',
      name: 'anomalies',
      redirect: { path: '/insights', hash: '#anomalies' }
    },
    {
      path: '/tax',
      name: 'tax',
      redirect: '/dashboard'
    },
    {
      path: '/goals',
      name: 'goals',
      redirect: '/dashboard'
    },
    {
      path: '/split-bill',
      name: 'split-bill',
      component: () => import('../views/SplitBillView.vue')
    },
    {
      path: '/split-bill/:id',
      name: 'owner-bill-split',
      component: () => import('../views/OwnerBillSplitView.vue')
    },
    {
      path: '/friends',
      name: 'split-groups',
      component: () => import('../views/SplitGroupsView.vue')
    },
    {
      path: '/friends/new',
      name: 'new-group',
      component: () => import('../views/NewGroupView.vue')
    },
    {
      path: '/split-groups',
      redirect: '/friends'
    },
    {
      path: '/split-groups/:id',
      name: 'split-group',
      component: () => import('../views/SplitGroupView.vue')
    },
    {
      path: '/guest/groups/:shareToken',
      name: 'guest-split-group',
      component: () => import('../views/SplitGroupView.vue'),
      meta: { hideNav: true }
    },
    {
      path: '/settings',
      name: 'settings',
      component: () => import('../views/SettingsView.vue')
    },
    {
      path: '/settings/avatar',
      name: 'avatar-settings',
      component: () => import('../views/AvatarSettingsView.vue')
    },
    {
      // The owner's own page. Nothing in the app links to it, and the server answers only to an approver.
      path: '/admin',
      name: 'admin',
      component: () => import('../views/AdminView.vue'),
      meta: { hideNav: true, requiresAuth: true }
    },
    {
      path: '/settings/privacy',
      name: 'privacy-settings',
      component: () => import('../views/PrivacySettingsView.vue'),
      meta: { alwaysOpen: true }
    },
    {
      path: '/settings/privacy/permissions',
      name: 'privacy-permissions',
      component: () => import('../views/PrivacyPermissionsView.vue'),
      meta: { alwaysOpen: true }
    },
    {
      path: '/settings/privacy/activity',
      name: 'privacy-activity',
      component: () => import('../views/PrivacyActivityView.vue'),
      meta: { alwaysOpen: true }
    },
    {
      path: '/terms',
      name: 'terms',
      component: () => import('../views/LegalView.vue'),
      meta: { hideNav: true }
    },
    {
      path: '/privacy',
      name: 'privacy',
      component: () => import('../views/LegalView.vue'),
      meta: { hideNav: true }
    },
    {
      path: '/legal/update',
      name: 'legal-update',
      component: () => import('../views/LegalUpdateView.vue'),
      meta: { hideNav: true, requiresAuth: true }
    },
    {
      path: '/guest/bills/:shareToken',
      name: 'guest-bill-split',
      component: () => import('../views/GuestBillSplitView.vue'),
      meta: { hideNav: true }
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: () => import('@/views/NotFoundView.vue'),
      meta: { hideNav: true }
    }
  ],
})

export const authenticationGuard: NavigationGuard = async (to, from, next) => {
  await ensureSessionBootstrapped()
  const authStore = useAuthStore()
  let authenticated = authStore.ensureValidSession()
  if (!authenticated && authStore.bootstrapStatus === 'authenticated') {
    try {
      await refreshSessionSingleFlight()
    } catch {
      // A concurrent login may already have installed a valid session.
    }
    authenticated = authStore.ensureValidSession()
  }

  if ((!to.meta.hideNav || to.meta.requiresAuth) && !authenticated) {
    next(authStore.sessionExpired
      ? { name: 'login', query: { reason: 'session-expired', redirect: to.fullPath } }
      // Opened directly or from an email, so signing in has to lead back to it.
      : to.name === 'admin'
        ? { name: 'login', query: { redirect: to.fullPath } }
        : { name: 'landing' })
  } else if ((to.name === 'landing' || to.name === 'login' || to.name === 'register') && authenticated) {
    next({ name: 'dashboard' })
  } else if (!authenticated || to.meta.hideNav || to.meta.alwaysOpen) {
    // alwaysOpen: people can read, download or delete their data whatever else is waiting for them.
    next()
  } else if (await useLegalStore().needsConfirmation()) {
    next({ name: 'legal-update', query: { redirect: to.fullPath } })
  } else if (await useHabitsStore().needsOnboarding()) {
    next({ name: 'welcome' })
  } else {
    next()
  }
}

router.beforeEach(authenticationGuard)

export default router
