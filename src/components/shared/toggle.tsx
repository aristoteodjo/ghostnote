import { Switch } from "@base-ui/react/switch";

export function Toggle(props: {
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the switch is the control
    <label className="flex items-center justify-between gap-4 py-1.5">
      <span>
        {props.label}
        {props.hint && (
          <span className="block text-[12px] text-soft">{props.hint}</span>
        )}
      </span>
      <Switch.Root
        className="gn-switch"
        checked={props.checked}
        disabled={props.disabled}
        onCheckedChange={props.onChange}
      >
        <Switch.Thumb className="gn-switch-thumb" />
      </Switch.Root>
    </label>
  );
}
