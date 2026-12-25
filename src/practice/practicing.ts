import { ref } from 'vue'

/** True while the walkthrough shows the sample account. Kept in memory only, so a reload is always the real account. */
export const practicing = ref(false)
