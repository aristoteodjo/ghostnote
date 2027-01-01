# GHOSTNOTE.md

Mémoire des agents et document d'architecture vivant. Le lire avant toute modification, le tenir à jour quand une décision est prise ou qu'un invariant change.

## Projet

**Ghostnote** : espace d'écriture Markdown flottant pour macOS, sous forme de bulle, local et sans compte. Alternative personnelle à Ghostwriter, avec Markdown complet et recherche.

- Principe directeur : le document est toujours le texte Markdown brut. Les modes d'édition sont des affichages, jamais des conversions.
- Langue de l'interface : français. Code, commits et commentaires : anglais.

## Architecture

- `src-tauri/src/` : tout accès système. `shell.rs` (machine à états bulle / éditeur / masqué), `geometry.rs` (placement), `store.rs` (fichiers, historique), `search.rs` (index), `prefs.rs` (réglages, session), `shortcuts.rs`, `onboarding.rs` (visite du premier lancement), `updates.rs` (mises à jour), `commands.rs`.
- `src/modules/` : `bubble`, `shell` (Workspace, coordinateur), `editor`, `documents` (contrôleur, autosave), `search` (⌘F), `palette` (⌘K), `history`, `settings`, `onboarding`.
- `web/` : site public (TanStack Start, prérendu, Vercel), projet pnpm séparé. `scripts/release-mac.sh` y dépose le DMG, l'archive de mise à jour et `release.json`.
- Deux fenêtres, `bubble` et `editor`, converties en `NSPanel` non activants (`tauri-nspanel`). Les deux chargent `index.html`, `?view=` choisit. Une troisième, `onboarding`, plein écran, n'existe que pendant la visite.
- Le webview n'a que les permissions événements et déplacement. Tout le reste passe par `src/lib/api.ts` vers des commandes Rust.

## Invariants

- Changer de mode ne modifie jamais le document (test `fidelity`).
- En mode riche, les marqueurs masqués restent équilibrés : toute suppression passe par `balancedDeletion`.
- Écriture atomique uniquement (`write_atomic`). Une version écrite par une autre app va dans l'historique avant d'être remplacée.
- Les opérations disque du contrôleur passent par sa file : jamais de sauvegarde vers un ancien nom.
- Ne jamais tenir un verrou `Mutex` pendant un appel de fenêtre : ils sont synchrones avec le thread principal.
- Aucune ressource distante ne se charge sans clic : images via `ImageWidget`, cellules de tableau via la liste blanche de `inlineToHtml`.
- Une mise à jour est vérifiée avec la clé publique de `tauri.conf.json`. Changer cette clé ou l'adresse `endpoints` coupe les mises à jour des apps déjà installées.
- Redémarrer passe par la commande `restart`, qui marque une sortie propre.
- Un identifiant de note est son chemin relatif au dossier, validé par `store::resolve`.
- Géométrie en points logiques. La bulle est ramenée sur un écran visible à chaque changement d'écran.
- Positions de recherche en UTF-16, CRLF comptant pour un caractère.

## Conventions

- Modales : `components/shared/app-modal.tsx` seulement. Mutations : `isPending`, jamais `useState`.
- Logique pure séparée et testée ; composants minces.
- Commentaires rares, sur le pourquoi. Pas de tiret cadratin.
- Commits : `feat|fix|ref: message`, en anglais, sans Co-Authored-By.

## Données

