<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useBillStore } from '@/stores/bill'
import AppIcon, { type AppIconName } from '@/components/shared/AppIcon.vue'
import AddActionSheet from '@/components/shared/AddActionSheet.vue'
import ReceiptUploadModal from '@/components/receipt/ReceiptUploadModal.vue'
import OnboardingWalkthrough from '@/components/shared/OnboardingWalkthrough.vue'
import PixelAvatar from '@/components/avatar/PixelAvatar.vue'
import { useAvatarStore } from '@/stores/avatar'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const avatarStore = useAvatarStore()
const billStore = useBillStore()
const showAddSheet = ref(false)
const showCaptureModal = ref(false)
const hideNav = computed(() => route.meta.hideNav === true)

interface NavItem {
  to: string
  label: string
  icon: AppIconName
  badge?: number
  tour?: string
}

const navItems = computed<NavItem[]>(() => [
  { to: '/dashboard', label: 'Home', icon: 'home' },
  { to: '/transactions', label: 'Expenses', icon: 'receipt' },
  {
    to: '/friends',
    label: 'Friends',
    icon: 'users',
    badge: billStore.bill ? 1 : undefined,
    tour: 'split',
  },
  { to: '/settings', label: 'Profile', icon: 'user', tour: 'you' },
])

const active = (path: string) =>
  route.path === path ||
  route.path.startsWith(`${path}/`) ||
  // Insights sit inside Expenses; bill splits and group tabs sit inside Friends.
  (path === '/transactions' && route.path.startsWith('/insights')) ||
  (path === '/friends' && /^\/split-(bill|groups)/.test(route.path))

function retryConnection() {
  window.location.reload()
}

function openScan() {
  showAddSheet.value = false
  showCaptureModal.value = true
}

function openManual() {
  showAddSheet.value = false
  void router.push({ path: '/transactions', query: { add: '1' } })
}

function openSplit() {
  showAddSheet.value = false
  void router.push('/split-bill')
}
</script>

<template>
  <div
    v-if="auth.bootstrapStatus === 'unavailable'"
    role="alert"
    class="flex flex-wrap items-center justify-center gap-2 bg-amber-50 px-4 py-3 text-sm text-amber-950"
  >
    <span>Duit’s service is temporarily unavailable.</span>
    <button
      type="button"
      class="font-semibold underline"
      @click="retryConnection"
    >
      Retry
    </button>
  </div>
  <div class="duit-app" :class="{ 'duit-app--with-nav': !hideNav }">
    <a v-if="!hideNav" href="#main-content" class="skip-link"
      >Skip to content</a
    >

    <!-- Desktop Sidebar -->
    <aside v-if="!hideNav" class="desktop-sidebar glass">
      <RouterLink to="/dashboard" class="wordmark" aria-label="Duit home">
        du<span class="wordmark-i" aria-hidden="true">ı</span>t
      </RouterLink>

      <button
        type="button"
        class="sidebar-add"
        data-tour="add"
        aria-label="Add spending"
        @click="showAddSheet = true"
      >
        <AppIcon name="plus" /> Add
      </button>

      <nav aria-label="Main navigation" class="desktop-links">
        <RouterLink
          v-for="item in navItems"
          :key="item.to"
          :to="item.to"
          :data-tour="item.tour"
          class="nav-link"
          :class="{ selected: active(item.to) }"
          :aria-current="active(item.to) ? 'page' : undefined"
        >
          <AppIcon :name="item.icon" />
          <span>{{ item.label }}</span>
          <span v-if="item.badge" class="nav-badge">{{ item.badge }}</span>
        </RouterLink>
      </nav>

      <div class="sidebar-user">
        <PixelAvatar
          v-if="avatarStore.choice"
          :kind="avatarStore.choice.kind"
          :bg="avatarStore.choice.bg"
          :size="32"
        />
        <span>{{ auth.user?.fullName || 'Your account' }}</span>
      </div>
    </aside>

    <!-- Main Content -->
    <RouterView v-if="hideNav" />
    <main v-else id="main-content" class="app-content" tabindex="-1">
      <RouterView />
    </main>

    <!-- Mobile Navigation (5 Slots: Home, Expenses, Add, Friends, Profile) -->
    <nav v-if="!hideNav" class="mobile-navigation glass" aria-label="Main navigation">
      <RouterLink
        :to="navItems[0].to"
        :class="{ selected: active(navItems[0].to) }"
        :aria-current="active(navItems[0].to) ? 'page' : undefined"
      >
        <AppIcon :name="navItems[0].icon" />
        <span>{{ navItems[0].label }}</span>
      </RouterLink>

      <RouterLink
        :to="navItems[1].to"
        :class="{ selected: active(navItems[1].to) }"
        :aria-current="active(navItems[1].to) ? 'page' : undefined"
      >
        <AppIcon :name="navItems[1].icon" />
        <span>{{ navItems[1].label }}</span>
      </RouterLink>

      <button
        type="button"
        class="mobile-scan"
        data-tour="add"
        aria-label="Add spending"
        @click="showAddSheet = true"
      >
        <span><AppIcon name="plus" /></span>
      </button>

      <RouterLink
        :to="navItems[2].to"
        :data-tour="navItems[2].tour"
        :class="{ selected: active(navItems[2].to) }"
        :aria-current="active(navItems[2].to) ? 'page' : undefined"
      >
        <AppIcon :name="navItems[2].icon" />
        <span>{{ navItems[2].label }}</span>
      </RouterLink>

      <RouterLink
        :to="navItems[3].to"
        :data-tour="navItems[3].tour"
        :class="{ selected: active(navItems[3].to) }"
        :aria-current="active(navItems[3].to) ? 'page' : undefined"
      >
        <AppIcon :name="navItems[3].icon" />
        <span>{{ navItems[3].label }}</span>
      </RouterLink>
    </nav>

    <OnboardingWalkthrough v-if="!hideNav && auth.isAuthenticated" />

    <AddActionSheet
      v-if="showAddSheet"
      @close="showAddSheet = false"
      @scan="openScan"
      @manual="openManual"
      @split="openSplit"
    />

    <ReceiptUploadModal
      v-if="showCaptureModal"
      @close="showCaptureModal = false"
      @success="showCaptureModal = false"
    />
  </div>
</template>
