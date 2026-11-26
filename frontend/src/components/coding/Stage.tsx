import { useSyncExternalStore } from "react";
import { stage } from "@/lib/coding/stage";
import RobotLogo from "@/components/RobotLogo";

export default function Stage() {
  const s = useSyncExternalStore(stage.subscribe, stage.get);
  // Scratch coords: center origin, y up; 480x360 logical stage
  const left = ((s.x + 240) / 480) * 100;
  const top = ((180 - s.y) / 360) * 100;
  return (
    <div
      className="dot-grid relative aspect-[4/3] w-full overflow-hidden rounded-2xl border-2 border-slate-300 bg-gradient-to-b from-sky-50 to-indigo-50"
      data-testid="coding-stage"
    >
      <div
        className="absolute h-14 w-14 -translate-x-1/2 -translate-y-1/2"
        style={{ left: `${left}%`, top: `${top}%`, transform: `translate(-50%, -50%) scale(${s.size / 100})` }}
      >
        <div style={{ transform: `rotate(${s.dir - 90}deg)` }} className="transition-transform duration-75">
          <RobotLogo className="h-14 w-14 drop-shadow" />
        </div>
        {s.bubble && (
          <div
            className="absolute bottom-full left-1/2 mb-2 max-w-[180px] -translate-x-1/2 whitespace-pre-wrap rounded-2xl border-2 border-slate-900 bg-white px-3 py-1.5 text-center text-xs font-bold text-slate-900 shadow"
            data-testid="stage-bubble"
          >
            {s.bubble}
          </div>
        )}
      </div>
      <span className="absolute bottom-1.5 right-2 font-mono text-[10px] text-slate-500" data-testid="stage-coords">
        x: {Math.round(s.x)} y: {Math.round(s.y)}
      </span>
    </div>
  );
}
