import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import * as Blockly from "blockly/core";
import CodeMirror from "@uiw/react-codemirror";
import { cpp } from "@codemirror/lang-cpp";
import { Blocks, Bot, Code2, Cpu, Download, FilePlus2, Flag, FolderOpen, Image, Lock, Plug, Plus, Save, Sparkles, Square, Trash2, Upload, Usb } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import BlocklyEditor from "@/components/coding/BlocklyEditor";
import AnimStage from "@/components/coding/AnimStage";
import { apiDelete, apiGet, apiPost, apiPut, errorMessage } from "@/lib/api";
import type { CodingProject, CodingProjectIn, CodingProjectSummary, CompileOut, ToolchainStatus } from "@/lib/types";
import { BOARDS, type BoardId, getBoard, setBoard as setActiveBoard } from "@/lib/coding/boards";
import { KEY_CHAR, STARTER_ROBOT, TOOLBOX_ROBOT, toArduino } from "@/lib/coding/blocks";
import { animToolbox, jsonToAnimJs, toAnimJs } from "@/lib/coding/animBlocks";
import { AnimStore, animRef, playSound } from "@/lib/coding/animation";
import { BACKDROPS, CHARACTERS, STARTER_ANIM, backdropById, charById, input, keyName, runAnimation, type AnimProject, type AnimRun, type AnimTarget } from "@/lib/coding/animation";
import { link, serialSupported } from "@/lib/coding/serial";
import { flash } from "@/lib/coding/uploader";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useMe } from "@/hooks/useMe";
import type { RoomMsg } from "@/lib/classroom/room";

export type Mode = "animation" | "robot";
type Editor = "block" | "text";
type Conn = "none" | "monitor" | "busy";
const playRemoteSound = (id: string) => void playSound(id);
export const normMode = (m: string): Mode => (m === "robot" || m === "upload" ? "robot" : "animation");

interface Bundle { anim: AnimProject; robot: object | null }
export function parseBundle(json: string, mode: string): Bundle {
  try {
    const d = JSON.parse(json) as { v?: number; anim?: AnimProject; robot?: object | null };
    if (d && d.v === 2) return { anim: d.anim ?? STARTER_ANIM(), robot: d.robot ?? STARTER_ROBOT };
    return { anim: STARTER_ANIM(), robot: normMode(mode) === "robot" ? (d as object) : STARTER_ROBOT };
  } catch {
    return { anim: STARTER_ANIM(), robot: STARTER_ROBOT };
  }
}

/** Live class bridge (see pages/ClassRoom.tsx). */
export interface CollabBridge {
  role: "teacher" | "student" | "observer";
  initial: { blocks_json: string; code: string; mode: string; board: BoardId; editor: Editor };
  send: (m: RoomMsg) => void;
  subscribe: (h: (m: RoomMsg) => void) => () => void;
}

function Segmented<T extends string>({ value, options, onChange, testid }: { value: T; options: { v: T; label: string; icon: React.ReactNode }[]; onChange: (v: T) => void; testid: string }) {
  return (
    <div className="inline-flex rounded-full border-2 border-slate-200 bg-slate-100 p-0.5" data-testid={testid}>
      {options.map((o) => (
        <button key={o.v} type="button" onClick={() => onChange(o.v)} data-testid={`${testid}-${o.v}`}
          className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold transition-colors duration-150", value === o.v ? "bg-white text-indigo-700 shadow-sm" : "text-slate-500 hover:text-slate-800")}>
          {o.icon} {o.label}
        </button>
      ))}
    </div>
  );
}

