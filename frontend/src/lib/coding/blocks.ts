// Shared Blockly setup (English, round PictoBlox-style palettes) + Robot mode blocks and the Arduino C++ generator.
import * as Blockly from "blockly/core";
import "blockly/blocks";
import * as En from "blockly/msg/en";
import { getBoard } from "./boards";

Blockly.setLocale(En as unknown as Record<string, string>);

export const COLORS = {
  events: "#FFBF00",
  control: "#FFAB19",
  arduino: "#0FBD8C",
  sensors: "#2E8BC0",
  actuators: "#E8553E",
  motion: "#4C97FF",
  looks: "#9966FF",
  sound: "#CF63CF",
  sensing: "#5CB1D6",
  operators: "#59C059",
  variables: "#FF8C1A",
  serial: "#5CB1D6",
};

// ---------- round category bubbles (like PictoBlox) ----------
class RoundCategory extends Blockly.ToolboxCategory {
  override createIconDom_() {
    const dot = document.createElement("span");
    dot.className = "rb-cat-dot";
    dot.style.background = this.colour_;
    return dot;
  }
  override addColourBorder_() {
    /* bubbles replace the coloured border */
  }
}
Blockly.registry.register(Blockly.registry.Type.TOOLBOX_ITEM, Blockly.ToolboxCategory.registrationName, RoundCategory, true);

export const GREEN_FLAG =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M5 2v20" stroke="#1F7A1F" stroke-width="2.2" stroke-linecap="round"/><path d="M6 3c4-2 7 2 12 0v10c-5 2-8-2-12 0z" fill="#22C55E" stroke="#15803D" stroke-width="1.2"/></svg>',
  );

type Opt = [string, string];
const digitalOpts = (): Opt[] => getBoard().digitalPins.map((p) => [String(p), String(p)]);
const pwmOpts = (): Opt[] => getBoard().pwmPins.map((p) => [`${p} ~`, String(p)]);
const analogOpts = (): Opt[] => Array.from({ length: getBoard().analogChannels }, (_, i): Opt => [`A${i}`, String(i)]);
export const KEY_OPTS: Opt[] = [["space", "space"], ["up arrow", "up"], ["down arrow", "down"], ["left arrow", "left"], ["right arrow", "right"], ["enter", "enter"], ["shift", "shift"]];
export const KEY_CHAR: Record<string, string> = { space: "S", up: "U", down: "D", left: "L", right: "R", enter: "E", shift: "H" };

type BlockInit = (this: Blockly.Block) => void;
export const def = (type: string, init: BlockInit) => {
  Blockly.Blocks[type] = { init };
};
export const stmt = (b: Blockly.Block, colour: string) => {
  b.setInputsInline(true);
  b.setPreviousStatement(true);
  b.setNextStatement(true);
  b.setColour(colour);
};
export const hat = (b: Blockly.Block, colour: string) => {
  b.setNextStatement(true);
  b.setColour(colour);
  // zelos renders a "hat" when there is no previous connection
};
const reporter = (b: Blockly.Block, colour: string, check: string = "Number") => {
  b.setOutput(true, check);
  b.setColour(colour);
};

// ---------- shared control ----------
def("ctrl_wait", function () {
  this.appendValueInput("SECS").setCheck("Number").appendField("wait");
  this.appendDummyInput().appendField("seconds");
  stmt(this, COLORS.control);
});
def("ctrl_forever", function () {
  this.appendDummyInput().appendField("forever");
  this.appendStatementInput("DO");
  this.setPreviousStatement(true);
  this.setColour(COLORS.control);
});
def("ctrl_for", function () {
  this.appendDummyInput().appendField("count").appendField(new Blockly.FieldVariable("i"), "VAR").appendField("from");
  this.appendValueInput("FROM").setCheck("Number");
  this.appendValueInput("TO").setCheck("Number").appendField("to");
  this.appendValueInput("BY").setCheck("Number").appendField("in steps of");
  this.appendStatementInput("DO");
  stmt(this, COLORS.control);
});

