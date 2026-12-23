// Animation mode blocks (sprites, backdrops, sounds, events, sensing) + JavaScript generator.
import * as Blockly from "blockly/core";
import { javascriptGenerator, Order } from "blockly/javascript";
import { COLORS, GREEN_FLAG, controlBlocks, def, hat, num, operatorsCat, stmt, txt, variablesCat } from "./blocks";
import { BACKDROPS, COLOR_OPTS, SOUNDS, animRef } from "./animation";

type Opt = [string, string];
const KEYS: Opt[] = [["space", "space"], ["up arrow", "up"], ["down arrow", "down"], ["left arrow", "left"], ["right arrow", "right"], ["enter", "enter"], ["shift", "shift"], ["any", "any"],
  ...("abcdefghijklmnopqrstuvwxyz0123456789".split("").map((k): Opt => [k, k]))];
const backdropOpts = (): Opt[] => {
  const list = animRef.current.get().backdrops;
  return (list.length ? list : ["park"]).map((id): Opt => [BACKDROPS.find((b) => b.id === id)?.name ?? id, id]);
};
const touchOpts = (): Opt[] => [["mouse-pointer", "_mouse_"], ["edge", "_edge_"], ...animRef.current.get().sprites.map((s): Opt => [s.name, s.name])];
const reporter = (b: Blockly.Block, c: string, check = "Number") => {
  b.setOutput(true, check);
  b.setColour(c);
};

// events
def("event_whenflag", function () {
  this.appendDummyInput().appendField("when").appendField(new Blockly.FieldImage(GREEN_FLAG, 22, 22, "green flag")).appendField("clicked");
  hat(this, COLORS.events);
});
def("event_whenkey", function () {
  this.appendDummyInput().appendField("when").appendField(new Blockly.FieldDropdown(KEYS), "KEY").appendField("key pressed");
  hat(this, COLORS.events);
});
def("event_whenclicked", function () {
  this.appendDummyInput().appendField("when this sprite clicked");
  hat(this, COLORS.events);
});
def("event_whenbackdrop", function () {
  this.appendDummyInput().appendField("when backdrop switches to").appendField(new Blockly.FieldDropdown(backdropOpts), "BD");
  hat(this, COLORS.events);
});
def("event_whenreceive", function () {
  this.appendDummyInput().appendField("when I receive").appendField(new Blockly.FieldTextInput("message1"), "MSG");
  hat(this, COLORS.events);
});
def("event_broadcast", function () {
  this.appendDummyInput().appendField("broadcast").appendField(new Blockly.FieldTextInput("message1"), "MSG");
  stmt(this, COLORS.events);
});
def("event_broadcastwait", function () {
  this.appendDummyInput().appendField("broadcast").appendField(new Blockly.FieldTextInput("message1"), "MSG").appendField("and wait");
  stmt(this, COLORS.events);
});
// control
def("ctrl_wait_until", function () {
  this.appendValueInput("COND").setCheck("Boolean").appendField("wait until");
  stmt(this, COLORS.control);
});
def("ctrl_stop", function () {
  this.appendDummyInput().appendField("stop all");
  this.setPreviousStatement(true);
  this.setColour(COLORS.control);
});
// motion
const m = (type: string, build: (b: Blockly.Block) => void, out = false) =>
  def(type, function () {
    build(this);
    if (out) reporter(this, COLORS.motion);
    else stmt(this, COLORS.motion);
  });
