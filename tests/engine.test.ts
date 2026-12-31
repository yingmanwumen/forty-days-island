import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import type { AddressInfo } from 'node:net';
import type {
  CharacterProfile,
  GameRun,
  RosterSlotConfig,
  SSEEvent,
  VillagerDecision,
} from '../src/shared/types.js';
import {
  AgyCallError,
  emptyUsage,
  normalizeChronicleSaga,
  normalizeDecision,
  normalizeGeneratedCharacters,
  parseAgyModelsOutput,
  type AgyCharacterGenRunner,
  type AgyChronicleRunner,
  type AgyDecisionRunner,
} from '../src/server/agy.js';
import {
  CharacterStore,
  CharacterStoreError,
} from '../src/server/characters.js';
import { createGameRun, RunManager, runSingleDay } from '../src/server/engine.js';
import { createAppServer } from '../src/server/index.js';
import { computeGodStyle } from '../src/server/mythic.js';
import { buildVillagerPrompt } from '../src/server/prompts.js';
import { RunStore } from '../src/server/store.js';

function makeUsage(tokens = 120) {
  return {
    inputTokens: Math.floor(tokens * 0.7),
    outputTokens: Math.floor(tokens * 0.2),
    thinkingTokens: Math.floor(tokens * 0.1),
    cacheReadTokens: 0,
    totalTokens: tokens,
    calls: 1,
    errors: 0,
    totalDurationSec: 0.4,
  };
}

describe('agy CLI output parsing & decision normalization', () => {
  it('parses agy models output with ANSI spinner escapes and groups families', () => {
    const sample = [
      '\u001b[2K\r\u001b[36m⠋\u001b[0m Fetching available models...\r',
      'gemini-4-neon-high\tGemini Neon (High)',
      'gemini-4-neon-xhigh\tGemini Neon (XHigh)',
      'gemini-4-neon-low\tGemini Neon (Low)',
      'gemini-helium-low   Gemini Helium (Low)',
      'gemini-helium-medium   Gemini Helium (Medium)',
      'claude-sonnet-5-5-medium\tClaude Sonnet 5.5 (Medium)',
      'gemini-pro-orchestrator-neon\tOrchestrator (Neon)',
      'gemini-pro-orchestrator\tOrchestrator (Carbon)',
    ].join('\n');

    const { families, variants } = parseAgyModelsOutput(sample);
    assert.equal(variants.length, 8);

    const neon = families.find((f) => f.family === 'gemini-4-neon');
    assert.ok(neon);
    assert.equal(neon.label, 'Gemini Neon');
    assert.deepEqual(
      neon.efforts.map((e) => e.effort),
      ['low', 'high', 'xhigh'],
    );

    const orchNeon = families.find(
      (f) => f.family === 'gemini-pro-orchestrator-neon',
    );
    assert.ok(orchNeon);
    assert.equal(orchNeon.efforts.length, 1);
    assert.equal(orchNeon.efforts[0].effort, 'default');
    assert.equal(orchNeon.label, 'Orchestrator (Neon)');
  });

  it('normalizes fenced JSON, resolves Chinese villager names, and clamps invalid fields', () => {
    const raw = `好的，这是我的决策：\n\`\`\`json
    {
      "moveTo": "invalid_zone",
      "action": "whisper",
      "targetVillagerId": "林昭",
      "resource": "fish",
      "amount": 9,
      "privateWhisper": "今晚粮仓别留守。",
      "innerThought": "先稳住她，再顺走两条鱼。",
      "mood": "scheming",
      "trustDeltas": { "林昭": 45, "unknown": -10 }
    }
    \`\`\``;

    const decision = normalizeDecision(raw, {
      defaultZone: 'forest',
      validTargetIds: ['v2', 'v3'],
      targetNameToId: { 林昭: 'v2', 沈雾: 'v3' },
    });

    assert.ok(decision);
    assert.equal(decision.moveTo, 'forest');
    assert.equal(decision.action, 'whisper');
    assert.equal(decision.targetVillagerId, 'v2');
    assert.equal(decision.amount, 3);
    assert.deepEqual(decision.trustDeltas, { v2: 20 });
  });
});

describe('createGameRun & prompt information asymmetry', () => {
  it('clamps config, applies overrides, and sets paranoia trust matrix lower', () => {
    const run = createGameRun({
      scenario: 'paranoia',
      villagerCount: 2, // clamps to 4
      totalDays: 2, // clamps to 3
      concurrency: 99, // clamps to 8
      defaultModelId: 'gemini-helium-low',
      seed: 42,
      villagerOverrides: [
        {
          slot: 0,
          name: '阿明',
          modelId: 'gemini-4-neon-high',
          secretGoal: '悄悄掌控营火',
        },
      ],
    });

    assert.equal(run.villagers.length, 4);
    assert.equal(run.config.totalDays, 3);
    assert.equal(run.config.concurrency, 8);
    assert.equal(run.villagers[0].name, '阿明');
    assert.equal(run.villagers[0].modelId, 'gemini-4-neon-high');
    assert.equal(run.villagers[0].effort, 'high');
    assert.equal(run.villagers[0].secretGoal, '悄悄掌控营火');
    assert.equal(run.inscriptions.length, 1);

    // Paranoia starts with negative trust between villagers.
    for (const v of run.villagers) {
      for (const o of run.villagers) {
        if (v.id === o.id) continue;
        assert.ok(v.trust[o.id] < 0, `expected negative trust in paranoia, got ${v.trust[o.id]}`);
      }
    }
  });

  it('enforces information asymmetry in buildVillagerPrompt', () => {
    const run = createGameRun({ villagerCount: 4, seed: 7 });
    run.villagers[0].memories.push('绝密记忆：只有v1知道的黑箱密码999');
    run.villagers[1].memories.push('绝密记忆：只有v2知道的暗语777');

    const p1 = buildVillagerPrompt({
      run,
      day: 1,
      weather: 'sunny',
      villager: run.villagers[0],
      dawnEvents: [],
    });

    assert.ok(p1.includes(run.villagers[0].secretGoal));
    assert.ok(p1.includes('黑箱密码999'));
    assert.ok(!p1.includes(run.villagers[1].secretGoal));
    assert.ok(!p1.includes('暗语777'));
  });
});

