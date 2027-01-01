import { createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import rich from "@/assets/app-rich.webp";
import search from "@/assets/app-search.webp";
import source from "@/assets/app-source.webp";
import tourStart from "@/assets/tour-0.webp";
import tourShortcut from "@/assets/tour-3b.webp";
import { Demo } from "@/components/demo";
import { Page } from "@/components/layout";
import { Themes } from "@/components/themes";
import {
  COMPATIBILITY,
  DESCRIPTION,
  DOWNLOAD,
  release,
  SHORTCUTS,
  SITE_URL,
  TITLE,
} from "@/content/site";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { property: "og:locale", content: "fr_FR" },
      { property: "og:site_name", content: "Ghostnote" },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:url", content: `${SITE_URL}/` },
      { property: "og:image", content: `${SITE_URL}/og.png` },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: `${SITE_URL}/` }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "SoftwareApplication",
          name: "Ghostnote",
          description: DESCRIPTION,
          operatingSystem: `macOS ${release.minimum}`,
          applicationCategory: "ProductivityApplication",
          softwareVersion: release.version,
          downloadUrl: SITE_URL + DOWNLOAD,
          inLanguage: "fr",
          offers: { "@type": "Offer", price: 0, priceCurrency: "EUR" },
        }),
      },
    ],
  }),
  component: Home,
});

const size = release.megabytes.toLocaleString("fr-FR");

function Download() {
  return (
    <div className="download">
      <a className="button" href={DOWNLOAD} download>
        Télécharger pour macOS
      </a>
      <p>
        Version {release.version}, {size} Mo. macOS {release.minimum} ou plus
        récent, puce Apple (M1 et suivantes).
      </p>
    </div>
  );
}

