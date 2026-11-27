<script setup lang="ts">
  /**
   * Кнопка модуля в левом тулбаре сцены: игроку открывает анкету, мастеру —
   * ответы игроков.
   *
   * Иконки хоста (`UIcon`) модулю недоступны, а классы Tailwind у него свои,
   * поэтому кнопка нарисована собственным CSS и inline-SVG.
   */

  defineProps<{
    /** Подсказка кнопки */
    title: string;
  }>();

  const emit = defineEmits<{
    /** Пользователь нажал кнопку */
    open: [];
  }>();

  /** Обрабатывает клик по кнопке. */
  function handleClick(): void {
    emit('open');
  }
</script>

<template>
  <button
    class="rl-toolbar-button"
    type="button"
    :title="title"
    @click.left.exact.prevent="handleClick"
  >
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" />
      <path d="M8 12h8" />
    </svg>
  </button>
</template>

<style scoped>
  .rl-toolbar-button {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    color: var(--ui-text-muted, #a1a1aa);
    cursor: pointer;
    background: transparent;
    border: none;
    border-radius: 8px;
    transition: background-color 0.15s ease, color 0.15s ease;
  }

  .rl-toolbar-button:hover {
    color: var(--ui-text, #e5e7eb);
    background-color: var(--ui-bg-elevated, rgb(255 255 255 / 8%));
  }

  .rl-toolbar-button svg {
    width: 20px;
    height: 20px;
  }
</style>
