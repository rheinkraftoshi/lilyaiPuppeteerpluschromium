import { execFile } from 'node:child_process';
import fs from 'node:fs';
import puppeteer, { Browser } from 'puppeteer-core';
import { RuntimeConfig } from '../shared/runtime-config.js';

const EXECUTABLE_CANDIDATES = [
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
];

export interface ChromiumStatus {
  state: 'idle' | 'starting' | 'running' | 'failed';
  version: string | null;
  executablePath: string | null;
  lastError: string | null;
  rssMb: number | null;
  launches: number;
}

/**
 * Owns the single Chromium process. Puppeteer holds the only CDP connection (over a pipe,
 * so no debugging port is ever opened). Chromium is launched lazily on first use and
 * relaunched automatically after a crash.
 */
export class ChromiumManager {
  private browser: Browser | null = null;
  private launching: Promise<Browser> | null = null;
  private state: ChromiumStatus['state'] = 'idle';
  private version: string | null = null;
  private executablePath: string | null = null;
  private lastError: string | null = null;
  private rssMb: number | null = null;
  private launches = 0;
  private sampler: NodeJS.Timeout | null = null;
  private readonly disconnectListeners = new Set<() => void>();

  constructor(private readonly config: RuntimeConfig) {}

  onDisconnected(listener: () => void): void {
    this.disconnectListeners.add(listener);
  }

  status(): ChromiumStatus {
    return {
      state: this.state,
      version: this.version,
      executablePath: this.executablePath,
      lastError: this.lastError,
      rssMb: this.rssMb,
      launches: this.launches,
    };
  }

  resolveExecutablePath(): string {
    if (this.config.chromiumExecutablePath) {
      if (!fs.existsSync(this.config.chromiumExecutablePath)) {
        throw new Error(`Chromium executable not found at "${this.config.chromiumExecutablePath}".`);
      }
      return this.config.chromiumExecutablePath;
    }
    const found = EXECUTABLE_CANDIDATES.find((p) => fs.existsSync(p));
    if (!found) {
      throw new Error(
        'No Chromium executable found. Install chromium or set PUPPETEER_EXECUTABLE_PATH to the browser binary.',
      );
    }
    return found;
  }

  private buildArgs(): string[] {
    const args = [
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-default-apps',
      '--disable-sync',
      '--disable-features=Translate,MediaRouter',
      '--hide-scrollbars',
      '--mute-audio',
      '--no-first-run',
      '--no-default-browser-check',
      // Pages must not open unguarded windows; popups are either blocked or re-opened as guarded tabs.
      ...(this.config.allowPopupsAsTabs ? [] : ['--block-new-web-contents']),
      '--js-flags=--max-old-space-size=256',
    ];
    if (this.config.defaultLocale) {
      args.push(`--lang=${this.config.defaultLocale}`);
    }
    if (this.config.chromiumNoSandbox) {
      args.push('--no-sandbox', '--disable-setuid-sandbox');
    }
    return [...args, ...this.config.chromiumExtraArgs];
  }

  async getBrowser(): Promise<Browser> {
    if (this.browser && this.browser.connected) return this.browser;
    if (this.launching) return this.launching;

    this.launching = this.launch().finally(() => {
      this.launching = null;
    });
    return this.launching;
  }

  private async launch(): Promise<Browser> {
    this.state = 'starting';
    try {
      const executablePath = this.resolveExecutablePath();
      this.executablePath = executablePath;
      const browser = await puppeteer.launch({
        executablePath,
        headless: true,
        pipe: true, // CDP over stdio pipes: no remote-debugging port is exposed
        handleSIGINT: false,
        handleSIGTERM: false,
        handleSIGHUP: false,
        protocolTimeout: 60_000,
        defaultViewport: { width: 1280, height: 800 },
        args: this.buildArgs(),
      });

      browser.on('disconnected', () => {
        if (this.browser !== browser) return;
        this.browser = null;
        this.state = 'failed';
        this.lastError = 'Chromium disconnected unexpectedly; it will be relaunched on the next request.';
        this.stopSampling();
        for (const listener of this.disconnectListeners) listener();
      });

      this.browser = browser;
      this.version = await browser.version();
      this.state = 'running';
      this.lastError = null;
      this.launches += 1;
      this.startSampling();
      return browser;
    } catch (err) {
      this.state = 'failed';
      this.lastError = err instanceof Error ? err.message : String(err);
      throw new Error(`Failed to launch Chromium: ${this.lastError}`);
    }
  }

  /** Total resident memory of Chromium and all its child processes, in MB (null when unknown). */
  async measureRssMb(): Promise<number | null> {
    const pid = this.browser?.process()?.pid;
    if (!pid) return null;
    try {
      const output = await new Promise<string>((resolve, reject) => {
        execFile('ps', ['-e', '-o', 'pid=,ppid=,rss='], { timeout: 5_000 }, (err, stdout) =>
          err ? reject(err) : resolve(stdout),
        );
      });
      const rows = output
        .split('\n')
        .map((line) => line.trim().split(/\s+/).map(Number))
        .filter((r) => r.length === 3 && r.every((n) => Number.isFinite(n)));
      const children = new Map<number, number[]>();
      const rss = new Map<number, number>();
      for (const [p, pp, kb] of rows) {
        rss.set(p, kb);
        children.set(pp, [...(children.get(pp) ?? []), p]);
      }
      let totalKb = 0;
      const stack = [pid];
      while (stack.length > 0) {
        const current = stack.pop()!;
        totalKb += rss.get(current) ?? 0;
        stack.push(...(children.get(current) ?? []));
      }
      return Math.round((totalKb / 1024) * 10) / 10;
    } catch {
      return null;
    }
  }

  private startSampling(): void {
    this.stopSampling();
    const sample = async () => {
      this.rssMb = await this.measureRssMb();
    };
    void sample();
    this.sampler = setInterval(() => void sample(), 15_000);
    this.sampler.unref();
  }

  private stopSampling(): void {
    if (this.sampler) clearInterval(this.sampler);
    this.sampler = null;
    this.rssMb = null;
  }

  async close(): Promise<void> {
    const browser = this.browser;
    this.browser = null;
    this.stopSampling();
    this.state = 'idle';
    if (!browser) return;
    try {
      await Promise.race([
        browser.close(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('close timeout')), 5_000)),
      ]);
    } catch {
      browser.process()?.kill('SIGKILL');
    }
  }
}
