// The town and the land are some 4,200 things in two groups. None of them ever moves, and at any time all but a few
// hundred are hidden (a far block is drawn as one, its pieces put away). Three asks each of them, before every
// picture, whether it moved, and then in every pass whether it is seen: twice as many as everything else there is.
//
// A thing marked here says it stands for good. The walk that places the scene (places.ts) goes by a group's standing
// things once, and in each pass three is handed only those of them that are not hidden, and that its camera asks for:
// the map of what moves went by the whole town, all of it on other layers.
//
// A body's bones are never drawn either, only what is held in a hand or worn on a head: of some seventy to a body three
// asks each one in every pass. Here a body's first bone knows what hangs on any of them.
import { Object3D } from 'three';

/* eslint-disable @typescript-eslint/no-explicit-any */

/** What a group with standing things in it keeps of them; `group.standing`. */
export interface Standing {
  group: Object3D;
  /** How many of its own it had when they were last told apart; -1: tell them apart again. */
  count: number;
  stand: Object3D[];
  /** All the others. */
  loose: Object3D[];
  /** All of its own, while three has the short list in their place. */
  full: Object3D[] | null;
  short: Object3D[];
}

/** `o` stays where it is now, in a group that stays too. (Its shape, its look and whether it is seen may change.) */
export function stands(o: Object3D): void {
  o.updateMatrix();
  o.matrixAutoUpdate = false;
  (o as any).stands = true;
}

const groups: Standing[] = [];
/** Goes up when something is hung on a bone or taken off one. */
let hung = 0;
let minded = false;
/** What hangs on a bone and those below it, and the bones it hangs by. */
interface Hung {
  at: number;
  things: { o: Object3D; by: Object3D[] }[];
}
const gather = (bone: Object3D, by: Object3D[], out: Hung['things']): void => {
  for (const c of bone.children) {
    if ((c as any).isBone) gather(c, [...by, c], out);
    else out.push({ o: c, by });
  }
};
function mindBones(): void {
  if (minded) return;
  minded = true;
  const all = Object3D.prototype as any;
  for (const way of ['add', 'remove', 'attach'] as const) {
    const own = all[way];
    all[way] = function (this: any, ...a: any[]) {
      if (this.isBone === true) hung++;
      return own.apply(this, a);
    };
  }
}

/** Off: three walks everything itself, as it did (for checks: a running game is switched to and fro). */
export const walks = { on: true };

/** Say that `group` has things that stand. */
export function holdsStanding(group: Object3D): void {
  if ((group as any).standing) return;
  const s: Standing = { group, count: -1, stand: [], loose: [], full: null, short: [] };
  (group as any).standing = s;
  groups.push(s);
}

/** Tell a group's things apart, if it has others than it had. */
export function sorted(s: Standing): boolean {
  const kids = s.full ?? s.group.children;
  if (s.count === kids.length) return true;
  s.count = kids.length;
  s.stand.length = s.loose.length = 0;
  for (const o of kids) ((o as any).stands === true ? s.stand : s.loose).push(o);
  return false;
}

/**
 * From now on each pass over `scene` is handed the short lists. A pass gathers what it draws between `beginRenderList`
 * and `finishRenderList`, and nothing else runs between the two but three's own loop.
 */
export function shortLists(renderer: any, scene: Object3D): void {
  const line = renderer.drawingPipeline;
  if (!line?.beginRenderList || !line.finishRenderList) return;
  let ours = false;
  /** The layers this pass is of. */
  let layers = -1;
  const asked = scene.onBeforeRender;
  scene.onBeforeRender = function (this: any, ...a: any[]) {
    ours = true;
    layers = (a[2] as Object3D | undefined)?.layers.mask ?? -1;
    return (asked as any).apply(this, a);
  } as typeof scene.onBeforeRender;
  const back = (): void => {
    for (const s of groups) {
      if (s.full === null) continue;
      s.group.children = s.full;
      s.full = null;
    }
  };
  const begin = line.beginRenderList;
  line.beginRenderList = function (list: any) {
    // (left short by a pass that threw)
    back();
    if (ours) {
      ours = false;
      if (!walks.on) return begin.call(this, list);
      for (const s of groups) {
        sorted(s);
        const short = s.short;
        let n = 0;
        for (let i = 0; i < s.stand.length; i++) {
          const o = s.stand[i]!;
          // (what hangs on it may be on others)
          if (o.visible && (o.layers.mask & layers || o.children.length)) short[n++] = o;
        }
        for (let i = 0; i < s.loose.length; i++) short[n++] = s.loose[i]!;
        short.length = n;
        s.full = s.group.children;
        s.group.children = short;
      }
    }
    return begin.call(this, list);
  };
  if (line.project) {
    mindBones();
    const project = line.project;
    line.project = function (o: any, camera: any, order: any, list: any, clip: any) {
      if (o.isBone !== true || !walks.on) return project.call(this, o, camera, order, list, clip);
      if (!o.visible) return;
      const h: Hung = (o.hung ??= { at: -1, things: [] });
      if (h.at !== hung) {
        h.at = hung;
        h.things.length = 0;
        gather(o, [], h.things);
      }
      next: for (let i = 0; i < h.things.length; i++) {
        const { o: thing, by } = h.things[i]!;
        for (let k = 0; k < by.length; k++) if (!by[k]!.visible) continue next;
        this.project(thing, camera, order, list, clip);
      }
    };
  }
  const finish = line.finishRenderList;
  line.finishRenderList = function (list: any) {
    back();
    return finish.call(this, list);
  };
}
