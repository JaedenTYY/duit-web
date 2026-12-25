import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import LoginView from './LoginView.vue'

const mocks = vi.hoisted(() => ({
  login: vi.fn(),
  register: vi.fn(),
  resend: vi.fn(),
  replace: vi.fn(),
  refetch: vi.fn(),
  push: vi.fn(),
  route: { name: 'login', query: {} as Record<string, unknown> },
  cooldownActive: { value: true },
}))

vi.mock('@/composables/useAuthMutations', () => ({
  useLoginMutation: () => ({
    isPending: { value: false },
    mutateAsync: mocks.login,
  }),
  useRegisterMutation: () => ({
    isPending: { value: false },
    mutateAsync: mocks.register,
  }),
}))

vi.mock('@/api/generated/auth-controller/auth-controller', () => ({ requestEmailConfirmation: mocks.resend }))

vi.mock('vue-router', () => ({
  useRoute: () => mocks.route,
  useRouter: () => ({
    replace: mocks.replace,
    push: mocks.push,
    resolve: (target: string) => {
      const path = target.split(/[?#]/)[0]
      const knownRoutes: Record<string, string> = {
        '/dashboard': 'dashboard',
        '/settings/privacy': 'privacy-settings',
        '/login': 'login',
        '/register': 'register',
      }
      return {
        fullPath: target,
        name: knownRoutes[path] ?? 'not-found',
        matched: knownRoutes[path] ? [{}] : [{}],
      }
    },
  }),
}))

vi.mock('@/composables/useRetryAfterCooldown', () => ({
  useRetryAfterCooldown: () => ({
    active: mocks.cooldownActive,
    remainingSeconds: { value: 2 },
    accessibleMessage: { value: 'Please wait 2 seconds before trying again.' },
    start: vi.fn(),
    clear: vi.fn(),
  }),
}))

vi.mock('@/composables/useLegalDocument', async () => {
  const { ref } = await import('vue')
  return {
    legalLanguage: ref('en'),
    useLegalDocument: (type: string) => ({
      data: ref({ type, version: type === 'terms' ? '1.0' : '1.1', content: `# ${type}\n\n## 1. First\n\nText`, effectiveAt: '2026-12-24T00:00:00Z' }),
      isError: ref(false),
      refetch: mocks.refetch,
    }),
  }
})

describe('LoginView rate-limit cooldown', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-07-28T08:00:00.000Z'))
    mocks.login.mockReset()
    mocks.register.mockReset()
    mocks.replace.mockReset()
    mocks.route.name = 'login'
    mocks.route.query = {}
    mocks.cooldownActive.value = true
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('disables login during cooldown and exposes an accessible countdown', () => {
    const wrapper = mount(LoginView)

    expect(wrapper.get('[data-testid="auth-submit"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('[role="status"]').text()).toContain('2 seconds')
  })

})

describe('LoginView validation and submission', () => {
  beforeEach(() => {
    vi.useRealTimers()
    mocks.login.mockReset()
    mocks.register.mockReset()
    mocks.replace.mockReset()
    mocks.route.name = 'login'
    mocks.route.query = {}
    mocks.cooldownActive.value = false
  })

  async function submit(email: string, password: string, fullName?: string, ticks: string[] = ['accept-terms', 'acknowledge-privacy']) {
    const wrapper = mount(LoginView)
    if (fullName !== undefined) {
      await wrapper.get('input[type="text"]').setValue(fullName)
      for (const tick of ticks) await wrapper.get(`[data-testid="${tick}"]`).setValue(true)
    }
    await wrapper.get('input[type="email"]').setValue(email)
    await wrapper.get('input[type="password"]').setValue(password)
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => {
      expect(wrapper.get('[data-testid="auth-submit"]').attributes('disabled')).toBeUndefined()
      expect(mocks.login.mock.calls.length + mocks.register.mock.calls.length + wrapper.findAll('[role="alert"], .auth-error').filter(message => message.text()).length).toBeGreaterThan(0)
    })
    await flushPromises()
    return wrapper
  }

  it('submits a valid login and keeps the safe redirect', async () => {
    mocks.route.query = { redirect: '/settings/privacy' }
    mocks.login.mockResolvedValue({})
    await submit('aina+duit@example.com', 'x')
    expect(mocks.login).toHaveBeenCalledWith({ email: 'aina+duit@example.com', password: 'x' })
    expect(mocks.replace).toHaveBeenCalledWith('/settings/privacy')
    expect(mocks.register).not.toHaveBeenCalled()
  })

  it('keeps the redirect when switching to sign-up, so a split invite is not lost', async () => {
    mocks.route.query = { redirect: '/guest/bills/share-1', reason: 'session-expired' }
    const wrapper = mount(LoginView)
    await wrapper.get('.auth-switch-btn').trigger('click')
    expect(mocks.replace).toHaveBeenCalledWith({ name: 'register', query: { redirect: '/guest/bills/share-1' } })
  })

  it.each(['', 'not-an-email', '.aina@example.com', 'aina..rahman@example.com', 'aina@example'])('rejects invalid email %j with the existing message', async email => {
    const wrapper = await submit(email, 'password')
    expect(wrapper.text()).toContain('Enter a valid email address.')
    expect(wrapper.get('input[type="email"]').attributes('aria-invalid')).toBe('true')
    expect(mocks.login).not.toHaveBeenCalled()
  })

  it('waits for Sign in before showing field errors', async () => {
    const wrapper = mount(LoginView)
    await wrapper.get('input[type="email"]').setValue('aina@example.com')
    await wrapper.get('input[type="email"]').setValue('')
    await wrapper.get('input[type="password"]').setValue('secret')
    await wrapper.get('input[type="password"]').setValue('')
    await flushPromises()
    expect(wrapper.findAll('.auth-error')).toHaveLength(0)
    expect(wrapper.get('input[type="password"]').attributes('aria-invalid')).toBe('false')

    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(wrapper.text()).toContain('Password is required.'))
    expect(wrapper.text()).toContain('Enter a valid email address.')
  })

  it('requires a login password', async () => {
    const wrapper = await submit('aina@example.com', '')
    expect(wrapper.text()).toContain('Password is required.')
    expect(mocks.login).not.toHaveBeenCalled()
  })

  it('preserves registration name and password constraints', async () => {
    mocks.route.name = 'register'
    const wrapper = await submit('aina@example.com', '1234567', 'A')
    expect(wrapper.text()).toContain('Full name must be at least 2 characters.')
    expect(wrapper.text()).toContain('Password must be at least 8 characters.')
    expect(mocks.register).not.toHaveBeenCalled()
  })

  it('submits registration at the existing minimum lengths', async () => {
    mocks.route.name = 'register'
    mocks.register.mockResolvedValue({ data: { status: 'signed_in', session: {} } })
    await submit('aina@example.com', '12345678', 'Ai')
    expect(mocks.register).toHaveBeenCalledWith({
      email: 'aina@example.com', password: '12345678', fullName: 'Ai',
      acceptedTermsVersion: '1.0', acknowledgedPrivacyVersion: '1.1', legalLanguage: 'en',
    })
    expect(mocks.replace).toHaveBeenCalledWith('/dashboard')
    expect(mocks.login).not.toHaveBeenCalled()
  })

  it.each([
    ['confirm_email', 'Check Your Email', 1],
    ['waiting', "You're on the List", 0],
  ])('shows what comes next after asking to join: %s', async (status, title, buttons) => {
    mocks.route.name = 'register'
    mocks.register.mockResolvedValue({ data: { status, session: null } })
    mocks.resend.mockReset().mockResolvedValue(undefined)
    const wrapper = mount(LoginView)
    await wrapper.get('input[type="text"]').setValue('Aina')
    for (const tick of ['accept-terms', 'acknowledge-privacy']) await wrapper.get(`[data-testid="${tick}"]`).setValue(true)
    await wrapper.get('input[type="email"]').setValue('aina@example.com')
    await wrapper.get('input[type="password"]').setValue('12345678')
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(wrapper.text()).toContain(title))
    expect(wrapper.text()).toContain('aina@example.com')
    expect(mocks.replace).not.toHaveBeenCalled()
    expect(wrapper.findAll('.auth-resend')).toHaveLength(buttons)
    if (!buttons) return
    await wrapper.get('.auth-resend').trigger('click')
    await flushPromises()
    expect(mocks.resend).toHaveBeenCalledExactlyOnceWith({ email: 'aina@example.com' })
    expect(wrapper.get('.auth-resend').text()).toBe('Sent')
  })

  it.each([
    ['ERR_AUTH_EMAIL_UNCONFIRMED_403', 'Check Your Email'],
    ['ERR_AUTH_WAITING_403', "You're on the List"],
  ])('explains why someone cannot sign in yet: %s', async (code, title) => {
    mocks.login.mockRejectedValue({ response: { status: 403, data: { error: { code, message: 'x' } } } })
    const wrapper = mount(LoginView)
    await wrapper.get('input[type="email"]').setValue('aina@example.com')
    await wrapper.get('input[type="password"]').setValue('12345678')
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(wrapper.text()).toContain(title))
    await wrapper.findAll('button').find((button) => button.text() === 'Back to sign in')!.trigger('click')
    expect(wrapper.get<HTMLInputElement>('input[type="email"]').element.value).toBe('aina@example.com')
    expect(wrapper.get<HTMLInputElement>('input[type="password"]').element.value).toBe('')
  })

  it.each([
    [['acknowledge-privacy'], 'Agree to the Terms and Conditions to continue.'],
    [['accept-terms'], 'Confirm that you have read the Privacy Notice to continue.'],
  ])('does not create an account with only %j ticked', async (ticks, message) => {
    mocks.route.name = 'register'
    const wrapper = await submit('aina@example.com', '12345678', 'Aina', ticks)
    expect(wrapper.text()).toContain(message)
    expect(mocks.register).not.toHaveBeenCalled()
  })

  it('shows missing ticks together with the other errors, and starts with both boxes empty', async () => {
    mocks.route.name = 'register'
    const wrapper = await submit('aina@example.com', 'short', 'Aina', [])
    expect(wrapper.text()).toContain('Password must be at least 8 characters.')
    expect(wrapper.text()).toContain('Agree to the Terms and Conditions to continue.')
    expect(wrapper.findAll<HTMLInputElement>('input[type="checkbox"]').map(box => box.element.checked)).toEqual([false, false])
  })

  it('keeps what was typed while a document is open', async () => {
    mocks.route.name = 'register'
    const wrapper = mount(LoginView, { attachTo: document.body })
    await wrapper.get('input[type="email"]').setValue('aina@example.com')
    await wrapper.get('[data-testid="accept-terms"]').setValue(true)
    await wrapper.get('a[href="/privacy"]').trigger('click')
    await flushPromises()
    const sheet = document.querySelector<HTMLElement>('[role="dialog"]')!
    expect(sheet.textContent).toContain('1. First')
    sheet.querySelector<HTMLButtonElement>('[aria-label="Close"]')!.click()
    await flushPromises()
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(wrapper.get<HTMLInputElement>('input[type="email"]').element.value).toBe('aina@example.com')
    expect(wrapper.get<HTMLInputElement>('[data-testid="accept-terms"]').element.checked).toBe(true)
    expect(wrapper.get<HTMLInputElement>('[data-testid="acknowledge-privacy"]').element.checked).toBe(false)
    wrapper.unmount()
  })

  it('loads the newer documents and asks again when the version changed meanwhile', async () => {
    mocks.route.name = 'register'
    mocks.refetch.mockReset()
    mocks.register.mockRejectedValue({ response: { status: 409, data: { error: {
      code: 'ERR_LEGAL_VERSION_409', message: 'The Terms or Privacy Notice changed. Please read the new version.',
    } } } })
    const wrapper = await submit('aina@example.com', '12345678', 'Aina')
    expect(wrapper.text()).toContain('Please read the new version.')
    expect(mocks.refetch).toHaveBeenCalledTimes(2)
    expect(wrapper.get<HTMLInputElement>('[data-testid="accept-terms"]').element.checked).toBe(false)
    expect(wrapper.get<HTMLInputElement>('input[type="email"]').element.value).toBe('aina@example.com')
  })

  it('keeps API validation failures visible without navigating', async () => {
    mocks.login.mockRejectedValue({ response: { status: 422, data: { error: {
      message: 'Validation failed', fields: { email: 'Email is not available' },
    } } } })
    const wrapper = await submit('aina@example.com', 'password')
    expect(wrapper.get('[role="alert"]').text()).toContain('Validation failed')
    expect(mocks.replace).not.toHaveBeenCalled()
  })
})
