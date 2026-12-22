import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { requestPasswordReset, resetPassword } from '@/api/generated/auth-controller/auth-controller'
import { propagateRevocation } from '@/lib/sessionCoordinator'
import PasswordResetView from './PasswordResetView.vue'

const auth = vi.hoisted(() => ({ isAuthenticated: false }))
vi.mock('@/api/generated/auth-controller/auth-controller', () => ({
  requestPasswordReset: vi.fn(),
  resetPassword: vi.fn(),
}))
vi.mock('@/lib/sessionCoordinator', () => ({ propagateRevocation: vi.fn() }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))

async function open(path: string) {
  const page = { template: '<p />' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: page },
      { path: '/login', component: page },
      { path: '/forgot-password', name: 'forgot-password', component: PasswordResetView },
      { path: '/reset-password', name: 'reset-password', component: PasswordResetView },
    ],
  })
  await router.push(path)
  const wrapper = mount({ template: '<RouterView />' }, { global: { plugins: [router] } })
  await flushPromises()
  return { router, wrapper }
}

const rejected = (status: number, code: string, headers = {}) => ({
  response: { status, headers, data: { error: { code, message: 'Server message' } } },
})

describe('PasswordResetView', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    auth.isAuthenticated = false
  })

  it('asks for a link and does not say whether the account exists', async () => {
    const { wrapper } = await open('/forgot-password')
    await wrapper.get('input').setValue('aina@example.com')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(requestPasswordReset).toHaveBeenCalledWith({ email: 'aina@example.com' })
    expect(wrapper.get('[role="status"]').text()).toContain('If that email has a Duit account')
    expect(wrapper.text()).toContain('spam')
  })

  it('takes the code out of the address, saves the password and ends this session', async () => {
    auth.isAuthenticated = true
    const { router, wrapper } = await open('/reset-password#token=abc_-1')
    expect(router.currentRoute.value.fullPath).toBe('/reset-password')
    await wrapper.get('input').setValue('new password')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(resetPassword).toHaveBeenCalledWith({ token: 'abc_-1', password: 'new password' })
    expect(propagateRevocation).toHaveBeenCalledOnce()
    expect(wrapper.text()).toContain('Password changed')
    expect(wrapper.get('.auth-switch a').attributes('href')).toBe('/login')
  })

  it('offers a new link when this one is used, and accepts the next one in the same tab', async () => {
    vi.mocked(resetPassword).mockRejectedValue(rejected(400, 'ERR_AUTH_RESET_LINK_400'))
    const { router, wrapper } = await open('/reset-password#token=used')
    await wrapper.get('input').setValue('new password')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('This link no longer works')
    expect(wrapper.get('.auth-switch a').attributes('href')).toBe('/forgot-password')

    await router.push('/reset-password#token=fresh')
    await flushPromises()
    expect(wrapper.text()).toContain('Choose a new password')
  })

  it('says a link without a code cannot be used', async () => {
    const { wrapper } = await open('/reset-password')
    expect(wrapper.text()).toContain('This link no longer works')
    expect(wrapper.find('form').exists()).toBe(false)
  })

  it('waits after too many requests', async () => {
    vi.mocked(requestPasswordReset).mockRejectedValue(rejected(429, 'ERR_RATE_LIMIT_429', { 'retry-after': '1200' }))
    const { wrapper } = await open('/forgot-password')
    await wrapper.get('input').setValue('aina@example.com')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Try again in 20 minutes.')
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })
})
