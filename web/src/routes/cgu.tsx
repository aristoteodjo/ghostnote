import { createFileRoute } from "@tanstack/react-router";
import { Page } from "@/components/layout";

export const Route = createFileRoute("/cgu")({
  head: () => ({
    meta: [
      { title: "Conditions d’utilisation, Ghostnote" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <Page>
      <article className="legal">
        <h1>Conditions d’utilisation</h1>
        <p>
          Ghostnote est téléchargeable gratuitement. Vos notes vous
          appartiennent et vous en gardez les fichiers.
        </p>
        <p>
          L’application évolue encore : gardez une sauvegarde de votre dossier
          de notes, par exemple avec Time Machine.
        </p>
        <p>
          Le mode privé dépend de macOS et des apps de partage d’écran. Il ne
          garantit pas que vos notes soient invisibles.
        </p>
        <p>[À compléter : licence, responsabilité, droit applicable]</p>
      </article>
    </Page>
  ),
});