function Chooser({ onPick, canRobot, signedIn }: { onPick: (m: Mode, b?: BoardId) => void; canRobot: boolean; signedIn: boolean }) {
  const [robot, setRobot] = useState(false);
  return (
    <div className="mx-auto max-w-4xl px-4 py-12" data-testid="coding-chooser">
      <p className="text-xs font-semibold uppercase tracking-[0.15em] text-indigo-600">Coding Studio</p>
      <h1 className="mt-1 text-3xl font-extrabold text-slate-900 sm:text-4xl">{robot ? "Choose your controller" : "What do you want to code today?"}</h1>
      {!robot ? (
        <div className="mt-8 grid gap-5 sm:grid-cols-2">
          <button type="button" onClick={() => onPick("animation")} className="group rounded-[2rem] border-4 border-slate-900 bg-gradient-to-br from-sky-200 to-violet-200 p-7 text-left shadow-[6px_6px_0_0_#0F172A] transition-transform duration-150 hover:-translate-y-1" data-testid="coding-choose-animation">
            <Sparkles className="h-10 w-10 text-violet-700" />
            <p className="mt-4 text-2xl font-extrabold">Coding Animation</p>
            <p className="mt-1 text-sm text-slate-700">Buat cerita bergambar: 10 karakter, banyak backdrop, suara hewan, dan event.</p>
          </button>
          <button type="button" onClick={() => canRobot && setRobot(true)} className={cn("relative rounded-[2rem] border-4 border-slate-900 bg-gradient-to-br from-emerald-200 to-amber-200 p-7 text-left shadow-[6px_6px_0_0_#0F172A] transition-transform duration-150", canRobot ? "hover:-translate-y-1" : "cursor-not-allowed opacity-70")} data-testid="coding-choose-robot">
            <Bot className="h-10 w-10 text-emerald-700" />
            <p className="mt-4 text-2xl font-extrabold">Coding Robot</p>
            <p className="mt-1 text-sm text-slate-700">Program Arduino: sensor, motor DC, servo, LED, dan kontrol keyboard.</p>
            {!canRobot && (
              <span className="mt-3 inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-xs font-bold text-amber-800" data-testid="coding-robot-locked">
                <Lock className="h-3.5 w-3.5" /> {signedIn ? "Butuh materi dengan akses Robot" : "Masuk & beli materi Robot untuk membuka"}
              </span>
            )}
          </button>
        </div>
      ) : (
        <div className="mt-8 grid gap-4 sm:grid-cols-3">
          {(["uno", "nano", "mega"] as BoardId[]).map((b) => (
            <button key={b} type="button" onClick={() => onPick("robot", b)} className="rounded-3xl border-4 border-slate-900 bg-white p-6 text-left shadow-[5px_5px_0_0_#0F172A] transition-transform duration-150 hover:-translate-y-1" data-testid={`coding-choose-board-${b}`}>
              <Cpu className="h-8 w-8 text-emerald-600" />
              <p className="mt-3 text-lg font-extrabold">{BOARDS[b].label}</p>
            </button>
          ))}
          <button type="button" className="text-sm font-semibold text-indigo-600 hover:underline sm:col-span-3 sm:text-left" onClick={() => setRobot(false)} data-testid="coding-choose-back">← Kembali</button>
        </div>
      )}
    </div>
  );
}

