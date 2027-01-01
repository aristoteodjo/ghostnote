import { createFileRoute } from "@tanstack/react-router";
import { Page } from "@/components/layout";

export const Route = createFileRoute("/confidentialite")({
  head: () => ({
    meta: [{ title: "Confidentialité, Ghostnote" }],
  }),
  component: () => (
    <Page>
      <article className="legal">
        <h1>Confidentialité</h1>
        <h2>L’application</h2>
        <p>
          Vos notes, leur historique et vos réglages restent sur votre Mac.
          Ghostnote n’a ni compte, ni synchronisation, ni mesure d’audience.
        </p>
        <p>
          Une image distante dans une note ne se charge que si vous cliquez
          dessus. Le site qui l’héberge voit alors votre adresse IP.
        </p>
        <p>
          Pour se mettre à jour, l’application demande à ce site, au lancement
          puis toutes les six heures, s’il existe une version plus récente. Elle
          n’envoie rien de vos notes. Cela se désactive dans les réglages.
        </p>
        <h2>Ce site</h2>
        <p>
          Il ne dépose aucun cookie et n’utilise aucun outil de mesure. Son
          hébergeur, Vercel, traite les données techniques des visites, comme
          l’adresse IP, pour servir les pages et les protéger.
        </p>
        <h2>Contact</h2>
        <p>
          Pour toute question, ouvrez un ticket sur{" "}
          <a href="https://github.com/aristoteodjo/ghostnote/issues">GitHub</a>.
          Il sera public : n’y mettez rien de personnel.
        </p>
      </article>
    </Page>
  ),
});
