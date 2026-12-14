export type WakeLockChangeCallback = (active: boolean) => void;

export class WakeLockController {
  private sentinel: WakeLockSentinel | null = null;
  private wanted = false;
  private onChange: WakeLockChangeCallback;
  private onVisibilityBound: () => void;

  constructor(onChange: WakeLockChangeCallback) {
    this.onChange = onChange;
    this.onVisibilityBound = () => {
      if (document.visibilityState === "visible" && this.wanted && !this.sentinel) {
        void this.acquire();
      }
    };
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this.onVisibilityBound);
    }
  }

  async setWanted(want: boolean): Promise<void> {
    this.wanted = want;
    if (want) {
      await this.acquire();
    } else {
      await this.release();
    }
  }

  private async acquire(): Promise<void> {
    if (typeof navigator === "undefined" || !("wakeLock" in navigator)) {
      this.onChange(false);
      return;
    }
    if (this.sentinel) {
      this.onChange(true);
      return;
    }
    try {
      const sentinel = await navigator.wakeLock.request("screen");
      this.sentinel = sentinel;
      sentinel.addEventListener("release", () => {
        if (this.sentinel === sentinel) {
          this.sentinel = null;
          this.onChange(false);
        }
      });
      this.onChange(true);
    } catch {
      this.onChange(false);
    }
  }

  private async release(): Promise<void> {
    const s = this.sentinel;
    this.sentinel = null;
    if (s) {
      await s.release().catch(() => undefined);
    }
    this.onChange(false);
  }

  destroy(): void {
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.onVisibilityBound);
    }
    void this.release();
  }
}
