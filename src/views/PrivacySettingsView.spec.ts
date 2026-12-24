import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import PrivacySettingsView from './PrivacySettingsView.vue'
import { useConsentStore } from '@/stores/consent'

const mocks = vi.hoisted(() => ({
  downloadPersonalData: vi.fn(),
  deleteAccount: vi.fn(),
  completeAccountDeletion: vi.fn(),
  removeForDeletedAccount: vi.fn(),
  auth: { user: { id: 'owner' } },
  gmailInitialise: vi.fn(),
  gmailDisconnect: vi.fn(),
  cooldownStart: vi.fn(),
  startDriveExport: vi.fn(),
  driveStatus: vi.fn(),
  connectDrive: vi.fn(),
  disconnectDrive: vi.fn(),
  routerReplace: vi.fn(),
  route: { query: {} as Record<string, string> },
}))

vi.mock('@/api/generated/consent-controller/consent-controller', () => import('@/test/allowedConsents'))
vi.mock('vue-router', () => ({ useRoute: () => mocks.route, useRouter: () => ({ replace: mocks.routerReplace }) }))
vi.mock('@/api/generated/drive-export-controller/drive-export-controller', () => ({ startDriveExport: mocks.startDriveExport }))
vi.mock('@/api/generated/drive-receipt-controller/drive-receipt-controller', () => ({
  driveStatus: mocks.driveStatus,
  connectDrive: mocks.connectDrive,
  disconnectDrive: mocks.disconnectDrive,
}))

vi.mock('@/lib/privacyTransport', () => ({
  ACCOUNT_DELETION_PHRASE: 'DELETE MY ACCOUNT',
  downloadPersonalData: mocks.downloadPersonalData,
  deleteAccount: mocks.deleteAccount,
}))
vi.mock('@/lib/sessionCoordinator', () => ({
  completeAccountDeletion: mocks.completeAccountDeletion,
}))
vi.mock('@/composables/useRetryAfterCooldown', () => ({
  useRetryAfterCooldown: () => ({
    active: { value: false },
    remainingSeconds: { value: 0 },
    accessibleMessage: { value: '' },
    start: mocks.cooldownStart,
    clear: vi.fn(),
  }),
}))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => mocks.auth }))
vi.mock('@/components/shared/SetupNext.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/stores/avatar', () => ({ useAvatarStore: () => ({ removeForDeletedAccount: mocks.removeForDeletedAccount }) }))
vi.mock('@/stores/gmail', () => ({
  useGmailStore: () => ({
    status: { connected: true },
    disconnecting: false,
    error: null,
    errorRequestId: null,
    initialise: mocks.gmailInitialise,
    disconnect: mocks.gmailDisconnect,
  }),
}))

const options = { global: { stubs: { RouterLink: RouterLinkStub } } }

