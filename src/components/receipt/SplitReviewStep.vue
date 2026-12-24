<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  createFromReviewedReceipt,
  joinSharedBill,
  recordSharedBillExpense,
} from '@/api/generated/bill-controller/bill-controller'
import { selectItems } from '@/api/generated/guest-bill-controller/guest-bill-controller'
import { addSplitGroupBill } from '@/api/generated/split-group-controller/split-group-controller'
import type { BillResponse } from '@/api/generated/model'
import { apiFailureMessage, extractApiFailure } from '@/lib/apiError'
import { noteMissedPhoto, saveReceiptPhoto } from '@/lib/driveReceipts'
import type { ReceiptExtractionResponse } from '@/types'
import {
  addDecimalStrings,
  CURRENCY_CATALOGUE,
  isSupportedCurrency,
  multiplyDecimalStrings,
  roundDecimalForDisplay,
  trimDecimalForEditing,
} from '@/utils/financialDecimal'
import { hardToReadNote } from '@/utils/receiptFile'
import { formatCurrency, formatQuantity } from '@/utils/currency'

interface DraftItem {
  name: string
  quantity: string
  unitPrice: string
  /** The person making the split had this. */
  mine: boolean
  /** How many of them they had; empty means shared equally with whoever else picks it. */
  units: string
}

const props = defineProps<{
  extraction: ReceiptExtractionResponse
  photo: File
  /** Set when this receipt is being added to a group tab. */
  groupId?: string
}>()
const emit = defineEmits<{ back: []; created: [bill: BillResponse] }>()
const saving = defineModel<boolean>('saving', { default: false })

const DECIMAL = '[0-9]{1,8}([.][0-9]{1,4})?'
const decimal = new RegExp(`^${DECIMAL}$`)

const receipt = props.extraction.extractedData
const startCurrency = isSupportedCurrency(receipt.currency) ? receipt.currency : 'MYR'
const money = (value: string) => trimDecimalForEditing(value, startCurrency)
const hardToRead = hardToReadNote(props.extraction)
const draft = ref({
  merchantName: receipt.merchantName ?? '',
  currency: startCurrency,
  tax: money(receipt.tax ?? '0'),
  serviceCharge: money(receipt.serviceCharge ?? '0'),
  total: money(receipt.total),
  items: receipt.lineItems.map((item): DraftItem => ({
    name: item.name, quantity: formatQuantity(item.qty), unitPrice: money(item.unitPrice), mine: false, units: '',
  })),
})
const fxRate = ref('')
const error = ref<string | null>(null)
const editing = ref<DraftItem | null>(null)

const scale = computed(() => CURRENCY_CATALOGUE[draft.value.currency].displayScale)
// A field can be half-typed; it counts as nothing until it is a number.
const amount = (value: string) => decimal.test(value) ? value : '0'
const lineTotal = (item: DraftItem) => multiplyDecimalStrings(amount(item.quantity), amount(item.unitPrice))
const subtotal = computed(() => roundDecimalForDisplay(addDecimalStrings(draft.value.items.map(lineTotal)), scale.value))
const addsUpTo = computed(() =>
  roundDecimalForDisplay(addDecimalStrings([subtotal.value, amount(draft.value.tax), amount(draft.value.serviceCharge)]), scale.value))
const totalDiffers = computed(() => roundDecimalForDisplay(amount(draft.value.total), scale.value) !== addsUpTo.value)
const needsFxRate = computed(() => draft.value.currency !== 'MYR' && draft.value.items.some((item) => item.mine))
// Whole units only, like the page where friends pick: "2 of 3 teh tarik".
const units = (item: DraftItem) => Math.min(Math.floor(Number(amount(item.quantity))), 20)
// An item with something missing stays open, so the form can point at it.
const isOpen = (item: DraftItem) =>
  editing.value === item || !item.name || !decimal.test(item.quantity) || !decimal.test(item.unitPrice)

function addItem() {
  draft.value.items.push({ name: '', quantity: '1', unitPrice: '', mine: false, units: '' })
  editing.value = draft.value.items.at(-1)!
}

