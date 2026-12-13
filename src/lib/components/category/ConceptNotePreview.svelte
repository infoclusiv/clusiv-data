<script lang="ts">
  interface Props {
    text: string;
    lines: 2 | 3;
    class?: string;
    truncated?: boolean;
  }

  let { text, lines, class: className = "", truncated = $bindable() }: Props = $props();
  let preview = $state<HTMLSpanElement>();

  $effect(() => {
    const element = preview;
    if (!element || !text) return;

    const measure = () => { truncated = element.scrollHeight > element.clientHeight; };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    const frame = requestAnimationFrame(measure);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  });
</script>

<span bind:this={preview} class={"whitespace-pre-line break-words text-slate-600 " + className}
  class:line-clamp-2={lines === 2} class:line-clamp-3={lines === 3}>{text}</span>