// ---------- robot ----------
def("event_arduino_start", function () {
  this.appendDummyInput().appendField("when Arduino starts up");
  hat(this, COLORS.events);
});
def("event_robot_key", function () {
  this.appendDummyInput().appendField("when").appendField(new Blockly.FieldDropdown(KEY_OPTS), "KEY").appendField("key pressed");
  this.appendStatementInput("DO");
  this.setColour(COLORS.events);
  this.setTooltip("Runs on the Arduino when this key is pressed on the computer keyboard (Serial Monitor must be connected)");
});
def("robot_key_pressed", function () {
  this.appendDummyInput().appendField("key").appendField(new Blockly.FieldDropdown(KEY_OPTS), "KEY").appendField("pressed?");
  reporter(this, COLORS.sensing, "Boolean");
});
def("io_digital_write", function () {
  this.appendDummyInput().appendField("set digital pin").appendField(new Blockly.FieldDropdown(digitalOpts), "PIN")
    .appendField("to").appendField(new Blockly.FieldDropdown([["HIGH", "1"], ["LOW", "0"]]), "VAL");
  stmt(this, COLORS.arduino);
});
def("io_pwm_write", function () {
  this.appendValueInput("VAL").setCheck("Number").appendField("set PWM pin").appendField(new Blockly.FieldDropdown(pwmOpts), "PIN").appendField("to");
  this.appendDummyInput().appendField("(0-255)");
  stmt(this, COLORS.arduino);
});
def("io_digital_read", function () {
  this.appendDummyInput().appendField("read digital pin").appendField(new Blockly.FieldDropdown(digitalOpts), "PIN");
  reporter(this, COLORS.arduino);
});
def("io_analog_read", function () {
  this.appendDummyInput().appendField("read analog pin").appendField(new Blockly.FieldDropdown(analogOpts), "PIN");
  reporter(this, COLORS.arduino);
});
def("io_tone", function () {
  this.appendValueInput("FREQ").setCheck("Number").appendField("play tone on pin").appendField(new Blockly.FieldDropdown(digitalOpts), "PIN").appendField("frequency");
  this.appendValueInput("MS").setCheck("Number").appendField("Hz for");
  this.appendDummyInput().appendField("ms");
  stmt(this, COLORS.arduino);
});
def("io_millis", function () {
  this.appendDummyInput().appendField("milliseconds since start");
  reporter(this, COLORS.arduino);
});
def("sensor_ultrasonic", function () {
  this.appendDummyInput().appendField("ultrasonic distance (cm) trig").appendField(new Blockly.FieldDropdown(digitalOpts), "TRIG")
    .appendField("echo").appendField(new Blockly.FieldDropdown(digitalOpts), "ECHO");
  reporter(this, COLORS.sensors);
});
def("sensor_line", function () {
  this.appendDummyInput().appendField("line sensor (photo/IR) on pin").appendField(new Blockly.FieldDropdown(digitalOpts), "PIN").appendField("sees black line?");
  reporter(this, COLORS.sensors, "Boolean");
});
def("sensor_line_raw", function () {
  this.appendDummyInput().appendField("line sensor analog value on").appendField(new Blockly.FieldDropdown(analogOpts), "PIN");
  reporter(this, COLORS.sensors);
});
def("sensor_temp", function () {
  this.appendDummyInput().appendField("temperature °C (LM35) on").appendField(new Blockly.FieldDropdown(analogOpts), "PIN");
  reporter(this, COLORS.sensors);
});
def("sensor_light", function () {
  this.appendDummyInput().appendField("light level % (LDR) on").appendField(new Blockly.FieldDropdown(analogOpts), "PIN");
  reporter(this, COLORS.sensors);
});
def("act_dc_motor", function () {
  this.appendDummyInput().appendField("DC motor EN").appendField(new Blockly.FieldDropdown(pwmOpts), "EN")
    .appendField("IN1").appendField(new Blockly.FieldDropdown(digitalOpts), "IN1")
    .appendField("IN2").appendField(new Blockly.FieldDropdown(digitalOpts), "IN2")
    .appendField("turn").appendField(new Blockly.FieldDropdown([["CW ↻", "CW"], ["CCW ↺", "CCW"]]), "DIR");
  this.appendValueInput("SPEED").setCheck("Number").appendField("speed PWM");
  stmt(this, COLORS.actuators);
});
def("act_dc_stop", function () {
  this.appendDummyInput().appendField("stop DC motor IN1").appendField(new Blockly.FieldDropdown(digitalOpts), "IN1")
    .appendField("IN2").appendField(new Blockly.FieldDropdown(digitalOpts), "IN2");
  stmt(this, COLORS.actuators);
});
def("act_servo", function () {
  this.appendValueInput("ANGLE").setCheck("Number").appendField("set servo on pin").appendField(new Blockly.FieldDropdown(digitalOpts), "PIN").appendField("to angle");
  this.appendDummyInput().appendField("°");
  stmt(this, COLORS.actuators);
});
def("act_led", function () {
  this.appendValueInput("PCT").setCheck("Number").appendField("set LED on pin").appendField(new Blockly.FieldDropdown(pwmOpts), "PIN").appendField("brightness");
  this.appendDummyInput().appendField("%");
  stmt(this, COLORS.actuators);
});
def("serial_print", function () {
  this.appendValueInput("VAL").appendField("serial print");
  stmt(this, COLORS.serial);
});

