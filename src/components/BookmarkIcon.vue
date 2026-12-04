<script setup>
const props = defineProps({
  filled: { type: Boolean, default: false },
})
</script>

<template>
  <svg
    class="bookmark-icon"
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    aria-hidden="true"
    focusable="false"
  >
    <path
      d="M 6.0097656 2 C 4.9143111 2 4.0097656 2.9025988 4.0097656 3.9980469 L 4 22 L 12 19 L 20 22 L 20 20.556641 L 20 4 C 20 2.9069372 19.093063 2 18 2 L 6.0097656 2 z M 6.0097656 4 L 18 4 L 18 19.113281 L 12 16.863281 L 6.0019531 19.113281 L 6.0097656 4 z"
      :fill="props.filled ? 'currentColor' : 'none'"
      :stroke="currentStroke"
      stroke-width="0.9"
      stroke-linejoin="round"
    />
  </svg>
</template>

<script>
const currentStroke = 'currentColor'
export default {}
</script>

<style scoped>
.bookmark-icon {
  width: 1em;
  height: 1em;
  margin-right: 0.2em;
  vertical-align: -0.12em;
  display: inline-block;
}
</style>