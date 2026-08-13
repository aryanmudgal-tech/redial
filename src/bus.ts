/** Tiny event bus: machine emits live call events; server fans out to UI WS. */
import { EventEmitter } from "node:events";

export interface UiEvent {
  kind: string; // call_event | shuffle | sim_notice | ...
  [k: string]: unknown;
}

class Bus extends EventEmitter {
  emitUi(ev: UiEvent): void {
    this.emit("ui", ev);
  }
  onUi(cb: (ev: UiEvent) => void): void {
    this.on("ui", cb);
  }
}

export const bus = new Bus();
