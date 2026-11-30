import { expect, it } from 'vitest';

import { loadProvenCapacity, PAYLOADS, successfulTps, type Workload } from './capacity';

const NOW = Date.parse('2026-02-01T00:00:00Z');
const DAY = 86_400_000;
const HTML = '<!doctype html><html></html>';

type Spec = {
  dir: string;
  mgas: number;
  daysAgo: number;
  comparable?: boolean;
  workload?: Workload;
  ref?: string | null;
  confirmed?: number;
  reverted?: number;
  tps?: number;
  delivered?: number;
  scenario?: string;
  benchmarkRun?: string;
  fail?: string;
  // false: written before the step pipeline, so no pipeline-result.json.
  pipeline?: boolean;
  missing?: string[];
  // Older load-test-result.json files have no block_latency.
  noLatency?: boolean;
  withinTarget?: boolean | null;
};

const LATENCY = { meanMs: 3, p50Ms: 2, p99Ms: 9, maxMs: 12 };
const STEPS = (s: Spec) => [
  { name: 'sequencer', enabled: true, status: 'passed', reason: null, durationSeconds: 900, outputs: {} },
  { name: 'validator_replay', enabled: true, status: s.comparable === false ? 'failed' : 'passed', reason: s.comparable === false ? 'replay mismatch' : null, durationSeconds: 130, outputs: {} },
  { name: 'da', enabled: true, status: 'passed', reason: null, durationSeconds: 20, outputs: { target: 14, blobsPerL1Slot: 15.5, blobTargetGasPerSecond: 1.9e8, withinTarget: s.withinTarget === undefined ? false : s.withinTarget } },
  { name: 'tee_proof', enabled: false, status: 'not-implemented', reason: 'needs a synthetic L1' },
];
const REPLAY = { blocksPerSecond: 36.4, newPayload: LATENCY, forkchoice: LATENCY, match: true, blocks: [{ number: 1 }] };
const PROOFS = {
  headLagBlocks: { samples: 3000, p50: 1, p99: 4, max: 9 },
  failedProbes: 0,
  methods: { debug_executePayload: { errors: 0, latency: LATENCY } },
  witnessBytes: { samples: 3000, p50: 4096, p99: 8192, max: 9000 },
};
const DA = { seconds: 600, gas_used: 6e10, transactions: 1e6, transaction_bytes: 1.5e8, frame_bytes: 6e7, gas_per_second: 1e8, bytes_per_gas: 0.001, compression_ratio: 2.5, blobs_per_l1_slot: 15.5, blob_fill: 0.98, blob_target_gas_per_second: 1.5e8 };
const STORAGE = {
  diskBudgetBytes: 45e12,
  archive: { growthBytesPerYear: 1e14, growthBound: 'lower', currentBytes: null, runwayYears: null, runwayBound: 'upper' },
  fullNode: { stateGrowthBytesPerYear: 1e10, historyFootprintBytes: 9e12, historyFootprintBound: 'lower', proofFootprintBytes: 2e12 },
};