m("motion_move", (b) => { b.appendValueInput("STEPS").setCheck("Number").appendField("move"); b.appendDummyInput().appendField("steps"); });
m("motion_turn", (b) => {
  b.appendValueInput("DEG").setCheck("Number").appendField("turn").appendField(new Blockly.FieldDropdown([["↻", "1"], ["↺", "-1"]]), "DIR");
  b.appendDummyInput().appendField("degrees");
});
m("motion_goto", (b) => { b.appendValueInput("X").setCheck("Number").appendField("go to x:"); b.appendValueInput("Y").setCheck("Number").appendField("y:"); });
m("motion_glide", (b) => {
  b.appendValueInput("SECS").setCheck("Number").appendField("glide");
  b.appendValueInput("X").setCheck("Number").appendField("secs to x:");
  b.appendValueInput("Y").setCheck("Number").appendField("y:");
});
m("motion_changex", (b) => { b.appendValueInput("D").setCheck("Number").appendField("change x by"); });
m("motion_changey", (b) => { b.appendValueInput("D").setCheck("Number").appendField("change y by"); });
m("motion_point", (b) => { b.appendValueInput("D").setCheck("Number").appendField("point in direction"); });
m("motion_x", (b) => { b.appendDummyInput().appendField("x position"); }, true);
m("motion_y", (b) => { b.appendDummyInput().appendField("y position"); }, true);
m("motion_dir", (b) => { b.appendDummyInput().appendField("direction"); }, true);
// looks
const lk = (type: string, build: (b: Blockly.Block) => void) => def(type, function () { build(this); stmt(this, COLORS.looks); });
lk("looks_sayfor", (b) => { b.appendValueInput("TEXT").appendField("say"); b.appendValueInput("SECS").setCheck("Number").appendField("for"); b.appendDummyInput().appendField("seconds"); });
lk("looks_say", (b) => { b.appendValueInput("TEXT").appendField("say"); });
lk("looks_thinkfor", (b) => { b.appendValueInput("TEXT").appendField("think"); b.appendValueInput("SECS").setCheck("Number").appendField("for"); b.appendDummyInput().appendField("seconds"); });
lk("looks_switchbackdrop", (b) => { b.appendDummyInput().appendField("switch backdrop to").appendField(new Blockly.FieldDropdown(backdropOpts), "BD"); });
lk("looks_nextbackdrop", (b) => { b.appendDummyInput().appendField("next backdrop"); });
lk("looks_show", (b) => { b.appendDummyInput().appendField("show"); });
lk("looks_hide", (b) => { b.appendDummyInput().appendField("hide"); });
lk("looks_setsize", (b) => { b.appendValueInput("V").setCheck("Number").appendField("set size to"); b.appendDummyInput().appendField("%"); });
lk("looks_changesize", (b) => { b.appendValueInput("V").setCheck("Number").appendField("change size by"); });
// sound
def("sound_play", function () {
  this.appendDummyInput().appendField("start sound").appendField(new Blockly.FieldDropdown(SOUNDS), "SOUND");
  stmt(this, COLORS.sound);
});
def("sound_playwait", function () {
  this.appendDummyInput().appendField("play sound").appendField(new Blockly.FieldDropdown(SOUNDS), "SOUND").appendField("until done");
  stmt(this, COLORS.sound);
});
// sensing
def("sensing_touching", function () {
  this.appendDummyInput().appendField("touching").appendField(new Blockly.FieldDropdown(touchOpts), "WHAT").appendField("?");
  reporter(this, COLORS.sensing, "Boolean");
});
def("sensing_touchingcolor", function () {
  this.appendDummyInput().appendField("touching color").appendField(new Blockly.FieldDropdown(COLOR_OPTS), "C").appendField("?");
  reporter(this, COLORS.sensing, "Boolean");
});
def("sensing_keypressed", function () {
  this.appendDummyInput().appendField("key").appendField(new Blockly.FieldDropdown(KEYS), "KEY").appendField("pressed?");
  reporter(this, COLORS.sensing, "Boolean");
});
def("sensing_mousedown", function () {
  this.appendDummyInput().appendField("mouse down?");
  reporter(this, COLORS.sensing, "Boolean");
});
def("sensing_mousex", function () {
  this.appendDummyInput().appendField("mouse x");
  reporter(this, COLORS.sensing);
});
def("sensing_mousey", function () {
  this.appendDummyInput().appendField("mouse y");
  reporter(this, COLORS.sensing);
});

const spriteOnly = (stage: boolean) => (stage ? [] : null);