// ---------- toolboxes ----------
export const num = (n: number) => ({ shadow: { type: "math_number", fields: { NUM: n } } });
export const txt = (t: string) => ({ shadow: { type: "text", fields: { TEXT: t } } });

export const controlBlocks = [
  { kind: "block", type: "ctrl_wait", inputs: { SECS: num(1) } },
  { kind: "block", type: "controls_repeat_ext", inputs: { TIMES: num(10) } },
  { kind: "block", type: "ctrl_forever" },
  { kind: "block", type: "ctrl_for", inputs: { FROM: num(1), TO: num(4), BY: num(1) } },
  { kind: "block", type: "controls_if" },
  { kind: "block", type: "controls_if", extraState: { hasElse: true } },
  { kind: "block", type: "controls_whileUntil" },
];
export const operatorsCat = {
  kind: "category", name: "Operators", colour: COLORS.operators,
  contents: [
    { kind: "block", type: "math_number" },
    { kind: "block", type: "math_arithmetic", inputs: { A: num(1), B: num(1) } },
    { kind: "block", type: "math_random_int", inputs: { FROM: num(1), TO: num(10) } },
    { kind: "block", type: "math_modulo", inputs: { DIVIDEND: num(10), DIVISOR: num(3) } },
    { kind: "block", type: "logic_compare", inputs: { A: num(0), B: num(50) } },
    { kind: "block", type: "logic_operation" },
    { kind: "block", type: "logic_negate" },
    { kind: "block", type: "logic_boolean" },
    { kind: "block", type: "text" },
  ],
};
export const variablesCat = { kind: "category", name: "Variables", colour: COLORS.variables, custom: "VARIABLE" };