export default function CodingStudio({ collab, locked = false, runBlocked = false, allowRun = false }: { collab?: CollabBridge; locked?: boolean; runBlocked?: boolean; allowRun?: boolean }) {
  // one stage store per studio, so several studios (mentor's view of 4 murid) can live on one page
  const [anim] = useState(() => (collab ? new AnimStore() : animRef.current));
  const qc = useQueryClient();
  const { me } = useMe();
  const [params] = useSearchParams();
  const canRobot = !!collab || !!me?.can_use_robot;
  const isTeacher = collab?.role === "teacher";
  const isStudent = collab?.role === "student";
  const readOnly = collab?.role === "observer" || locked;
  const init = useMemo(() => (collab ? parseBundle(collab.initial.blocks_json, collab.initial.mode) : { anim: STARTER_ANIM(), robot: STARTER_ROBOT }), [collab]);

  const [mode, setMode] = useState<Mode | null>(collab ? normMode(collab.initial.mode) : null);
  const [board, setBoardState] = useState<BoardId>(() => {
    const b = collab?.initial.board ?? "uno";
    setActiveBoard(b);
    return b;
  });
  const [editor, setEditor] = useState<Editor>(collab?.initial.editor ?? "block");
  const [code, setCode] = useState(collab?.initial.code ?? "");
  const [projectId, setProjectId] = useState<string | null>(null);
  const [name, setName] = useState("Proyek Pertamaku");
  const [targets, setTargets] = useState<AnimTarget[]>(init.anim.targets);
  const [current, setCurrent] = useState<string>(init.anim.targets.find((t) => t.kind === "sprite")?.id ?? "stage");
  const robotBlocks = useRef<object | null>(init.robot);
  const [editorKey, setEditorKey] = useState(0);
  const [generated, setGenerated] = useState("");
  const [conn, setConn] = useState<Conn>("none");
  const [running, setRunning] = useState(false);
  const [remoteRunning, setRemoteRunning] = useState(false);
  const applying = useRef(false);
  const [progress, setProgress] = useState<{ pct: number; msg: string } | null>(null);
  const [lines, setLines] = useState<string[]>([]);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [picker, setPicker] = useState<"sprite" | "backdrop" | null>(null);
  const wsRef = useRef<Blockly.WorkspaceSvg | null>(null);
  const runRef = useRef<AnimRun | null>(null);
  const serialTail = useRef("");

  useEffect(() => {
    anim.loadFrom(init.anim);
  }, [init]);

  const toolchain = useQuery({ queryKey: ["arduino-status"], queryFn: () => apiGet<ToolchainStatus>("/arduino/status"), enabled: !!me && mode === "robot", refetchInterval: (q) => (q.state.data?.ready ? false : 4000) });
  const projects = useQuery({ queryKey: ["projects"], queryFn: () => apiGet<CodingProjectSummary[]>("/projects"), enabled: projectsOpen });
  const log = useCallback((s: string) => setLines((l) => [...l, s].slice(-300)), []);

  const regen = useCallback(() => {
    if (mode !== "robot" || !wsRef.current) return;
    try {
      setGenerated(toArduino(wsRef.current));
    } catch (e) {
      setGenerated("// " + (e instanceof Error ? e.message : String(e)));
    }
  }, [mode]);
  useEffect(() => {
    regen();
  }, [regen, board]);

  // ----- project bundle -----
  const curTarget = targets.find((t) => t.id === current) ?? targets[0];
  const wsJson = () => (wsRef.current ? Blockly.serialization.workspaces.save(wsRef.current) : null);
  const animSnapshot = (): AnimProject => {
    const st = anim.get();
    return {
      backdrops: st.backdrops,
      backdrop: st.backdrop,
      targets: targets.map((t) => {
        const sp = st.sprites.find((s) => s.id === t.id);
        const blocks = mode === "animation" && t.id === current ? wsJson() : t.blocks;
        return sp ? { ...t, x: sp.x, y: sp.y, dir: sp.dir, size: sp.size, visible: sp.visible, name: sp.name, blocks } : { ...t, blocks };
      }),
    };
  };
  const bundle = () => {
    const a = animSnapshot();
    const r = mode === "robot" ? wsJson() : robotBlocks.current;
    return JSON.stringify({ v: 2, anim: a, robot: r });
  };

  const loadWs = (state: object | null) => {
    const ws = wsRef.current;
    if (!ws) return;
    Blockly.Events.disable();
    try {
      ws.clear();
      if (state) Blockly.serialization.workspaces.load(state, ws);
    } catch {
      /* ignore */
    } finally {
      Blockly.Events.enable();
    }
  };

  const selectTarget = (id: string, remote = false) => {
    if (id === current) return;
    const saved = wsJson();
    setTargets((ts) => ts.map((t) => (t.id === current ? { ...t, blocks: saved } : t)));
    const next = targets.find((t) => t.id === id);
    setCurrent(id);
    loadWs(next?.blocks ?? null);
    wsRef.current?.updateToolbox(animToolbox(next?.kind === "stage") as Blockly.utils.toolbox.ToolboxDefinition);
    if (!remote) collab?.send({ type: "settings", target: id });
  };

  const applyAnim = (p: AnimProject, cur: string) => {
    setTargets(p.targets);
    anim.loadFrom(p);
    setCurrent(cur);
    loadWs(p.targets.find((t) => t.id === cur)?.blocks ?? null);
  };
  const broadcastAnim = (p: AnimProject, cur: string) => collab?.send({ type: "settings", anim: p, target: cur });

  const addSprite = (char: string) => {
    const snap = animSnapshot();
    const c = charById(char);
    const count = snap.targets.filter((t) => t.char === char).length;
    const t: AnimTarget = { id: "s" + Math.random().toString(36).slice(2, 8), kind: "sprite", name: count ? `${c.name}${count + 1}` : c.name, char, x: Math.round(Math.random() * 200 - 100), y: 0, dir: 90, size: 100, visible: true, blocks: null };
    const p = { ...snap, targets: [...snap.targets, t] };
    applyAnim(p, t.id);
    broadcastAnim(p, t.id);
    setPicker(null);
  };
  const removeSprite = (id: string) => {
    const snap = animSnapshot();
    const p = { ...snap, targets: snap.targets.filter((t) => t.id !== id) };
    applyAnim(p, "stage");
    broadcastAnim(p, "stage");
  };
  const setBackdrops = (list: string[], idx: number) => {
    const snap = { ...animSnapshot(), backdrops: list, backdrop: Math.max(0, Math.min(idx, list.length - 1)) };
    applyAnim(snap, current);
    broadcastAnim(snap, current);
  };

  // ----- mode / board / editor -----
  const pickMode = (m: Mode, b?: BoardId, remote = false) => {
    if (m === "robot" && !canRobot) return toast.error("Mode Robot butuh akses dari materi Robot");
    stopRun(true);
    if (mode === "robot" && wsRef.current) robotBlocks.current = wsJson();
    if (mode === "animation" && wsRef.current) {
      const saved = wsJson();
      setTargets((ts) => ts.map((t) => (t.id === current ? { ...t, blocks: saved } : t)));
    }
    if (b) changeBoard(b, true);
    if (m === "animation") setEditor("block");
    setMode(m);
    setEditorKey((k) => k + 1);
    if (!remote) collab?.send({ type: "settings", mode: m, board: b });
  };
  const changeBoard = (b: BoardId, remote = false) => {
    if (!remote) collab?.send({ type: "settings", board: b });
    setActiveBoard(b);
    setBoardState(b);
  };
  const changeEditor = (e: Editor, remote = false) => {
    if (!remote) collab?.send({ type: "settings", editor: e });
    if (e === "text" && !code.trim()) setCode(generated);
    setEditor(e);
  };

  // ----- animation run -----
  const stopRun = (silent = false) => {
    if (!runRef.current && remoteRunning && !silent) {
      collab?.send({ type: "anim_event", ev: "__stop" }); // the runner is on the other side
      return;
    }
    const was = !!runRef.current;
    runRef.current?.stop();
    runRef.current = null;
    setRunning(false);
    if (was) collab?.send({ type: "run_state", running: false });
  };
  const run = () => {
    if (mode !== "animation") return;
    runRef.current?.stop();
    setRemoteRunning(false);
    collab?.send({ type: "run_state", running: true });
    const st = animSnapshot();
    const list = st.targets.map((t) => ({ id: t.id, code: t.id === current && wsRef.current ? toAnimJs(wsRef.current) : jsonToAnimJs(t.blocks) }));
    setRunning(true);
    runRef.current = runAnimation(list, (m) => toast.error("Program error: " + m), () => {
      setRunning(false);
      collab?.send({ type: "run_state", running: false });
    }, anim, (id) => collab?.send({ type: "anim_event", sound: id }));
  };
  useEffect(() => {
    if (!running && !remoteRunning) return;
    const fire = (ev: string) => (runRef.current ? runRef.current.fire(ev) : collab?.send({ type: "anim_event", ev, keys: [...input.keys] }));
    const down = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input,textarea,[contenteditable=true]")) return;
      const k = keyName(e);
      if (!k) return;
      if (["space", "up", "down", "left", "right"].includes(k)) e.preventDefault();
      const fresh = !input.keys.has(k);
      input.keys.add(k);
      if (fresh) {
        fire("key:" + k);
        fire("key:any");
      }
    };
    const up = (e: KeyboardEvent) => {
      const k = keyName(e);
      if (k) input.keys.delete(k);
      if (!runRef.current) collab?.send({ type: "anim_event", keys: [...input.keys] });
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      input.keys.clear();
    };
  }, [running, remoteRunning, collab]);

  // ----- robot / serial -----
  const ensurePort = async () => {
    if (!serialSupported()) {
      toast.error("Browser ini tidak mendukung USB Serial. Gunakan Google Chrome atau Microsoft Edge di komputer.");
      return false;
    }
    if (link.port) return true;
    try {
      await link.request();
      return true;
    } catch {
      return false;
    }
  };
  const openMonitor = async () => {
    const dec = new TextDecoder();
    await link.open(9600);
    link.onData = (d) => {
      const text = serialTail.current + dec.decode(d, { stream: true });
      const parts = text.split(/\r?\n/);
      serialTail.current = parts.pop() ?? "";
      if (parts.length) setLines((l) => [...l, ...parts.map((p) => "» " + p)].slice(-300));
    };
    setConn("monitor");
  };
  const connect = async () => {
    if (!(await ensurePort())) return;
    try {
      await openMonitor();
      log(`✅ Connected to ${getBoard().label} (Serial 9600)`);
    } catch (e) {
      setConn("none");
      toast.error("Gagal membuka port: " + (e instanceof Error ? e.message : ""));
    }
  };
  const disconnect = async () => {
    await link.disconnect();
    setConn("none");
    log("Disconnected.");
  };
  useEffect(() => () => void link.disconnect(), []);
  useEffect(() => {
    if (mode !== "robot" || conn !== "monitor") return;
    const down = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input,textarea,[contenteditable=true],.cm-editor")) return;
      const k = keyName(e);
      const ch = k ? KEY_CHAR[k] : undefined;
      if (!ch) return;
      e.preventDefault();
      void link.write([ch.charCodeAt(0)]);
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, [mode, conn]);

  const uploadSketch = async (fromRemote = false) => {
    if (isTeacher && !fromRemote) {
      collab?.send({ type: "command", action: "upload" });
      log("📡 Upload command sent to the student's device");
      return;
    }
    if (!(await ensurePort())) return;
    setConn("busy");
    try {
      setProgress({ pct: 0, msg: "Compiling..." });
      const res = await apiPost<CompileOut>("/arduino/compile", { code: editor === "text" ? code : generated, board });
      if (!res.ok) {
        log("❌ Compile failed:\n" + res.log);
        toast.error("Kompilasi gagal — lihat Serial Monitor");
        setConn("none");
        return;
      }
      await flash(link, getBoard(), res.hex, (pct, msg) => setProgress({ pct, msg }));
      log("✅ Upload done!");
      toast.success("Upload berhasil!");
      await openMonitor().catch(() => setConn("none"));
    } catch (e) {
      log("❌ Upload failed: " + (e instanceof Error ? e.message : String(e)));
      setConn("none");
    } finally {
      setProgress(null);
    }
  };

  // ----- projects -----
  const payload = (): CodingProjectIn => ({ name: name.trim() || "Proyek Tanpa Nama", board, mode: mode ?? "animation", editor, blocks_json: bundle(), code });
  const save = useMutation({
    mutationFn: () => (projectId ? apiPut<CodingProject>(`/projects/${projectId}`, payload()) : apiPost<CodingProject>("/projects", payload())),
    onSuccess: (p) => {
      setProjectId(p.id);
      qc.invalidateQueries({ queryKey: ["projects"] });
      toast.success("Program tersimpan di Studio");
    },
    onError: (e) => toast.error(errorMessage(e, "Gagal menyimpan")),
  });
  const removeProject = useMutation({
    mutationFn: (id: string) => apiDelete<void>(`/projects/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["projects"] }),
  });
  const openProject = async (id: string) => {
    try {
      const p = await apiGet<CodingProject>(`/projects/${id}`);
      const b = parseBundle(p.blocks_json, p.mode);
      const m = normMode(p.mode);
      if (m === "robot" && !canRobot) return toast.error("Proyek Robot butuh akses Robot");
      stopRun(true);
      robotBlocks.current = b.robot;
      setTargets(b.anim.targets);
      anim.loadFrom(b.anim);
      setCurrent(b.anim.targets.find((t) => t.kind === "sprite")?.id ?? "stage");
      setActiveBoard(p.board);
      setBoardState(p.board);
      setEditor(m === "animation" ? "block" : p.editor);
      setCode(p.code);
      setName(p.name);
      setProjectId(p.id);
      setMode(m);
      setEditorKey((k) => k + 1);
      setProjectsOpen(false);
    } catch (e) {
      toast.error(errorMessage(e, "Gagal membuka proyek"));
    }
  };
  const opened = useRef(false);
  useEffect(() => {
    const pid = params.get("project");
    if (pid && me && !collab && !opened.current) {
      opened.current = true;
      void openProject(pid);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, me]);
  const newProject = () => {
    stopRun(true);
    const a = STARTER_ANIM();
    robotBlocks.current = STARTER_ROBOT;
    setTargets(a.targets);
    anim.loadFrom(a);
    setCurrent("s1");
    setProjectId(null);
    setName("Proyek Baru");
    setCode("");
    setEditorKey((k) => k + 1);
  };

  // ----- live class sync -----
  const live = useRef({ code, mode, board, editor, current });
  live.current = { code, mode, board, editor, current };
  const fns = useRef({ run, stopRun, uploadSketch, changeBoard, pickMode, changeEditor, selectTarget, applyAnim, bundle, regen });
  fns.current = { run, stopRun, uploadSketch, changeBoard, pickMode, changeEditor, selectTarget, applyAnim, bundle, regen };
  const synced = useRef(false);
  useEffect(() => {
    if (!collab) return;
    const off = collab.subscribe((m) => {
      const ws = wsRef.current;
      const L = live.current;
      if (m.type === "blockly_event" && ws) {
        if (m.mode !== L.mode || (L.mode === "animation" && m.target !== L.current)) return;
        if (m.event?.type === "create" && ws.getBlockById(m.event.blockId)) return;
        Blockly.Events.disable();
        try {
          Blockly.Events.fromJson(m.event, ws).run(true);
        } catch {
          /* next snapshot repairs it */
        } finally {
          Blockly.Events.enable();
        }
        fns.current.regen();
      } else if (m.type === "code") setCode(m.code);
      else if (m.type === "settings") {
        if (m.mode && m.mode !== L.mode) fns.current.pickMode(m.mode, m.board, true);
        else if (m.board) fns.current.changeBoard(m.board, true);
        if (m.editor) fns.current.changeEditor(m.editor, true);
        if (m.anim) fns.current.applyAnim(m.anim, m.target ?? "stage");
        else if (m.target) fns.current.selectTarget(m.target, true);
      } else if (m.type === "console") setLines((l) => [...l, m.line].slice(-300));
      else if (m.type === "stage" && !runRef.current) {
        applying.current = true;
        anim.set(m.state);
        applying.current = false;
      } else if (m.type === "run_state") {
        if (m.running) {
          runRef.current?.stop();
          runRef.current = null;
          setRunning(false);
        }
        setRemoteRunning(!!m.running);
      } else if (m.type === "anim_event") {
        if (m.sound && !runRef.current) playRemoteSound(m.sound);
        if (runRef.current) {
          if (m.keys) {
            input.keys.clear();
            (m.keys as string[]).forEach((k) => input.keys.add(k));
          }
          if (m.ev === "__stop") fns.current.stopRun();
          else if (m.ev) runRef.current.fire(m.ev);
        }
      }
      else if (m.type === "sync_request" && collab.role !== "observer") collab.send({ type: "sync_state", state: { ...live.current, blocks_json: fns.current.bundle() } });
      else if (m.type === "sync_state" && !synced.current) {
        synced.current = true;
        const s = m.state;
        const b = parseBundle(s.blocks_json, s.mode);
        robotBlocks.current = b.robot;
        setActiveBoard(s.board);
        setBoardState(s.board);
        setEditor(s.editor);
        setCode(s.code);
        setTargets(b.anim.targets);
        anim.loadFrom(b.anim);
        setCurrent(s.current ?? b.anim.targets.find((t) => t.kind === "sprite")?.id ?? "stage");
        setMode(normMode(s.mode));
        setEditorKey((k) => k + 1);
      } else if (m.type === "command") {
        if (m.action === "upload" && collab.role === "student") void fns.current.uploadSketch(true);
      }
    });
    collab.send({ type: "sync_request" });
    return off;
  }, [collab]);

  useEffect(() => {
    if (!collab || collab.role === "observer") return;
    const save = () => collab.send({ type: "save", project: { blocks_json: fns.current.bundle(), code: live.current.code, mode: live.current.mode ?? "animation", board: live.current.board, editor: live.current.editor } });
    const t = setInterval(save, 8000);
    return () => {
      clearInterval(t);
      save(); // keep the work when this studio is swapped out (tutorial / showcase / control)
    };
  }, [collab]);

  useEffect(() => {
    if (!collab || collab.role === "observer") return;
    let last = 0;
    let timer: number | undefined;
    const push = () => {
      last = Date.now();
      collab.send({ type: "stage", state: anim.get() });
    };
    const off = anim.subscribe(() => {
      if (applying.current) return; // never echo what the other side sent
      window.clearTimeout(timer);
      if (Date.now() - last > 50) push();
      else timer = window.setTimeout(push, 50);
    });
    return () => {
      off();
      window.clearTimeout(timer);
    };
  }, [collab]);
  useEffect(() => {
    if (isStudent && lines.length) collab?.send({ type: "console", line: lines[lines.length - 1] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines.length]);

  const toolbox = useMemo(() => (mode === "robot" ? TOOLBOX_ROBOT : animToolbox(curTarget?.kind === "stage")), [mode, curTarget?.kind]);
  const initialBlocks = mode === "robot" ? robotBlocks.current : (curTarget?.blocks ?? null);

  if (!mode) return <Chooser onPick={(m, b) => pickMode(m, b)} canRobot={canRobot} signedIn={!!me} />;
  if (mode === "robot" && !canRobot) return <Chooser onPick={(m, b) => pickMode(m, b)} canRobot={false} signedIn={!!me} />;

  const stageState = anim.get();
  const noRun = (readOnly && !allowRun) || runBlocked;
  return (
    <div className={cn("flex flex-col bg-slate-100", !collab && "min-h-[calc(100vh-4rem)]")} onPointerDownCapture={() => (animRef.current = anim)} data-testid="coding-studio">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-3 py-2">
        {!collab && <Input value={name} onChange={(e) => setName(e.target.value)} className="h-9 w-48 rounded-full font-semibold" data-testid="coding-project-name" aria-label="Project name" />}
        <div className={cn("flex flex-wrap items-center gap-2", readOnly && "pointer-events-none opacity-60")}>
          <Segmented value={mode} onChange={(m) => pickMode(m, m === "robot" ? board : undefined)} testid="coding-mode"
            options={[{ v: "animation", label: "Animation", icon: <Sparkles className="h-3.5 w-3.5" /> }, { v: "robot", label: "Robot", icon: canRobot ? <Bot className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" /> }]} />
          {mode === "robot" && (
            <>
              <Select value={board} onValueChange={(v: string) => changeBoard(v as BoardId)}>
                <SelectTrigger className="h-9 w-52 rounded-full" data-testid="coding-board-select"><Cpu className="h-4 w-4 text-emerald-600" /><SelectValue>{(v) => BOARDS[v as BoardId]?.label}</SelectValue></SelectTrigger>
                <SelectContent>{Object.values(BOARDS).map((b) => <SelectItem key={b.id} value={b.id} data-testid={`coding-board-option-${b.id}`}>{b.label}</SelectItem>)}</SelectContent>
              </Select>
              <Segmented value={editor} onChange={changeEditor} testid="coding-editor" options={[{ v: "block", label: "Blocks", icon: <Blocks className="h-3.5 w-3.5" /> }, { v: "text", label: "Text (C++)", icon: <Code2 className="h-3.5 w-3.5" /> }]} />
            </>
          )}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {mode === "animation" ? (
            <>
              <Button onClick={() => run()} disabled={noRun} className="rounded-full bg-emerald-500 hover:bg-emerald-600" data-testid="coding-run-button"><Flag className="mr-1 h-4 w-4 fill-white" /> Run</Button>
              <Button onClick={() => stopRun()} variant="outline" className="rounded-full" disabled={noRun || !(running || remoteRunning)} data-testid="coding-stop-button"><Square className="mr-1 h-4 w-4 fill-rose-500 text-rose-500" /> Stop</Button>
            </>
          ) : conn === "monitor" ? (
            <Button variant="outline" size="sm" className="rounded-full" onClick={() => void disconnect()} data-testid="coding-disconnect-button"><Plug className="mr-1 h-4 w-4" /> Disconnect</Button>
          ) : !isTeacher && collab?.role !== "observer" ? (
            <Button size="sm" className="rounded-full bg-emerald-600 hover:bg-emerald-700" onClick={() => void connect()} disabled={conn === "busy"} data-testid="coding-connect-button"><Usb className="mr-1 h-4 w-4" /> Connect USB</Button>
          ) : null}
          {!collab && me && (
            <>
              <Button variant="outline" size="sm" className="rounded-full" onClick={newProject} data-testid="coding-new-button"><FilePlus2 className="mr-1 h-4 w-4" /> New</Button>
              <Button variant="outline" size="sm" className="rounded-full" onClick={() => setProjectsOpen(true)} data-testid="coding-open-projects-button"><FolderOpen className="mr-1 h-4 w-4" /> My Projects</Button>
              <Button size="sm" className="rounded-full" onClick={() => save.mutate()} disabled={save.isPending} data-testid="coding-save-button"><Save className="mr-1 h-4 w-4" /> {save.isPending ? "Saving..." : "Save"}</Button>
            </>
          )}
          {!collab && !me && <Link to="/sign-in" className="text-xs font-semibold text-indigo-600 hover:underline" data-testid="coding-signin-to-save">Masuk untuk menyimpan</Link>}
        </div>
      </div>

      <div className="grid flex-1 gap-3 p-3 lg:grid-cols-[minmax(0,1fr)_420px]">
        <div className="relative min-h-[540px] overflow-hidden rounded-2xl border-2 border-slate-200 bg-white">
          {mode === "animation" && (
            <span className="absolute left-[84px] top-3 z-20 rounded-full bg-indigo-600 px-3 py-1 text-xs font-bold text-white" data-testid="coding-current-target">
              {curTarget?.kind === "stage" ? "Stage" : `${charById(curTarget?.char ?? "cat").emoji} ${curTarget?.name}`}
            </span>
          )}
          <div className={cn("absolute inset-0", editor !== "block" && "invisible")}>
            <BlocklyEditor
              key={`${mode}-${editorKey}`}
              toolbox={toolbox}
              initialState={initialBlocks}
              readOnly={collab?.role === "observer"}
              locked={locked}
              onReady={(ws) => {
                wsRef.current = ws;
                regen();
              }}
              onChange={(e) => {
                regen();
                if (collab && !readOnly) collab.send({ type: "blockly_event", event: e.toJson(), mode, target: current });
              }}
            />
          </div>
          {mode === "robot" && editor === "text" && (
            <div className="absolute inset-0 flex flex-col">
              <div className="flex items-center justify-between border-b bg-slate-50 px-3 py-1.5 text-xs text-slate-600">
                <span>Arduino C++ (compiled & uploaded)</span>
                <button type="button" className="font-semibold text-indigo-600 hover:underline" onClick={() => setCode(generated)} data-testid="coding-copy-from-blocks">Copy from blocks</button>
              </div>
              <CodeMirror value={code} onChange={(v) => { setCode(v); collab?.send({ type: "code", code: v }); }} editable={!readOnly} extensions={[cpp()]} height="100%" className="min-h-0 flex-1 overflow-auto text-sm" data-testid="coding-text-editor" />
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          {mode === "animation" ? (
            <>
              <AnimStage store={anim} running={running || remoteRunning} editable={!readOnly} onSpriteClick={(id) => (runRef.current ? runRef.current.fire("click:" + id) : collab?.send({ type: "anim_event", ev: "click:" + id }))} />
              <div className="rounded-2xl border-2 border-slate-200 bg-white p-3" data-testid="coding-sprite-panel">
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Sprites</p>
                  {!readOnly && <Button size="sm" variant="outline" className="h-7 rounded-full" onClick={() => setPicker("sprite")} data-testid="coding-add-sprite"><Plus className="mr-1 h-3.5 w-3.5" /> Sprite</Button>}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => selectTarget("stage")} disabled={readOnly} className={cn("flex h-16 w-16 flex-col items-center justify-center rounded-xl border-2 text-[10px] font-bold transition-colors", current === "stage" ? "border-indigo-500 bg-indigo-50" : "border-slate-200")} data-testid="coding-target-stage">
                    <Image className="h-5 w-5 text-slate-500" /> Stage
                  </button>
                  {stageState.sprites.map((s) => (
                    <div key={s.id} className="relative">
                      <button type="button" onClick={() => selectTarget(s.id)} disabled={readOnly} className={cn("flex h-16 w-16 flex-col items-center justify-center rounded-xl border-2 text-[10px] font-bold transition-colors", current === s.id ? "border-indigo-500 bg-indigo-50" : "border-slate-200")} data-testid={`coding-target-${s.id}`}>
                        <span className="text-2xl">{charById(s.char).emoji}</span>{s.name}
                      </button>
                      {!readOnly && stageState.sprites.length > 1 && (
                        <button type="button" className="absolute -right-1 -top-1 rounded-full bg-rose-500 p-0.5 text-white" onClick={() => removeSprite(s.id)} data-testid={`coding-remove-sprite-${s.id}`} aria-label="Remove sprite"><Trash2 className="h-3 w-3" /></button>
                      )}
                    </div>
                  ))}
                </div>
                <div className="mb-2 mt-3 flex items-center justify-between">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Backdrops</p>
                  {!readOnly && <Button size="sm" variant="outline" className="h-7 rounded-full" onClick={() => setPicker("backdrop")} data-testid="coding-add-backdrop"><Plus className="mr-1 h-3.5 w-3.5" /> Backdrop</Button>}
                </div>
                <div className="flex flex-wrap gap-2">
                  {stageState.backdrops.map((id, i) => (
                    <div key={id} className="relative">
                      <button type="button" disabled={readOnly} onClick={() => setBackdrops(stageState.backdrops, i)} className={cn("h-12 w-16 rounded-lg border-2 text-[10px] font-bold text-white [text-shadow:0_1px_2px_#000]", stageState.backdrop === i ? "border-indigo-500" : "border-slate-200")} style={{ background: backdropById(id).sky }} data-testid={`coding-backdrop-${id}`}>
                        {backdropById(id).name}
                      </button>
                      {!readOnly && stageState.backdrops.length > 1 && (
                        <button type="button" className="absolute -right-1 -top-1 rounded-full bg-rose-500 p-0.5 text-white" onClick={() => setBackdrops(stageState.backdrops.filter((b) => b !== id), 0)} data-testid={`coding-remove-backdrop-${id}`} aria-label="Remove backdrop"><Trash2 className="h-3 w-3" /></button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="rounded-2xl border-2 border-slate-200 bg-white p-3">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <Button onClick={() => void uploadSketch()} disabled={conn === "busy" || noRun} className="rounded-full bg-orange-500 hover:bg-orange-600" data-testid="coding-upload-button"><Upload className="mr-1 h-4 w-4" /> {isTeacher ? "Upload on student's board" : "Upload to Arduino"}</Button>
                  <Button variant="outline" size="sm" className="rounded-full" onClick={() => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([editor === "text" ? code : generated], { type: "text/plain" })); a.download = `${(name || "sketch").replace(/[^\w-]+/g, "_")}.ino`; a.click(); }} data-testid="coding-download-ino"><Download className="mr-1 h-4 w-4" /> .ino</Button>
                  <span className="ml-auto text-[10px] text-slate-500" data-testid="coding-toolchain-status">Compiler: {toolchain.data?.ready ? "ready" : toolchain.data?.installing ? "preparing..." : "..."}</span>
                </div>
                <pre className="max-h-72 overflow-auto rounded-xl bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-emerald-200" data-testid="coding-generated-code">{generated}</pre>
              </div>
              {progress && (
                <div className="rounded-2xl border-2 border-orange-200 bg-orange-50 p-3" data-testid="coding-upload-progress">
                  <p className="text-xs font-semibold text-orange-800">{progress.msg} — {progress.pct}%</p>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-orange-100"><div className="h-full bg-orange-500 transition-[width] duration-200" style={{ width: `${progress.pct}%` }} /></div>
                </div>
              )}
              <div className="flex min-h-[200px] flex-1 flex-col rounded-2xl border-2 border-slate-900 bg-slate-950">
                <div className="flex items-center justify-between border-b border-slate-800 px-3 py-1.5">
                  <span className="text-xs font-bold text-slate-300">Serial Monitor (9600)</span>
                  <button type="button" className="text-[11px] text-slate-400 hover:text-white" onClick={() => setLines([])} data-testid="coding-console-clear">Clear</button>
                </div>
                <div className="max-h-72 flex-1 overflow-auto p-3 font-mono text-[11px] leading-relaxed text-slate-200" data-testid="coding-serial-monitor">
                  {lines.length === 0 && <p className="text-slate-500">Upload status and Serial data appear here. While connected, Space / arrows / Enter / Shift are sent to the Arduino for the "when key pressed" blocks.</p>}
                  {lines.map((l, i) => <div key={i} className="whitespace-pre-wrap">{l}</div>)}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      <Dialog open={picker !== null} onOpenChange={(o) => !o && setPicker(null)}>
        <DialogContent className="sm:max-w-lg" data-testid="coding-picker-dialog">
          <DialogHeader>
            <DialogTitle>{picker === "sprite" ? "Choose a Sprite" : "Choose a Backdrop"}</DialogTitle>
            <DialogDescription>{picker === "sprite" ? "10 karakter seru untuk ceritamu." : "Tambahkan latar untuk ceritamu."}</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
            {picker === "sprite"
              ? CHARACTERS.map((c) => (
                  <button key={c.id} type="button" onClick={() => addSprite(c.id)} className="flex flex-col items-center rounded-xl border-2 border-slate-200 p-2 text-xs font-bold transition-colors hover:border-indigo-400 hover:bg-indigo-50" data-testid={`coding-pick-sprite-${c.id}`}>
                    <span className="text-3xl">{c.emoji}</span>{c.name}
                  </button>
                ))
              : BACKDROPS.filter((b) => !stageState.backdrops.includes(b.id)).map((b) => (
                  <button key={b.id} type="button" onClick={() => { setBackdrops([...stageState.backdrops, b.id], stageState.backdrops.length); setPicker(null); }} className="h-16 rounded-xl border-2 border-slate-200 text-xs font-bold text-white [text-shadow:0_1px_2px_#000] hover:border-indigo-400" style={{ background: b.sky }} data-testid={`coding-pick-backdrop-${b.id}`}>
                    {b.name}
                  </button>
                ))}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={projectsOpen} onOpenChange={setProjectsOpen}>
        <DialogContent className="sm:max-w-lg" data-testid="coding-projects-dialog">
          <DialogHeader><DialogTitle>My Projects</DialogTitle><DialogDescription>Buka kembali program yang sudah disimpan.</DialogDescription></DialogHeader>
          <div className="max-h-96 space-y-2 overflow-auto">
            {projects.data?.length === 0 && <p className="py-6 text-center text-sm text-slate-500" data-testid="coding-projects-empty">Belum ada proyek tersimpan.</p>}
            {projects.data?.map((p) => (
              <div key={p.id} className="flex items-center gap-3 rounded-xl border-2 border-slate-200 p-3" data-testid={`coding-project-${p.id}`}>
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => void openProject(p.id)} data-testid={`coding-project-open-${p.id}`}>
                  <p className="truncate font-semibold">{p.name}</p>
                  <p className="text-xs text-slate-500">{normMode(p.mode) === "robot" ? `Robot · ${BOARDS[p.board]?.label}` : "Animation"} · {formatDate(p.updated_at)}</p>
                </button>
                <Button size="icon-sm" variant="ghost" className="text-rose-600" onClick={() => window.confirm(`Hapus proyek "${p.name}"?`) && removeProject.mutate(p.id)} data-testid={`coding-project-delete-${p.id}`} aria-label="Delete"><Trash2 className="h-4 w-4" /></Button>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
