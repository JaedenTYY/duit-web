import { computed, ref } from 'vue'
import { status as gmailStatus } from '@/api/generated/gmail-controller/gmail-controller'
import { driveStatus } from '@/api/generated/drive-receipt-controller/drive-receipt-controller'
import { useAuthStore } from '@/stores/auth'
import { useHabitsStore } from '@/stores/habits'
import { useTransactionStore } from '@/stores/transaction'
import { captureUserScopeEpoch, isCurrentUserScope, registerUserScopedCacheResetter } from '@/stores/resetUserScopedState'
import { practicing } from '@/practice/practicing'
import { nextSetupStep, setupSteps, type SetupKey } from '@/utils/habitGuide'

// Gmail and Drive are read from the server. Scans, typed expenses and statements are spotted in the loaded expenses and
// then remembered, because the first page of expenses soon stops showing them.
// shortcut: that memory and Hide live in this browser only, move them to the preferences API if they must follow the user across devices.
interface Saved { seen: SetupKey[]; hidden: boolean }
const nothingSaved = (): Saved => ({ seen: [], hidden: false })

const saved = ref<Saved>(nothingSaved())
const gmailOn = ref(false)
const gmailAvailable = ref(true)
const driveOn = ref(false)
const ready = ref(false)
let loadedKey = ''

registerUserScopedCacheResetter(() => {
  saved.value = nothingSaved()
  gmailOn.value = driveOn.value = ready.value = false
  gmailAvailable.value = true
  loadedKey = ''
})

function read(key: string): Saved {
  try {
    return { ...nothingSaved(), ...JSON.parse(localStorage.getItem(key) ?? '{}') }
  } catch {
    return nothingSaved()
  }
}

/** The first steps shown on Home, in the walkthrough and at the bottom of each import page. */
export function useSetup() {
  const habits = useHabitsStore()
  const transactions = useTransactionStore()
  const key = `duit.setup.v1:${useAuthStore().user?.id ?? 'anon'}`
  if (loadedKey !== key) {
    loadedKey = key
    saved.value = read(key)
  }

  function save(change: Partial<Saved>) {
    saved.value = { ...saved.value, ...change }
    localStorage.setItem(key, JSON.stringify(saved.value))
  }

  const SOURCE = { scan: 'receipt', type: 'manual', statement: 'statement' } as const
  const has = (source: string) => transactions.transactions.some((tx) => tx.source === source)
  const isDone = (step: SetupKey) => {
    if (step === 'gmail') return gmailOn.value
    if (step === 'drive') return driveOn.value
    return saved.value.seen.includes(step) || has(SOURCE[step])
  }

  const steps = computed(() =>
    setupSteps(habits.habits)
      .filter((step) => step.key !== 'gmail' || gmailAvailable.value)
      .map((step) => ({ ...step, done: isDone(step.key) }))
  )
  const active = computed(() => !practicing.value && !saved.value.hidden && steps.value.some((step) => !step.done))

  /** Asks the server what is connected. A failed check leaves that step as it was. */
  async function refresh() {
    if (practicing.value) return
    const scope = captureUserScopeEpoch()
    // The answers decide the order, and leaving the sample account clears them.
    const [gmail, drive] = await Promise.allSettled([gmailStatus(), driveStatus(), habits.load()])
    if (!isCurrentUserScope(scope)) return
    if (gmail.status === 'fulfilled') {
      gmailOn.value = Boolean(gmail.value.data.connected)
      gmailAvailable.value = gmail.value.data.provider !== 'disabled'
    }
    if (drive.status === 'fulfilled') driveOn.value = Boolean(drive.value.data.connected)
    const seen = (['scan', 'type', 'statement'] as const).filter(isDone)
    if (seen.length > saved.value.seen.length) save({ seen })
    ready.value = true
  }

  return {
    steps,
    active,
    ready,
    refresh,
    hide: () => save({ hidden: true }),
    nextAfter: (current: SetupKey) => nextSetupStep(steps.value, current),
  }
}
