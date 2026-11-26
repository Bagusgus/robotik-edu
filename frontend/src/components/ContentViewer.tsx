import { ExternalLink } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import type { ProductType } from "@/lib/types";

function youtubeEmbed(url: string): string | null {
  const m = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([\w-]{6,})/);
  return m ? `https://www.youtube.com/embed/${m[1]}` : null;
}

export default function ContentViewer({ type, url, title }: { type: ProductType; url: string; title: string }) {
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
