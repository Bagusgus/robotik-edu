import { useEffect, useRef } from "react";
import * as Blockly from "blockly/core";

export default function BlocklyEditor({
  toolbox,
  initialState,
  onReady,
  onChange,
  readOnly = false,
}: {
  toolbox: object;
  initialState: object | null;
  onReady: (ws: Blockly.WorkspaceSvg) => void;
  onChange: (e: Blockly.Events.Abstract) => void;
  readOnly?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const wsRef = useRef<Blockly.WorkspaceSvg | null>(null);
  const changeRef = useRef(onChange);
  changeRef.current = onChange;

  useEffect(() => {
    if (!host.current) return;
    const ws = Blockly.inject(host.current, {
      toolbox: readOnly ? undefined : (toolbox as Blockly.utils.toolbox.ToolboxDefinition),
      readOnly,
      renderer: "zelos",
      trashcan: true,
      zoom: { controls: true, wheel: true, startScale: 0.8 },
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

  return <div ref={host} className="absolute inset-0" data-testid="blockly-workspace" />;
}
