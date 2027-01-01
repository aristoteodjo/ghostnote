import { useForm } from "@tanstack/react-form";
import { AppModal } from "@/components/shared/app-modal";
import type { LinkTarget } from "./lib/commands";

export const normalizeUrl = (raw: string) => {
  const url = raw.trim();
  if (!url || /^([a-z][a-z\d+.-]*:|[/#.])/i.test(url)) return url;
  return /^[^\s/]+@[^\s/]+$/.test(url) ? `mailto:${url}` : `https://${url}`;
};

export function LinkModal(props: {
  target: LinkTarget;
  onClose: () => void;
  onSubmit: (text: string, url: string) => void;
}) {
  const form = useForm({
    defaultValues: { text: props.target.text, url: props.target.url },
    onSubmit: ({ value }) =>
      props.onSubmit(value.text, normalizeUrl(value.url)),
  });
  return (
    <AppModal
      open
      onOpenChange={(open) => !open && props.onClose()}
      title="Lien"
    >
      <form
        className="grid gap-3 px-4 pb-4"
        onSubmit={(e) => {
          e.preventDefault();
          void form.handleSubmit();
        }}
      >
        <form.Field name="url">
          {(field) => (
            <label className="grid gap-1">
              <span className="text-[12px] text-soft">Adresse</span>
              <input
                data-initial-focus
                className="gn-field"
                placeholder="exemple.com"
                spellCheck={false}
                value={field.state.value}
                onChange={(e) => field.handleChange(e.target.value)}
              />
            </label>
          )}
        </form.Field>
        <form.Field name="text">
          {(field) => (
            <label className="grid gap-1">
              <span className="text-[12px] text-soft">Texte</span>
              <input
                className="gn-field"
                value={field.state.value}
                onChange={(e) => field.handleChange(e.target.value)}
              />
            </label>
          )}
        </form.Field>
        <div className="flex justify-end gap-2">
          {props.target.url && (
            <button
              type="button"
              className="gn-button"
              onClick={() => props.onSubmit(form.state.values.text, "")}
            >
              Retirer le lien
            </button>
          )}
          <button type="submit" className="gn-button gn-primary">
            Enregistrer le lien
          </button>
        </div>
      </form>
    </AppModal>
  );
}