describe('PrivacySettingsView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setActivePinia(createPinia())
    mocks.auth.user = { id: 'owner' }
    mocks.route.query = {}
    mocks.downloadPersonalData.mockResolvedValue('duit-personal-data.zip')
    mocks.deleteAccount.mockResolvedValue(undefined)
    mocks.gmailDisconnect.mockResolvedValue(true)
    mocks.driveStatus.mockResolvedValue({ data: { connected: false } })
  })

  it('requires a password, downloads once, and clears the password field', async () => {
    const wrapper = mount(PrivacySettingsView, options)
    const password = wrapper.get<HTMLInputElement>('[data-testid="privacy-export-password"]')
    const submit = wrapper.get<HTMLButtonElement>('[data-testid="privacy-export-submit"]')

    expect(submit.attributes('disabled')).toBeDefined()
    await password.setValue('current-password')
    await wrapper.findAll('form')[0]!.trigger('submit')
    await flushPromises()

    expect(mocks.downloadPersonalData).toHaveBeenCalledTimes(1)
    expect(mocks.downloadPersonalData).toHaveBeenCalledWith('current-password')
    expect(password.element.value).toBe('')
    expect(wrapper.text()).toContain('did not store the archive')
  })

  it('blocks account deletion until password exact phrase and acknowledgement are present', async () => {
    const wrapper = mount(PrivacySettingsView, options)
    const password = wrapper.get<HTMLInputElement>('[data-testid="delete-account-password"]')
    const phrase = wrapper.get<HTMLInputElement>('[data-testid="delete-account-phrase"]')
    const acknowledgement = wrapper.get<HTMLInputElement>('[data-testid="delete-account-acknowledgement"]')
    const submit = wrapper.get<HTMLButtonElement>('[data-testid="delete-account-submit"]')

    await password.setValue('current-password')
    await phrase.setValue('delete my account')
    await acknowledgement.setValue(true)
    expect(submit.attributes('disabled')).toBeDefined()

    await phrase.setValue('DELETE MY ACCOUNT')
    expect(submit.attributes('disabled')).toBeUndefined()
    await wrapper.findAll('form')[1]!.trigger('submit')
    await flushPromises()

    expect(mocks.deleteAccount).toHaveBeenCalledWith('current-password', 'DELETE MY ACCOUNT')
    expect(mocks.completeAccountDeletion).toHaveBeenCalledTimes(1)
    expect(mocks.removeForDeletedAccount).toHaveBeenCalledExactlyOnceWith('owner')
    expect(password.element.value).toBe('')
  })

  it('clears the deleted owner preference without signing out a newer account', async () => {
    let confirmDeletion!: () => void
    mocks.deleteAccount.mockReturnValue(new Promise<void>((resolve) => { confirmDeletion = resolve }))
    const wrapper = mount(PrivacySettingsView, options)
    await wrapper.get('[data-testid="delete-account-password"]').setValue('current-password')
    await wrapper.get('[data-testid="delete-account-phrase"]').setValue('DELETE MY ACCOUNT')
    await wrapper.get('[data-testid="delete-account-acknowledgement"]').setValue(true)
    await wrapper.findAll('form')[1]!.trigger('submit')
    expect(mocks.removeForDeletedAccount).not.toHaveBeenCalled()
    mocks.auth.user = { id: 'new-owner' }
    confirmDeletion()
    await flushPromises()
    expect(mocks.removeForDeletedAccount).toHaveBeenCalledExactlyOnceWith('owner')
    expect(mocks.completeAccountDeletion).not.toHaveBeenCalled()
  })

  it('requires explicit confirmation before deleting Gmail extraction records', async () => {
    const wrapper = mount(PrivacySettingsView, options)
    const destructiveMode = wrapper.get<HTMLInputElement>('input[type="radio"][value="delete"]')
    const disconnect = wrapper.get<HTMLButtonElement>('[data-testid="gmail-disconnect-submit"]')

    await destructiveMode.setValue(true)
    expect(disconnect.attributes('disabled')).toBeDefined()
    const confirmation = wrapper.get<HTMLInputElement>('input[type="checkbox"]:not([data-testid])')
    await confirmation.setValue(true)
    expect(disconnect.attributes('disabled')).toBeUndefined()
    await disconnect.trigger('click')
    await flushPromises()

    expect(mocks.gmailDisconnect).toHaveBeenCalledWith(true)
  })

  it('shows the correlated request reference and starts the export 429 cooldown', async () => {
    mocks.downloadPersonalData.mockRejectedValue({
      response: {
        status: 429,
        headers: { 'retry-after': '30' },
        data: {
          error: {
            code: 'ERR_RATE_LIMIT_429',
            message: 'Too many requests.',
            requestId: 'f64651f2-c852-4dd7-869a-c20a5a434534',
          },
        },
      },
    })
    const wrapper = mount(PrivacySettingsView, options)
    await wrapper.get('[data-testid="privacy-export-password"]').setValue('password')
    await wrapper.findAll('form')[0]!.trigger('submit')
    await flushPromises()

    expect(mocks.cooldownStart).toHaveBeenCalledWith(30)
    expect(wrapper.text()).toContain('f64651f2-c852-4dd7-869a-c20a5a434534')
    expect(wrapper.text()).toContain('Too many requests.')
  })

  it('sends the user to Google to save a Drive export', async () => {
    const assign = vi.fn()
    vi.stubGlobal('location', { ...window.location, assign })
    mocks.startDriveExport.mockResolvedValue({ data: { authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth?x=1' } })
    const wrapper = mount(PrivacySettingsView, options)

    await wrapper.get('[data-testid="privacy-drive-export"]').trigger('click')
    await flushPromises()

    expect(mocks.startDriveExport).toHaveBeenCalledOnce()
    expect(assign).toHaveBeenCalledWith('https://accounts.google.com/o/oauth2/v2/auth?x=1')
    // Google may open outside this page, so the button must not stay stuck.
    expect(wrapper.get('[data-testid="privacy-drive-export"]').attributes('disabled')).toBeUndefined()
    vi.unstubAllGlobals()
  })

  it('links the saved Sheet and clears the result from the address bar', async () => {
    mocks.route.query = { drive: 'saved', file: '1AbC_def-456' }
    const wrapper = mount(PrivacySettingsView, options)
    await flushPromises()

    expect(wrapper.get('a[href="https://docs.google.com/spreadsheets/d/1AbC_def-456"]').text()).toBe('Open in Google Sheets')
    expect(mocks.routerReplace).toHaveBeenCalledWith({ query: {} })
  })

  it('never builds a link from a file id that is not a Drive id', async () => {
    mocks.route.query = { drive: 'saved', file: '//evil.example/x' }
    const wrapper = mount(PrivacySettingsView, options)
    await flushPromises()

    expect(wrapper.find('a[href*="docs.google.com"]').exists()).toBe(false)
    expect(wrapper.text()).toContain("Google Drive didn't finish")
  })

  it('turns receipt photos on through Google and off in place', async () => {
    const assign = vi.fn()
    vi.stubGlobal('location', { ...window.location, assign })
    mocks.connectDrive.mockResolvedValue({ data: { authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth?y=2' } })
    const wrapper = mount(PrivacySettingsView, options)
    await flushPromises()

    expect(wrapper.text()).toContain('Receipts off')
    await wrapper.get('[data-testid="privacy-drive-receipts"]').trigger('click')
    await flushPromises()
    expect(assign).toHaveBeenCalledWith('https://accounts.google.com/o/oauth2/v2/auth?y=2')
    vi.unstubAllGlobals()

    mocks.route.query = { drive: 'connected' }
    mocks.driveStatus.mockResolvedValue({ data: { connected: true } })
    mocks.disconnectDrive.mockResolvedValue({ data: { connected: false } })
    const connected = mount(PrivacySettingsView, options)
    await flushPromises()
    expect(connected.text()).toContain('New receipt photos will be saved to Duit/Receipts')
    expect(connected.text()).toContain('Saving receipts')

    await connected.get('[data-testid="privacy-drive-receipts"]').trigger('click')
    await flushPromises()
    expect(mocks.disconnectDrive).toHaveBeenCalledOnce()
    expect(connected.text()).toContain('Receipts off')
  })

  it('lists every privacy page and opens the part of the notice it names', () => {
    const links = mount(PrivacySettingsView, options).findAllComponents(RouterLinkStub)
    const to = Object.fromEntries(links.map((link) => [link.find('b').exists() ? link.get('b').text() : link.text(), link.props('to')]))
    expect(to).toMatchObject({
      'Terms and Conditions': '/terms',
      'Privacy Notice': '/privacy',
      'AI Processing Permissions': '/settings/privacy/permissions',
      'Data Sharing Information': '/privacy#section-11',
      'Data Retention Information': '/privacy#section-14',
      'Privacy Activity': '/settings/privacy/activity',
    })
  })

  it('does not contact Google when Drive storage is not allowed', async () => {
    vi.spyOn(useConsentStore(), 'ensure').mockResolvedValue(false)
    const wrapper = mount(PrivacySettingsView, options)
    await flushPromises()
    await wrapper.get('[data-testid="privacy-drive-receipts"]').trigger('click')
    await wrapper.get('[data-testid="privacy-drive-export"]').trigger('click')
    await flushPromises()

    expect(mocks.connectDrive).not.toHaveBeenCalled()
    expect(mocks.startDriveExport).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('nothing was sent to Drive')
  })

  it('hides the receipt photo switch when Drive status cannot be read', async () => {
    mocks.driveStatus.mockRejectedValue(new Error('offline'))
    const wrapper = mount(PrivacySettingsView, options)
    await flushPromises()

    expect(wrapper.find('[data-testid="privacy-drive-receipts"]').exists()).toBe(false)
  })
})
