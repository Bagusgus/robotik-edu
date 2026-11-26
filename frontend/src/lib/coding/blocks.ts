// PictoBlox-style blocks: definitions, toolboxes and two generators (Live JS + Arduino C++).
import * as Blockly from "blockly/core";
import "blockly/blocks";
import * as Id from "blockly/msg/id";
import { javascriptGenerator, Order as JsOrder } from "blockly/javascript";
import { getBoard } from "./boards";

Blockly.setLocale(Id as unknown as Record<string, string>);

export const COLORS = {
  events: "#FFBF00",
  control: "#FFAB19",
  arduino: "#0FBD8C",
  motion: "#4C97FF",
  looks: "#9966FF",
  operators: "#59C059",
  variables: "#FF8C1A",
  serial: "#5CB1D6",
};

type Opt = [string, string];
const digitalOpts = (): Opt[] => getBoard().digitalPins.map((p) => [String(p), String(p)]);
const pwmOpts = (): Opt[] => getBoard().pwmPins.map((p) => [`${p} ~`, String(p)]);
const analogOpts = (): Opt[] =>
  Array.from({ length: getBoard().analogChannels }, (_, i): Opt => [`A${i}`, String(i)]);

type BlockInit = (this: Blockly.Block) => void;
const def = (type: string, init: BlockInit) => {
  Blockly.Blocks[type] = { init };
};

