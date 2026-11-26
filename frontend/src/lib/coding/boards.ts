// Board specs shared by blocks (pin lists), the uploader and Firmata.
export type BoardId = "uno" | "nano" | "nano_old" | "mega";

export interface BoardSpec {
  id: BoardId;
  label: string;
  digitalPins: number[];
  pwmPins: number[];
  analogChannels: number; // A0..A(n-1)
  analogBase: number; // digital number of A0 (Firmata pin index)
  protocol: "stk500v1" | "stk500v2";
  uploadBaud: number;
  pageSize: number;
}

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

export const BOARDS: Record<BoardId, BoardSpec> = {
  uno: {
    id: "uno", label: "Arduino Uno", digitalPins: range(2, 13), pwmPins: [3, 5, 6, 9, 10, 11],
    analogChannels: 6, analogBase: 14, protocol: "stk500v1", uploadBaud: 115200, pageSize: 128,
  },
  nano: {
    id: "nano", label: "Arduino Nano", digitalPins: range(2, 13), pwmPins: [3, 5, 6, 9, 10, 11],
    analogChannels: 8, analogBase: 14, protocol: "stk500v1", uploadBaud: 115200, pageSize: 128,
  },
  nano_old: {
    id: "nano_old", label: "Arduino Nano (Old Bootloader)", digitalPins: range(2, 13), pwmPins: [3, 5, 6, 9, 10, 11],
    analogChannels: 8, analogBase: 14, protocol: "stk500v1", uploadBaud: 57600, pageSize: 128,
  },
  mega: {
    id: "mega", label: "Arduino Mega 2560", digitalPins: range(2, 53), pwmPins: [...range(2, 13), 44, 45, 46],
    analogChannels: 16, analogBase: 54, protocol: "stk500v2", uploadBaud: 115200, pageSize: 256,
  },
};

let current: BoardSpec = BOARDS.uno;
export const getBoard = () => current;
export const setBoard = (id: BoardId) => {
  current = BOARDS[id];
};
