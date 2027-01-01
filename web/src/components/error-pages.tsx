import { Link, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import icon from "@/assets/icon.png";
import { Page } from "./layout";

export function NotFoundPage() {
  const router = useRouter();
  return (
    <Page>
      <section className="lost">
        <img src={icon} alt="" width={120} height={120} />
        <p className="lost-code" aria-hidden="true">
          404
        </p>
        <h1>Page introuvable</h1>
        <p>Cette adresse ne mène nulle part, ou plus maintenant.</p>
        <p className="actions">
          <Link to="/" className="button">
            Retour à l'accueil
          </Link>
          <button
            type="button"
            className="button quiet"
            onClick={() => router.history.back()}
          >
            Page précédente
          </button>
        </p>
      </section>
    </Page>
  );
}

export function ErrorPage({ error }: { error: unknown }) {
  const router = useRouter();
  const [incident] = useState(() => Date.now().toString(36).toUpperCase());
  useEffect(() => console.error(incident, error), [incident, error]);
  return (
    <Page>
      <section className="lost">
        <img src={icon} alt="" width={120} height={120} />
        <p className="lost-code" aria-hidden="true">
          500
        </p>
        <h1>Un problème est survenu</h1>
        <p>Réessayez dans un instant. Incident {incident}.</p>
        {import.meta.env.DEV && <pre>{String(error)}</pre>}
        <p className="actions">
          <button
            type="button"
            className="button"
            onClick={() => void router.invalidate()}
          >
            Réessayer
          </button>
          <Link to="/" className="button quiet">
            Retour à l'accueil
          </Link>
        </p>
      </section>
    </Page>
  );
}
