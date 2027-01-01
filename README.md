# Ghostnote

Notes Markdown flottantes pour macOS. Une bulle reste à portée, l'éditeur s'ouvre à côté, puis s'efface quand vous n'en avez plus besoin.

- **Trois modes d'édition** : riche, hybride et source, sans jamais altérer le Markdown.
- **Recherche** : `⌘K` dans toutes les notes, `⌘F` dans la note ouverte.
- **Mode privé** : demande à macOS d'exclure la fenêtre des captures et partages d'écran. Certaines apps peuvent l'ignorer, vérifiez avant une présentation.
- **Copie à la sélection** : le texte sélectionné à la souris est copié aussitôt (désactivable).
- **Bulle à votre image** : icône au choix dans les réglages.
- **Local** : de simples fichiers `.md` dans `~/Ghostnote`, sans compte.

| Raccourci | Action |
| --- | --- |
| `⌥⌘G` | Afficher ou ranger l'éditeur |
| `⌥⌘N` | Nouvelle note |
| `⌥⌘S` | Notes précédentes |
| `⇧⌘P` | Mode privé |
| `⇧⌘M` | Changer de mode d'édition |

## Installer

https://ghostnote-app.vercel.app : téléchargement et guide. 

| | |
| --- | --- |
| Système | macOS 13.3 (Ventura) ou plus récent, testé sur macOS 27 |
| Processeur | Puce Apple (M1 et suivantes), pas Intel |
| Espace | Environ 10 Mo |
| Internet | Seulement pour les mises à jour et les images en ligne |
| Notes | Markdown `.md` en UTF-8, images PNG, JPEG, GIF et WebP |

## Compiler

macOS 13.3 ou plus récent, puce Apple, Node 22+, pnpm et Rust 1.94+.

```bash
pnpm install
pnpm tauri build --bundles app
```

L'app se trouve dans `src-tauri/target/release/bundle/macos/`.

Architecture et conventions : [GHOSTNOTE.md](GHOSTNOTE.md).