// ---------- definitions ----------
def("event_whenflag", function () {
  this.appendDummyInput().appendField("ketika 🚩 diklik");
  this.setNextStatement(true);
  this.setColour(COLORS.events);
  this.setTooltip("Jalankan skrip saat tombol bendera hijau diklik (Mode Live)");
});
def("event_arduino_start", function () {
  this.appendDummyInput().appendField("ketika Arduino menyala");
  this.setNextStatement(true);
  this.setColour(COLORS.events);
  this.setTooltip("Skrip utama yang di-upload ke Arduino (Mode Upload)");
});
def("ctrl_wait", function () {
  this.appendValueInput("SECS").setCheck("Number").appendField("tunggu");
  this.appendDummyInput().appendField("detik");
  this.setInputsInline(true);
  this.setPreviousStatement(true);
  this.setNextStatement(true);
  this.setColour(COLORS.control);
});
def("ctrl_forever", function () {
  this.appendDummyInput().appendField("selamanya");
  this.appendStatementInput("DO");
  this.setPreviousStatement(true);
  this.setColour(COLORS.control);
});
def("io_digital_write", function () {
  this.appendDummyInput()
    .appendField("atur pin digital")
    .appendField(new Blockly.FieldDropdown(digitalOpts), "PIN")
    .appendField("ke")
    .appendField(new Blockly.FieldDropdown([["HIGH", "1"], ["LOW", "0"]]), "VAL");
  this.setPreviousStatement(true);
  this.setNextStatement(true);
  this.setColour(COLORS.arduino);
});
def("io_pwm_write", function () {
  this.appendValueInput("VAL").setCheck("Number")
    .appendField("atur pin PWM").appendField(new Blockly.FieldDropdown(pwmOpts), "PIN").appendField("ke");
  this.appendDummyInput().appendField("(0-255)");
  this.setInputsInline(true);
  this.setPreviousStatement(true);
  this.setNextStatement(true);
  this.setColour(COLORS.arduino);
});
def("io_servo_write", function () {
  this.appendValueInput("ANGLE").setCheck("Number")
    .appendField("atur servo di pin").appendField(new Blockly.FieldDropdown(digitalOpts), "PIN").appendField("ke sudut");
  this.setInputsInline(true);
  this.setPreviousStatement(true);
  this.setNextStatement(true);
  this.setColour(COLORS.arduino);
});
def("io_digital_read", function () {
  this.appendDummyInput().appendField("baca pin digital").appendField(new Blockly.FieldDropdown(digitalOpts), "PIN");
  this.setOutput(true, "Number");
  this.setColour(COLORS.arduino);
});
def("io_analog_read", function () {
  this.appendDummyInput().appendField("baca pin analog").appendField(new Blockly.FieldDropdown(analogOpts), "PIN");
  this.setOutput(true, "Number");
  this.setColour(COLORS.arduino);
});
def("io_tone", function () {
  this.appendValueInput("FREQ").setCheck("Number")
    .appendField("bunyikan buzzer pin").appendField(new Blockly.FieldDropdown(digitalOpts), "PIN").appendField("nada");
  this.appendValueInput("MS").setCheck("Number").appendField("Hz selama");
  this.appendDummyInput().appendField("ms");
  this.setInputsInline(true);
  this.setPreviousStatement(true);
  this.setNextStatement(true);
  this.setColour(COLORS.arduino);
});
def("io_ultrasonic", function () {
  this.appendDummyInput()
    .appendField("jarak ultrasonik (cm) trig")
    .appendField(new Blockly.FieldDropdown(digitalOpts), "TRIG")
    .appendField("echo")
    .appendField(new Blockly.FieldDropdown(digitalOpts), "ECHO");
  this.setOutput(true, "Number");
  this.setColour(COLORS.arduino);
});
def("io_millis", function () {
  this.appendDummyInput().appendField("waktu sejak menyala (ms)");
  this.setOutput(true, "Number");
  this.setColour(COLORS.arduino);
});
def("serial_print", function () {
  this.appendValueInput("VAL").appendField("tulis ke serial monitor");
  this.setPreviousStatement(true);
  this.setNextStatement(true);
  this.setColour(COLORS.serial);
});
def("console_print", function () {
  this.appendValueInput("VAL").appendField("tulis ke konsol");
  this.setPreviousStatement(true);
  this.setNextStatement(true);
  this.setColour(COLORS.serial);
});
def("motion_move", function () {
  this.appendValueInput("STEPS").setCheck("Number").appendField("gerak");
  this.appendDummyInput().appendField("langkah");
  this.setInputsInline(true);
  this.setPreviousStatement(true);
  this.setNextStatement(true);
  this.setColour(COLORS.motion);
});
def("motion_turn", function () {
  this.appendValueInput("DEG").setCheck("Number")
    .appendField("putar").appendField(new Blockly.FieldDropdown([["↻ kanan", "1"], ["↺ kiri", "-1"]]), "DIR");
  this.appendDummyInput().appendField("derajat");
  this.setInputsInline(true);
  this.setPreviousStatement(true);
  this.setNextStatement(true);
  this.setColour(COLORS.motion);
});
def("motion_goto", function () {
  this.appendValueInput("X").setCheck("Number").appendField("pergi ke x:");
  this.appendValueInput("Y").setCheck("Number").appendField("y:");
  this.setInputsInline(true);
  this.setPreviousStatement(true);
  this.setNextStatement(true);
  this.setColour(COLORS.motion);
});
def("motion_x", function () {
  this.appendDummyInput().appendField("posisi x");
  this.setOutput(true, "Number");
  this.setColour(COLORS.motion);
});
def("motion_y", function () {
  this.appendDummyInput().appendField("posisi y");
  this.setOutput(true, "Number");
  this.setColour(COLORS.motion);
});
def("looks_sayfor", function () {
  this.appendValueInput("TEXT").appendField("katakan");
  this.appendValueInput("SECS").setCheck("Number").appendField("selama");
  this.appendDummyInput().appendField("detik");
  this.setInputsInline(true);
  this.setPreviousStatement(true);
  this.setNextStatement(true);
  this.setColour(COLORS.looks);
});
def("looks_say", function () {
  this.appendValueInput("TEXT").appendField("katakan");
  this.setPreviousStatement(true);
  this.setNextStatement(true);
  this.setColour(COLORS.looks);
});

// ---------- toolboxes ----------
const num = (n: number) => ({ type: "math_number", fields: { NUM: n } });
const txt = (t: string) => ({ type: "text", fields: { TEXT: t } });
const shadowNum = (n: number) => ({ shadow: num(n) });

const controlCat = (forUpload: boolean) => ({
  kind: "category", name: "Kontrol", colour: COLORS.control,
  contents: [
    { kind: "block", type: "ctrl_wait", inputs: { SECS: shadowNum(1) } },
    { kind: "block", type: "controls_repeat_ext", inputs: { TIMES: shadowNum(10) } },
    { kind: "block", type: "ctrl_forever" },
    { kind: "block", type: "controls_if" },
    { kind: "block", type: "controls_if", extraState: { hasElse: true } },
    { kind: "block", type: "controls_whileUntil" },
    ...(forUpload ? [] : []),
  ],
});
const operatorsCat = {
  kind: "category", name: "Operator", colour: COLORS.operators,
  contents: [
    { kind: "block", type: "math_number" },
    { kind: "block", type: "math_arithmetic", inputs: { A: shadowNum(1), B: shadowNum(1) } },
    { kind: "block", type: "math_random_int", inputs: { FROM: shadowNum(1), TO: shadowNum(10) } },
    { kind: "block", type: "math_modulo", inputs: { DIVIDEND: shadowNum(10), DIVISOR: shadowNum(3) } },
    { kind: "block", type: "logic_compare", inputs: { A: shadowNum(0), B: shadowNum(50) } },
    { kind: "block", type: "logic_operation" },
    { kind: "block", type: "logic_negate" },
    { kind: "block", type: "logic_boolean" },
    { kind: "block", type: "text" },
  ],
};
const variablesCat = { kind: "category", name: "Variabel", colour: COLORS.variables, custom: "VARIABLE" };