export const TOOLBOX_ROBOT = {
  kind: "categoryToolbox",
  contents: [
    { kind: "category", name: "Events", colour: COLORS.events, contents: [{ kind: "block", type: "event_arduino_start" }, { kind: "block", type: "event_robot_key" }] },
    { kind: "category", name: "Control", colour: COLORS.control, contents: controlBlocks },
    {
      kind: "category", name: "Arduino", colour: COLORS.arduino,
      contents: [
        { kind: "block", type: "io_digital_write" },
        { kind: "block", type: "io_pwm_write", inputs: { VAL: num(128) } },
        { kind: "block", type: "io_digital_read" },
        { kind: "block", type: "io_analog_read" },
        { kind: "block", type: "io_tone", inputs: { FREQ: num(440), MS: num(500) } },
        { kind: "block", type: "io_millis" },
      ],
    },
    {
      kind: "category", name: "Sensors", colour: COLORS.sensors,
      contents: [
        { kind: "block", type: "sensor_ultrasonic" },
        { kind: "block", type: "sensor_line" },
        { kind: "block", type: "sensor_line_raw" },
        { kind: "block", type: "sensor_temp" },
        { kind: "block", type: "sensor_light" },
        { kind: "block", type: "robot_key_pressed" },
      ],
    },
    {
      kind: "category", name: "Actuators", colour: COLORS.actuators,
      contents: [
        { kind: "block", type: "act_dc_motor", inputs: { SPEED: num(200) } },
        { kind: "block", type: "act_dc_stop" },
        { kind: "block", type: "act_servo", inputs: { ANGLE: num(90) } },
        { kind: "block", type: "act_led", inputs: { PCT: num(50) } },
      ],
    },
    { kind: "category", name: "Serial", colour: COLORS.serial, contents: [{ kind: "block", type: "serial_print", inputs: { VAL: txt("Hello") } }] },
    operatorsCat,
    variablesCat,
  ],
};

function chain(list: object[]): object {
  const [first, ...rest] = list;
  return rest.length ? { ...first, next: { block: chain(rest) } } : first;
}

export const STARTER_ROBOT = {
  blocks: {
    languageVersion: 0,
    blocks: [
      {
        type: "event_arduino_start", x: 40, y: 40,
        next: {
          block: {
            type: "ctrl_forever",
            inputs: {
              DO: {
                block: chain([
                  { type: "io_digital_write", fields: { PIN: "13", VAL: "1" } },
                  { type: "ctrl_wait", inputs: { SECS: num(1) } },
                  { type: "io_digital_write", fields: { PIN: "13", VAL: "0" } },
                  { type: "ctrl_wait", inputs: { SECS: num(1) } },
                ]),
              },
            },
          },
        },
      },
    ],
  },
};

// ---------- Arduino (C++) generator ----------
const O = { ATOMIC: 0, UNARY: 2, MULT: 5, ADD: 6, REL: 8, EQ: 9, AND: 13, OR: 14, NONE: 99 };

class ArduinoGenerator extends Blockly.CodeGenerator {
  includes = new Set<string>();
  globals = new Map<string, string>();
  setups = new Map<string, string>();
  usesKeys = false;

  constructor() {
    super("Arduino");
    this.addReservedWords("setup,loop,int,float,double,long,void,if,else,while,for,return,true,false,HIGH,LOW,Serial,delay,__key");
  }

  init(ws: Blockly.Workspace) {
    super.init(ws);
    this.includes = new Set();
    this.globals = new Map();
    this.setups = new Map();
    this.usesKeys = false;
    if (!this.nameDB_) this.nameDB_ = new Blockly.Names(this.RESERVED_WORDS_);
    else this.nameDB_.reset();
    this.nameDB_.setVariableMap(ws.getVariableMap());
    this.nameDB_.populateVariables(ws);
    for (const v of ws.getVariableMap().getAllVariables()) {
      this.globals.set("var_" + v.getId(), `double ${this.getVariableName(v.getId())} = 0;`);
    }
    this.isInitialized = true;
  }

  scrub_(block: Blockly.Block, code: string, thisOnly?: boolean): string {
    const next = block.nextConnection?.targetBlock();
    return code + (next && !thisOnly ? (this.blockToCode(next) as string) : "");
  }

  quote_(s: string) {
    return '"' + s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n") + '"';
  }
}