- Notes : `~/Ghostnote/*.md` (réglable), images collées dans `assets/`.
- `~/Library/Application Support/app.ghostnote.desktop/` : `settings.json`, `session.json`, `history/`, `bubble/` (copie de l'image choisie pour la bulle).

## Commandes

- Serveur web : Portly `ghostnote/web`, port 1470. `http://localhost:1470/?view=editor` marche dans un navigateur grâce à `src/lib/dev-mock.ts`.
- Vérifier : `pnpm check-types`, `pnpm lint`, `pnpm test`, `pnpm build`, `cargo test` et clippy dans `src-tauri`.
- Site : Portly `ghostnote/site`, port 1471. Dans `web/` : `pnpm check-types`, `pnpm lint`, `pnpm build`.
- Publier : `pnpm release` puis `pnpm deploy:web`, voir `docs/release.md`.
- App : `pnpm tauri build` (ou `--debug --bundles app`, bien plus rapide).
- Essai sans toucher aux vraies notes : lancer le binaire avec `HOME=<dossier temporaire>`.

## Pièges connus

- `cargo clippy` prend un vieux binaire de `~/.cargo/bin`. Utiliser `B=$(asdf where rust)/bin; PATH=$B:$PATH $B/cargo-clippy clippy --all-targets -- -D warnings`.
- Les classes `gn-*` ne sont pas dans un `@layer` : elles gagnent sur les utilitaires Tailwind (`pl-7!`).
- Signature ad hoc : macOS peut bloquer l'app sur un autre Mac.

## Décisions

- 2027-01-01 : CodeMirror 6 pour les trois modes, pour la fidélité du Markdown.
- 2027-01-01 : repris de Ghostwriter à la demande du porteur : barre du haut identique (pastilles, icône de barre latérale, titre centré, nouvelle note, interrupteur « Mode privé », ⇧⌘P) et barre latérale des notes précédentes (⌥⌘S). Sous 480 px de large, la barre latérale recouvre le texte.
- 2027-01-01 : la fenêtre doit pouvoir être très petite (plancher 200 x 120). Vérifier toute nouvelle interface à cette taille.
- 2027-01-01 : `autoClose` (fermer en changeant de fenêtre) remplace l'ancien mode « toujours visible » et l'épingle. Désactivé par défaut à la demande du porteur : l'éditeur reste ouvert quand on change de fenêtre. `mode` dit seulement ce qui reste à l'écran une fois l'éditeur fermé.
- 2027-01-01 : huit thèmes dans `styles/themes.css`, contrastes AA vérifiés par `themes.test.ts`. L'opacité ne touche que le fond, jamais le texte.
- 2027-01-01 : discrétion en partage d'écran désactivée par défaut, macOS ne la garantit pas pour toutes les apps.
- 2027-01-01 : icône de la bulle au choix (`bubbleIcon` : `ghost` par défaut, `classic`, `custom`). L'image choisie est copiée dans `bubble/`, seul dossier ajouté à la portée `asset:`.
- 2027-01-01 : `copyOnSelect`, activé par défaut : copie au relâchement de la souris, jamais pour une sélection au clavier, pour pouvoir encore coller par-dessus du texte.
- 2027-01-01 : visite de premier lancement inspirée d'Arc (halo, dégradé, étapes). Montrée seulement sans note existante, ou si elle a été interrompue. Rejouable depuis les réglages.
- 2027-01-01 : site sur https://ghostnote-app.vercel.app (`ghostnote.vercel.app` est pris). Il affiche la marche à suivre Gatekeeper tant que `release.json` dit `notarized: false`.
- 2027-01-01 : mises à jour automatiques, désactivables (`autoUpdate`). Au lancement, puis toutes les 6 h. Clé privée hors du dépôt : `~/.tauri/ghostnote.key`.
- 2027-01-01 : macOS 13.3 au minimum, car Tailwind v4 et `color-mix` demandent Safari 16.4. `minimumSystemVersion` alimente le site par `release.json`. La liste de compatibilité est dans `web/src/content/site.ts`.
- 2027-01-01 : Apple Silicon seulement, la cible Intel n'est pas installée sur la machine de compilation.

### Ouvertes

- La stack du brief initial était tronquée : Tauri retenu par convention.
- Signature Developer ID et notarisation : script prêt, il manque le compte Apple Developer et son certificat.
- Pages légales du site : éditeur, adresse, licence à compléter.