export const TOOLBOX_LIVE = {
  kind: "categoryToolbox",
  contents: [
    { kind: "category", name: "Event", colour: COLORS.events, contents: [{ kind: "block", type: "event_whenflag" }] },
    controlCat(false),
    {
      kind: "category", name: "Arduino", colour: COLORS.arduino,
      contents: [
        { kind: "block", type: "io_digital_write" },
        { kind: "block", type: "io_pwm_write", inputs: { VAL: shadowNum(128) } },
        { kind: "block", type: "io_servo_write", inputs: { ANGLE: shadowNum(90) } },
        { kind: "block", type: "io_digital_read" },
        { kind: "block", type: "io_analog_read" },
      ],
    },
    {
      kind: "category", name: "Gerakan", colour: COLORS.motion,
      contents: [
        { kind: "block", type: "motion_move", inputs: { STEPS: shadowNum(10) } },
        { kind: "block", type: "motion_turn", inputs: { DEG: shadowNum(15) } },
        { kind: "block", type: "motion_goto", inputs: { X: shadowNum(0), Y: shadowNum(0) } },
        { kind: "block", type: "motion_x" },
        { kind: "block", type: "motion_y" },
      ],
    },
    {
      kind: "category", name: "Tampilan", colour: COLORS.looks,
      contents: [
        { kind: "block", type: "looks_sayfor", inputs: { TEXT: { shadow: txt("Halo!") }, SECS: shadowNum(2) } },
        { kind: "block", type: "looks_say", inputs: { TEXT: { shadow: txt("Halo!") } } },
        { kind: "block", type: "console_print", inputs: { VAL: { shadow: txt("Halo") } } },
      ],
    },
    operatorsCat,
    variablesCat,
  ],
};

export const TOOLBOX_UPLOAD = {
  kind: "categoryToolbox",
  contents: [
    { kind: "category", name: "Event", colour: COLORS.events, contents: [{ kind: "block", type: "event_arduino_start" }] },
    controlCat(true),
    {
      kind: "category", name: "Arduino", colour: COLORS.arduino,
      contents: [
        { kind: "block", type: "io_digital_write" },
        { kind: "block", type: "io_pwm_write", inputs: { VAL: shadowNum(128) } },
        { kind: "block", type: "io_servo_write", inputs: { ANGLE: shadowNum(90) } },
        { kind: "block", type: "io_digital_read" },
        { kind: "block", type: "io_analog_read" },
        { kind: "block", type: "io_tone", inputs: { FREQ: shadowNum(440), MS: shadowNum(500) } },
        { kind: "block", type: "io_ultrasonic" },
        { kind: "block", type: "io_millis" },
      ],
    },
    {
      kind: "category", name: "Serial", colour: COLORS.serial,
      contents: [{ kind: "block", type: "serial_print", inputs: { VAL: { shadow: txt("Halo") } } }],
    },
    operatorsCat,
    variablesCat,
  ],
};

// ---------- starter programs ----------
const blinkBody = (hat: string, extra: object[] = []) => ({
  blocks: {
    languageVersion: 0,
    blocks: [
      {
        type: hat, x: 40, y: 40,
        next: {
          block: {
            type: "ctrl_forever",
            inputs: {
              DO: {
                block: chain([
                  ...extra,
                  { type: "io_digital_write", fields: { PIN: "13", VAL: "1" } },
                  { type: "ctrl_wait", inputs: { SECS: shadowNum(1) } },
                  { type: "io_digital_write", fields: { PIN: "13", VAL: "0" } },
                  { type: "ctrl_wait", inputs: { SECS: shadowNum(1) } },
                ]),
              },
            },
          },
        },
      },
    ],
  },
});

function chain(list: object[]): object {
  const [first, ...rest] = list;
  return rest.length ? { ...first, next: { block: chain(rest) } } : first;
}

export const STARTER_LIVE = blinkBody("event_whenflag", [
  { type: "looks_sayfor", inputs: { TEXT: { shadow: txt("LED menyala!") }, SECS: shadowNum(0.5) } },
]);
export const STARTER_UPLOAD = blinkBody("event_arduino_start");

