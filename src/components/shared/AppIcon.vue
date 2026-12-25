<script setup lang="ts">
export type AppIconName =
  | 'home'
  | 'calendar'
  | 'camera'
  | 'card'
  | 'list'
  | 'insights'
  | 'users'
  | 'receipt'
  | 'mail'
  | 'link'
  | 'check'
  | 'settings'
  | 'logout'
  | 'user'
  | 'plus'
  | 'filter'
  | 'qr'
  | 'share'
  | 'food'
  | 'car'
  | 'bag'
  | 'film'
  | 'heart'
  | 'bolt'
  | 'wallet'
  | 'trend'
  | 'transfer'
  | 'tag'
  | 'alert'
  | 'cloud'
  | 'external'
  | 'lock'

withDefaults(
  defineProps<{
    name: AppIconName
    strokeWidth?: number
  }>(),
  {
    strokeWidth: 1.75,
  }
)
</script>

<template>
  <svg
    class="h-full w-full"
    fill="none"
    stroke="currentColor"
    :stroke-width="strokeWidth"
    viewBox="0 0 24 24"
    aria-hidden="true"
  >
    <path
      v-if="name === 'home'"
      stroke-linecap="round"
      stroke-linejoin="round"
      d="m4 10 8-6 8 6v9a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1v-9Z"
    />
    <path
      v-else-if="name === 'calendar'"
      stroke-linecap="round"
      stroke-linejoin="round"
      d="M4 9.5h16M8 3v4m8-4v4M6 5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z"
    />
    <g v-else-if="name === 'camera'">
      <path
        stroke-linecap="round"
        stroke-linejoin="round"
        d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.25l1.1-1.45A1.5 1.5 0 0 1 10.05 4h3.9a1.5 1.5 0 0 1 1.2.55L16.25 6h1.25A2.5 2.5 0 0 1 20 8.5v8A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5v-8Z"
      />
      <path
        stroke-linecap="round"
        stroke-linejoin="round"
        d="M15 12.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z"
      />
    </g>
    <g v-else-if="name === 'card'">
      <rect x="3" y="6" width="18" height="12" rx="2.5" />
      <path stroke-linecap="round" d="M3 10h18M7 15h4" />
    </g>
    <path
      v-else-if="name === 'list'"
      stroke-linecap="round"
      d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"
    />
    <g v-else-if="name === 'insights'">
      <path
        stroke-linecap="round"
        stroke-linejoin="round"
        d="M4 19V5M8 19v-7M12 19V8M16 19v-4M20 19V9"
      />
      <path
        stroke-linecap="round"
        stroke-linejoin="round"
        d="m8 12 4-4 4 7 4-6"
      />
    </g>
    <g v-else-if="name === 'users'">
      <path
        stroke-linecap="round"
        stroke-linejoin="round"
        d="M17 20v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2"
      />
      <circle cx="10" cy="7" r="4" />
      <path
        stroke-linecap="round"
        stroke-linejoin="round"
        d="M17 3.2a4 4 0 0 1 0 7.6M21 20v-2a4 4 0 0 0-3-3.87"
      />
    </g>
    <g v-else-if="name === 'receipt'">
      <path
        stroke-linecap="round"
        stroke-linejoin="round"
        d="M6 3h12a1 1 0 0 1 1 1v17l-3-2-3 2-3-2-3 2-3-2V4a1 1 0 0 1 1-1Z"
      />
      <path stroke-linecap="round" d="M8 7h8M8 11h8M8 15h4" />
    </g>
    <g v-else-if="name === 'mail'">
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path
        stroke-linecap="round"
        stroke-linejoin="round"
        d="m4.5 7 6.25 5.1a2 2 0 0 0 2.5 0L19.5 7"
      />
    </g>
    <g v-else-if="name === 'link'">
      <path
        stroke-linecap="round"
        stroke-linejoin="round"
        d="M10 13a5 5 0 0 0 7.07 0l1.42-1.42a5 5 0 0 0-7.07-7.07L10.6 5.33"
      />
      <path
        stroke-linecap="round"
        stroke-linejoin="round"
        d="M14 11a5 5 0 0 0-7.07 0l-1.42 1.42a5 5 0 0 0 7.07 7.07l.82-.82"
      />
    </g>
    <path
      v-else-if="name === 'external'"
      stroke-linecap="round"
      stroke-linejoin="round"
      d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"
    />
    <path
      v-else-if="name === 'check'"
      stroke-linecap="round"
      stroke-linejoin="round"
      d="m5 12 4.5 4.5L19 7"
    />
    <path
      v-else-if="name === 'plus'"
      stroke-linecap="round"
      d="M12 5v14M5 12h14"
    />
    <g v-else-if="name === 'settings'">
      <circle cx="12" cy="12" r="3" />
      <path
        stroke-linecap="round"
        stroke-linejoin="round"
        d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 .6 1.7 1.7 0 0 0-.4 1.1V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-.4-1.1 1.7 1.7 0 0 0-1-.6 1.7 1.7 0 0 0-1.88.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-.6-1 1.7 1.7 0 0 0-1.1-.4H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.1-.4 1.7 1.7 0 0 0 .6-1 1.7 1.7 0 0 0-.34-1.88l-.06-.06A2 2 0 1 1 7.22 3.43l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-.6 1.7 1.7 0 0 0 .4-1.1V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 .4 1.1 1.7 1.7 0 0 0 1 .6 1.7 1.7 0 0 0 1.88-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9c.45.18.82.48 1 .86.17.32.37.52.6.54H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.1.4 1.7 1.7 0 0 0-.41.2Z"
      />
    </g>
    <g v-else-if="name === 'logout'">
      <path
        stroke-linecap="round"
        stroke-linejoin="round"
        d="M10 5H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h4"
      />
      <path
        stroke-linecap="round"
        stroke-linejoin="round"
        d="M15 8l4 4-4 4M19 12H9"
      />
    </g>
    <g v-else-if="name === 'user'">
      <circle cx="12" cy="8" r="4" />
      <path
        stroke-linecap="round"
        stroke-linejoin="round"
        d="M4 21a8 8 0 0 1 16 0"
      />
    </g>
    <g v-else-if="name === 'filter'" stroke-linecap="round">
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </g>
    <g v-else-if="name === 'qr'" stroke-linejoin="round">
      <rect x="4" y="4" width="6" height="6" rx="1" />
      <rect x="14" y="4" width="6" height="6" rx="1" />
      <rect x="4" y="14" width="6" height="6" rx="1" />
      <path stroke-linecap="round" d="M14 14h2v2M20 14v.01M14 20h.01M17 17h3v3h-3z" />
    </g>
    <g v-else-if="name === 'share'" stroke-linecap="round" stroke-linejoin="round">
      <path d="M12 4v11M8 8l4-4 4 4" />
      <path d="M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" />
    </g>
    <g v-else-if="name === 'food'" stroke-linecap="round" stroke-linejoin="round">
      <path d="M7 3v8M4.5 3v5a2.5 2.5 0 0 0 5 0V3M7 11v10" />
      <path d="M17 21V3c-2.2 1.2-3.5 3.6-3.5 6.5V14H17" />
    </g>
    <g v-else-if="name === 'car'" stroke-linecap="round" stroke-linejoin="round">
      <path d="M5 16V11l2-5h10l2 5v5" />
      <path d="M4 11h16v5H4zM6 16v2M18 16v2" />
      <circle cx="8" cy="13.5" r=".6" />
      <circle cx="16" cy="13.5" r=".6" />
    </g>
    <g v-else-if="name === 'bag'" stroke-linecap="round" stroke-linejoin="round">
      <path d="M5 8h14l-1 12H6L5 8z" />
      <path d="M9 10V7a3 3 0 0 1 6 0v3" />
    </g>
    <g v-else-if="name === 'film'" stroke-linejoin="round">
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path stroke-linecap="round" d="M10 9.5v5l4-2.5-4-2.5z" />
    </g>
    <path
      v-else-if="name === 'heart'"
      stroke-linejoin="round"
      d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"
    />
    <path
      v-else-if="name === 'bolt'"
      stroke-linejoin="round"
      d="M13 3 5 13h6l-1 8 8-10h-6l1-8z"
    />
    <g v-else-if="name === 'wallet'" stroke-linejoin="round">
      <path d="M4 7a2 2 0 0 1 2-2h11v4" />
      <rect x="4" y="7" width="16" height="12" rx="2.5" />
      <path stroke-linecap="round" d="M16 13h.01" />
    </g>
    <path
      v-else-if="name === 'trend'"
      stroke-linecap="round"
      stroke-linejoin="round"
      d="M4 17l5-5 4 3 7-7M15 8h5v5"
    />
    <path
      v-else-if="name === 'transfer'"
      stroke-linecap="round"
      stroke-linejoin="round"
      d="M5 8h13l-3-3M19 16H6l3 3"
    />
    <g v-else-if="name === 'tag'" stroke-linejoin="round">
      <path d="M4 12V5a1 1 0 0 1 1-1h7l8 8-8 8-8-8z" />
      <circle cx="8.5" cy="8.5" r="1" />
    </g>
    <g v-else-if="name === 'alert'" stroke-linecap="round" stroke-linejoin="round">
      <path d="M10.3 4.3 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0Z" />
      <path d="M12 9.5v4M12 17h.01" />
    </g>
    <g v-else-if="name === 'lock'" stroke-linecap="round" stroke-linejoin="round">
      <rect x="5" y="11" width="14" height="9" rx="2.5" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </g>
    <path
      v-else-if="name === 'cloud'"
      stroke-linecap="round"
      stroke-linejoin="round"
      d="M7 18.5h10.2a3.8 3.8 0 0 0 .6-7.55 5.8 5.8 0 0 0-11.2-1.2A4.4 4.4 0 0 0 7 18.5Z"
    />
  </svg>
</template>
