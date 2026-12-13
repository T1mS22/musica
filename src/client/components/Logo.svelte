<script lang="ts">
  let { size = "lg" }: { size?: "sm" | "lg" } = $props();
</script>

<div class="flex items-center gap-3 select-none">
  <svg
    viewBox="0 0 64 64"
    class={size === "lg" ? "h-14 w-14" : "h-9 w-9"}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="logo-g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#f472b6" />
        <stop offset="1" stop-color="#818cf8" />
      </linearGradient>
    </defs>
    <rect width="64" height="64" rx="16" fill="#140f33" />
    <g fill="url(#logo-g)">
      <rect x="12" y="26" width="7" height="20" rx="3.5" />
      <rect x="23" y="16" width="7" height="30" rx="3.5" />
      <rect x="34" y="22" width="7" height="24" rx="3.5" />
      <rect x="45" y="12" width="7" height="34" rx="3.5" />
    </g>
  </svg>
  <span class="font-extrabold tracking-tight {size === 'lg' ? 'text-4xl sm:text-5xl' : 'text-xl'}">
    Song<span class="gradient-text">Quiz</span>
  </span>
</div>