// ---------- Live (JavaScript) generator ----------
const js = javascriptGenerator;
js.INFINITE_LOOP_TRAP = "await __tick();\n";
const jsVal = (b: Blockly.Block, n: string, d = "0") => js.valueToCode(b, n, JsOrder.NONE) || d;

js.forBlock["event_whenflag"] = () => "";
js.forBlock["event_arduino_start"] = () => "";
js.forBlock["ctrl_wait"] = (b) => `await wait(${jsVal(b, "SECS")});\n`;
js.forBlock["ctrl_forever"] = (b) => `while (true) {\nawait __tick();\n${js.statementToCode(b, "DO")}}\n`;
js.forBlock["io_digital_write"] = (b) => `await digitalWrite(${b.getFieldValue("PIN")}, ${b.getFieldValue("VAL")});\n`;
js.forBlock["io_pwm_write"] = (b) => `await analogWrite(${b.getFieldValue("PIN")}, ${jsVal(b, "VAL")});\n`;
js.forBlock["io_servo_write"] = (b) => `await servoWrite(${b.getFieldValue("PIN")}, ${jsVal(b, "ANGLE")});\n`;
js.forBlock["io_digital_read"] = (b) => [`(await digitalRead(${b.getFieldValue("PIN")}))`, JsOrder.ATOMIC];
js.forBlock["io_analog_read"] = (b) => [`(await analogRead(${b.getFieldValue("PIN")}))`, JsOrder.ATOMIC];
js.forBlock["console_print"] = (b) => `print(${jsVal(b, "VAL", "''")});\n`;
js.forBlock["serial_print"] = js.forBlock["console_print"];
js.forBlock["motion_move"] = (b) => `await move(${jsVal(b, "STEPS")});\n`;
js.forBlock["motion_turn"] = (b) => `await turn(${b.getFieldValue("DIR")} * (${jsVal(b, "DEG")}));\n`;
js.forBlock["motion_goto"] = (b) => `await goTo(${jsVal(b, "X")}, ${jsVal(b, "Y")});\n`;
js.forBlock["motion_x"] = () => ["spriteX()", JsOrder.FUNCTION_CALL];
js.forBlock["motion_y"] = () => ["spriteY()", JsOrder.FUNCTION_CALL];
js.forBlock["looks_sayfor"] = (b) => `await say(${jsVal(b, "TEXT", "''")}, ${jsVal(b, "SECS")});\n`;
js.forBlock["looks_say"] = (b) => `await say(${jsVal(b, "TEXT", "''")});\n`;

const HATS_LIVE = ["event_whenflag"];

export function toLiveJs(ws: Blockly.Workspace): string {
  js.init(ws);
  const scripts = ws
    .getTopBlocks(true)
    .filter((b) => HATS_LIVE.includes(b.type))
    .map((h) => `(async () => {\n${js.blockToCode(h) as string}})()`);
  return js.finish(`await Promise.all([\n${scripts.join(",\n")}\n]);\n`);
}

// ---------- Arduino (C++) generator ----------
const O = { ATOMIC: 0, UNARY: 2, MULT: 5, ADD: 6, REL: 8, EQ: 9, AND: 13, OR: 14, NONE: 99 };

class ArduinoGenerator extends Blockly.CodeGenerator {
  includes = new Set<string>();
  globals = new Map<string, string>();
  setups = new Map<string, string>();

  constructor() {
    super("Arduino");
    this.addReservedWords("setup,loop,int,float,double,long,void,if,else,while,for,return,true,false,HIGH,LOW,Serial,delay");
  }

