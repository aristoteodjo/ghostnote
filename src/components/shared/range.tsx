import { Slider } from "@base-ui/react/slider";

export function Range(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (n: number) => string;
  onChange: (n: number) => void;
}) {
  return (
    <Slider.Root
      className="grid grid-cols-[1fr_9rem_3.5rem] max-[420px]:grid-cols-[1fr_auto] items-center gap-3 py-1.5"
      value={props.value}
      min={props.min}
      max={props.max}
      step={props.step}
      onValueChange={(v) => props.onChange(Array.isArray(v) ? v[0] : v)}
    >
      <Slider.Label>{props.label}</Slider.Label>
      <Slider.Control className="max-[420px]:order-last max-[420px]:col-span-2 flex h-5 items-center">
        <Slider.Track className="h-1 w-full rounded-full bg-line">
          <Slider.Indicator className="rounded-full bg-accent" />
          <Slider.Thumb className="gn-thumb" />
        </Slider.Track>
      </Slider.Control>
      <span className="text-right text-soft tabular-nums">
        {props.format(props.value)}
      </span>
    </Slider.Root>
  );
}
