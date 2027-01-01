import { createFileRoute } from "@tanstack/react-router";
import { NotFoundPage } from "@/components/error-pages";

/** Prerendered, so that Vercel has a page to serve for unknown addresses. */
export const Route = createFileRoute("/404")({
  head: () => ({
    meta: [
      { title: "Page introuvable, Ghostnote" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: NotFoundPage,
});
