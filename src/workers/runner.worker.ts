import {
  LiveRunner,
  type RunnerWorkerCommand,
  type RunnerWorkerEvent,
} from "../lib/liveRunner";

const ctx = self as unknown as {
  postMessage: (msg: RunnerWorkerEvent) => void;
  onmessage: ((ev: MessageEvent<RunnerWorkerCommand>) => void) | null;
};

const runner = new LiveRunner((event) => {
  ctx.postMessage(event);
});

ctx.onmessage = (ev) => {
  const msg = ev.data;
  switch (msg.type) {
    case "start":
      runner.start(msg);
      break;
    case "pause":
      runner.pause();
      break;
    case "resume":
      runner.resume();
      break;
    case "stop":
      runner.stop();
      break;
    case "updateStrategy":
      runner.updateStrategy(msg.strategy);
      break;
  }
};