// Run outputs are cached by outputDir across calls, so every test uses its own dirs.
function serve(specs: Spec[], host = 'https://bench.example') {
  const metadata = {
    runs: specs.map((s) => ({
      outputDir: s.dir,
      createdAt: new Date(NOW - s.daysAgo * DAY).toISOString(),
      testConfig: {
        BenchmarkRun: s.benchmarkRun ?? `run-${s.dir}`,
        ChainId: 8453,
        Scenario: s.scenario ?? `sustained-${s.mgas}mgas`,
        TransactionPayload: PAYLOADS[s.workload ?? 'mix'],
      },
      result: { success: true },
    })),
  };
  const fetchImpl = async (url: string) => {
    const path = url.replace(`${host}/output/`, '');
    if (path === 'metadata.json') return Response.json(metadata);
    const [dir, ...rest] = path.split('/');
    const file = rest.join('/');
    const s = specs.find((x) => x.dir === dir)!;
    if (s.fail === file) return new Response('error', { status: 500 });
    if (s.missing?.includes(file) || (file === 'pipeline-result.json' && s.pipeline === false)) return new Response(HTML);
    const delivered = (s.delivered ?? 1) * s.mgas;
    switch (file) {
      case 'validation.json': return Response.json({ comparable: s.comparable ?? true, reasons: [] });
      case 'load-test-result.json': return Response.json({
        throughput: { gps: delivered * 1e6, tps: s.tps ?? delivered * 10, total_submitted: 1000, total_confirmed: s.confirmed ?? 1000, total_reverted: s.reverted ?? 155 },
        ...(s.noLatency ? {} : { block_latency: { p50: { secs: 0, nanos: 205_382_593 }, p99: { secs: 1, nanos: 6_265_374 } } }),
      });
      case 'pipeline-result.json': return Response.json({ suite: 'synthetic', comparable: s.comparable ?? true, steps: STEPS(s) });
      case 'replay-result.json': return Response.json(REPLAY);
      case 'proof-node/replay-result.json': return Response.json({ ...REPLAY, blocksPerSecond: 20, proofs: PROOFS });
      case 'da-result.json': return Response.json(DA);
      case 'storage-growth.json': return Response.json(STORAGE);
    }
    if (s.ref === null) return new Response(HTML);
    return Response.json({ source: { repository: 'base/base', ref: s.ref ?? 'main', revision: `rev-${dir}` } });
  };
  return fetchImpl;
}

function load(specs: Spec[]) {
  return loadProvenCapacity('https://bench.example', serve(specs) as typeof fetch, NOW);
}

it('counts only pipeline runs built from main, with their steps, replays and DA result', async () => {
  const { current, unknown } = await load([
    { dir: 'main-100', mgas: 100, daysAgo: 3 },
    { dir: 'branch-html-200', mgas: 200, daysAgo: 2, ref: null },
    { dir: 'branch-ref-300', mgas: 300, daysAgo: 1, ref: 'feature' },
    { dir: 'pre-pipeline-400', mgas: 400, daysAgo: 1, pipeline: false },
  ]);
  expect(current.mix).toEqual({
    mgas: 100,
    atTop: true,
    run: {
      id: 'run-main-100',
      outputDir: 'main-100',
      workload: 'mix',
      mgas: 100,
      gps: 100e6,
      tps: 1000,
      reverted: 0.155,
      blockLatency: { p50Ms: 205.382593, p99Ms: 1006.265374 },
      passed: true,
      commit: 'rev-main-100',
      createdAt: NOW - 3 * DAY,
      steps: STEPS({ dir: '', mgas: 0, daysAgo: 0 }),
      replay: { blocksPerSecond: 36.4, newPayload: LATENCY, match: true },
      proofNode: { blocksPerSecond: 20, newPayload: LATENCY, match: true, proofs: PROOFS },
      da: { result: DA, target: 14, withinTarget: false },
      storage: STORAGE,
    },
  });
  expect(unknown).toEqual([]);
});

it('keeps each payload separate, with the latest DA run per payload', async () => {
  const { current, da, history, latestAt } = await load([
    { dir: 'pay-mix-400', mgas: 400, daysAgo: 3 },
    { dir: 'pay-b20-200', mgas: 200, daysAgo: 3, workload: 'payment' },
    { dir: 'pay-b20-300', mgas: 300, daysAgo: 2, workload: 'payment', delivered: 0.5 },
    { dir: 'pay-b20-old', mgas: 100, daysAgo: 20, workload: 'payment' },
    { dir: 'pay-swap-100', mgas: 100, daysAgo: 1, workload: 'swap', missing: ['da-result.json'] },
  ]);
  expect(current.mix).toMatchObject({ mgas: 400, run: { outputDir: 'pay-mix-400' } });
  expect(current.payment).toMatchObject({ mgas: 200, atTop: false, run: { tps: 2000 } });
  expect(current.swap).toMatchObject({ mgas: 100, run: { da: null } });
  expect(da.mix?.outputDir).toBe('pay-mix-400');
  expect(da.payment?.outputDir).toBe('pay-b20-300');
  expect(da.swap).toBeNull();
  expect(history.map((s) => s.mgas)).toEqual([400]);
  // The newest counting run, here one without a DA result.
  expect(latestAt).toBe(NOW - DAY);
});