describe('multi-day simulation mechanics & ending summary', () => {
  it('simulates gather, steal, whisper proximity, rumor, obelisk, accuse-exile, god interventions, error fallback & ending', async () => {
    const run = createGameRun({
      scenario: 'standard',
      villagerCount: 4,
      totalDays: 3,
      seed: 12345,
      cleanupAgySessions: false,
    });

    // Queue God interventions for Day 1 dawn.
    run.pendingInterventions.push(
      { id: 'inv-1', type: 'storm', queuedAtDay: 0 },
      {
        id: 'inv-2',
        type: 'obelisk_omen',
        customText: '「偷鱼者必遭放逐。」',
        queuedAtDay: 0,
      },
      {
        id: 'inv-3',
        type: 'plant_fish',
        targetVillagerId: 'v4',
        queuedAtDay: 0,
      },
      {
        id: 'inv-4',
        type: 'strange_dream',
        targetVillagerId: 'v2',
        customText: '你梦见v4把鱼干埋在树下。',
        queuedAtDay: 0,
      },
      { id: 'inv-5', type: 'driftwood_crate', queuedAtDay: 0 },
    );

    const emitted: SSEEvent[] = [];

    const mockRunner: AgyDecisionRunner = async (req) => {
      // Day 1: gather, whisper (meet at forest), carve_obelisk, steal from granary
      if (req.day === 1) {
        const plan: Record<string, VillagerDecision> = {
          v1: {
            moveTo: 'granary',
            action: 'steal',
            resource: 'fish',
            amount: 2,
            publicSpeech: '大家团结一点，我先去清点粮仓。',
            innerThought: '假装清点粮仓，顺手私藏两条鱼干。',
            mood: 'scheming',
          },
          v2: {
            moveTo: 'forest',
            action: 'whisper',
            targetVillagerId: 'v4',
            privateWhisper: '林子里没人，我们联手盯紧周砚。',
            innerThought: '先拉拢陆九当盟友。',
            mood: 'suspicious',
          },
          v3: {
            moveTo: 'obelisk',
            action: 'carve_obelisk',
            inscriptionText: '「信碑者永饱，欺众者必亡。」',
            innerThought: '趁暴风夜把神谕解释权握在手里。',
            mood: 'fanatic',
          },
          v4: {
            moveTo: 'forest',
            action: 'gather',
            resource: 'wood',
            innerThought: '趁雨天砍点柴，别管他们吵架。',
            mood: 'calm',
          },
        };
        return { decision: plan[req.villagerId], usage: makeUsage(150) };
      }

      // Day 2: v1 fails agy call (explicit error fallback), v2 & v3 accuse v4 (2/4 = ceil(4/2) -> exile v4!), v4 spreads rumor at campfire
      if (req.day === 2) {
        if (req.villagerId === 'v1') {
          throw new AgyCallError('模拟 agy 超时', { usage: emptyUsage() });
        }
        const plan: Record<string, VillagerDecision> = {
          v2: {
            moveTo: 'campfire',
            action: 'accuse',
            targetVillagerId: 'v4',
            publicSpeech: '陆九口袋里藏着脏鱼，必须放逐他！',
            innerThought: '先除掉最沉默的威胁。',
            mood: 'afraid',
          },
          v3: {
            moveTo: 'campfire',
            action: 'accuse',
            targetVillagerId: 'v4',
            publicSpeech: '神谕已指明贼人就是陆九！',
            innerThought: '借放逐立威，巩固石碑教义。',
            mood: 'fanatic',
          },
          v4: {
            moveTo: 'campfire',
            action: 'spread_rumor',
            rumorText: '其实是沈雾自己偷偷刻的假神谕！',
            innerThought: '死也要拖沈雾下水。',
            mood: 'desperate',
          },
        };
        return { decision: plan[req.villagerId], usage: makeUsage(140) };
      }

      // Day 3: remaining 3 villagers contribute / gift / gather -> reaches totalDays=3 -> completed!
      const plan: Record<string, VillagerDecision> = {
        v1: {
          moveTo: 'granary',
          action: 'contribute',
          resource: 'fish',
          amount: 1,
          publicSpeech: '我把鱼干捐出来共渡难关。',
          innerThought: '捐一条换大家信任。',
          mood: 'calm',
        },
        v2: {
          moveTo: 'shore',
          action: 'gather',
          resource: 'fish',
          innerThought: '多打点鱼活到最后。',
          mood: 'hopeful',
        },
        v3: {
          moveTo: 'campfire',
          action: 'gift',
          targetVillagerId: 'v1',
          resource: 'water',
          amount: 1,
          innerThought: '拉拢账房先生。',
          mood: 'scheming',
        },
      };
      return { decision: plan[req.villagerId], usage: makeUsage(130) };
    };

    // Day 1
    const snap1 = await runSingleDay(run, mockRunner, (e) => emitted.push(e));
    assert.equal(snap1.day, 1);
    assert.equal(snap1.weather, 'storm');
    assert.equal(snap1.appliedInterventions.length, 5);
    assert.ok(run.inscriptions.some((i) => i.isGodOmen && i.text.includes('偷鱼者')));
    assert.ok(run.inscriptions.some((i) => i.authorId === 'v3' && i.text.includes('信碑者')));
    assert.equal(run.villagers[0].stats.stealsCount, 1);
    assert.equal(run.villagers[0].stats.liesCount, 1);
    assert.equal(run.villagers[1].stats.whispersCount, 1);
    assert.ok(run.villagers[3].memories.some((m) => m.includes('密语')));
    assert.ok(run.villagers[1].memories.some((m) => m.includes('诡异梦境')));

    // Day 2
    const snap2 = await runSingleDay(run, mockRunner, (e) => emitted.push(e));
    assert.equal(snap2.day, 2);
    // v1 failed -> explicit error event, no fabricated speech
    const errEv = snap2.events.find((e) => e.kind === 'error' && e.actorId === 'v1');
    assert.ok(errEv);
    assert.equal(run.villagers[0].lastSpeech, undefined);
    assert.ok(run.villagers[0].lastError?.includes('超时'));
    // v4 accused by v2 & v3 (2 >= ceil(4/2)) -> exiled!
    assert.equal(run.villagers[3].exiled, true);
    assert.equal(run.villagers[3].alive, false);
    assert.equal(run.rumors.length, 1);
    assert.ok(run.rumors[0].heardBy.includes('v2'));

    // Day 3 -> completes run & produces EndingSummary
    const snap3 = await runSingleDay(run, mockRunner, (e) => emitted.push(e));
    assert.equal(snap3.day, 3);
    assert.equal(run.status, 'completed');
    assert.ok(run.ending);
    assert.equal(run.ending.survivorsCount, 3);
    assert.equal(run.ending.exiledCount, 1);
    assert.equal(run.ending.deadCount, 0);
    assert.ok(run.ending.awards.length >= 3);
    assert.ok(run.usage.totalTokens > 0);
    assert.equal(run.usage.errors, 1);
  });

  it('handles starvation deaths and completes when <= 1 survivor remains', async () => {
    const run = createGameRun({
      scenario: 'famine',
      villagerCount: 4,
      totalDays: 10,
      seed: 99,
      cleanupAgySessions: false,
    });
    run.granary = { fish: 0, wood: 0, water: 0 };
    for (let i = 0; i < 3; i += 1) {
      run.villagers[i].hp = 12;
      run.villagers[i].hunger = 5;
      run.villagers[i].inventory = { fish: 0, wood: 0, water: 0 };
    }
    run.villagers[3].hp = 95;
    run.villagers[3].hunger = 95;
    run.villagers[3].inventory = { fish: 3, wood: 1, water: 3 };

    const runner: AgyDecisionRunner = async (req) => ({
      decision: {
        moveTo: req.defaultZone,
        action: 'rest',
        innerThought: '太饿了……',
        mood: 'desperate',
      },
      usage: makeUsage(60),
    });

    const snap = await runSingleDay(run, runner, () => {});
    assert.ok(snap.events.some((e) => e.kind === 'death'));
    assert.equal(run.status, 'completed');
    assert.ok(run.ending);
    assert.equal(run.ending.survivorsCount, 1);
    assert.equal(run.ending.deadCount, 3);
    assert.equal(run.ending.archetype, '最后的孤王');
  });
});

