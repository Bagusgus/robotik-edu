import { Link } from "react-router-dom";
import { BookOpen, PlayCircle, Users } from "lucide-react";
import type { Product } from "@/lib/types";
import { AGE_LABEL, AGE_STYLE, TYPE_LABEL, rupiah } from "@/lib/format";
import { cn } from "@/lib/utils";

export default function ProductCard({ product }: { product: Product }) {
  const Icon = product.type === "ebook" ? BookOpen : product.type === "class" ? Users : PlayCircle;
  return (
    <Link
      to={`/produk/${product.id}`}
      data-testid={`product-card-${product.id}`}
      className="group flex flex-col overflow-hidden rounded-3xl border-2 border-slate-200 bg-white transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-1 hover:border-indigo-300 hover:shadow-[0_12px_0_-4px_rgba(79,70,229,0.18)]"
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-indigo-50">
        <img
          src={product.cover_url}
          alt={product.title}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
        <span
          className={cn(
            "absolute left-3 top-3 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold shadow-sm",
            product.type === "ebook" ? "bg-orange-500 text-white" : product.type === "class" ? "bg-emerald-500 text-white" : "bg-sky-500 text-white",
          )}
        >
          <Icon className="h-3.5 w-3.5" /> {TYPE_LABEL[product.type]}
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <span className={cn("w-fit rounded-md px-2 py-0.5 text-[11px] font-bold", AGE_STYLE[product.age_group])}>
          {AGE_LABEL[product.age_group]}
        </span>
        <h3 className="line-clamp-2 text-lg font-bold leading-snug text-slate-900" data-testid="product-card-title">
          {product.title}
        </h3>
        <p className="text-xs text-slate-500">oleh {product.teacher_name}</p>
        <div className="mt-auto flex items-center justify-between pt-2">
          <span
            className={cn("text-lg font-extrabold", product.price === 0 ? "text-emerald-600" : "text-indigo-700")}
            data-testid="product-card-price"
          >
            {rupiah(product.price)}
          </span>
          <span className="text-sm font-semibold text-indigo-600 transition-transform duration-200 group-hover:translate-x-1">
            Lihat →
          </span>
        </div>
      </div>
    </Link>
  );
}