export const arduino = new ArduinoGenerator();
const ar = arduino;
const arVal = (b: Blockly.Block, n: string, order = O.NONE, d = "0") => ar.valueToCode(b, n, order) || d;
const indent = (s: string) => s.replace(/^(?=.)/gm, "  ");
const servo = (pin: string) => {
  ar.includes.add("#include <Servo.h>");
  ar.globals.set("servo_" + pin, `Servo servo_${pin};`);
  ar.setups.set("servo_" + pin, `servo_${pin}.attach(${pin});`);
  return `servo_${pin}`;
};
const serialBegin = () => ar.setups.set("serial", "Serial.begin(9600);");
const out = (p: string) => ar.setups.set("pin_out_" + p, `pinMode(${p}, OUTPUT);`);
const useKeys = () => {
  ar.usesKeys = true;
  serialBegin();
  ar.globals.set("key", "char __key = 0;");
};

ar.forBlock["event_arduino_start"] = () => "";
ar.forBlock["event_robot_key"] = () => "";
ar.forBlock["ctrl_wait"] = (b) => {
  const s = arVal(b, "SECS");
  const n = Number(s);
  return Number.isFinite(n) ? `delay(${Math.round(n * 1000)});\n` : `delay((unsigned long)((${s}) * 1000));\n`;
};
ar.forBlock["ctrl_forever"] = (b) => `while (true) {\n${ar.statementToCode(b, "DO")}}\n`;
ar.forBlock["ctrl_for"] = (b) => {
  const v = ar.getVariableName(b.getFieldValue("VAR"));
  const by = arVal(b, "BY", O.NONE, "1");
  return `for (${v} = ${arVal(b, "FROM")}; (${by}) >= 0 ? ${v} <= ${arVal(b, "TO")} : ${v} >= ${arVal(b, "TO")}; ${v} += ${by}) {\n${ar.statementToCode(b, "DO")}}\n`;
};
ar.forBlock["controls_repeat_ext"] = (b) => {
  const i = ar.nameDB_!.getDistinctName("i", Blockly.Names.NameType.VARIABLE);
  return `for (int ${i} = 0; ${i} < (int)(${arVal(b, "TIMES")}); ${i}++) {\n${ar.statementToCode(b, "DO")}}\n`;
};
ar.forBlock["controls_whileUntil"] = (b) => {
  const until = b.getFieldValue("MODE") === "UNTIL";
  const cond = arVal(b, "BOOL", until ? O.UNARY : O.NONE, "false");
  return `while (${until ? "!" + cond : cond}) {\n${ar.statementToCode(b, "DO")}}\n`;
};
ar.forBlock["controls_if"] = (b) => {
  let n = 0;
  let code = "";
  while (b.getInput("IF" + n)) {
    code += `${n ? " else " : ""}if (${arVal(b, "IF" + n, O.NONE, "false")}) {\n${ar.statementToCode(b, "DO" + n)}}`;
    n++;
  }
  if (b.getInput("ELSE")) code += ` else {\n${ar.statementToCode(b, "ELSE")}}`;
  return code + "\n";
};
ar.forBlock["logic_compare"] = (b) => {
  const ops: Record<string, string> = { EQ: "==", NEQ: "!=", LT: "<", LTE: "<=", GT: ">", GTE: ">=" };
  const op = ops[b.getFieldValue("OP")];
  const order = op === "==" || op === "!=" ? O.EQ : O.REL;
  return [`${arVal(b, "A", order)} ${op} ${arVal(b, "B", order)}`, order];
};
ar.forBlock["logic_operation"] = (b) => {
  const and = b.getFieldValue("OP") === "AND";
  const order = and ? O.AND : O.OR;
  return [`${arVal(b, "A", order, "false")} ${and ? "&&" : "||"} ${arVal(b, "B", order, "false")}`, order];
};
ar.forBlock["logic_negate"] = (b) => [`!${arVal(b, "BOOL", O.UNARY, "true")}`, O.UNARY];
ar.forBlock["logic_boolean"] = (b) => [b.getFieldValue("BOOL") === "TRUE" ? "true" : "false", O.ATOMIC];
ar.forBlock["math_number"] = (b) => [String(Number(b.getFieldValue("NUM"))), O.ATOMIC];
ar.forBlock["math_arithmetic"] = (b) => {
  const op = b.getFieldValue("OP");
  if (op === "POWER") return [`pow(${arVal(b, "A")}, ${arVal(b, "B")})`, O.ATOMIC];
  const map: Record<string, [string, number]> = { ADD: ["+", O.ADD], MINUS: ["-", O.ADD], MULTIPLY: ["*", O.MULT], DIVIDE: ["/", O.MULT] };
  const [sym, order] = map[op];
  return [`${arVal(b, "A", order)} ${sym} ${arVal(b, "B", order)}`, order];
};
ar.forBlock["math_random_int"] = (b) => [`random((long)(${arVal(b, "FROM")}), (long)(${arVal(b, "TO")}) + 1)`, O.ATOMIC];
ar.forBlock["math_modulo"] = (b) => [`((long)(${arVal(b, "DIVIDEND")}) % (long)(${arVal(b, "DIVISOR")}))`, O.ATOMIC];
ar.forBlock["text"] = (b) => [ar.quote_(b.getFieldValue("TEXT")), O.ATOMIC];
ar.forBlock["variables_get"] = (b) => [ar.getVariableName(b.getFieldValue("VAR")), O.ATOMIC];
ar.forBlock["variables_set"] = (b) => `${ar.getVariableName(b.getFieldValue("VAR"))} = ${arVal(b, "VALUE")};\n`;
ar.forBlock["math_change"] = (b) => `${ar.getVariableName(b.getFieldValue("VAR"))} += ${arVal(b, "DELTA")};\n`;
ar.forBlock["io_digital_write"] = (b) => {
  const p = b.getFieldValue("PIN");
  out(p);
  return `digitalWrite(${p}, ${b.getFieldValue("VAL") === "1" ? "HIGH" : "LOW"});\n`;
};
ar.forBlock["io_pwm_write"] = (b) => {
  const p = b.getFieldValue("PIN");
  out(p);
  return `analogWrite(${p}, constrain((int)(${arVal(b, "VAL")}), 0, 255));\n`;
};
ar.forBlock["io_digital_read"] = (b) => {
  const p = b.getFieldValue("PIN");
  ar.setups.set("pin_in_" + p, `pinMode(${p}, INPUT);`);
  return [`digitalRead(${p})`, O.ATOMIC];
};
ar.forBlock["io_analog_read"] = (b) => [`analogRead(A${b.getFieldValue("PIN")})`, O.ATOMIC];
ar.forBlock["io_tone"] = (b) =>
  `tone(${b.getFieldValue("PIN")}, (unsigned int)(${arVal(b, "FREQ")}), (unsigned long)(${arVal(b, "MS")}));\ndelay((unsigned long)(${arVal(b, "MS")}));\n`;
