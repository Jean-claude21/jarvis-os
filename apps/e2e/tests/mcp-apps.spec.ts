import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { dashboardView } from '../../api/src/views/dashboard';
import { documentView } from '../../api/src/views/document';
import { entryView } from '../../api/src/views/entry';
import { pageView } from '../../api/src/views/page';
import { uploadView } from '../../api/src/views/upload';

// Spec 111: Jarvis's views (MCP Apps, decision 0006) inside a real host. The host here is the
// protocol's own (`AppBridge` of @modelcontextprotocol/ext-apps), the one Claude and other clients
// build on: it checks every message against the specification. Each view is loaded as a host loads
// it — HTML from its `ui://` resource, in an iframe that may only run scripts — and must greet the
// host, draw the tool's result, call a tool through it, and open a link through it.

let hostScript = '';
test.beforeAll(async () => {
  const bundled = await build({
    stdin: {
      contents: `import { AppBridge, PostMessageTransport } from '@modelcontextprotocol/ext-apps/app-bridge';
        window.ExtHost = { AppBridge, PostMessageTransport };`,
      resolveDir: fileURLToPath(new URL('..', import.meta.url)),
      loader: 'ts',
    },
    bundle: true,
    format: 'iife',
    platform: 'browser',
    write: false,
    logLevel: 'silent',
  });
  hostScript = bundled.outputFiles[0]!.text;
});

interface Seen {
  initialized: boolean;
  app: { name?: string } | null;
  calls: { name: string; arguments?: Record<string, unknown> }[];
  links: string[];
  sizes: number;
  errors: string[];
}

