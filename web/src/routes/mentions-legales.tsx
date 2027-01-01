import { createFileRoute } from "@tanstack/react-router";
import { Page } from "@/components/layout";

export const Route = createFileRoute("/mentions-legales")({
  head: () => ({
    meta: [
      { title: "Mentions légales, Ghostnote" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <Page>
      <article className="legal">
        <h1>Mentions légales</h1>
        <h2>Éditeur</h2>
        <p>[À compléter : nom ou raison sociale, adresse, e-mail]</p>
        <h2>Hébergeur</h2>
        <p>
          Vercel Inc., <a href="https://vercel.com">vercel.com</a>. [À compléter
          : adresse et téléphone]
        </p>
      </article>
    </Page>
  ),
});