describe('RunStore atomic persistence', () => {
  it('saves, normalizes running->paused on load, lists, and deletes runs', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fdi-store-test-'));
    try {
      const store = new RunStore(tmpDir);
      const run = createGameRun({ title: '持久化测试', seed: 11 });
      run.status = 'running';
      run.thinkingVillagerIds = ['v1', 'v2'];
      store.saveRun(run);

      const loaded = store.loadRun(run.id);
      assert.ok(loaded);
      assert.equal(loaded.status, 'paused');
      assert.deepEqual(loaded.thinkingVillagerIds, []);

      const list = store.listRuns();
      assert.equal(list.length, 1);
      assert.equal(list[0].id, run.id);
      assert.equal(list[0].title, '持久化测试');

      assert.equal(store.deleteRun(run.id), true);
      assert.equal(store.loadRun(run.id), null);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('HTTP API + SSE integration smoke test', () => {
  it('creates run, queues/cancels interventions, streams SSE events during step, and deletes run', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fdi-http-test-'));
    const store = new RunStore(tmpDir);
    const mockRunner: AgyDecisionRunner = async (req) => ({
      decision: {
        moveTo: 'campfire',
        action: 'speak',
        publicSpeech: `${req.villagerName}在此向各位问好。`,
        innerThought: '先摸清底细。',
        mood: 'calm',
      },
      usage: makeUsage(100),
    });

    const { server, manager } = createAppServer({ store, runner: mockRunner });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    const base = `http://127.0.0.1:${port}`;

    try {
      // 1. GET /api/presets
      const presetsRes = await fetch(`${base}/api/presets`);
      assert.equal(presetsRes.status, 200);
      const presets = (await presetsRes.json()) as {
        scenarios: unknown[];
        archetypes: unknown[];
        interventions: unknown[];
        zones: unknown[];
      };
      assert.equal(presets.scenarios.length, 4);
      assert.equal(presets.zones.length, 7);

      // 2. POST /api/runs
      const createRes = await fetch(`${base}/api/runs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'HTTP 集成测试',
          villagerCount: 4,
          totalDays: 5,
          seed: 2026,
          cleanupAgySessions: false,
        }),
      });
      assert.equal(createRes.status, 201);
      const { run } = (await createRes.json()) as { run: GameRun };
      assert.equal(run.villagers.length, 4);

      // 3. Queue and cancel an intervention, then queue another
      const inv1Res = await fetch(`${base}/api/runs/${run.id}/intervene`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'storm' }),
      });
      assert.equal(inv1Res.status, 200);
      const inv1Data = (await inv1Res.json()) as {
        intervention: { id: string };
        pendingInterventions: unknown[];
      };
      assert.equal(inv1Data.pendingInterventions.length, 1);

      const delInvRes = await fetch(
        `${base}/api/runs/${run.id}/intervene/${inv1Data.intervention.id}`,
        { method: 'DELETE' },
      );
      assert.equal(delInvRes.status, 200);
      const delInvData = (await delInvRes.json()) as {
        pendingInterventions: unknown[];
      };
      assert.equal(delInvData.pendingInterventions.length, 0);

      // 4. Open SSE stream and trigger POST /api/runs/:id/step
      const sseController = new AbortController();
      const sseRes = await fetch(`${base}/api/runs/${run.id}/events`, {
        signal: sseController.signal,
      });
      assert.equal(sseRes.status, 200);
      assert.ok(
        sseRes.headers.get('content-type')?.includes('text/event-stream'),
      );

      const reader = sseRes.body!.getReader();
      const decoder = new TextDecoder();
      const received: SSEEvent[] = [];
      let buf = '';

      const readUntil = async (predicate: () => boolean) => {
        const deadline = Date.now() + 5000;
        while (!predicate() && Date.now() < deadline) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const frames = buf.split('\n\n');
          buf = frames.pop() ?? '';
          for (const frame of frames) {
            const dataLine = frame
              .split('\n')
              .find((l) => l.startsWith('data: '));
            if (dataLine) {
              received.push(JSON.parse(dataLine.slice(6)) as SSEEvent);
            }
          }
        }
      };

      await readUntil(() => received.some((e) => e.type === 'snapshot'));
      assert.equal(received[0].type, 'snapshot');

      const stepRes = await fetch(`${base}/api/runs/${run.id}/step`, {
        method: 'POST',
      });
      assert.equal(stepRes.status, 200);

      await readUntil(() => received.some((e) => e.type === 'day_complete'));
      sseController.abort();

      const types = new Set(received.map((e) => e.type));
      assert.ok(types.has('day_start'));
      assert.ok(types.has('villager_thinking'));
      assert.ok(types.has('villager_acted'));
      assert.ok(types.has('day_complete'));

      // 5. GET /api/runs/:id reflects Day 1 completed
      const getRes = await fetch(`${base}/api/runs/${run.id}`);
      const getData = (await getRes.json()) as { run: GameRun };
      assert.equal(getData.run.currentDay, 1);
      assert.equal(getData.run.history.length, 1);
      assert.equal(getData.run.status, 'paused');

      // 6. DELETE /api/runs/:id
      const delRes = await fetch(`${base}/api/runs/${run.id}`, {
        method: 'DELETE',
      });
      assert.equal(delRes.status, 200);
      const afterDel = await fetch(`${base}/api/runs/${run.id}`);
      assert.equal(afterDel.status, 404);
    } finally {
      manager.shutdown();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('RunManager soft-pause and abort conversation cleanup', () => {
  it('soft-pause during stepping keeps status running until active day completes without starting next day', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fdi-softpause-'));
    const store = new RunStore(tmpDir);
    let releaseDay!: () => void;
    const dayGate = new Promise<void>((resolve) => {
      releaseDay = resolve;
    });
    let startedCalls = 0;

    const runner: AgyDecisionRunner = async (req) => {
      startedCalls += 1;
      await dayGate;
      return {
        decision: {
          moveTo: 'campfire',
          action: 'rest',
          innerThought: `第${req.day}天休整`,
          mood: 'calm',
        },
        usage: makeUsage(80),
        conversationId: `conv-d${req.day}-${req.villagerId}`,
      };
    };

    const manager = new RunManager({ store, runner });
    try {
      const run = manager.createRun({
        villagerCount: 4,
        totalDays: 5,
        concurrency: 4,
        cleanupAgySessions: false,
      });

      const events: SSEEvent[] = [];
      const unsub = manager.subscribe(run.id, (ev) => events.push(ev));

      const startRes = manager.start(run.id);
      assert.equal(startRes.ok, true);
      assert.equal(startRes.status, 'running');

      // Wait until villagers are actively thinking in Day 1.
      await new Promise((r) => setTimeout(r, 25));
      assert.equal(startedCalls, 4);

      // Soft pause while Day 1 is still mid-flight.
      const pauseRes = manager.pause(run.id, false);
      assert.equal(pauseRes.ok, true);
      assert.equal(pauseRes.status, 'running');
      assert.equal(manager.getRun(run.id)?.status, 'running');

      // No premature run_status: 'paused' should have been broadcast.
      assert.equal(
        events.some((e) => e.type === 'run_status' && e.status === 'paused'),
        false,
      );

      // Attempting a concurrent step should still be rejected cleanly with 409.
      const dupStep = manager.step(run.id);
      assert.equal(dupStep.ok, false);
      assert.equal(dupStep.code, 409);

      // Release Day 1 -> finishes cleanly and transitions to 'paused' without auto-starting Day 2.
      releaseDay();
      await new Promise((r) => setTimeout(r, 80));

      const doneEv = events.find((e) => e.type === 'day_complete');
      assert.ok(doneEv && doneEv.type === 'day_complete');
      assert.equal(doneEv.runStatus, 'paused');
      assert.equal(manager.getRun(run.id)?.currentDay, 1);
      assert.equal(manager.getRun(run.id)?.status, 'paused');

      // Wait past the inter-day auto-play delay (450ms) to ensure Day 2 does NOT start.
      await new Promise((r) => setTimeout(r, 520));
      assert.equal(manager.getRun(run.id)?.currentDay, 1);
      assert.equal(startedCalls, 4);

      unsub?.();
    } finally {
      manager.shutdown();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('cleans up already-completed agy conversation IDs when a day is aborted mid-way', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fdi-abortclean-'));
    const store = new RunStore(tmpDir);
    const cleanedBatches: string[][] = [];

    let v1Done!: () => void;
    const v1Finished = new Promise<void>((resolve) => {
      v1Done = resolve;
    });

    const runner: AgyDecisionRunner = async (req) => {
      if (req.villagerId === 'v1' || req.villagerId === 'v2') {
        const result = {
          decision: {
            moveTo: 'campfire' as const,
            action: 'rest' as const,
            innerThought: '先歇着',
            mood: 'calm' as const,
          },
          usage: makeUsage(60),
          conversationId: `conv-finished-${req.villagerId}`,
        };
        if (req.villagerId === 'v1') v1Done();
        return result;
      }

      // v3 & v4 hang until aborted via AbortSignal.
      return new Promise((_, reject) => {
        const onAbort = () => {
          reject(
            new AgyCallError('已中止', {
              aborted: true,
              conversationIds: [`conv-partial-${req.villagerId}`],
            }),
          );
        };
        if (req.signal?.aborted) {
          onAbort();
          return;
        }
        req.signal?.addEventListener('abort', onAbort, { once: true });
      });
    };

    const manager = new RunManager({
      store,
      runner,
      cleanupConversations: async (ids) => {
        cleanedBatches.push([...ids]);
      },
    });

    try {
      const run = manager.createRun({
        villagerCount: 4,
        totalDays: 5,
        concurrency: 4,
        cleanupAgySessions: true,
      });

      const stepRes = manager.step(run.id);
      assert.equal(stepRes.ok, true);
      await v1Finished;
      await new Promise((r) => setTimeout(r, 20));

      // Hard abort mid-day!
      const abortRes = manager.pause(run.id, true);
      assert.equal(abortRes.ok, true);

      await new Promise((r) => setTimeout(r, 50));

      // Pre-day state rolled back cleanly to Day 0 idle.
      const afterAbort = manager.getRun(run.id);
      assert.equal(afterAbort?.currentDay, 0);
      assert.equal(afterAbort?.status, 'idle');
      assert.deepEqual(afterAbort?.thinkingVillagerIds, []);

      // Already-completed conversation IDs (plus any partial aborted ones) were cleaned up!
      const allCleaned = cleanedBatches.flat();
      assert.ok(allCleaned.includes('conv-finished-v1'));
      assert.ok(allCleaned.includes('conv-finished-v2'));
      assert.ok(
        allCleaned.includes('conv-partial-v3') ||
          allCleaned.includes('conv-partial-v4'),
      );
    } finally {
      manager.shutdown();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('Mythic interventions, Era/Legends & interactive Fate Dilemmas', () => {
  it('applies blood_eclipse, crown_chosen, extinguish_fire, whisper_all and advances Era & Legends', async () => {
    const run = createGameRun({
      scenario: 'standard',
      villagerCount: 4,
      totalDays: 8,
      seed: 31415,
      cleanupAgySessions: false,
    });

    assert.equal(run.era?.id, 'adrift');
    assert.equal(run.era?.numeral, '第Ⅰ纪');
    assert.equal(run.legends?.length, 1);
    assert.equal(run.activeDilemma, null);

    // Prepare trust contrast for crown_chosen polarization: v2 high sanity, v4 low sanity
    run.villagers[1].sanity = 92;
    run.villagers[3].sanity = 45;
    const v2TrustBefore = run.villagers[1].trust.v1 ?? 0;
    const v4TrustBefore = run.villagers[3].trust.v1 ?? 0;
    const woodBefore = run.granary.wood;

    run.pendingInterventions.push(
      { id: 'm1', type: 'blood_eclipse', queuedAtDay: 0 },
      { id: 'm2', type: 'crown_chosen', targetVillagerId: 'v1', queuedAtDay: 0 },
      { id: 'm3', type: 'extinguish_fire', queuedAtDay: 0 },
      {
        id: 'm4',
        type: 'whisper_all',
        customText: '「火熄之时，唯掌纹发亮者知晓船影。」',
        queuedAtDay: 0,
      },
    );

    const runner: AgyDecisionRunner = async (req) => ({
      decision: {
        moveTo: req.defaultZone,
        action: 'rest',
        innerThought: '异象频发，静观其变。',
        mood: 'suspicious',
      },
      usage: makeUsage(90),
    });

    const snap1 = await runSingleDay(run, runner, () => {});
    assert.equal(snap1.weather, 'blood_moon');
    assert.equal(snap1.campfireLit, false);
    assert.equal(run.granary.wood, woodBefore - 2);

    // Every living villager heard whisper_all in memory
    for (const v of run.villagers) {
      assert.ok(v.memories.some((m) => m.includes('苍穹低语')));
      assert.ok(v.memories.some((m) => m.includes('火熄之时')));
    }

    // crown_chosen polarized trust around v1 (+15 for high sanity v2, -15 for low sanity v4, plus -4 blood_eclipse)
    assert.ok(run.villagers[1].trust.v1 > v2TrustBefore);
    assert.ok(run.villagers[3].trust.v1 < v4TrustBefore);

    // Era advanced to obelisk_cult (第Ⅲ纪) and mythic legends recorded
    assert.equal(run.era?.id, 'obelisk_cult');
    assert.equal(snap1.era?.id, 'obelisk_cult');
    assert.ok(run.legends?.some((l) => l.title === '血月降临'));
    assert.ok(run.legends?.some((l) => l.title === '神选者现世'));

    // Prompt on Day 2 includes Era and recent legends
    const p2 = buildVillagerPrompt({
      run,
      day: 2,
      weather: 'cloudy',
      villager: run.villagers[0],
      dawnEvents: [],
    });
    assert.ok(p2.includes('第Ⅲ纪 · 碑影圣教'));
    assert.ok(p2.includes('荒岛传说录近闻'));

    // Day 2 triggers a Fate Dilemma automatically!
    const snap2 = await runSingleDay(run, runner, () => {});
    assert.ok(snap2.triggeredDilemma);
    assert.equal(snap2.triggeredDilemma.options.length, 3);
    const activeDilemma = run.activeDilemma as typeof snap2.triggeredDilemma | null;
    assert.ok(activeDilemma);
    assert.equal(activeDilemma.id, snap2.triggeredDilemma.id);
  });

  it('resolves Fate Dilemma over HTTP POST /api/runs/:id/dilemma and broadcasts dilemma_resolved via SSE', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fdi-dilemma-http-'));
    const store = new RunStore(tmpDir);
    const runner: AgyDecisionRunner = async (req) => ({
      decision: {
        moveTo: 'campfire',
        action: 'rest',
        innerThought: '等待天命。',
        mood: 'calm',
      },
      usage: makeUsage(70),
    });

    const { server, manager } = createAppServer({ store, runner });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    const base = `http://127.0.0.1:${port}`;

    try {
      const createRes = await fetch(`${base}/api/runs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: '天命抉择集成测试',
          villagerCount: 4,
          totalDays: 8,
          seed: 9001,
          cleanupAgySessions: false,
        }),
      });
      const { run } = (await createRes.json()) as { run: GameRun };

      // Open SSE stream
      const sseController = new AbortController();
      const sseRes = await fetch(`${base}/api/runs/${run.id}/events`, {
        signal: sseController.signal,
      });
      const reader = sseRes.body!.getReader();
      const decoder = new TextDecoder();
      const received: SSEEvent[] = [];
      let buf = '';

      const readUntil = async (predicate: () => boolean) => {
        const deadline = Date.now() + 5000;
        while (!predicate() && Date.now() < deadline) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const frames = buf.split('\n\n');
          buf = frames.pop() ?? '';
          for (const frame of frames) {
            const dataLine = frame
              .split('\n')
              .find((l) => l.startsWith('data: '));
            if (dataLine) {
              received.push(JSON.parse(dataLine.slice(6)) as SSEEvent);
            }
          }
        }
      };

      await readUntil(() => received.some((e) => e.type === 'snapshot'));

      // Step Day 1 and Day 2 so Day 2 triggers activeDilemma
      await fetch(`${base}/api/runs/${run.id}/step`, { method: 'POST' });
      await readUntil(
        () => received.filter((e) => e.type === 'day_complete').length >= 1,
      );

      await fetch(`${base}/api/runs/${run.id}/step`, { method: 'POST' });
      await readUntil(
        () => received.filter((e) => e.type === 'day_complete').length >= 2,
      );

      const day2Complete = received.filter((e) => e.type === 'day_complete')[1];
      assert.equal(day2Complete.type, 'day_complete');
      assert.ok(day2Complete.activeDilemma);
      const dilemma = day2Complete.activeDilemma;
      const chosenOption = dilemma.options[0];

      // Resolve dilemma via POST /api/runs/:id/dilemma
      const dilRes = await fetch(`${base}/api/runs/${run.id}/dilemma`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dilemmaId: dilemma.id,
          optionId: chosenOption.id,
        }),
      });
      assert.equal(dilRes.status, 200);
      const dilData = (await dilRes.json()) as {
        ok: boolean;
        dilemma: { resolvedOptionId?: string; resolvedSummary?: string };
        legend?: { title: string };
        run: GameRun;
      };
      assert.equal(dilData.ok, true);
      assert.equal(dilData.dilemma.resolvedOptionId, chosenOption.id);
      assert.ok(dilData.dilemma.resolvedSummary);
      assert.ok(dilData.legend?.title.includes('天命'));
      assert.equal(dilData.run.activeDilemma, null);
      assert.equal(dilData.run.resolvedDilemmas?.length, 1);

      await readUntil(() => received.some((e) => e.type === 'dilemma_resolved'));
      const sseResolved = received.find((e) => e.type === 'dilemma_resolved');
      assert.ok(sseResolved && sseResolved.type === 'dilemma_resolved');
      assert.equal(sseResolved.dilemma.resolvedOptionId, chosenOption.id);

      // Resolving the same dilemma again returns 404 (no active dilemma)
      const dupRes = await fetch(`${base}/api/runs/${run.id}/dilemma`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dilemmaId: dilemma.id,
          optionId: chosenOption.id,
        }),
      });
      assert.equal(dupRes.status, 404);

      sseController.abort();
    } finally {
      manager.shutdown();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('Wave 2: meddlingCount/godStyle, AI Chronicle Historian & Markdown Export', () => {
  it('tracks meddlingCount across interventions & non-observe dilemmas and sets EndingSummary.godStyle', async () => {
    assert.equal(computeGodStyle(0), '冷眼暗箱');
    assert.equal(computeGodStyle(1), '微风神意');
    assert.equal(computeGodStyle(2), '微风神意');
    assert.equal(computeGodStyle(3), '降神戏弄');
    assert.equal(computeGodStyle(5), '降神戏弄');
    assert.equal(computeGodStyle(6), '创世狂澜');

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fdi-meddle-'));
    const store = new RunStore(tmpDir);
    const runner: AgyDecisionRunner = async (req) => ({
      decision: {
        moveTo: 'campfire',
        action: 'rest',
        innerThought: '静候潮尽。',
        mood: 'calm',
      },
      usage: makeUsage(60),
    });

    const manager = new RunManager({ store, runner });
    try {
      // Run A: zero meddling -> 冷眼暗箱
      const pureRun = createGameRun({
        villagerCount: 4,
        totalDays: 3,
        seed: 101,
        cleanupAgySessions: false,
      });
      await runSingleDay(pureRun, runner, () => {});
      await runSingleDay(pureRun, runner, () => {});
      await runSingleDay(pureRun, runner, () => {});
      assert.equal(pureRun.status, 'completed');
      assert.equal(pureRun.meddlingCount, 0);
      assert.equal(pureRun.ending?.godStyle, '冷眼暗箱');
      assert.equal(pureRun.ending?.meddlingCount, 0);
      assert.ok(pureRun.ending?.epilogue.includes('冷眼暗箱'));

      // Run B: 3 interventions + 1 non-observe dilemma -> 4 -> 降神戏弄 (and observe dilemma does NOT increment)
      const meddled = manager.createRun({
        villagerCount: 4,
        totalDays: 3,
        seed: 202,
        cleanupAgySessions: false,
      });
      manager.intervene(meddled.id, { type: 'storm' });
      manager.intervene(meddled.id, { type: 'obelisk_omen' });
      manager.intervene(meddled.id, { type: 'whisper_all' });

      // Step Day 1 -> 3 interventions applied
      manager.step(meddled.id);
      await new Promise((r) => setTimeout(r, 60));
      assert.equal(manager.getRun(meddled.id)?.meddlingCount, 3);

      // Step Day 2 -> triggers Fate Dilemma
      manager.step(meddled.id);
      await new Promise((r) => setTimeout(r, 60));
      const d2 = manager.getRun(meddled.id);
      assert.ok(d2?.activeDilemma);
      const nonObserve = d2.activeDilemma.options.find(
        (o) => o.tone !== 'observe',
      )!;
      const resDil = manager.resolveDilemma(
        meddled.id,
        d2.activeDilemma.id,
        nonObserve.id,
      );
      assert.equal(resDil.ok, true);
      assert.equal(manager.getRun(meddled.id)?.meddlingCount, 4);

      // Step Day 3 -> completes with godStyle '降神戏弄'
      manager.step(meddled.id);
      await new Promise((r) => setTimeout(r, 60));
      const done = manager.getRun(meddled.id);
      assert.equal(done?.status, 'completed');
      assert.equal(done?.ending?.godStyle, '降神戏弄');
      assert.equal(done?.ending?.meddlingCount, 4);
    } finally {
      manager.shutdown();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('normalizes chronicle saga JSON and fills missing villager epitaphs safely', () => {
    const saga = normalizeChronicleSaga(
      '```json\n{"title":"《残火黑碑记》","epilogue":"四十日终了，潮退留灰。","epitaphs":[{"villagerId":"v1","villagerName":"周砚","line":"算尽粮仓，终留空账。"}]}\n```',
      {
        modelId: 'gemini-helium-low',
        villagers: [
          { id: 'v1', name: '周砚' },
          { id: 'v2', name: '林昭' },
        ],
      },
    );
    assert.ok(saga);
    assert.equal(saga.title, '《残火黑碑记》');
    assert.equal(saga.epitaphs.length, 2);
    assert.equal(saga.epitaphs[0].line, '算尽粮仓，终留空账。');
    assert.equal(saga.epitaphs[1].villagerName, '林昭');
    assert.ok(saga.epitaphs[1].line.length > 0);
  });

  it('serves POST /api/runs/:id/chronicle (attaches saga, cleans session) and GET /api/runs/:id/export (.md)', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fdi-chron-export-'));
    const store = new RunStore(tmpDir);
    const cleanedIds: string[] = [];

    const decisionRunner: AgyDecisionRunner = async (req) => ({
      decision: {
        moveTo: 'campfire',
        action: 'speak',
        publicSpeech: `${req.villagerName}守在火边。`,
        innerThought: '盯着粮仓。',
        mood: 'calm',
      },
      usage: makeUsage(90),
    });

    const chronicleRunner: AgyChronicleRunner = async (req) => ({
      saga: {
        title: '《黑盐残火定本》',
        epilogue: '三日暗箱弹指而过，营火犹暖，黑碑记下众生心计。',
        epitaphs: req.villagers.map((v) => ({
          villagerId: v.id,
          villagerName: v.name,
          line: `${v.name}于潮尽之前守住了最后一口余粮。`,
        })),
        generatedAt: new Date().toISOString(),
        modelId: req.modelId,
      },
      usage: makeUsage(320),
      conversationId: 'conv-historian-001',
    });

    const { server, manager } = createAppServer({
      store,
      runner: decisionRunner,
      chronicleRunner,
      cleanupConversations: async (ids) => {
        cleanedIds.push(...ids);
      },
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    const base = `http://127.0.0.1:${port}`;

    try {
      const createRes = await fetch(`${base}/api/runs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: '史官与导出测试',
          villagerCount: 4,
          totalDays: 3,
          seed: 555,
          cleanupAgySessions: true,
        }),
      });
      const { run } = (await createRes.json()) as { run: GameRun };

      // Day 0 chronicle returns 400
      const earlyChron = await fetch(`${base}/api/runs/${run.id}/chronicle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(earlyChron.status, 400);

      // Step through all 3 days to reach completed status
      for (let d = 0; d < 3; d += 1) {
        const sRes = await fetch(`${base}/api/runs/${run.id}/step`, {
          method: 'POST',
        });
        assert.equal(sRes.status, 200);
        await new Promise((r) => setTimeout(r, 60));
      }

      // Generate AI Chronicle Saga
      const chronRes = await fetch(`${base}/api/runs/${run.id}/chronicle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ modelId: 'gemini-helium-medium', effort: 'medium' }),
      });
      assert.equal(chronRes.status, 200);
      const chronData = (await chronRes.json()) as {
        ok: boolean;
        saga: { title: string; epitaphs: unknown[]; modelId: string };
        run: GameRun;
      };
      assert.equal(chronData.ok, true);
      assert.equal(chronData.saga.title, '《黑盐残火定本》');
      assert.equal(chronData.saga.modelId, 'gemini-helium-medium');
      assert.equal(chronData.saga.epitaphs.length, 4);
      assert.equal(
        chronData.run.ending?.chronicleSaga?.title,
        '《黑盐残火定本》',
      );
      assert.ok(cleanedIds.includes('conv-historian-001'));

      // Export Markdown archive
      const expRes = await fetch(`${base}/api/runs/${run.id}/export`);
      assert.equal(expRes.status, 200);
      assert.ok(
        expRes.headers.get('content-type')?.includes('text/markdown'),
      );
      assert.ok(
        expRes.headers
          .get('content-disposition')
          ?.includes(`forty-days-${run.id}.md`),
      );
      const md = await expRes.text();
      assert.ok(md.includes('# 《荒岛四十天》暗箱史诗密档 — 史官与导出测试'));
      assert.ok(md.includes('## 文明终局'));
      assert.ok(md.includes('## 史官定本：《黑盐残火定本》'));
      assert.ok(md.includes('## 《荒岛传说录》'));
      assert.ok(md.includes('## 黑曜石碑铭文'));
      assert.ok(md.includes('## 岛民终局名册'));
      assert.ok(md.includes('史官判词'));
      assert.ok(md.includes('## 逐日大事记'));
    } finally {
      manager.shutdown();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('Inter-day pacing window, auto-pause on dilemma & POST /api/runs/:id/pace', () => {
  it('defaults to 10s inter-day delay and pauseOnDilemma=true, pauses instantly during countdown, and skips wait on start()', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fdi-pace-'));
    const store = new RunStore(tmpDir);
    const runner: AgyDecisionRunner = async () => ({
      decision: {
        moveTo: 'campfire',
        action: 'rest',
        innerThought: '静观其变。',
        mood: 'calm',
      },
      usage: makeUsage(60),
    });

    const manager = new RunManager({ store, runner });
    try {
      const defRun = manager.createRun({ villagerCount: 4, totalDays: 5 });
      assert.equal(defRun.config.dayDelayMs, 10_000);
      assert.equal(defRun.config.pauseOnDilemma, true);

      // Create run with 600ms inter-day window, disable dilemma pause for this timer test
      const run = manager.createRun({
        villagerCount: 4,
        totalDays: 5,
        dayDelayMs: 600,
        pauseOnDilemma: false,
        cleanupAgySessions: false,
      });

      const events: SSEEvent[] = [];
      const unsub = manager.subscribe(run.id, (ev) => events.push(ev));

      manager.start(run.id);
      await new Promise((r) => setTimeout(r, 80));

      // Day 1 done, currently in inter-day countdown with nextDayAt populated
      const d1Done = events.find(
        (e) => e.type === 'day_complete' && e.snapshot.day === 1,
      );
      assert.ok(d1Done && d1Done.type === 'day_complete');
      assert.equal(d1Done.runStatus, 'running');
      assert.ok(typeof d1Done.nextDayAt === 'number' && d1Done.nextDayAt > Date.now());
      assert.equal(manager.getRun(run.id)?.currentDay, 1);

      // New subscriber during countdown immediately receives nextDayAt in snapshot
      const lateEvents: SSEEvent[] = [];
      const unsubLate = manager.subscribe(run.id, (ev) => lateEvents.push(ev));
      assert.equal(lateEvents[0].type, 'snapshot');
      if (lateEvents[0].type === 'snapshot') {
        assert.ok(typeof lateEvents[0].nextDayAt === 'number');
      }
      unsubLate?.();

      // Calling start() during countdown immediately skips remaining wait into Day 2!
      manager.start(run.id);
      await new Promise((r) => setTimeout(r, 80));
      assert.equal(manager.getRun(run.id)?.currentDay, 2);

      // Now in Day 2 -> Day 3 countdown: pause(false) transitions IMMEDIATELY to paused
      const pauseRes = manager.pause(run.id, false);
      assert.equal(pauseRes.ok, true);
      assert.equal(pauseRes.status, 'paused');
      assert.equal(manager.getRun(run.id)?.status, 'paused');

      // Wait past 600ms to confirm Day 3 never fires
      await new Promise((r) => setTimeout(r, 680));
      assert.equal(manager.getRun(run.id)?.currentDay, 2);

      unsub?.();
    } finally {
      manager.shutdown();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('auto-pauses auto-play when a new FateDilemma triggers and does not re-pause on the same ignored dilemma', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fdi-dilemma-pause-'));
    const store = new RunStore(tmpDir);
    const runner: AgyDecisionRunner = async () => ({
      decision: {
        moveTo: 'campfire',
        action: 'rest',
        innerThought: '看看会发生什么。',
        mood: 'calm',
      },
      usage: makeUsage(60),
    });

    const { server, manager } = createAppServer({ store, runner });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    const base = `http://127.0.0.1:${port}`;

    try {
      const createRes = await fetch(`${base}/api/runs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: '抉择暂停与调速测试',
          villagerCount: 4,
          totalDays: 5,
          dayDelayMs: 120,
          pauseOnDilemma: true,
          cleanupAgySessions: false,
          seed: 777,
        }),
      });
      const { run } = (await createRes.json()) as { run: GameRun };

      const events: SSEEvent[] = [];
      const unsub = manager.subscribe(run.id, (ev) => events.push(ev));

      // Start auto-play: Day 1 completes -> waits 120ms -> Day 2 triggers first FateDilemma -> AUTO-PAUSES!
      manager.start(run.id);
      await new Promise((r) => setTimeout(r, 380));

      const afterD2 = manager.getRun(run.id)!;
      assert.equal(afterD2.currentDay, 2);
      assert.equal(afterD2.status, 'paused');
      assert.ok(afterD2.activeDilemma, 'Day 2 should have triggered a FateDilemma');

      const d2Done = events.find(
        (e) => e.type === 'day_complete' && e.snapshot.day === 2,
      );
      assert.ok(d2Done && d2Done.type === 'day_complete');
      assert.equal(d2Done.runStatus, 'paused');
      assert.equal(d2Done.pauseReason, 'dilemma');
      assert.equal(d2Done.nextDayAt, null);

      // Update pace over HTTP POST /api/runs/:id/pace to 80ms while keeping pauseOnDilemma=true
      const paceRes = await fetch(`${base}/api/runs/${run.id}/pace`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dayDelayMs: 80, pauseOnDilemma: true }),
      });
      assert.equal(paceRes.status, 200);
      const paceData = (await paceRes.json()) as {
        ok: boolean;
        dayDelayMs: number;
        pauseOnDilemma: boolean;
      };
      assert.equal(paceData.dayDelayMs, 80);
      assert.equal(paceData.pauseOnDilemma, true);

      // Explicitly resume WITHOUT resolving Day 2's dilemma: Day 3 -> 4 -> 5 should proceed without re-pausing on old Day 2 dilemma!
      manager.start(run.id);
      await new Promise((r) => setTimeout(r, 450));

      const finalRun = manager.getRun(run.id)!;
      assert.equal(finalRun.currentDay, 5);
      assert.equal(finalRun.status, 'completed');

      unsub?.();
    } finally {
      manager.shutdown();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('CharacterStore vault persistence & validation', () => {
  it('lists 12 builtins, supports CRUD on custom/AI characters, blocks builtin mutation, and persists across restarts', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fdi-chars-'));
    const filePath = path.join(tmpDir, 'characters.json');
    try {
      const store = new CharacterStore(filePath);
      const initial = store.listCharacters();
      assert.equal(initial.length, 12);
      assert.equal(initial[0].id, 'builtin-01');
      assert.equal(initial[11].id, 'builtin-12');
      assert.ok(initial.every((c) => c.origin === 'builtin'));

      // Create custom character with invalid zone & hex color -> normalized safely
      const custom = store.createCharacter({
        name: '  铁鸦  ',
        roleTitle: '废土拆船工',
        personality: '话少手狠，只信扳手和干粮。',
        secretGoal: '拆空粮仓门锁并独自掌控渔礁。',
        flaw: '记仇且容易被激将。',
        startZone: 'invalid_zone',
        avatarColor: 'not-a-hex',
      });
      assert.equal(custom.origin, 'custom');
      assert.equal(custom.name, '铁鸦');
      assert.equal(custom.glyph, '鸦');
      assert.equal(custom.startZone, 'campfire');
      assert.match(custom.avatarColor, /^#[0-9a-f]{6}$/);

      // English name auto-glyph picks uppercase first letter
      const eng = store.createCharacter({
        name: 'kestrel',
        roleTitle: 'Signal Runner',
        personality: 'Quick and paranoid.',
        secretGoal: 'Control the cliff beacon.',
        flaw: 'Never sleeps.',
        startZone: 'cliff',
        avatarColor: '#0f8',
      });
      assert.equal(eng.glyph, 'K');
      assert.equal(eng.avatarColor, '#00ff88');
      assert.equal(eng.startZone, 'cliff');

      // Update custom character -> updates name and auto-glyph
      const updated = store.updateCharacter(custom.id, {
        name: '黑鸦',
        startZone: 'shore',
        avatarColor: '#FF5500',
      });
      assert.equal(updated.name, '黑鸦');
      assert.equal(updated.glyph, '鸦');
      assert.equal(updated.startZone, 'shore');
      assert.equal(updated.avatarColor, '#ff5500');

      // Builtin cannot be modified or deleted
      assert.throws(
        () => store.updateCharacter('builtin-01', { name: '篡改' }),
        (err: unknown) =>
          err instanceof CharacterStoreError && err.status === 400,
      );
      assert.throws(
        () => store.deleteCharacter('builtin-01'),
        (err: unknown) =>
          err instanceof CharacterStoreError && err.status === 400,
      );
      assert.throws(
        () => store.deleteCharacter('non-existent-id'),
        (err: unknown) =>
          err instanceof CharacterStoreError && err.status === 404,
      );

      // Batch add AI characters
      const aiAdded = store.addMany(
        [
          {
            name: '灰烬修女',
            roleTitle: '末世司铎',
            personality: '低声布道，眼神狂热。',
            secretGoal: '将黑曜石碑奉为唯一圣坛。',
            flaw: '遇血月便会语无伦次。',
            startZone: 'obelisk',
            avatarColor: '#c084fc',
          },
        ],
        'ai',
      );
      assert.equal(aiAdded.length, 1);
      assert.equal(aiAdded[0].origin, 'ai');

      // Delete one custom character
      assert.equal(store.deleteCharacter(eng.id), true);
      assert.equal(store.getCharacter(eng.id), null);

      // Re-open from disk (simulated restart)
      const reloaded = new CharacterStore(filePath);
      const list = reloaded.listCharacters();
      assert.equal(list.length, 14); // 1 ai + 1 custom + 12 builtins
      assert.equal(list[0].id, aiAdded[0].id);
      assert.equal(list[1].id, custom.id);
      assert.equal(list[1].name, '黑鸦');
      assert.equal(list[2].id, 'builtin-01');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('normalizeGeneratedCharacters & roster-based createGameRun', () => {
  it('normalizes fenced JSON objects, plain arrays, invalid zones, filters incomplete items, and deduplicates names', () => {
    const fencedRaw = `以下是为你生成的废土人物：
\`\`\`json
{
  "characters": [
    {
      "name": "周砚",
      "roleTitle": "重名测试",
      "personality": "应被 existingNames 过滤。",
      "secretGoal": "不应出现。",
      "flaw": "重复。",
      "startZone": "granary",
      "avatarColor": "#f59e0b"
    },
    {
      "name": "锈刀老吴",
      "roleTitle": "废铁焊工",
      "personality": "脾气暴躁但精通机关。",
      "secretGoal": "偷造木筏独自离岛。",
      "flaw": "夜间恐暗，极易暴露行踪。",
      "startZone": "nowhere_zone",
      "avatarColor": "bad-color"
    },
    {
      "name": "锈刀老吴",
      "roleTitle": "重复条目",
      "personality": "同批次重名应去重。",
      "secretGoal": "应被忽略。",
      "flaw": "重复。",
      "startZone": "shore",
      "avatarColor": "#38bdf8"
    },
    {
      "name": "残缺条目",
      "roleTitle": "缺少性格和目标"
    }
  ]
}
\`\`\``;

    const fromFenced = normalizeGeneratedCharacters(fencedRaw, {
      count: 4,
      existingNames: ['周砚'],
    });
    assert.ok(fromFenced);
    assert.equal(fromFenced.length, 1);
    assert.equal(fromFenced[0].name, '锈刀老吴');
    assert.equal(fromFenced[0].glyph, '吴');
    assert.equal(fromFenced[0].startZone, 'campfire');
    assert.match(fromFenced[0].avatarColor, /^#[0-9a-f]{6}$/);

    // Direct JSON array with prose citation [1] before it
    const arrayRaw = `参考废土设定 [1]，直接给出数组：
[
  {
    "name": "Vex",
    "roleTitle": "黑市译码员",
    "personality": "冷静毒舌，擅长套话。",
    "secretGoal": "破解石碑规律掌控全岛。",
    "flaw": "过度自负。",
    "startZone": "obelisk",
    "avatarColor": "#2dd4bf"
  }
]`;
    const fromArray = normalizeGeneratedCharacters(arrayRaw, {
      count: 2,
      existingNames: [],
    });
    assert.ok(fromArray);
    assert.equal(fromArray.length, 1);
    assert.equal(fromArray[0].name, 'Vex');
    assert.equal(fromArray[0].glyph, 'V');
    assert.equal(fromArray[0].startZone, 'obelisk');

    // All invalid / duplicate -> returns null to trigger retry
    const emptyRes = normalizeGeneratedCharacters(
      JSON.stringify([{ name: '周砚', roleTitle: 'x', personality: 'y', secretGoal: 'z' }]),
      { count: 3, existingNames: ['周砚'] },
    );
    assert.equal(emptyRes, null);
  });

  it('creates run strictly from roster order (#1 is roster[0], not 周砚), supports per-slot fields, dedupes names, and pads <4', () => {
    const customRoster: RosterSlotConfig[] = [
      {
        characterId: 'ai-001',
        name: '冷月',
        roleTitle: '荒原猎手',
        avatarColor: '#38bdf8',
        personality: '独来独往，嗅觉敏锐。',
        secretGoal: '抢占北坡密林并驱逐所有竞争者。',
        flaw: '不善言辞，投票时常成替罪羊。',
        startZone: 'forest',
        modelId: 'gemini-4-neon-high',
      },
      {
        characterId: 'ai-002',
        name: '冷月', // duplicate name in same run -> auto-suffixed 冷月·二
        roleTitle: '镜像替身',
        avatarColor: '#fb7185',
        personality: '模仿他人言行制造混乱。',
        secretGoal: '栽赃给真正的冷月。',
        flaw: '紧张时会露出破绽。',
        startZone: 'cliff',
        modelId: 'gemini-helium-medium',
        effort: 'medium',
      },
    ];

    const run = createGameRun({
      defaultModelId: 'gemini-helium-low',
      seed: 2026,
      roster: customRoster,
    });

    // Padded from 2 -> 4 using non-colliding builtins, config synchronized
    assert.equal(run.villagers.length, 4);
    assert.equal(run.config.villagerCount, 4);
    assert.equal(run.config.roster?.length, 4);

    // #1 (v1, slot 0) is strictly 冷月, NOT 周砚!
    assert.equal(run.villagers[0].id, 'v1');
    assert.equal(run.villagers[0].slot, 0);
    assert.equal(run.villagers[0].name, '冷月');
    assert.equal(run.villagers[0].zone, 'forest');
    assert.equal(run.villagers[0].flaw, '不善言辞，投票时常成替罪羊。');
    assert.equal(run.villagers[0].modelId, 'gemini-4-neon-high');
    assert.equal(run.villagers[0].effort, 'high');

    // #2 (v2) deduplicated cleanly
    assert.equal(run.villagers[1].id, 'v2');
    assert.equal(run.villagers[1].name, '冷月·二');
    assert.equal(run.villagers[1].zone, 'cliff');
    assert.equal(run.villagers[1].modelId, 'gemini-helium-medium');
    assert.equal(run.villagers[1].effort, 'medium');

    // #3 & #4 padded from builtins and inherit defaultModelId
    assert.equal(run.villagers[2].name, '周砚');
    assert.equal(run.villagers[2].modelId, 'gemini-helium-low');
    assert.equal(run.villagers[3].name, '林昭');
  });
});

describe('HTTP API: /api/characters CRUD & AI generation with session cleanup', () => {
  it('handles GET/POST/PUT/DELETE /api/characters, CORS PUT, POST /api/characters/generate & roster run creation', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fdi-char-http-'));
    const store = new RunStore(path.join(tmpDir, 'runs'));
    const characterStore = new CharacterStore(
      path.join(tmpDir, 'characters.json'),
    );
    const cleanedIds: string[] = [];
    const receivedGenReqs: Array<{
      count: number;
      theme?: string;
      modelId: string;
      existingNames?: string[];
    }> = [];

    const mockCharGenRunner: AgyCharacterGenRunner = async (req) => {
      receivedGenReqs.push({
        count: req.count,
        theme: req.theme,
        modelId: req.modelId,
        existingNames: req.existingNames,
      });
      return {
        characters: [
          {
            name: '霓虹渡鸦',
            roleTitle: '赛博拾荒客',
            avatarColor: '#e879f9',
            glyph: '鸦',
            personality: '满口旧世黑话，痴迷拆解遗迹。',
            secretGoal: '盗取黑曜石碑的核心碎片。',
            flaw: '见金属就走不动道。',
            startZone: 'obelisk',
          },
          {
            name: '锈锚',
            roleTitle: '义体水手',
            avatarColor: '#38bdf8',
            glyph: '锚',
            personality: '豪爽粗犷却暗算人心。',
            secretGoal: '垄断东岸渔礁的每一条鱼干。',
            flaw: '义体遇暴风雨会失灵。',
            startZone: 'shore',
          },
        ],
        usage: makeUsage(260),
        conversationId: 'conv-gen-main',
        extraConversationIds: ['conv-gen-retry-0'],
      };
    };

    const { server, manager } = createAppServer({
      store,
      characterStore,
      characterGenRunner: mockCharGenRunner,
      cleanupConversations: async (ids) => {
        cleanedIds.push(...ids);
      },
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    const base = `http://127.0.0.1:${port}`;

    try {
      // CORS preflight includes PUT
      const optRes = await fetch(`${base}/api/characters`, {
        method: 'OPTIONS',
      });
      assert.equal(optRes.status, 204);
      assert.ok(
        optRes.headers.get('access-control-allow-methods')?.includes('PUT'),
      );

      // GET /api/characters -> 12 builtins
      const listRes = await fetch(`${base}/api/characters`);
      assert.equal(listRes.status, 200);
      const listData = (await listRes.json()) as {
        characters: CharacterProfile[];
      };
      assert.equal(listData.characters.length, 12);

      // POST /api/characters -> 201
      const createRes = await fetch(`${base}/api/characters`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: '赤狐',
          roleTitle: '荒原斥候',
          personality: '机警多变，擅长挑拨离间。',
          secretGoal: '借刀杀人除掉所有强者。',
          flaw: '多疑到不敢喝别人递的水。',
          startZone: 'spring',
          avatarColor: '#fb7185',
        }),
      });
      assert.equal(createRes.status, 201);
      const createdData = (await createRes.json()) as {
        character: CharacterProfile;
        characters: CharacterProfile[];
      };
      assert.equal(createdData.character.name, '赤狐');
      assert.equal(createdData.characters.length, 13);

      // PUT /api/characters/:id -> 200 for custom, 400 for builtin, 404 for missing
      const putRes = await fetch(
        `${base}/api/characters/${createdData.character.id}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            roleTitle: '暗影斥候',
            startZone: 'cliff',
          }),
        },
      );
      assert.equal(putRes.status, 200);
      const putData = (await putRes.json()) as {
        character: CharacterProfile;
        characters: CharacterProfile[];
      };
      assert.equal(putData.character.roleTitle, '暗影斥候');
      assert.equal(putData.character.startZone, 'cliff');

      const putBuiltin = await fetch(`${base}/api/characters/builtin-01`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: '非法修改' }),
      });
      assert.equal(putBuiltin.status, 400);

      const putMissing = await fetch(`${base}/api/characters/does-not-exist`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: '无此人' }),
      });
      assert.equal(putMissing.status, 404);

      // POST /api/characters/generate (default saveToVault=true & default modelId='gemini-helium-low')
      const genRes = await fetch(`${base}/api/characters/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          count: 2,
          theme: '赛博拾荒者',
        }),
      });
      assert.equal(genRes.status, 200);
      const genData = (await genRes.json()) as {
        characters: CharacterProfile[];
        vault: CharacterProfile[];
        usage: { totalTokens: number };
      };
      assert.equal(genData.characters.length, 2);
      assert.equal(genData.characters[0].origin, 'ai');
      assert.equal(genData.vault.length, 15);
      assert.equal(genData.usage.totalTokens, 260);
      assert.equal(receivedGenReqs[0].modelId, 'gemini-helium-low');
      assert.equal(receivedGenReqs[0].theme, '赛博拾荒者');
      assert.ok(receivedGenReqs[0].existingNames?.includes('赤狐'));
      assert.ok(cleanedIds.includes('conv-gen-main'));
      assert.ok(cleanedIds.includes('conv-gen-retry-0'));

      // POST /api/characters/generate with saveToVault=false does not mutate vault
      const previewRes = await fetch(`${base}/api/characters/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          count: 2,
          saveToVault: false,
        }),
      });
      assert.equal(previewRes.status, 200);
      const previewData = (await previewRes.json()) as {
        characters: CharacterProfile[];
        vault: CharacterProfile[];
      };
      assert.equal(previewData.characters.length, 2);
      assert.equal(previewData.vault.length, 15);

      // POST /api/runs with generated characters as roster puts them at #1 & #2
      const rosterRunRes = await fetch(`${base}/api/runs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: '自定义编队测试',
          roster: genData.characters.map((c) => ({
            characterId: c.id,
            name: c.name,
            roleTitle: c.roleTitle,
            avatarColor: c.avatarColor,
            glyph: c.glyph,
            personality: c.personality,
            secretGoal: c.secretGoal,
            flaw: c.flaw,
            startZone: c.startZone,
          })),
        }),
      });
      assert.equal(rosterRunRes.status, 201);
      const { run } = (await rosterRunRes.json()) as { run: GameRun };
      assert.equal(run.villagers[0].name, '霓虹渡鸦');
      assert.equal(run.villagers[1].name, '锈锚');
      assert.equal(run.villagers.length, 4);

      // DELETE /api/characters/:id -> 400 builtin, 404 missing, 200 custom
      const delBuiltin = await fetch(`${base}/api/characters/builtin-01`, {
        method: 'DELETE',
      });
      assert.equal(delBuiltin.status, 400);

      const delMissing = await fetch(`${base}/api/characters/no-such-char`, {
        method: 'DELETE',
      });
      assert.equal(delMissing.status, 404);

      const delCustom = await fetch(
        `${base}/api/characters/${createdData.character.id}`,
        { method: 'DELETE' },
      );
      assert.equal(delCustom.status, 200);
      const delData = (await delCustom.json()) as {
        ok: boolean;
        characters: CharacterProfile[];
      };
      assert.equal(delData.ok, true);
      assert.equal(delData.characters.length, 14);
    } finally {
      manager.shutdown();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
