// Keep ownership separate from abort: a transport may resolve after cancellation.
export class CatalogRequest {
  private active: AbortController | undefined;

  cancel(): void {
    const previous = this.active;
    this.active = undefined;
    previous?.abort();
  }

  async run<T>(
    load: (signal: AbortSignal) => Promise<T>,
    apply: (value: T) => void,
    fail: (error: unknown) => void,
    finish: () => void,
    timeoutMs = 20000,
  ): Promise<void> {
    this.cancel();
    const controller = new AbortController();
    this.active = controller;
    const timer = setTimeout(() => {
      if (this.active !== controller) return;
      this.cancel();
      fail(new Error("加载超时，请检查网络后重试。"));
      finish();
    }, timeoutMs);
    controller.signal.addEventListener("abort", () => clearTimeout(timer), {
      once: true,
    });
    try {
      const value = await load(controller.signal);
      if (this.active === controller) apply(value);
    } catch (error) {
      if (this.active === controller) fail(error);
    } finally {
      clearTimeout(timer);
      if (this.active === controller) {
        this.active = undefined;
        finish();
      }
    }
  }
}
