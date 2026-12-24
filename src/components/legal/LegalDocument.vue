<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { legalLanguage, useLegalDocument } from '@/composables/useLegalDocument'
import type { LegalDocumentResponseType } from '@/api/generated/model'
import { parseLegalText } from '@/lib/legalText'
import { REPORTING_TIME_ZONE } from '@/utils/localDateTime'
import LoadingSkeleton from '@/components/shared/LoadingSkeleton.vue'

const props = defineProps<{ type: LegalDocumentResponseType; section?: number; inSheet?: boolean }>()

const words = {
  en: {
    version: 'Version', from: 'In effect from', contents: 'Contents', contact: 'Who runs this copy of Duit',
    missing: 'The name and contact address have not been published yet.',
  },
  ms: {
    version: 'Versi', from: 'Berkuat kuasa mulai', contents: 'Kandungan', contact: 'Siapa yang mengendalikan salinan Duit ini',
    missing: 'Nama dan alamat perhubungan belum diterbitkan lagi.',
  },
}
const { data: published, isError, refetch } = useLegalDocument(props.type)
const text = computed(() => published.value ? parseLegalText(published.value.content) : null)
const label = computed(() => words[legalLanguage.value])
const effective = computed(() => published.value
  ? new Date(published.value.effectiveAt).toLocaleDateString(`${legalLanguage.value}-MY`, { day: 'numeric', month: 'long', year: 'numeric', timeZone: REPORTING_TIME_ZONE })
  : '')
const root = ref<HTMLElement | null>(null)

function goTo(number: number) {
  const heading = root.value?.querySelector<HTMLElement>(`#section-${number}`)
  heading?.scrollIntoView()
  heading?.focus({ preventScroll: true })
}

watch([text, () => props.section], async () => {
  if (!text.value || !props.section) return
  await nextTick()
  goTo(props.section)
}, { immediate: true })
</script>

<template>
  <article ref="root" class="legal" :lang="legalLanguage">
    <div class="legal-languages" role="group" aria-label="Language / Bahasa">
      <button type="button" lang="en" :aria-pressed="legalLanguage === 'en'" @click="legalLanguage = 'en'">English</button>
      <button type="button" lang="ms" :aria-pressed="legalLanguage === 'ms'" @click="legalLanguage = 'ms'">Bahasa Malaysia</button>
    </div>

    <div v-if="isError" role="alert">
      <p>This page couldn't be loaded.</p>
      <button type="button" class="btn b2" @click="refetch()">Try again</button>
    </div>
    <LoadingSkeleton v-else-if="!text || !published" />

    <template v-else>
      <h1 v-if="!inSheet">{{ text.title }}</h1>
      <p class="legal-version">{{ label.version }} {{ published.version }} · {{ label.from }} {{ effective }}</p>
      <p v-for="block in text.intro" :key="block.lines[0]">{{ block.lines[0] }}</p>

      <details class="legal-contents">
        <summary class="disclosure">{{ label.contents }}</summary>
        <ol>
          <li v-for="part in text.sections" :key="part.number">
            <a :href="`#section-${part.number}`" @click.prevent="goTo(part.number)">{{ part.title }}</a>
          </li>
        </ol>
      </details>

      <section v-for="part in text.sections" :key="part.number">
        <h2 :id="`section-${part.number}`" tabindex="-1">{{ part.number }}. {{ part.title }}</h2>
        <template v-for="block in part.blocks" :key="block.lines[0]">
          <ul v-if="block.kind === 'list'">
            <li v-for="line in block.lines" :key="line">{{ line }}</li>
          </ul>
          <p v-else>{{ block.lines[0] }}</p>
        </template>
      </section>

      <footer class="legal-contact">
        <h2>{{ label.contact }}</h2>
        <p v-if="published.operatorName || published.contactEmail">
          {{ published.operatorName }}<br v-if="published.operatorName && published.contactEmail">
          <a v-if="published.contactEmail" :href="`mailto:${published.contactEmail}`">{{ published.contactEmail }}</a>
        </p>
        <p v-else>{{ label.missing }}</p>
      </footer>
    </template>
  </article>
</template>

<style scoped>
.legal {
  max-width: 680px;
  font-size: 16px;
  line-height: 25px;
  overflow-wrap: anywhere;
}
.legal h1 {
  margin: 20px 0 4px;
  font-size: 30px;
  line-height: 36px;
  font-weight: 700;
  letter-spacing: -0.03em;
}
.legal h2 {
  margin: 32px 0 8px;
  font-size: 18px;
  line-height: 25px;
  font-weight: 600;
  scroll-margin-top: calc(76px + env(safe-area-inset-top, 0px));
}
.legal h2:focus {
  outline: none;
}
.legal p {
  margin: 0 0 12px;
}
.legal ul {
  margin: 0 0 12px;
  padding-left: 22px;
  list-style: disc;
}
.legal ul li {
  margin-bottom: 8px;
}
.legal .legal-version {
  margin-bottom: 20px;
  color: var(--muted);
  font-size: 14px;
}
.legal a {
  color: var(--accent);
  font-weight: 500;
}
.legal-languages {
  display: flex;
  gap: 20px;
}
.legal-languages button {
  min-height: 44px;
  padding: 0;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--muted);
  font-size: 14px;
  font-weight: 600;
}
.legal-languages button[aria-pressed='true'] {
  border-color: var(--accent);
  color: var(--ink);
}
.legal-contents summary {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  color: var(--accent);
  font-weight: 600;
  cursor: pointer;
}
.legal-contents ol {
  margin: 0;
  padding-left: 28px;
  list-style: decimal;
}
.legal-contents a {
  display: block;
  padding: 9px 0;
}
.legal-contact {
  margin-top: 40px;
  padding-top: 4px;
  border-top: 1px solid var(--rule);
}
</style>