ar.forBlock["io_millis"] = () => ["millis()", O.ATOMIC];
ar.forBlock["sensor_ultrasonic"] = (b) => {
  ar.globals.set(
    "fn_ultra",
    "double readUltrasonic(int trig, int echo) {\n  pinMode(trig, OUTPUT);\n  pinMode(echo, INPUT);\n  digitalWrite(trig, LOW);\n  delayMicroseconds(2);\n  digitalWrite(trig, HIGH);\n  delayMicroseconds(10);\n  digitalWrite(trig, LOW);\n  return pulseIn(echo, HIGH, 30000) * 0.0343 / 2.0;\n}",
  );
  return [`readUltrasonic(${b.getFieldValue("TRIG")}, ${b.getFieldValue("ECHO")})`, O.ATOMIC];
};
ar.forBlock["sensor_line"] = (b) => {
  const p = b.getFieldValue("PIN");
  ar.setups.set("pin_in_" + p, `pinMode(${p}, INPUT);`);
  return [`(digitalRead(${p}) == HIGH)`, O.ATOMIC];
};
ar.forBlock["sensor_line_raw"] = (b) => [`analogRead(A${b.getFieldValue("PIN")})`, O.ATOMIC];
ar.forBlock["sensor_temp"] = (b) => [`(analogRead(A${b.getFieldValue("PIN")}) * 500.0 / 1023.0)`, O.ATOMIC];
ar.forBlock["sensor_light"] = (b) => [`map(analogRead(A${b.getFieldValue("PIN")}), 0, 1023, 0, 100)`, O.ATOMIC];
ar.forBlock["act_dc_motor"] = (b) => {
  const [en, a, c] = [b.getFieldValue("EN"), b.getFieldValue("IN1"), b.getFieldValue("IN2")];
  [en, a, c].forEach(out);
  const cw = b.getFieldValue("DIR") === "CW";
  return `digitalWrite(${a}, ${cw ? "HIGH" : "LOW"});\ndigitalWrite(${c}, ${cw ? "LOW" : "HIGH"});\nanalogWrite(${en}, constrain((int)(${arVal(b, "SPEED")}), 0, 255));\n`;
};
ar.forBlock["act_dc_stop"] = (b) => {
  const [a, c] = [b.getFieldValue("IN1"), b.getFieldValue("IN2")];
  [a, c].forEach(out);
  return `digitalWrite(${a}, LOW);\ndigitalWrite(${c}, LOW);\n`;
};
ar.forBlock["act_servo"] = (b) => `${servo(b.getFieldValue("PIN"))}.write(constrain((int)(${arVal(b, "ANGLE")}), 0, 180));\n`;
ar.forBlock["act_led"] = (b) => {
  const p = b.getFieldValue("PIN");
  out(p);
  return `analogWrite(${p}, map(constrain((int)(${arVal(b, "PCT")}), 0, 100), 0, 100, 0, 255));\n`;
};
ar.forBlock["robot_key_pressed"] = (b) => {
  useKeys();
  return [`(__key == '${KEY_CHAR[b.getFieldValue("KEY")]}')`, O.ATOMIC];
};
ar.forBlock["serial_print"] = (b) => {
  serialBegin();
  return `Serial.println(${arVal(b, "VAL", O.NONE, '""')});\n`;
};

