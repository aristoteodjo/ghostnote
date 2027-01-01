import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import icon from "@/assets/icon.png";
import { REPO } from "@/content/site";

export function Header() {
  return (
    <header className="topbar">
      <Link to="/" className="brand">
        <img src={icon} alt="" width={56} height={56} />
        Ghostnote
      </Link>
      <nav aria-label="Principale">
        <a href="/#guide">Guide</a>
        <a href="/#compatibilite">Compatibilité</a>
        <a href={REPO} className="wide-only">
          GitHub
        </a>
      </nav>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <p>Ghostnote garde vos notes sur votre Mac. Ce site ne vous suit pas.</p>
      <nav aria-label="Informations légales">
        <a href={REPO}>GitHub</a>
        <Link to="/confidentialite">Confidentialité</Link>
        <Link to="/mentions-legales">Mentions légales</Link>
        <Link to="/cgu">Conditions</Link>
      </nav>
    </footer>
  );
}

export function Page({ children }: { children: ReactNode }) {
  return (
    <div className="page">
      <Header />
      <main id="contenu">{children}</main>
      <Footer />
    </div>
  );
}
