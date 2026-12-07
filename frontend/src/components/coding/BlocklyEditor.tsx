import { useEffect, useRef, useState } from "react";
import * as Blockly from "blockly/core";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";

export default function BlocklyEditor({
  toolbox,
  initialState,
  onReady,
  onChange,
  readOnly = false,
  locked = false,
}: {
  toolbox: object;
  initialState: object | null;
  onReady: (ws: Blockly.WorkspaceSvg) => void;
  onChange: (e: Blockly.Events.Abstract) => void;
  readOnly?: boolean;
  locked?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const wsRef = useRef<Blockly.WorkspaceSvg | null>(null);
  const changeRef = useRef(onChange);
  changeRef.current = onChange;
  const [palette, setPalette] = useState(true);

  useEffect(() => {
    if (!host.current) return;
    const ws = Blockly.inject(host.current, {
      toolbox: readOnly ? undefined : (toolbox as Blockly.utils.toolbox.ToolboxDefinition),
      readOnly,
      renderer: "zelos",
      trashcan: true,
      zoom: { controls: true, wheel: true, startScale: 0.75 },
      grid: { spacing: 24, length: 2, colour: "#dbe2f0", snap: true },
      move: { scrollbars: true, drag: true, wheel: false },
    });
    if (initialState) {
      Blockly.Events.disable(); // initial load must not be broadcast as edits
      try {
        Blockly.serialization.workspaces.load(initialState, ws);
      } catch {
        /* corrupt project → start empty */
      } finally {
        Blockly.Events.enable();
      }
    }
    const listener = (e: Blockly.Events.Abstract) => {
      // auto-close the open palette flyout when the child clicks/drags on the canvas
      if (e.type === Blockly.Events.CLICK || (e.type === Blockly.Events.BLOCK_DRAG && (e as Blockly.Events.BlockDrag).isStart === false)) {
        ws.getToolbox()?.clearSelection();
      }
      if (!e.isUiEvent) changeRef.current(e);
    };
    ws.addChangeListener(listener);
    wsRef.current = ws;
    onReady(ws);
    const ro = new ResizeObserver(() => Blockly.svgResize(ws));
    ro.observe(host.current);
    return () => {
      ro.disconnect();
      ws.dispose();
      wsRef.current = null;
    };
    // mount once per key; parent remounts on project/mode change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!readOnly) wsRef.current?.updateToolbox(toolbox as Blockly.utils.toolbox.ToolboxDefinition);
  }, [toolbox, readOnly]);

  const togglePalette = () => {
    const tb = wsRef.current?.getToolbox();
    if (!tb) return;
    tb.clearSelection();
    tb.setVisible(!palette);
    setPalette(!palette);
    setTimeout(() => wsRef.current && Blockly.svgResize(wsRef.current), 0);
  };

  return (
    <>
      <div ref={host} className="absolute inset-0" data-testid="blockly-workspace" />
      {!readOnly && (
        <button
          type="button"
          onClick={togglePalette}
          className="absolute right-3 top-3 z-20 inline-flex items-center gap-1 rounded-full border-2 border-slate-200 bg-white/95 px-3 py-1.5 text-xs font-bold text-slate-700 shadow-sm transition-colors duration-150 hover:bg-indigo-50"
          data-testid="coding-palette-toggle"
        >
          {palette ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />} {palette ? "Hide blocks" : "Show blocks"}
        </button>
      )}
      {locked && (
        <div className="absolute inset-0 z-30 cursor-not-allowed bg-slate-900/5" data-testid="coding-locked-overlay" title="Hanya bisa memantau" />
      )}
    </>
  );
}
