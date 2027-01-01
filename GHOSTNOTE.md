# GHOSTNOTE.md

Mémoire des agents et document d'architecture vivant. Le lire avant toute modification, le tenir à jour quand une décision est prise ou qu'un invariant change.

## Projet

**Ghostnote** : espace d'écriture Markdown flottant pour macOS, sous forme de bulle, local et sans compte. Alternative personnelle à Ghostwriter, avec Markdown complet et recherche.

- Principe directeur : le document est toujours le texte Markdown brut. Les modes d'édition sont des affichages, jamais des conversions.
- Langue de l'interface : français. Code, commits et commentaires : anglais.

## Architecture

- `src-tauri/src/` : tout accès système. `shell.rs` (machine à états bulle / éditeur / masqué), `geometry.rs` (placement), `store.rs` (fichiers, historique), `search.rs` (index), `prefs.rs` (réglages, session), `shortcuts.rs`, `commands.rs`.
- `src/modules/` : `bubble`, `shell` (Workspace, coordinateur), `editor`, `documents` (contrôleur, autosave), `search` (⌘F), `palette` (⌘K), `history`, `settings`.
- Deux fenêtres, `bubble` et `editor`, converties en `NSPanel` non activants (`tauri-nspanel`). Les deux chargent `index.html`, `?view=` choisit.
- Le webview n'a que les permissions événements et déplacement. Tout le reste passe par `src/lib/api.ts` vers des commandes Rust.

## Invariants

- Changer de mode ne modifie jamais le document (test `fidelity`).
- En mode riche, les marqueurs masqués restent équilibrés : toute suppression passe par `balancedDeletion`.
- Écriture atomique uniquement (`write_atomic`). Une version écrite par une autre app va dans l'historique avant d'être remplacée.
- Les opérations disque du contrôleur passent par sa file : jamais de sauvegarde vers un ancien nom.
- Ne jamais tenir un verrou `Mutex` pendant un appel de fenêtre : ils sont synchrones avec le thread principal.
- Aucune ressource distante ne se charge sans clic : images via `ImageWidget`, cellules de tableau via la liste blanche de `inlineToHtml`.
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

### Ouvertes

- La stack du brief initial était tronquée : Tauri retenu par convention.
- Signature Developer ID, notarisation et mises à jour.
