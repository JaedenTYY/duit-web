import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { confirmEmail } from '@/api/generated/auth-controller/auth-controller'
import ConfirmEmailView from './ConfirmEmailView.vue'

vi.mock('@/api/generated/auth-controller/auth-controller', () => ({ confirmEmail: vi.fn() }))

async function open(path: string) {
  const page = { template: '<p />' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: page },
      { path: '/login', component: page },
      { path: '/confirm-email', name: 'confirm-email', component: ConfirmEmailView },
    ],
  })
  await router.push(path)
  const wrapper = mount({ template: '<RouterView />' }, { global: { plugins: [router] } })
  await flushPromises()
  return { router, wrapper }
}

describe('ConfirmEmailView', () => {
  beforeEach(() => vi.resetAllMocks())

  it.each([
    [true, "You're on the List"],
    [false, 'Email Confirmed'],
  ])('confirms at once, takes the code out of the address and says what comes next (waiting: %s)', async (waiting, title) => {
    vi.mocked(confirmEmail).mockResolvedValue({ data: { waiting } } as never)
    const { router, wrapper } = await open('/confirm-email#token=abc')
    expect(confirmEmail).toHaveBeenCalledExactlyOnceWith({ token: 'abc' })
    expect(router.currentRoute.value.fullPath).toBe('/confirm-email')
    expect(wrapper.text()).toContain(title)
    expect(wrapper.findAll('.auth-switch a')).toHaveLength(waiting ? 0 : 1)
  })

  it('says so when the link is old or has no code', async () => {
    vi.mocked(confirmEmail).mockRejectedValue({ response: { status: 400, data: { error: { code: 'ERR_AUTH_CONFIRM_LINK_400' } } } })
    expect((await open('/confirm-email#token=old')).wrapper.text()).toContain('This Link No Longer Works')
    vi.mocked(confirmEmail).mockClear()
    expect((await open('/confirm-email')).wrapper.text()).toContain('This Link No Longer Works')
    expect(confirmEmail).not.toHaveBeenCalled()
  })

  it('can try again when the server was busy', async () => {
    vi.mocked(confirmEmail)
      .mockRejectedValueOnce({ response: { status: 503, data: { error: { message: 'Busy' } } } })
      .mockResolvedValueOnce({ data: { waiting: true } } as never)
    const { wrapper } = await open('/confirm-email#token=abc')
    expect(wrapper.get('[role="alert"]').text()).toContain('Busy')
    await wrapper.get('.auth-submit').trigger('click')
    await flushPromises()
    expect(confirmEmail).toHaveBeenLastCalledWith({ token: 'abc' })
    expect(wrapper.text()).toContain("You're on the List")
  })
})
