# Publier une version

## Une seule fois

1. S'inscrire au programme Apple Developer (payant, à l'année) : https://developer.apple.com/programs/
2. Créer un certificat **Developer ID Application** : Xcode, Réglages, Comptes, Gérer les certificats, « + ».
   `security find-identity -v -p codesigning` doit ensuite l'afficher.
3. Créer un mot de passe d'application sur https://account.apple.com (Connexion et sécurité).
4. Copier `.env.example` vers `.env` et le remplir. `.env` n'est jamais commité.

5. Sauvegarder `~/.tauri/ghostnote.key` en lieu sûr, hors du dépôt. Cette clé signe les mises à jour (rien à voir avec Apple) : sans elle, les apps installées ne pourront plus se mettre à jour.

## À chaque version

1. Changer `version` dans `src-tauri/tauri.conf.json`.
2. `pnpm release` : compile, signe, notarise, vérifie avec Gatekeeper, puis place le DMG et ses informations dans `web/`.
3. `pnpm deploy:web` : met le site en ligne avec le nouveau DMG. Les apps installées se mettent à jour seules dans les six heures.

`pnpm release --unsigned` produit un DMG sans certificat. macOS bloque alors la première ouverture, et le site affiche de lui-même la marche à suivre (`notarized` dans `web/src/content/release.json`).