export function toArduino(ws: Blockly.Workspace): string {
  ar.init(ws);
  const tops = ws.getTopBlocks(true);
  const start = tops.find((b) => b.type === "event_arduino_start");
  let setupBody = "";
  let loopBody = "";
  let blk = start?.getNextBlock() ?? null;
  while (blk) {
    if (blk.type === "ctrl_forever") {
      loopBody = ar.statementToCode(blk, "DO");
      break;
    }
    setupBody += ar.blockToCode(blk, true) as string;
    blk = blk.getNextBlock();
  }
  const keyHandlers = tops.filter((b) => b.type === "event_robot_key");
  const handlers: string[] = [];
  let dispatch = "";
  for (const k of keyHandlers) {
    useKeys();
    const ch = KEY_CHAR[k.getFieldValue("KEY")];
    handlers.push(`void onKey_${ch}() {\n${ar.statementToCode(k, "DO")}}`);
    dispatch += `  if (__key == '${ch}') onKey_${ch}();\n`;
  }
  const keyRead = ar.usesKeys ? `  __key = Serial.available() ? Serial.read() : 0;\n${dispatch}` : "";
  const parts: string[] = ["// Made with RoboEdu Kids Coding Studio"];
  if (ar.includes.size) parts.push([...ar.includes].join("\n"));
  if (ar.globals.size) parts.push([...ar.globals.values()].join("\n"));
  if (handlers.length) parts.push(handlers.join("\n\n"));
  const setupLines = [...ar.setups.values()].map((l) => "  " + l).join("\n");
  parts.push(`void setup() {\n${setupLines}${setupLines ? "\n" : ""}${indent(setupBody.replace(/^ {2}/gm, ""))}}`);
  parts.push(`void loop() {\n${keyRead}${loopBody}}`);
  return parts.join("\n\n") + "\n";
}
