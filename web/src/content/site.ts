import release from "./release.json";

export const SITE_URL = __SITE_URL__;
export const REPO = "https://github.com/aristoteodjo/ghostnote";
export const DOWNLOAD = "/download/Ghostnote.dmg";
export { release };

export const TITLE = "Ghostnote : vos notes, juste au-dessus de votre travail";
export const DESCRIPTION =
  "Un éditeur Markdown flottant pour macOS. Une bulle reste à l'écran, un raccourci ouvre vos notes. Fichiers locaux, sans compte.";

export const COMPATIBILITY: [subject: string, detail: string][] = [
  [
    "Système",
    `macOS ${release.minimum} (Ventura) ou plus récent. Testé sur macOS 27.`,
  ],
  [
    "Processeur",
    "Puce Apple : M1 et toutes les suivantes. Les Mac à processeur Intel ne sont pas pris en charge.",
  ],
  ["Autres appareils", "Pas de version Windows, Linux, iPhone ou iPad."],
  ["Espace disque", "Environ 10 Mo, plus vos notes."],
  [
    "Internet",
    "Inutile pour écrire. L'app s'en sert pour ses mises à jour, et pour une image en ligne si vous demandez à l'afficher.",
  ],
  [
    "Fichiers",
    "Markdown (.md) en UTF-8. Images collées : PNG, JPEG, GIF et WebP.",
  ],
  [
    "Autres éditeurs",
    "Vos notes s'ouvrent dans toute app qui lit le Markdown. Si l'une d'elles modifie une note, Ghostnote reprend le changement. En cas de conflit, l'autre version reste dans l'historique.",
  ],
  [
    "Mode privé",
    "Il dépend de l'app qui capture l'écran. Depuis macOS 15, certaines peuvent quand même voir Ghostnote : faites un essai avant de présenter.",
  ],
  [
    "Claviers",
    "Les trois raccourcis globaux se changent dans les réglages, s'ils gênent une autre app.",
  ],
  ["Langue", "Interface en français."],
];

export const SHORTCUTS: [keys: string, action: string][] = [
  ["⌥⌘G", "Afficher ou ranger l'éditeur, depuis toute app"],
  ["⌥⌘N", "Nouvelle note, depuis toute app"],
  ["⌘K", "Chercher dans toutes les notes"],
  ["⌘F", "Chercher dans la note ouverte"],
  ["⌥⌘S", "Notes précédentes"],
  ["⇧⌘M", "Changer de mode d'édition"],
  ["⇧⌘P", "Mode privé"],
  ["⌘,", "Réglages"],
];
