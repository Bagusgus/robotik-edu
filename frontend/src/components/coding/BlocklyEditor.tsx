import { useEffect, useRef } from "react";
import * as Blockly from "blockly/core";

export default function BlocklyEditor({
  toolbox,
  initialState,
  onReady,
  onChange,
}: {
  toolbox: object;
  initialState: object | null;
  onReady: (ws: Blockly.WorkspaceSvg) => void;
  onChange: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const wsRef = useRef<Blockly.WorkspaceSvg | null>(null);
  const changeRef = useRef(onChange);
  changeRef.current = onChange;

  useEffect(() => {
    if (!host.current) return;
    const ws = Blockly.inject(host.current, {
      toolbox: toolbox as Blockly.utils.toolbox.ToolboxDefinition,
      renderer: "zelos",
      trashcan: true,
      zoom: { controls: true, wheel: true, startScale: 0.8 },
      grid: { spacing: 24, length: 2, colour: "#dbe2f0", snap: true },
      move: { scrollbars: true, drag: true, wheel: false },
    });
    if (initialState) {
      try {
        Blockly.serialization.workspaces.load(initialState, ws);
      } catch {
        /* corrupt project → start empty */
      }
    }
    const listener = (e: Blockly.Events.Abstract) => {
      if (!e.isUiEvent) changeRef.current();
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
    wsRef.current?.updateToolbox(toolbox as Blockly.utils.toolbox.ToolboxDefinition);
  }, [toolbox]);

  return <div ref={host} className="absolute inset-0" data-testid="blockly-workspace" />;
}