export function animToolbox(isStage: boolean) {
  const motion = { kind: "category", name: "Motion", colour: COLORS.motion, contents: [
    { kind: "block", type: "motion_move", inputs: { STEPS: num(10) } },
    { kind: "block", type: "motion_turn", inputs: { DEG: num(15) } },
    { kind: "block", type: "motion_goto", inputs: { X: num(0), Y: num(0) } },
    { kind: "block", type: "motion_glide", inputs: { SECS: num(1), X: num(0), Y: num(0) } },
    { kind: "block", type: "motion_changex", inputs: { D: num(10) } },
    { kind: "block", type: "motion_changey", inputs: { D: num(10) } },
    { kind: "block", type: "motion_point", inputs: { D: num(90) } },
    { kind: "block", type: "motion_x" }, { kind: "block", type: "motion_y" }, { kind: "block", type: "motion_dir" },
  ] };
  const looksSprite = [
    { kind: "block", type: "looks_sayfor", inputs: { TEXT: txt("Hello!"), SECS: num(2) } },
    { kind: "block", type: "looks_say", inputs: { TEXT: txt("Hello!") } },
    { kind: "block", type: "looks_thinkfor", inputs: { TEXT: txt("Hmm..."), SECS: num(2) } },
    { kind: "block", type: "looks_show" }, { kind: "block", type: "looks_hide" },
    { kind: "block", type: "looks_setsize", inputs: { V: num(100) } },
    { kind: "block", type: "looks_changesize", inputs: { V: num(10) } },
  ];
  return {
    kind: "categoryToolbox",
    contents: [
      ...(spriteOnly(isStage) ?? [motion]),
      { kind: "category", name: "Looks", colour: COLORS.looks, contents: [
        ...(isStage ? [] : looksSprite),
        { kind: "block", type: "looks_switchbackdrop" }, { kind: "block", type: "looks_nextbackdrop" },
      ] },
      { kind: "category", name: "Sound", colour: COLORS.sound, contents: [{ kind: "block", type: "sound_play" }, { kind: "block", type: "sound_playwait" }] },
      { kind: "category", name: "Events", colour: COLORS.events, contents: [
        { kind: "block", type: "event_whenflag" },
        { kind: "block", type: "event_whenkey" },
        ...(isStage ? [] : [{ kind: "block", type: "event_whenclicked" }]),
        { kind: "block", type: "event_whenbackdrop" },
        { kind: "block", type: "event_whenreceive" },
        { kind: "block", type: "event_broadcast" },
        { kind: "block", type: "event_broadcastwait" },
      ] },
      { kind: "category", name: "Control", colour: COLORS.control, contents: [...controlBlocks, { kind: "block", type: "ctrl_wait_until" }, { kind: "block", type: "ctrl_stop" }] },
      { kind: "category", name: "Sensing", colour: COLORS.sensing, contents: [
        ...(isStage ? [] : [{ kind: "block", type: "sensing_touching" }, { kind: "block", type: "sensing_touchingcolor" }]),
        { kind: "block", type: "sensing_keypressed" }, { kind: "block", type: "sensing_mousedown" },
        { kind: "block", type: "sensing_mousex" }, { kind: "block", type: "sensing_mousey" },
      ] },
      operatorsCat,
      variablesCat,
    ],
  };
}