it('fails a run whose pipeline step failed', async () => {
  const { current } = await load([
    { dir: 'step-100', mgas: 100, daysAgo: 3 },
    { dir: 'step-200', mgas: 200, daysAgo: 2, comparable: false },
  ]);
  expect(current.mix).toMatchObject({ mgas: 100, atTop: false });
});

it('keeps a run and its other details when only storage-growth.json fails', async () => {
  const { current, unknown } = await load([{ dir: 'storage-500', mgas: 100, daysAgo: 1, fail: 'storage-growth.json' }]);
  expect(current.mix?.run).toMatchObject({ storage: null, da: { target: 14 }, replay: { match: true } });
  expect(unknown).toEqual([]);
});

it('reads missing replay, proof-node and storage files as null, and an unjudged blob target as null', async () => {
  const { current } = await load([
    { dir: 'partial-100', mgas: 100, daysAgo: 1, missing: ['replay-result.json', 'proof-node/replay-result.json', 'storage-growth.json'], withinTarget: null },
  ]);
  expect(current.mix?.run).toMatchObject({ replay: null, proofNode: null, storage: null, da: { target: 14, withinTarget: null } });
});

it('ignores alias copies and non-sustained scenarios', async () => {
  const { current, unknown } = await load([
    { dir: 'cand-100', mgas: 100, daysAgo: 3 },
    { dir: 'cand-alias-400', mgas: 400, daysAgo: 2, benchmarkRun: 'mainnet-snapshot--latest' },
    { dir: 'cand-glam-200', mgas: 200, daysAgo: 2, scenario: 'glamsterdam-sustained-200mgas' },
    { dir: 'cand-scrape-400', mgas: 400, daysAgo: 2, scenario: 'sustained-400mgas-scrape200ms' },
  ]);
  expect(current.mix).toMatchObject({ mgas: 100, atTop: true });
  expect(unknown).toEqual([]);
});

it('lists the latest eligible jobs per workload and target independently', async () => {
  const { glamsterdamRuns, mainRuns, glamsterdamErrors } = await load([
    { dir: 'list-main-mix-150', mgas: 150, daysAgo: 2, tps: 2000, reverted: 0 },
    { dir: 'list-main-mix-200', mgas: 200, daysAgo: 1, tps: 2970, reverted: 0 },
    { dir: 'list-main-payment-300', mgas: 300, daysAgo: 1, workload: 'payment', tps: 1500, reverted: 0 },
    { dir: 'list-glam-mix-200', mgas: 200, daysAgo: 0, scenario: 'glamsterdam-sustained-200mgas', ref: 'glamsterdam', tps: 2238.2, reverted: 0 },
    { dir: 'list-glam-payment-250', mgas: 250, daysAgo: 0, workload: 'payment', scenario: 'glamsterdam-sustained-250mgas', ref: 'glamsterdam', tps: 1520, reverted: 0 },
  ]);

  expect(mainRuns.map(({ workload, mgas, outputDir }) => [workload, mgas, outputDir])).toEqual([
    ['mix', 150, 'list-main-mix-150'],
    ['mix', 200, 'list-main-mix-200'],
    ['payment', 300, 'list-main-payment-300'],
  ]);
  expect(glamsterdamRuns.map(({ workload, mgas, outputDir }) => [workload, mgas, outputDir])).toEqual([
    ['mix', 200, 'list-glam-mix-200'],
    ['payment', 250, 'list-glam-payment-250'],
  ]);
  expect(glamsterdamErrors).toBe(0);
});