/** A host page: the view's HTML in a sandboxed iframe, the protocol's host speaking to it. */
async function host(
  page: Page,
  html: string,
  result: Record<string, unknown>,
  answers: Record<string, unknown> = {},
) {
  // A host of its own origin, as a client's page is (a sandboxed frame in a blank page is not).
  await page.route('https://host.test/', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><html><body style="margin:0"><script>${hostScript}</script></body></html>`,
    }),
  );
  await page.goto('https://host.test/');
  await page.evaluate(
    ({ html, result, answers }) => {
      const w = window as unknown as {
        ExtHost: {
          AppBridge: new (...args: unknown[]) => Bridge;
          PostMessageTransport: new (target: unknown, source: unknown) => unknown;
        };
        seen: Seen;
      };
      const seen: Seen = {
        initialized: false,
        app: null,
        calls: [],
        links: [],
        sizes: 0,
        errors: [],
      };
      w.seen = seen;
      const frame = document.createElement('iframe');
      frame.setAttribute('sandbox', 'allow-scripts');
      frame.style.cssText = 'width:900px;height:700px;border:0';
      document.body.appendChild(frame);
      const bridge = new w.ExtHost.AppBridge(
        null,
        { name: 'test-host', version: '1.0.0' },
        { openLinks: {}, serverTools: {}, updateModelContext: { text: {} }, logging: {} },
      );
      bridge.oninitialized = () => {
        seen.initialized = true;
        seen.app = bridge.getAppVersion() ?? null;
        void bridge.sendToolInput({ arguments: {} });
        void bridge.sendToolResult({
          content: [{ type: 'text', text: 'words' }],
          structuredContent: result,
        });
      };
      bridge.oncalltool = async (params: { name: string; arguments?: Record<string, unknown> }) => {
        seen.calls.push(params);
        return {
          content: [{ type: 'text', text: '{}' }],
          structuredContent: answers[params.name] ?? {},
        };
      };
      bridge.onopenlink = async (params: { url: string }) => {
        seen.links.push(params.url);
        return {};
      };
      bridge.onsizechange = () => {
        seen.sizes += 1;
      };
      bridge.onupdatemodelcontext = async () => ({});
      bridge.onerror = (error: Error) => seen.errors.push(error.message);
      void bridge.connect(
        new w.ExtHost.PostMessageTransport(frame.contentWindow, frame.contentWindow),
      );
      frame.srcdoc = html;
    },
    { html, result, answers },
  );
  return page.frameLocator('iframe');
}

/** The host's side of the protocol, as the test drives it. */
interface Bridge {
  oninitialized: () => void;
  oncalltool: (params: { name: string; arguments?: Record<string, unknown> }) => Promise<unknown>;
  onopenlink: (params: { url: string }) => Promise<unknown>;
  onsizechange: () => void;
  onupdatemodelcontext: () => Promise<unknown>;
  onerror: (error: Error) => void;
  getAppVersion: () => { name?: string } | undefined;
  sendToolInput: (params: unknown) => Promise<void>;
  sendToolResult: (params: unknown) => Promise<void>;
  connect: (transport: unknown) => Promise<void>;
}

const seen = (page: Page) => page.evaluate(() => (window as unknown as { seen: Seen }).seen);

test.describe('the views inside a real MCP Apps host', () => {
  // One width is enough for the protocol.
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 1440, 'the wide screen only');

  for (const [name, html] of [
    ['dashboard', dashboardView],
    ['page', pageView],
    ['entry', entryView],
    ['upload', uploadView],
    ['document', documentView],
  ] as const) {
    test(`the ${name} view completes the handshake the specification asks for`, async ({
      page,
    }) => {
      await host(page, html(), {});
      await expect.poll(async () => (await seen(page)).initialized).toBe(true);
      const state = await seen(page);
      expect(state.app).toMatchObject({ name: 'jarvis-os-view' });
      expect(state.errors).toEqual([]);
    });
  }

  test('a dashboard greets the host, then draws the tool’s result', async ({ page }) => {
    const view = await host(page, dashboardView(), {
      title: 'Mes dépenses',
      spaces: ['Ama'],
      computedAt: '2026-11-29T10:00:00.000Z',
      widgets: [
        { title: 'Total', chart: 'number', columns: ['total'], rows: [{ total: '14500' }] },
        {
          title: 'Par poste',
          chart: 'bar',
          columns: ['poste', 'total'],
          rows: [
            { poste: 'Repas', total: '12000' },
            { poste: 'Transport', total: '2500' },
          ],
        },
      ],
    });
    await expect(view.getByRole('heading', { name: 'Mes dépenses' })).toBeVisible();
    await expect(view.getByText('Transport')).toBeVisible();
    const state = await seen(page);
    expect(state.initialized).toBe(true);
    expect(state.app?.name).toBe('jarvis-os-view');
    expect(state.sizes).toBeGreaterThan(0);
    expect(state.errors).toEqual([]);
  });

  test('an entry undoes a change by calling a tool through the host', async ({ page }) => {
    const entry = (title: string, undone: boolean) => ({
      spaceId: 'spc_1',
      space: 'Ama',
      entry: {
        id: 'ent_1',
        kind: 'Passeport',
        title,
        data: { expire: '2029-03-14' },
        origin: {},
        links: { out: [], in: [] },
      },
      history: [
        {
          id: 7,
          command: 'entry.update',
          actor: 'Ama',
          door: 'mcp',
          at: '2026-11-29T09:00:00.000Z',
          ...(undone ? { undoneBy: 8 } : {}),
        },
      ],
    });
    const view = await host(page, entryView(), entry('Passeport', false), {
      undo: {},
      show_entry: entry('Passeport (rétabli)', true),
    });
    await view.getByRole('button', { name: /annuler/i }).click();
    await expect(view.getByRole('heading', { name: 'Passeport (rétabli)' })).toBeVisible();
    const state = await seen(page);
    expect(state.calls.map((one) => one.name)).toEqual(['undo', 'show_entry']);
    expect(state.calls[0]!.arguments).toMatchObject({ journalId: 7, space: 'spc_1' });
  });

  test('a page opens an address through the host, not a window of its own', async ({ page }) => {
    const view = await host(page, pageView(), {
      id: 'ent_page',
      title: 'Boutiques',
      filters: [],
      blocks: [
        {
          block: 'table',
          title: 'Où acheter',
          columns: ['title', 'site'],
          rows: [{ title: 'Darty', site: 'https://www.darty.com/' }],
        },
      ],
    });
    await view.getByRole('link', { name: /darty\.com/ }).click();
    await expect.poll(async () => (await seen(page)).links).toEqual(['https://www.darty.com/']);
  });
});
