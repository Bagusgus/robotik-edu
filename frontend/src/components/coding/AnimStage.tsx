import { useRef, useSyncExternalStore } from "react";
import { anim as defaultStore, backdropById, charById, input, type AnimStore } from "@/lib/coding/animation";
import { cn } from "@/lib/utils";

/** 480×360 Scratch-style stage with multiple sprites and backdrops. */
export default function AnimStage({ running, onSpriteClick, editable, store }: { running: boolean; onSpriteClick: (id: string) => void; editable: boolean; store?: AnimStore }) {
  const anim = store ?? defaultStore;
  const s = useSyncExternalStore(anim.subscribe, anim.get);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<string | null>(null);
  const bd = backdropById(s.backdrops[s.backdrop]);
  const toStage = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 480 - 240, y: 180 - ((e.clientY - r.top) / r.height) * 360 };
  };
  return (
    <div
      ref={box}
      className="relative aspect-[4/3] w-full select-none overflow-hidden rounded-2xl border-2 border-slate-300"
      style={{ background: bd.sky }}
      data-testid="coding-stage"
      onPointerMove={(e) => {
        const p = toStage(e);
        input.mouseX = p.x;
        input.mouseY = p.y;
        if (drag.current) anim.patch(drag.current, p);
      }}
      onPointerDown={() => (input.mouseDown = true)}
      onPointerUp={() => {
        input.mouseDown = false;
        drag.current = null;
      }}
      onPointerLeave={() => {
        input.mouseDown = false;
        drag.current = null;
      }}
    >
      <div className="absolute inset-x-0 bottom-0" style={{ height: `${bd.groundPct}%`, background: bd.ground }} />
      <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-around text-3xl opacity-80">{bd.deco.split(" ").map((d, i) => <span key={i}>{d}</span>)}</div>
      {s.sprites.map((sp) =>
        sp.visible ? (
          <div
            key={sp.id}
            className={cn("absolute", !running && editable && "cursor-grab")}
            style={{ left: `${((sp.x + 240) / 480) * 100}%`, top: `${((180 - sp.y) / 360) * 100}%`, transform: `translate(-50%, -50%) scale(${sp.size / 100})` }}
            onPointerDown={(e) => {
              e.stopPropagation();
              input.mouseDown = true;
              if (running) onSpriteClick(sp.id);
              else if (editable) drag.current = sp.id;
            }}
            data-testid={`stage-sprite-${sp.id}`}
          >
            <div style={{ transform: `rotate(${sp.dir - 90}deg)` }} className="text-5xl leading-none drop-shadow-md">
              {charById(sp.char).emoji}
            </div>
            {sp.bubble && (
              <div
                className={cn(
                  "absolute bottom-full left-1/2 mb-2 max-w-[180px] -translate-x-1/2 whitespace-pre-wrap border-2 border-slate-900 bg-white px-3 py-1.5 text-center text-xs font-bold text-slate-900 shadow",
                  sp.think ? "rounded-full" : "rounded-2xl",
                )}
                data-testid="stage-bubble"
              >
                {sp.bubble}
              </div>
            )}
          </div>
        ) : null,
      )}
      <span className="absolute bottom-1.5 right-2 rounded bg-white/70 px-1 font-mono text-[10px] text-slate-600" data-testid="stage-backdrop-name">{bd.name}</span>
    </div>
  );
}