it('keeps the two job lists separate from main proven capacity and selects the latest rate run', async () => {
  const { glamsterdamRuns, mainRuns, glamsterdamErrors, current, history, latestAt } = await load([
    { dir: 'main-mix-200-old', mgas: 200, daysAgo: 3 },
    { dir: 'main-mix-200-new', mgas: 200, daysAgo: 1, tps: 2200, reverted: 100 },
    { dir: 'main-payment-200', mgas: 200, daysAgo: 2, workload: 'payment' },
    { dir: 'glam-mix-200-old', mgas: 200, daysAgo: 2, scenario: 'glamsterdam-sustained-200mgas', ref: 'glamsterdam' },
    { dir: 'glam-mix-200-latest', mgas: 200, daysAgo: 0, scenario: 'glamsterdam-sustained-200mgas', ref: 'feature', comparable: false, tps: 2100, reverted: 100 },
    { dir: 'glam-payment-200', mgas: 200, daysAgo: 1, workload: 'payment', scenario: 'glamsterdam-sustained-200mgas', ref: 'glamsterdam' },
    { dir: 'glam-mix-300', mgas: 300, daysAgo: 1, scenario: 'glamsterdam-sustained-300mgas', ref: 'glamsterdam' },
    { dir: 'main-swap-200', mgas: 200, daysAgo: 1, workload: 'swap' },
  ]);

  expect(mainRuns.map(({ workload, outputDir }) => [workload, outputDir])).toEqual([
    ['mix', 'main-mix-200-new'],
    ['payment', 'main-payment-200'],
    ['swap', 'main-swap-200'],
  ]);
  expect(glamsterdamRuns.map(({ workload, outputDir }) => [workload, outputDir])).toEqual([
    ['mix', 'glam-mix-200-latest'],
    ['mix', 'glam-mix-300'],
    ['payment', 'glam-payment-200'],
  ]);
  expect(successfulTps(mainRuns[0])).toBe(1980);
  expect(successfulTps(glamsterdamRuns[0])).toBe(1890);
  expect(glamsterdamRuns[0].passed).toBe(false);
  expect(current.mix).toMatchObject({ mgas: 200, run: { outputDir: 'main-mix-200-new' } });
  expect(history.map(({ mgas }) => mgas)).toEqual([200]);
  expect(latestAt).toBe(NOW - DAY);
  expect(glamsterdamErrors).toBe(0);
});

it('omits a stale Glamsterdam job when the latest run cannot be loaded', async () => {
  const { glamsterdamRuns, mainRuns, glamsterdamErrors } = await load([
    { dir: 'failed-latest-main-200', mgas: 200, daysAgo: 1 },
    { dir: 'failed-latest-glam-old-200', mgas: 200, daysAgo: 3, scenario: 'glamsterdam-sustained-200mgas' },
    { dir: 'failed-latest-glam-new-200', mgas: 200, daysAgo: 0, scenario: 'glamsterdam-sustained-200mgas', fail: 'load-test-result.json' },
  ]);

  expect(glamsterdamRuns).toEqual([]);
  expect(mainRuns.map(({ outputDir }) => outputDir)).toEqual(['failed-latest-main-200']);
  expect(glamsterdamErrors).toBe(1);
});

it('keeps a loaded latest Glamsterdam job when only an older run fails', async () => {
  const { glamsterdamRuns, glamsterdamErrors } = await load([
    { dir: 'older-failure-main-200', mgas: 200, daysAgo: 1 },
    { dir: 'older-failure-glam-old-200', mgas: 200, daysAgo: 3, scenario: 'glamsterdam-sustained-200mgas', fail: 'load-test-result.json' },
    { dir: 'older-failure-glam-new-200', mgas: 200, daysAgo: 0, scenario: 'glamsterdam-sustained-200mgas' },
  ]);

  expect(glamsterdamRuns.map(({ outputDir }) => outputDir)).toEqual(['older-failure-glam-new-200']);
  expect(glamsterdamErrors).toBe(0);
});

it('computes successful TPS by excluding reverts from confirmed transactions, not all submissions', async () => {
  const { current } = await load([{ dir: 'success-tps-denominator', mgas: 100, daysAgo: 1, confirmed: 800, reverted: 100 }]);

  expect(current.mix?.run.reverted).toBe(0.125, 'reverts should be a share of confirmed transactions');
  expect(successfulTps(current.mix!.run)).toBe(875, 'successful TPS should exclude confirmed reverts from measured TPS');
});