  init(ws: Blockly.Workspace) {
    super.init(ws);
    this.includes = new Set();
    this.globals = new Map();
    this.setups = new Map();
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

ar.forBlock["event_arduino_start"] = () => "";
ar.forBlock["event_whenflag"] = () => "";
ar.forBlock["ctrl_wait"] = (b) => {
  const s = arVal(b, "SECS");
  const n = Number(s);
  return Number.isFinite(n) ? `delay(${Math.round(n * 1000)});\n` : `delay((unsigned long)((${s}) * 1000));\n`;
};
ar.forBlock["ctrl_forever"] = (b) => `while (true) {\n${ar.statementToCode(b, "DO")}}\n`;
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
  ar.setups.set("pin_out_" + p, `pinMode(${p}, OUTPUT);`);
  return `digitalWrite(${p}, ${b.getFieldValue("VAL") === "1" ? "HIGH" : "LOW"});\n`;
};
ar.forBlock["io_pwm_write"] = (b) => {
  const p = b.getFieldValue("PIN");
  ar.setups.set("pin_out_" + p, `pinMode(${p}, OUTPUT);`);
  return `analogWrite(${p}, constrain((int)(${arVal(b, "VAL")}), 0, 255));\n`;
};
ar.forBlock["io_servo_write"] = (b) => `${servo(b.getFieldValue("PIN"))}.write(constrain((int)(${arVal(b, "ANGLE")}), 0, 180));\n`;
ar.forBlock["io_digital_read"] = (b) => {
  const p = b.getFieldValue("PIN");
  ar.setups.set("pin_in_" + p, `pinMode(${p}, INPUT);`);
  return [`digitalRead(${p})`, O.ATOMIC];
};
ar.forBlock["io_analog_read"] = (b) => [`analogRead(A${b.getFieldValue("PIN")})`, O.ATOMIC];
ar.forBlock["io_tone"] = (b) =>
  `tone(${b.getFieldValue("PIN")}, (unsigned int)(${arVal(b, "FREQ")}), (unsigned long)(${arVal(b, "MS")}));\ndelay((unsigned long)(${arVal(b, "MS")}));\n`;
ar.forBlock["io_ultrasonic"] = (b) => {
  ar.globals.set(
    "fn_ultra",
    "double readUltrasonic(int trig, int echo) {\n  pinMode(trig, OUTPUT);\n  pinMode(echo, INPUT);\n  digitalWrite(trig, LOW);\n  delayMicroseconds(2);\n  digitalWrite(trig, HIGH);\n  delayMicroseconds(10);\n  digitalWrite(trig, LOW);\n  return pulseIn(echo, HIGH, 30000) * 0.0343 / 2.0;\n}",
  );
  return [`readUltrasonic(${b.getFieldValue("TRIG")}, ${b.getFieldValue("ECHO")})`, O.ATOMIC];
};
ar.forBlock["io_millis"] = () => ["millis()", O.ATOMIC];
ar.forBlock["serial_print"] = (b) => {
  serialBegin();
  return `Serial.println(${arVal(b, "VAL", O.NONE, '""')});\n`;
};
ar.forBlock["console_print"] = ar.forBlock["serial_print"];
for (const t of ["motion_move", "motion_turn", "motion_goto", "looks_sayfor", "looks_say"]) {
  ar.forBlock[t] = () => "// (blok panggung hanya untuk Mode Live)\n";
}
ar.forBlock["motion_x"] = () => ["0", O.ATOMIC];
ar.forBlock["motion_y"] = () => ["0", O.ATOMIC];

export function toArduino(ws: Blockly.Workspace): string {
  ar.init(ws);
  const hat = ws.getTopBlocks(true).find((b) => b.type === "event_arduino_start");
  let setupBody = "";
  let loopBody = "";
  let blk = hat?.getNextBlock() ?? null;
  while (blk) {
    if (blk.type === "ctrl_forever") {
      loopBody = ar.statementToCode(blk, "DO");
      break;
    }
    setupBody += ar.blockToCode(blk, true) as string;
    blk = blk.getNextBlock();
  }
  const parts: string[] = ["// Dibuat dengan RoboEdu Kids Coding Studio"];
  if (ar.includes.size) parts.push([...ar.includes].join("\n"));
  if (ar.globals.size) parts.push([...ar.globals.values()].join("\n"));
  const setupLines = [...ar.setups.values()].map((l) => "  " + l).join("\n");
  parts.push(`void setup() {\n${setupLines}${setupLines ? "\n" : ""}${indent(setupBody.replace(/^ {2}/gm, ""))}}`);
  parts.push(`void loop() {\n${loopBody}}`);
  return parts.join("\n\n") + "\n";
}

export const LIVE_TEXT_TEMPLATE = `// Mode Live — JavaScript. Fungsi tersedia:
// digitalWrite(pin, 1/0), analogWrite(pin, 0-255), servoWrite(pin, sudut)
// await digitalRead(pin), await analogRead(channel), await wait(detik)
// move(langkah), turn(derajat), goTo(x, y), say(teks, detik), print(teks)
// Gunakan "await" sebelum setiap perintah, dan selalu ada await di dalam loop.

while (true) {
  await __tick();
  await digitalWrite(13, 1);
  await say("Nyala!", 0.5);
  await wait(0.5);
  await digitalWrite(13, 0);
  await wait(1);
}
`;
