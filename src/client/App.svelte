<script lang="ts">
  import Home from "./components/Home.svelte";
  import RoomView from "./components/RoomView.svelte";
  import StatsPage from "./components/StatsPage.svelte";
  import { roomCodeFromPath, route } from "./lib/session.svelte";

  const code = $derived(roomCodeFromPath(route.path));
</script>

{#if code}
  {#key code}
    <RoomView {code} />
  {/key}
{:else if /^\/stats\/?($|#)/.test(route.path)}
  <StatsPage />
{:else}
  <Home />
{/if}