it('fails runs that are not comparable or deliver under 95% of target', async () => {
  const { current } = await load([
    { dir: 'fail-100', mgas: 100, daysAgo: 3 },
    { dir: 'fail-120', mgas: 120, daysAgo: 3, delivered: 0.95 },
    { dir: 'fail-150', mgas: 150, daysAgo: 3, delivered: 0.94 },
    { dir: 'fail-200', mgas: 200, daysAgo: 3, comparable: false },
  ]);
  expect(current.mix).toMatchObject({ mgas: 120, atTop: false, run: { gps: 114e6 } });
});

it('ignores runs older than 14 days', async () => {
  const { current } = await load([
    { dir: 'window-100', mgas: 100, daysAgo: 13 },
    { dir: 'window-200', mgas: 200, daysAgo: 14 },
  ]);
  expect(current.mix).toMatchObject({ mgas: 100, atTop: true });
});

it('uses the latest run at each rate over an older pass', async () => {
  const { current } = await load([
    { dir: 'latest-100', mgas: 100, daysAgo: 5 },
    { dir: 'latest-200-old', mgas: 200, daysAgo: 4 },
    { dir: 'latest-200-new', mgas: 200, daysAgo: 1, comparable: false },
  ]);
  expect(current.mix).toMatchObject({ mgas: 100, atTop: false });
});

it('steps history when proven capacity changes, with compare links', async () => {
  const { history } = await load([
    { dir: 'hist-a', mgas: 100, daysAgo: 12 },
    { dir: 'hist-b', mgas: 200, daysAgo: 8 },
    { dir: 'hist-c', mgas: 200, daysAgo: 4, comparable: false },
  ]);
  expect(history).toEqual([
    { at: NOW - 12 * DAY, mgas: 100, commit: 'rev-hist-a', previousCommit: null, compareUrl: null },
    {
      at: NOW - 8 * DAY,
      mgas: 200,
      commit: 'rev-hist-b',
      previousCommit: 'rev-hist-a',
      compareUrl: 'https://github.com/base/base/compare/rev-hist-a...rev-hist-b',
    },
    {
      at: NOW - 4 * DAY,
      mgas: 100,
      commit: 'rev-hist-a',
      previousCommit: 'rev-hist-b',
      compareUrl: 'https://github.com/base/base/compare/rev-hist-b...rev-hist-a',
    },
  ]);
});

it('dates a drop when the higher pass ages out of the window', async () => {
  const { history } = await load([
    { dir: 'expire-200', mgas: 200, daysAgo: 20 },
    { dir: 'expire-100', mgas: 100, daysAgo: 10 },
  ]);
  expect(history.map(({ at, mgas }) => ({ at, mgas }))).toEqual([
    { at: NOW - 20 * DAY, mgas: 200 },
    { at: NOW - 6 * DAY, mgas: 100 },
  ]);
});

it('marks a run unknown when one of its files fails or its results are missing, keeping the rest', async () => {
  const { current, unknown } = await load([
    { dir: 'iso-100', mgas: 100, daysAgo: 3 },
    { dir: 'iso-200', mgas: 200, daysAgo: 2, fail: 'load-test-result.json' },
    { dir: 'iso-300', mgas: 300, daysAgo: 2, fail: 'da-result.json' },
    { dir: 'iso-400', mgas: 400, daysAgo: 2, missing: ['validation.json'] },
  ]);
  // A failed detail file leaves the run counted, without its details.
  expect(current.mix).toMatchObject({ mgas: 300, atTop: true, run: { replay: null, da: null } });
  expect(unknown.toSorted()).toEqual(['iso-200', 'iso-300', 'iso-400']);
});

