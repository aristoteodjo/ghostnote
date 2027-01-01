import { Slider } from "@base-ui/react/slider";

/** Always at hand in the footer, hidden when the window gets narrow. */
export function OpacitySlider(props: {
  value: number;
  onChange: (opacity: number) => void;
}) {
  return (
    <Slider.Root
      className="flex shrink-0 items-center gap-3 max-[420px]:hidden"
      value={props.value}
      min={0.2}
      max={1}
      step={0.05}
      title="Opacité du fond (⇧⌘O)"
      onValueChange={(v) => props.onChange(Array.isArray(v) ? v[0] : v)}
    >
      <Slider.Label className="max-[500px]:sr-only">Opacité</Slider.Label>
      <Slider.Control className="flex h-6 w-24 items-center">
        <Slider.Track className="h-1 w-full rounded-full bg-line">
          <Slider.Indicator className="rounded-full bg-accent" />
          <Slider.Thumb className="gn-thumb" />
        </Slider.Track>
      </Slider.Control>
      <span className="w-9 whitespace-nowrap tabular-nums">
        {Math.round(props.value * 100)} %
      </span>
    </Slider.Root>
  );
}
