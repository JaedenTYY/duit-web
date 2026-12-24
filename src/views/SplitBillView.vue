<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  createFromReviewedReceipt,
  createFromTransaction,
  joinSharedBill,
  recordSharedBillExpense,
} from '@/api/generated/bill-controller/bill-controller'
import { selectItems } from '@/api/generated/guest-bill-controller/guest-bill-controller'
import { getTransaction } from '@/api/generated/transaction-controller/transaction-controller'
import { addSplitGroupBill } from '@/api/generated/split-group-controller/split-group-controller'
import type { BillResponse, TransactionResponse } from '@/api/generated/model'
import { apiFailureMessage, extractApiFailure } from '@/lib/apiError'
import { noteMissedPhoto, saveReceiptPhoto } from '@/lib/driveReceipts'
import { useReceiptStore } from '@/stores/receipt'
import type { ReceiptExtractionResponse } from '@/types'
import {
  addDecimalStrings,
  CURRENCY_CATALOGUE,
  isSupportedCurrency,
  multiplyDecimalStrings,
  roundDecimalForDisplay,
  trimDecimalForEditing,
  type SupportedCurrency,
} from '@/utils/financialDecimal'
import { hardToReadNote } from '@/utils/receiptFile'
import { formatCurrency, formatQuantity } from '@/utils/currency'
import BillUploadCard from '@/components/bill/BillUploadCard.vue'
import ErrorBanner from '@/components/bill/ErrorBanner.vue'
import PageHeader from '@/components/shared/PageHeader.vue'

interface DraftItem {
  name: string
  quantity: string
  unitPrice: string
  /** The person making the split had this. */
  mine: boolean
  /** How many of them they had; empty means shared equally with whoever else picks it. */
  units: string
}
interface Draft {
  extractionId: string
  merchantName: string
  currency: SupportedCurrency
  tax: string
  serviceCharge: string
  total: string
  items: DraftItem[]
}

const DECIMAL = '[0-9]{1,8}([.][0-9]{1,4})?'

const route = useRoute()
const router = useRouter()
const receiptStore = useReceiptStore()
const draft = ref<Draft | null>(null)
const hardToRead = ref<string | null>(null)
const fxRate = ref('')
const recorded = ref<TransactionResponse | null>(null)
// Kept until the split is made, so the photo can then go to Google Drive.
const scannedPhoto = ref<File | null>(null)
const saving = ref(false)
const error = ref<string | null>(null)
const transactionId = computed(() => typeof route.query.transaction === 'string' ? route.query.transaction : null)
// Set when this receipt is being added to a group tab; the owner pays by default and can change it there.
const groupId = computed(() => typeof route.query.group === 'string' ? route.query.group : null)

watch(transactionId, async (id, _previous, onCleanup) => {
  recorded.value = null
  if (!id) return
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  try {
    const result = await getTransaction(id, controller.signal)
    if (!controller.signal.aborted) recorded.value = result.data
  } catch (failure) {
    if (!controller.signal.aborted) error.value = apiFailureMessage(extractApiFailure(failure), 'Could not load the recorded transaction')
  }
}, { immediate: true })

// A receipt scanned from the + button arrives here already read.
watch(() => receiptStore.scanToSplit, (scan) => {
  if (!scan) return
  receiptStore.scanToSplit = null
  startDraft(scan.extraction, scan.photo)
}, { immediate: true })

const scale = computed(() => CURRENCY_CATALOGUE[draft.value?.currency ?? 'MYR'].displayScale)
// A field can be half-typed; it counts as nothing until it is a number.
const amount = (value: string) => new RegExp(`^${DECIMAL}$`).test(value) ? value : '0'
const lineTotal = (item: DraftItem) => multiplyDecimalStrings(amount(item.quantity), amount(item.unitPrice))
const subtotal = computed(() => roundDecimalForDisplay(addDecimalStrings((draft.value?.items ?? []).map(lineTotal)), scale.value))
const addsUpTo = computed(() => draft.value
  ? roundDecimalForDisplay(addDecimalStrings([subtotal.value, amount(draft.value.tax), amount(draft.value.serviceCharge)]), scale.value)
  : '0')
const totalDiffers = computed(() =>
  Boolean(draft.value) && roundDecimalForDisplay(amount(draft.value!.total), scale.value) !== addsUpTo.value
)
const needsFxRate = computed(() => draft.value?.currency !== 'MYR' && Boolean(draft.value?.items.some((item) => item.mine)))
// Whole units only, like the page where friends pick: "2 of 3 teh tarik".
const units = (item: DraftItem) => Math.min(Math.floor(Number(amount(item.quantity))), 20)

function startDraft({ extractionId, extractedData: receipt, confidence }: ReceiptExtractionResponse, photo: File) {
  const currency = isSupportedCurrency(receipt.currency) ? receipt.currency : 'MYR'
  const money = (value: string) => trimDecimalForEditing(value, currency)
  error.value = null
  scannedPhoto.value = photo
  hardToRead.value = hardToReadNote({ confidence, extractedData: receipt })
  draft.value = {
    extractionId,
    merchantName: receipt.merchantName ?? '',
    currency,
    tax: money(receipt.tax ?? '0'),
    serviceCharge: money(receipt.serviceCharge ?? '0'),
    total: money(receipt.total),
    items: receipt.lineItems.map((item) => ({
      name: item.name, quantity: formatQuantity(item.qty), unitPrice: money(item.unitPrice), mine: false, units: '',
    })),
  }
}