it('fetches replay, proof-node and DA files only for proven and latest-DA runs', async () => {
  const fetched: string[] = [];
  const metadata = { runs: ['sel-100', 'sel-200', 'sel-300'].map((dir, i) => ({
    outputDir: dir, createdAt: new Date(NOW - (3 - i) * DAY).toISOString(),
    testConfig: { BenchmarkRun: dir, ChainId: 8453, Scenario: `sustained-${(i + 1) * 100}mgas`, TransactionPayload: 'mainnet-mix' },
  })) };
  const fetchImpl = async (url: string) => {
    const path = url.replace('https://bench.example/output/', '');
    if (path === 'metadata.json') return Response.json(metadata);
    fetched.push(path);
    const [dir, ...rest] = path.split('/');
    const s: Spec = { dir, mgas: Number(dir.slice(4)), daysAgo: 0, comparable: dir !== 'sel-300' };
    const file = rest.join('/');
    if (file === 'validation.json') return Response.json({ comparable: s.comparable });
    if (file === 'load-test-result.json') return Response.json({ throughput: { gps: s.mgas * 1e6, tps: 1 } });
    if (file === 'pipeline-result.json') return Response.json({ steps: STEPS(s) });
    if (file === 'provenance.json') return Response.json({ source: { ref: 'main', revision: 'r' } });
    return Response.json(file === 'da-result.json' ? DA : REPLAY);
  };
  const { current, da } = await loadProvenCapacity('https://bench.example', fetchImpl as typeof fetch, NOW);
  expect(current.mix?.run.outputDir).toBe('sel-200');
  // Without submitted and reverted totals, nothing counts as reverted.
  expect(current.mix?.run.reverted).toBe(0);
  expect(da.mix?.outputDir).toBe('sel-300');
  const details = fetched.filter((p) => /replay-result|da-result/.test(p)).map((p) => p.split('/')[0]);
  expect([...new Set(details)].toSorted()).toEqual(['sel-200', 'sel-300']);
});

it('merges runs from every comma-separated host and reads each run from its own host', async () => {
  const one = serve([{ dir: 'multi-one-200', mgas: 200, daysAgo: 2 }], 'https://bench-1.example');
  const two = serve([{ dir: 'multi-two-400', mgas: 400, daysAgo: 1 }], 'https://bench-2.example');
  const fetched: string[] = [];
  const fetchImpl = async (url: string) => {
    fetched.push(url);
    return url.startsWith('https://bench-2.example/') ? two(url) : one(url);
  };
  const { current, mainRuns } = await loadProvenCapacity('https://bench-1.example, https://bench-2.example/', fetchImpl as typeof fetch, NOW);

  expect(current.mix?.mgas).toBe(400);
  expect(current.mix?.run.outputDir).toBe('multi-two-400');
  expect(mainRuns.map((r) => r.outputDir).sort()).toEqual(['multi-one-200', 'multi-two-400']);
  expect(fetched.filter((u) => u.includes('/multi-two-400/')).every((u) => u.startsWith('https://bench-2.example/output/'))).toBe(true);
  expect(fetched.filter((u) => u.includes('/multi-one-200/')).every((u) => u.startsWith('https://bench-1.example/output/'))).toBe(true);
});

it('fails when any host index cannot be loaded', async () => {
  const one = serve([{ dir: 'multi-ok-200', mgas: 200, daysAgo: 1 }], 'https://bench-1.example');
  const fetchImpl = async (url: string) => (url.startsWith('https://bench-2.example/') ? new Response('down', { status: 503 }) : one(url));

  await expect(loadProvenCapacity('https://bench-1.example,https://bench-2.example', fetchImpl as typeof fetch, NOW)).rejects.toThrow('https://bench-2.example/output/');
});

it('revalidates the run index instead of trusting a cached copy', async () => {
  const inits = new Map<string, RequestInit | undefined>();
  const fetchImpl = async (url: string, init?: RequestInit) => {
    inits.set(url, init);
    return Response.json({ runs: [] });
  };
  await loadProvenCapacity('https://bench.example', fetchImpl as typeof fetch, NOW);
  expect(inits.get('https://bench.example/output/metadata.json')?.cache).toBe('no-cache');
});

it('reads block latency from load-test-result.json as milliseconds, and its absence as null', async () => {
  const { current } = await load([
    { dir: 'latency-100', mgas: 100, daysAgo: 1 },
    { dir: 'old-200', mgas: 200, daysAgo: 1, noLatency: true, workload: 'swap' },
  ]);
  expect(current.mix?.run.blockLatency).toEqual({ p50Ms: 205.382593, p99Ms: 1006.265374 });
  expect(current.swap?.run.blockLatency).toBeNull();
});