function Home() {
  return (
    <Page>
      <section className="hero">
        <h1>
          Vos notes, juste <span className="nowrap">au-dessus</span> de votre
          travail
        </h1>
        <Download />
        <Demo />
        <p className="pitch">
          <strong>
            Ghostnote tient dans une bulle posée au bord de l'écran.
          </strong>{" "}
          Un clic ouvre l'éditeur, un autre le range. Il reste au-dessus de vos
          fenêtres pendant un appel, une démo ou une lecture, et vos notes
          restent de simples fichiers sur votre Mac.
        </p>
      </section>

      <section className="features" aria-label="Ce que fait Ghostnote">
        <article className="wide">
          <div>
            <h2>Du Markdown, avec ou sans les signes</h2>
            <p>
              En mode riche, vous voyez le texte mis en forme. En mode source,
              chaque caractère. Le mode hybride montre les signes là où se
              trouve le curseur. Votre fichier, lui, ne change jamais.
            </p>
          </div>
          <div className="stage pair">
            <img
              src={source}
              width={880}
              height={1040}
              loading="lazy"
              alt="La même note en mode source, avec les signes Markdown."
            />
            <img
              src={rich}
              width={880}
              height={1040}
              loading="lazy"
              alt="La même note en mode riche, mise en forme."
            />
          </div>
        </article>
        <article>
          <div className="stage shot">
            <img
              src={search}
              width={1440}
              height={1120}
              loading="lazy"
              alt="La recherche dans toutes les notes, avec les passages trouvés."
            />
          </div>
          <h2>Retrouvez tout avec ⌘K</h2>
          <p>
            La recherche lit le contenu de chaque note, ignore les accents et
            pardonne les fautes de frappe.
          </p>
        </article>
        <article>
          <Themes />
          <h2>À votre goût</h2>
          <p>
            Huit thèmes, un fond plus ou moins transparent, et l'image de votre
            choix pour la bulle.
          </p>
        </article>
      </section>

      <section className="guide" id="guide">
        <h2>Prise en main</h2>
        <ol>
          <Step title="Installez">
            <p>
              Ouvrez <code>Ghostnote.dmg</code>, puis glissez Ghostnote dans le
              dossier Applications.
            </p>
          </Step>
          {!release.notarized && (
            <Step title="Autorisez la première ouverture">
              <p>
                Cette version n'est pas encore validée par Apple&nbsp;: macOS la
                bloque au premier lancement. Fermez le message, ouvrez{" "}
                <strong>Réglages Système, Confidentialité et sécurité</strong>,
                descendez, puis cliquez sur <strong>Ouvrir quand même</strong>.
                C'est à faire une seule fois.
              </p>
              <details>
                <summary>Vérifier le fichier téléchargé</summary>
                <p>
                  Dans le Terminal,{" "}
                  <code>shasum -a 256 ~/Downloads/Ghostnote.dmg</code> doit
                  donner :
                </p>
                <code className="hash">{release.sha256}</code>
              </details>
            </Step>
          )}
          <Step title="Suivez la visite">
            <p>
              Au premier lancement, Ghostnote se présente en une minute&nbsp;:
              thème, bulle, raccourci, réglages utiles. Vous pouvez la passer,
              et la revoir depuis les réglages.
            </p>
            <div className="tour">
              <img
                src={tourStart}
                width={1800}
                height={1200}
                loading="lazy"
                alt="L'écran d'accueil de la visite : « Vos notes vous suivent partout »."
              />
              <img
                src={tourShortcut}
                width={1800}
                height={1200}
                loading="lazy"
                alt="L'étape où l'on essaie le raccourci ⌥⌘G."
              />
            </div>
          </Step>
          <Step title="Écrivez">
            <p>
              <kbd>⌥⌘N</kbd> crée une note depuis n'importe quelle app. Elle
              s'enregistre seule et prend le nom de sa première ligne. Vous
              collez une page web ou une réponse de ChatGPT&nbsp;? La mise en
              forme suit.
            </p>
          </Step>
          <Step title="Copiez sans y penser">
            <p>
              Sélectionnez du texte à la souris&nbsp;: il est déjà copié. Cela
              se désactive dans les réglages.
            </p>
          </Step>
          <Step title="Présentez">
            <p>
              <kbd>⇧⌘P</kbd> active le mode privé, qui demande à macOS de
              masquer Ghostnote des captures et des partages d'écran. Certaines
              apps récentes passent outre&nbsp;: faites un essai avant une
              réunion importante.
            </p>
          </Step>
          <Step title="Restez à jour">
            <p>
              Ghostnote installe les nouvelles versions en arrière-plan. Elles
              s'ouvrent au prochain démarrage, ou tout de suite si vous le
              demandez.
            </p>
          </Step>
        </ol>

        <h3>Les raccourcis à connaître</h3>
        <table>
          <thead className="sr-only">
            <tr>
              <th scope="col">Raccourci</th>
              <th scope="col">Action</th>
            </tr>
          </thead>
          <tbody>
            {SHORTCUTS.map(([keys, action]) => (
              <tr key={keys}>
                <th scope="row">
                  <kbd>{keys}</kbd>
                </th>
                <td>{action}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="note">
          Vos notes sont dans le dossier <code>Ghostnote</code> de votre
          session, en fichiers <code>.md</code>. Tout autre éditeur peut les
          ouvrir.
        </p>
      </section>

      <section className="compat" id="compatibilite">
        <h2>Compatibilité</h2>
        <p className="note">
          Pour connaître votre Mac : menu Pomme, puis{" "}
          <strong>À propos de ce Mac</strong>. La puce et la version de macOS y
          sont indiquées.
        </p>
        <dl>
          {COMPATIBILITY.map(([subject, detail]) => (
            <div key={subject}>
              <dt>{subject}</dt>
              <dd>{detail.replaceAll(" :", "\u00a0:")}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="stage last">
        <h2>Gardez une note à portée</h2>
        <Download />
      </section>
    </Page>
  );
}

function Step({ title, children }: { title: string; children: ReactNode }) {
  return (
    <li>
      <h3>{title}</h3>
      {children}
    </li>
  );
}