/** Puts the owner on their own bill with the items they ticked, and their part in their expenses. */
async function claimMine(bill: BillResponse, ticked: DraftItem[]) {
  const unclaimed = [...bill.items]
  const itemIds: string[] = []
  const quantities: Record<string, string> = {}
  for (const item of ticked) {
    // Matched by what they say: saved items can come back in another order.
    const at = unclaimed.findIndex((saved) =>
      saved.name === item.name && Number(saved.quantity) === Number(item.quantity) && Number(saved.unitPrice) === Number(item.unitPrice))
    if (at < 0) continue
    const [saved] = unclaimed.splice(at, 1)
    itemIds.push(saved.id)
    if (item.units && Number(item.units) <= units(item)) quantities[saved.id] = item.units
  }
  const { data: { participantToken, summary } } = await joinSharedBill(bill.shareToken)
  await selectItems(bill.shareToken, { participantToken, itemIds, quantities, expectedAllocationVersion: summary.allocationVersion })
  await recordSharedBillExpense(bill.shareToken, { participantToken, fxRate: needsFxRate.value ? fxRate.value : undefined })
}

async function submit() {
  if (saving.value) return
  saving.value = true
  error.value = null
  const { merchantName, currency, tax, serviceCharge, total, items } = draft.value
  const { extractionId } = props.extraction
  try {
    const { data: bill } = await createFromReviewedReceipt({
      extractionId, merchantName, currency, subtotal: subtotal.value, tax, serviceCharge, total,
      items: items.map(({ name, quantity, unitPrice }) => ({ name, quantity, unitPrice })),
    })
    void saveReceiptPhoto(extractionId, props.photo).then(noteMissedPhoto)
    if (props.groupId) await addSplitGroupBill(props.groupId, { billId: bill.id })
    const ticked = items.filter((item) => item.mine)
    // The split is made by now. If this part fails, its page still offers "Pick my items".
    if (ticked.length) await claimMine(bill, ticked).catch(() => undefined)
    emit('created', bill)
  } catch (failure) {
    error.value = apiFailureMessage(extractApiFailure(failure), 'Could not create the split')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <form class="space-y-4" @submit.prevent="submit">
    <p v-if="error" role="alert" class="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{{ error }}</p>
    <p v-if="hardToRead" class="receipt-warning">{{ hardToRead }}</p>

    <div>
      <p class="split-hint">Tick what you had. Friends pick theirs from your link.</p>
      <ul class="receipt-lines" aria-label="Items">
        <li v-for="(item, index) in draft.items" :key="index" :class="{ 'split-open': isOpen(item) }">
          <div v-if="isOpen(item)" class="split-fields" @focusin="editing = item">
            <label class="split-wide">
              <span class="receipt-label">Item</span>
              <input v-model.trim="item.name" class="receipt-input" :aria-label="`Item ${index + 1} name`" required maxlength="255" autocomplete="off" />
            </label>
            <label>
              <span class="receipt-label">Quantity</span>
              <input v-model.trim="item.quantity" class="receipt-input" :aria-label="`Item ${index + 1} quantity`" required inputmode="decimal" :pattern="DECIMAL" autocomplete="off" />
            </label>
            <label>
              <span class="receipt-label">Price each</span>
              <input v-model.trim="item.unitPrice" class="receipt-input" :aria-label="`Item ${index + 1} price each`" placeholder="0.00" required inputmode="decimal" :pattern="DECIMAL" autocomplete="off" />
            </label>
            <button type="button" class="split-link" :aria-label="`Remove item ${index + 1}`" @click="draft.items.splice(index, 1)">Remove</button>
            <button type="button" class="split-link split-done" @click="editing = null">Done</button>
          </div>
          <template v-else>
            <label class="split-tick">
              <input v-model="item.mine" type="checkbox" :aria-label="`I had this: ${item.name}`" />
              <span>
                {{ item.name }}
                <small>{{ formatQuantity(item.quantity) }} × {{ formatCurrency(item.unitPrice, draft.currency) }}</small>
              </span>
            </label>
            <b>{{ formatCurrency(lineTotal(item), draft.currency) }}</b>
            <button type="button" class="split-link" :aria-label="`Edit ${item.name}`" @click="editing = item">Edit</button>
            <select v-if="item.mine && units(item) > 1" v-model="item.units" class="receipt-input split-units" :aria-label="`How many of item ${index + 1} you had`">
              <option value="">Shared equally</option>
              <option v-for="n in units(item)" :key="n" :value="String(n)">I had {{ n }} of {{ formatQuantity(item.quantity) }}</option>
            </select>
          </template>
        </li>
      </ul>
      <button v-if="draft.items.length < 200" type="button" class="split-link" @click="addItem">Add an item</button>
    </div>

    <div class="grid grid-cols-[1fr_6rem] gap-3">
      <label>
        <span class="receipt-label">Total paid</span>
        <input v-model.trim="draft.total" class="receipt-input" required inputmode="decimal" :pattern="DECIMAL" autocomplete="off" />
      </label>
      <label>
        <span class="receipt-label">Currency</span>
        <select v-model="draft.currency" class="receipt-input px-3">
          <option v-for="(_, code) in CURRENCY_CATALOGUE" :key="code">{{ code }}</option>
        </select>
      </label>
    </div>

    <div v-if="totalDiffers" class="receipt-warning" role="status">
      This adds up to {{ formatCurrency(addsUpTo, draft.currency) }}. If the total is right, Duit shares out the
      difference, such as a discount or rounding.
      <button type="button" class="split-link" @click="draft.total = addsUpTo">Change the total to {{ formatCurrency(addsUpTo, draft.currency) }}</button>
    </div>

    <label v-if="needsFxRate" class="block">
      <span class="receipt-label">Exchange Rate (to MYR)</span>
      <input v-model.trim="fxRate" class="receipt-input" required inputmode="decimal" pattern="[0-9]{1,4}([.][0-9]{1,6})?" autocomplete="off" />
    </label>

    <label class="block">
      <span class="receipt-label">Merchant</span>
      <input v-model.trim="draft.merchantName" class="receipt-input" maxlength="255" placeholder="e.g. Kopitiam" autocomplete="off" />
    </label>

    <div class="grid grid-cols-2 gap-3">
      <label>
        <span class="receipt-label">Service charge</span>
        <input v-model.trim="draft.serviceCharge" class="receipt-input" required inputmode="decimal" :pattern="DECIMAL" autocomplete="off" />
      </label>
      <label>
        <span class="receipt-label">Tax</span>
        <input v-model.trim="draft.tax" class="receipt-input" required inputmode="decimal" :pattern="DECIMAL" autocomplete="off" />
      </label>
    </div>

    <div class="grid grid-cols-[0.8fr_1.2fr] gap-3 pt-2">
      <button type="button" class="btn b2" :disabled="saving" @click="emit('back')">Re-scan</button>
      <button type="submit" class="btn b1" :disabled="saving || draft.items.length === 0" :aria-busy="saving ? 'true' : undefined">
        {{ saving ? 'Creating…' : 'Create split' }}
      </button>
    </div>
  </form>
</template>

<style scoped src="./receipt-form.css"></style>
<style scoped>
.split-hint {
  margin: 0;
  color: var(--muted);
  font-size: 13px;
  line-height: 20px;
}
.receipt-lines li:not(.split-open) {
  flex-wrap: wrap;
  align-items: center;
}
.split-tick {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 12px;
  min-width: 0;
  min-height: 44px;
  overflow-wrap: anywhere;
}
.split-tick input {
  flex: none;
  width: 20px;
  height: 20px;
  accent-color: var(--accent);
}
.split-units {
  flex-basis: 100%;
}
.split-fields {
  display: grid;
  flex: 1;
  grid-template-columns: 1fr 1fr;
  gap: 12px 12px;
}
.split-wide {
  grid-column: 1 / -1;
}
.split-link {
  min-height: 44px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--accent);
  font-size: 14px;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
}
.split-done {
  text-align: right;
}
</style>