async function uploadReceipt(file: File) {
  error.value = null
  try {
    startDraft(await receiptStore.uploadReceipt(file), file)
  } catch {
    error.value = receiptStore.error
  }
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

async function submitSplit() {
  const current = draft.value
  const id = recorded.value?.id
  if (!id && !current) return
  saving.value = true
  error.value = null
  try {
    const { data: bill } = id
      ? await createFromTransaction(id)
      : await createFromReviewedReceipt({
        extractionId: current!.extractionId,
        merchantName: current!.merchantName,
        currency: current!.currency,
        subtotal: subtotal.value,
        tax: current!.tax,
        serviceCharge: current!.serviceCharge,
        total: current!.total,
        items: current!.items.map(({ name, quantity, unitPrice }) => ({ name, quantity, unitPrice })),
      })
    if (!id) void saveReceiptPhoto(current!.extractionId, scannedPhoto.value).then(noteMissedPhoto)
    if (groupId.value) await addSplitGroupBill(groupId.value, { billId: bill.id })
    const ticked = id ? [] : current!.items.filter((item) => item.mine)
    // The split is made by now. If this part fails, its page still offers "Pick my items".
    if (ticked.length) await claimMine(bill, ticked).catch(() => undefined)
    void router.push(groupId.value
      ? { name: 'split-group', params: { id: groupId.value } }
      : { name: 'owner-bill-split', params: { id: bill.id } })
  } catch (failure) {
    error.value = apiFailureMessage(extractApiFailure(failure), 'Could not create the split')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div>
    <PageHeader
      :title="groupId ? 'Add a Receipt to the Group' : 'Split a Bill'"
      :back="groupId
        ? { to: { name: 'split-group', params: { id: groupId } }, label: 'Group' }
        : { to: { name: 'split-groups' }, label: 'Friends' }"
    />

    <div class="split-start">
      <ErrorBanner :message="error" />
      <section v-if="transactionId" class="split-recorded" aria-labelledby="recorded-title">
        <h2 id="recorded-title">Split a Recorded Transaction</h2>
        <template v-if="recorded">
          <p>{{ recorded.merchantName || recorded.description || 'Recorded expense' }}</p>
          <p>{{ formatCurrency(recorded.amount, recorded.currency) }}</p>
          <p>Duit will share this expense using the amount already recorded.</p>
          <button type="button" class="btn b1" :disabled="saving" @click="submitSplit">
            Create split
          </button>
        </template>
      </section>

      <form v-else-if="draft" class="split-edit" @submit.prevent="submitSplit">
        <p v-if="hardToRead" class="split-warning">{{ hardToRead }}</p>

        <section class="split-card split-shop">
          <label>Shop <input v-model.trim="draft.merchantName" maxlength="255" autocomplete="off" /></label>
          <label>Currency
            <select v-model="draft.currency">
              <option v-for="(_, code) in CURRENCY_CATALOGUE" :key="code">{{ code }}</option>
            </select>
          </label>
        </section>

        <section class="split-card" aria-labelledby="items-title">
          <h2 id="items-title">Items</h2>
          <p class="split-hint">Fix anything that's wrong, and tick what you had.</p>
          <ul class="split-items">
            <li v-for="(item, index) in draft.items" :key="index">
              <div class="split-name">
                <input v-model.trim="item.name" :aria-label="`Item ${index + 1} name`" placeholder="Item name" required maxlength="255" autocomplete="off" />
                <button type="button" :aria-label="`Remove item ${index + 1}`" @click="draft.items.splice(index, 1)">×</button>
              </div>
              <div class="split-price">
                <input v-model.trim="item.quantity" class="split-qty" :aria-label="`Item ${index + 1} quantity`" required inputmode="decimal" :pattern="DECIMAL" autocomplete="off" />
                <span aria-hidden="true">×</span>
                <input v-model.trim="item.unitPrice" class="split-each" :aria-label="`Item ${index + 1} price each`" placeholder="0.00" required inputmode="decimal" :pattern="DECIMAL" autocomplete="off" />
                <b>{{ formatCurrency(lineTotal(item), draft.currency) }}</b>
              </div>
              <div class="split-mine">
                <label><input v-model="item.mine" type="checkbox" :aria-label="`I had this: ${item.name || `item ${index + 1}`}`" /> I had this</label>
                <select v-if="item.mine && units(item) > 1" v-model="item.units" :aria-label="`How many of item ${index + 1} you had`">
                  <option value="">Shared equally</option>
                  <option v-for="n in units(item)" :key="n" :value="String(n)">{{ n }} of {{ formatQuantity(item.quantity) }}</option>
                </select>
              </div>
            </li>
          </ul>
          <button
            v-if="draft.items.length < 200"
            type="button"
            class="btn b2 split-add"
            @click="draft.items.push({ name: '', quantity: '1', unitPrice: '', mine: false, units: '' })"
          >
            Add an item
          </button>
        </section>

        <section class="split-card split-sums">
          <p><span>Items</span><b>{{ formatCurrency(subtotal, draft.currency) }}</b></p>
          <label>Service charge <input v-model.trim="draft.serviceCharge" required inputmode="decimal" :pattern="DECIMAL" autocomplete="off" /></label>
          <label>Tax <input v-model.trim="draft.tax" required inputmode="decimal" :pattern="DECIMAL" autocomplete="off" /></label>
          <label class="split-total">Total paid <input v-model.trim="draft.total" required inputmode="decimal" :pattern="DECIMAL" autocomplete="off" /></label>
          <div v-if="totalDiffers" class="split-warning" role="status">
            This adds up to {{ formatCurrency(addsUpTo, draft.currency) }}. If the total is right, Duit shares out the
            difference, such as a discount or rounding.
            <button type="button" @click="draft.total = addsUpTo">Change the total to {{ formatCurrency(addsUpTo, draft.currency) }}</button>
          </div>
        </section>

        <label v-if="needsFxRate" class="split-card split-rate">
          Exchange rate: 1 {{ draft.currency }} in MYR
          <input v-model.trim="fxRate" required inputmode="decimal" pattern="[0-9]{1,4}([.][0-9]{1,6})?" autocomplete="off" />
        </label>

        <button type="submit" class="btn b1" :disabled="saving || draft.items.length === 0">
          {{ saving ? 'Creating…' : 'Create split' }}
        </button>
        <button type="button" class="btn b3 split-other" :disabled="saving" @click="draft = null">Choose another receipt</button>
      </form>

      <BillUploadCard v-else :uploading="receiptStore.uploading" @upload="uploadReceipt" />
      <p class="split-note">
        Friends pick what they had from your link and pay you back directly. Duit works out the shares and never
        handles the money.
      </p>
    </div>
  </div>
</template>

<style scoped>
.split-start {
  max-width: 640px;
}
.split-recorded,
.split-edit {
  display: grid;
  gap: var(--space-4);
}
.split-recorded,
.split-card {
  padding: 20px;
  border-radius: var(--radius-card);
  background: var(--panel);
}
.split-start h2 {
  margin: 0;
  font-size: 18px;
}
.split-recorded p,
.split-hint {
  margin: 0;
  color: var(--muted);
  font-size: 14px;
  line-height: 20px;
}
.split-edit input:not([type='checkbox']),
.split-edit select {
  min-width: 0;
  min-height: 44px;
  padding: 8px 12px;
  border: 1px solid var(--rule-strong);
  border-radius: var(--radius-field);
  background-color: var(--panel);
  color: var(--ink);
  font-size: 15px;
  font-weight: 400;
}
.split-shop {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 104px;
  gap: 12px;
}
.split-shop label,
.split-rate {
  display: grid;
  gap: 6px;
  font-size: 14px;
  font-weight: 600;
}
.split-items {
  margin: 0;
  padding: 0;
  list-style: none;
}
.split-items li {
  display: grid;
  gap: 8px;
  padding: 16px 0 8px;
  border-bottom: 1px solid var(--rule);
}
.split-name,
.split-price,
.split-mine {
  display: flex;
  align-items: center;
  gap: 8px;
}
.split-name input {
  flex: 1;
}
.split-name button {
  flex: none;
  width: 44px;
  height: 44px;
  margin-right: -12px;
  border: 0;
  background: transparent;
  color: var(--muted);
  font-size: 24px;
  cursor: pointer;
}
.split-price span {
  color: var(--muted);
}
.split-qty {
  width: 60px;
  text-align: center;
}
.split-each {
  width: 104px;
  text-align: right;
}
.split-price b {
  flex: 1;
  font-size: 15px;
  font-weight: 600;
  text-align: right;
  white-space: nowrap;
}
.split-mine {
  justify-content: space-between;
  min-height: 44px;
}
.split-mine label {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  font-size: 15px;
}
.split-mine input {
  width: 20px;
  height: 20px;
  accent-color: var(--accent);
}
.split-add {
  width: 100%;
  margin-top: 16px;
}
.split-sums {
  display: grid;
  gap: 8px;
}
.split-sums > p,
.split-sums > label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 44px;
  margin: 0;
  font-size: 15px;
}
.split-sums b {
  padding-right: 13px;
  font-weight: 600;
}
.split-sums input {
  width: 128px;
  text-align: right;
}
.split-total,
.split-edit .split-total input {
  font-weight: 700;
}
.split-warning {
  margin: 0;
  padding: 12px 14px;
  border-radius: 12px;
  background: var(--saffron-tint);
  font-size: 14px;
  line-height: 20px;
}
.split-warning button {
  display: block;
  min-height: 44px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--accent);
  font-weight: 600;
  text-align: left;
  cursor: pointer;
}
.split-other {
  justify-self: center;
}
.split-note {
  margin: 16px 4px 0;
  color: var(--muted);
  font-size: 14px;
  line-height: 20px;
}
</style>
