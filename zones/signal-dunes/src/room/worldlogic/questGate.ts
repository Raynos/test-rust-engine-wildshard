// Which interact ids the quests want right now: every interact objective of every active quest's
// current step (and quest-wide extras) that is not finished yet. Rebuilt only when quest state
// changes, so the per-frame `wants(id)` check allocates nothing.

import { G } from '../core/g.ts';

export class QuestGate {
  /** Exact ids wanted now. */
  private exact = new Set<string>();
  /** Wanted wildcard ids ('gut_strand_*'): prefix and owning quest, index-aligned. */
  private prefixes: string[] = [];
  private prefixQuest: string[] = [];
  /** Finished objectives, `${quest}:${objectiveIndex}` (extras are 100+i, as in quest:progress). */
  private done = new Set<string>();
  /** Ids used during the current step of their quest, so they switch off. quest -> ids. */
  private used = new Map<string, Set<string>>();
  /** Every wrongCue in the content (ordered steps reset silently and emit one of these). */
  private wrongCues = new Set<string>();
  private dirty = true;
  private offs: (() => void)[] = [];

  constructor() {
    const ev = G.events;
    if (!ev) return;
    const mark = () => { this.dirty = true; };
    const clearQuest = (id: string) => {
      for (const k of [...this.done]) if (k.startsWith(`${id}:`)) this.done.delete(k);
      this.used.delete(id);
      this.dirty = true;
    };
    this.offs.push(ev.on('quest:step', (p) => clearQuest(p.id)));
    this.offs.push(ev.on('quest:started', (p) => clearQuest(p.id)));
    this.offs.push(ev.on('quest:completed', (p) => clearQuest(p.id)));
    this.offs.push(ev.on('quest:failed', (p) => clearQuest(p.id)));
    this.offs.push(ev.on('quest:progress', (p) => {
      if (p.have >= p.need) this.done.add(`${p.id}:${p.objective}`);
      else this.done.delete(`${p.id}:${p.objective}`);
      this.dirty = true;
    }));
    this.offs.push(ev.on('quest:tracker', mark));
    this.offs.push(ev.on('story:cue', (p) => {
      if (!this.wrongCues.has(p.id)) return;
      // An ordered step was reset: every quest whose current step is ordered starts over.
      const q = G.quests;
      if (!q) return;
      for (const d of q.allDefs()) {
        if (q.status(d.id) !== 'active') continue;
        if (q.currentStep(d.id)?.ordered) clearQuest(d.id);
      }
    }));
    this.offs.push(ev.on('world:interact', (p) => {
      const q = G.quests;
      if (!q) return;
      for (const d of q.allDefs()) {
        if (q.status(d.id) !== 'active') continue;
        const step = q.currentStep(d.id);
        // Ordered steps (the Undercroft chords) keep every chime live: a wrong strike resets them.
        if (!step || step.ordered) continue;
        for (const o of step.objectives) {
          if (o.type !== 'interact' || !idMatches(o.id, p.id)) continue;
          let set = this.used.get(d.id);
          if (!set) this.used.set(d.id, (set = new Set()));
          set.add(p.id);
        }
      }
      this.dirty = true;
    }));
  }

  dispose(): void {
    for (const f of this.offs) f();
    this.offs.length = 0;
  }

  private rebuild(): void {
    this.dirty = false;
    this.exact.clear();
    this.prefixes.length = 0;
    this.prefixQuest.length = 0;
    const q = G.quests;
    if (!q || typeof q.allDefs !== 'function') return;
    for (const d of q.allDefs()) {
      for (const s of d.steps) if (s.wrongCue) this.wrongCues.add(s.wrongCue);
      if (q.status(d.id) !== 'active') continue;
      const step = q.currentStep(d.id);
      const lists: [any[], number][] = [[step?.objectives ?? [], 0], [d.extras ?? [], 100]];
      for (const [objs, base] of lists) {
        for (let i = 0; i < objs.length; i++) {
          const o = objs[i];
          if (o.type !== 'interact') continue;
          if (this.done.has(`${d.id}:${base + i}`) ||
            (base === 0 && !step?.ordered && q.objectiveDone?.(d.id, i))) continue;
          if (o.id.endsWith('*')) {
            this.prefixes.push(o.id.slice(0, -1));
            this.prefixQuest.push(d.id);
          } else if (!this.used.get(d.id)?.has(o.id)) this.exact.add(o.id);
        }
      }
    }
  }

  /** Does an active quest step want this interact id now? */
  wants(id: string): boolean {
    if (this.dirty) this.rebuild();
    if (this.exact.has(id)) return true;
    for (let i = 0; i < this.prefixes.length; i++) {
      if (id.startsWith(this.prefixes[i]) && !this.used.get(this.prefixQuest[i])?.has(id)
        && !G.quests?.interacted?.(this.prefixQuest[i], id)) return true;
    }
    return false;
  }

  invalidate(): void {
    // A different saved expedition may have visited different sites.
    this.used.clear();
    this.done.clear();
    this.dirty = true;
  }
}

export function idMatches(pattern: string, id: string): boolean {
  return pattern.endsWith('*') ? id.startsWith(pattern.slice(0, -1)) : pattern === id;
}
