import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { BillParticipant } from '@/types'
import ParticipantStatusCard from './ParticipantStatusCard.vue'

function card(overrides: Partial<BillParticipant> = {}) {
  const participant = {
    id: 'p-1', displayName: 'Aisyah', isOwner: false, isPaid: false, totalOwed: '22.0000',
    lineAdjustmentShare: '0.0000', totalAdjustmentShare: '0.0000',
    selectedItems: [{ itemId: 'i-1', itemName: 'Mee goreng', allocatedAmount: '22.0000' }],
    ...overrides,
  } as BillParticipant
  const wrapper = mount(ParticipantStatusCard, { props: { participant, tone: 1, owes: 'Owes you', currency: 'MYR' } })
  return { wrapper, buttons: () => wrapper.findAll('button').map((button) => button.text()) }
}

describe('ParticipantStatusCard', () => {
  it('shows what a friend picked and lets the owner mark them paid or remind them', async () => {
    const { wrapper, buttons } = card()
    expect(wrapper.text()).toContain('Mee goreng')
    expect(wrapper.text()).toContain('Owes you')
    expect(buttons()).toEqual(['Remind', 'Mark paid'])

    await wrapper.findAll('button')[1]!.trigger('click')
    expect(wrapper.emitted('toggle-paid')).toEqual([['p-1', true]])
  })

  it('offers no payment actions for someone who owes nothing yet', () => {
    expect(card({ totalOwed: '0.0000', selectedItems: [] }).buttons()).toEqual([])
  })

  it('lets owners mark their own part paid when a friend paid the bill, without reminding themselves', () => {
    const { wrapper, buttons } = card({ isOwner: true })
    expect(buttons()).toEqual(['Mark paid'])
    expect(wrapper.get('h3').text()).toBe('You')
  })

  it('keeps Mark unpaid available after a payment, even if the share later drops to zero', () => {
    expect(card({ isPaid: true, totalOwed: '0.0000' }).buttons()).toEqual(['Mark unpaid'])
  })
})
