import { ExternalLink } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import type { ProductType } from "@/lib/types";

function youtubeEmbed(url: string): string | null {
  const m = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([\w-]{6,})/);
  return m ? `https://www.youtube.com/embed/${m[1]}` : null;
}

export function Article({ html }: { html: string }) {
  return <article className="article-body rounded-3xl border-2 border-slate-200 bg-white px-6 py-8 sm:px-10" data-testid="content-viewer-article" dangerouslySetInnerHTML={{ __html: html }} />;
}

export default function ContentViewer({ type, url, title, html = "" }: { type: ProductType; url: string; title: string; html?: string }) {
  if (type === "ebook" && html) return <Article html={html} />;
  if (type === "video") {
    const yt = youtubeEmbed(url);
    return (
      <div className="overflow-hidden rounded-2xl border-2 border-slate-900 bg-black" data-testid="content-viewer-video">
        {yt ? (
          <iframe src={yt} title={title} className="aspect-video w-full" allowFullScreen />
        ) : (
          <video src={url} controls className="aspect-video w-full" />
        )}
      </div>
    );
  }
  return (
    <div className="space-y-3" data-testid="content-viewer-ebook">
      <iframe src={url} title={title} className="h-[65vh] w-full rounded-2xl border-2 border-slate-200 bg-white" />
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className={buttonVariants({ variant: "outline" })}
        data-testid="content-viewer-open-ebook"
      >
        <ExternalLink className="mr-2 h-4 w-4" /> Buka / Unduh Ebook
      </a>
    </div>
  );
}