// ---------- JS generator ----------
const js = javascriptGenerator;
js.INFINITE_LOOP_TRAP = "await __tick();\n";
const v = (b: Blockly.Block, n: string, d = "0") => js.valueToCode(b, n, Order.NONE) || d;
const q = (s: string) => JSON.stringify(s);
const hatBody = (b: Blockly.Block) => {
  const next = b.getNextBlock();
  return next ? (js.blockToCode(next) as string) : "";
};
js.forBlock["event_whenflag"] = (b) => `on("flag", async () => {\n${hatBody(b)}});\n`;
js.forBlock["event_whenkey"] = (b) => `on(${q("key:" + b.getFieldValue("KEY"))}, async () => {\n${hatBody(b)}});\n`;
js.forBlock["event_whenclicked"] = (b) => `on("click", async () => {\n${hatBody(b)}});\n`;
js.forBlock["event_whenbackdrop"] = (b) => `on(${q("backdrop:" + b.getFieldValue("BD"))}, async () => {\n${hatBody(b)}});\n`;
js.forBlock["event_whenreceive"] = (b) => `on(${q("msg:" + b.getFieldValue("MSG"))}, async () => {\n${hatBody(b)}});\n`;
js.forBlock["event_broadcast"] = (b) => `broadcast(${q(b.getFieldValue("MSG"))});\n`;
js.forBlock["event_broadcastwait"] = (b) => `await broadcastWait(${q(b.getFieldValue("MSG"))});\n`;
js.forBlock["ctrl_wait"] = (b) => `await wait(${v(b, "SECS")});\n`;
js.forBlock["ctrl_forever"] = (b) => `while (true) {\nawait __tick();\n${js.statementToCode(b, "DO")}}\n`;
js.forBlock["ctrl_for"] = (b) => {
  const name = js.getVariableName(b.getFieldValue("VAR"));
  const by = v(b, "BY", "1");
  return `for (${name} = ${v(b, "FROM")}; (${by}) >= 0 ? ${name} <= ${v(b, "TO")} : ${name} >= ${v(b, "TO")}; ${name} += ${by}) {\nawait __tick();\n${js.statementToCode(b, "DO")}}\n`;
};
js.forBlock["ctrl_wait_until"] = (b) => `await waitUntil(async () => (${v(b, "COND", "false")}));\n`;
js.forBlock["ctrl_stop"] = () => "stopAll();\n";
js.forBlock["motion_move"] = (b) => `await move(${v(b, "STEPS")});\n`;
js.forBlock["motion_turn"] = (b) => `await turn(${b.getFieldValue("DIR")} * (${v(b, "DEG")}));\n`;
js.forBlock["motion_goto"] = (b) => `goTo(${v(b, "X")}, ${v(b, "Y")});\nawait __tick();\n`;
js.forBlock["motion_glide"] = (b) => `await glide(${v(b, "SECS")}, ${v(b, "X")}, ${v(b, "Y")});\n`;
js.forBlock["motion_changex"] = (b) => `changeX(${v(b, "D")});\nawait __tick();\n`;
js.forBlock["motion_changey"] = (b) => `changeY(${v(b, "D")});\nawait __tick();\n`;
js.forBlock["motion_point"] = (b) => `pointDir(${v(b, "D")});\n`;
js.forBlock["motion_x"] = () => ["spriteX()", Order.FUNCTION_CALL];
js.forBlock["motion_y"] = () => ["spriteY()", Order.FUNCTION_CALL];
js.forBlock["motion_dir"] = () => ["direction()", Order.FUNCTION_CALL];
js.forBlock["looks_sayfor"] = (b) => `await say(${v(b, "TEXT", "''")}, ${v(b, "SECS")});\n`;
js.forBlock["looks_say"] = (b) => `await say(${v(b, "TEXT", "''")});\n`;
js.forBlock["looks_thinkfor"] = (b) => `await think(${v(b, "TEXT", "''")}, ${v(b, "SECS")});\n`;
js.forBlock["looks_switchbackdrop"] = (b) => `switchBackdrop(${q(b.getFieldValue("BD"))});\n`;
js.forBlock["looks_nextbackdrop"] = () => "nextBackdrop();\n";
js.forBlock["looks_show"] = () => "show();\n";
js.forBlock["looks_hide"] = () => "hide();\n";
js.forBlock["looks_setsize"] = (b) => `setSize(${v(b, "V")});\n`;
js.forBlock["looks_changesize"] = (b) => `changeSize(${v(b, "V")});\nawait __tick();\n`;
js.forBlock["sound_play"] = (b) => `play(${q(b.getFieldValue("SOUND"))});\n`;
js.forBlock["sound_playwait"] = (b) => `await playWait(${q(b.getFieldValue("SOUND"))});\n`;
js.forBlock["sensing_touching"] = (b) => [`touching(${q(b.getFieldValue("WHAT"))})`, Order.FUNCTION_CALL];
js.forBlock["sensing_touchingcolor"] = (b) => [`touchingColor(${q(b.getFieldValue("C"))})`, Order.FUNCTION_CALL];
js.forBlock["sensing_keypressed"] = (b) => [`keyPressed(${q(b.getFieldValue("KEY"))})`, Order.FUNCTION_CALL];
js.forBlock["sensing_mousedown"] = () => ["mouseDown()", Order.FUNCTION_CALL];
js.forBlock["sensing_mousex"] = () => ["mouseX()", Order.FUNCTION_CALL];
js.forBlock["sensing_mousey"] = () => ["mouseY()", Order.FUNCTION_CALL];

const HATS = new Set(["event_whenflag", "event_whenkey", "event_whenclicked", "event_whenbackdrop", "event_whenreceive"]);

export function toAnimJs(ws: Blockly.Workspace): string {
  js.init(ws);
  const code = ws.getTopBlocks(true).filter((b) => HATS.has(b.type)).map((h) => js.blockToCode(h, true) as string).join("\n");
  return js.finish(code);
}

/** Generate code for a saved (not currently open) target. */
export function jsonToAnimJs(state: object | null): string {
  if (!state) return "";
  const ws = new Blockly.Workspace();
  try {
    Blockly.serialization.workspaces.load(state, ws);
    return toAnimJs(ws);
  } catch {
    return "";
  } finally {
    ws.dispose();
  }
}
